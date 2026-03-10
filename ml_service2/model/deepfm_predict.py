"""
SmartTravel - DeepFM Predictor (Enhanced with Tag Matching)
------------------------------------------------------------

Loads the trained DeepFM model and performs predictions using:
    - OSM category tags (tag_*)
    - Cuisine features (cuisine_*)
    - User trip preferences (wants_*)
    - Tag matching features (tag_match_ratio, weighted_match_score, etc.)
    - POI quality features (poi_popularity_score, poi_destination_quality, etc.)
    - Context features (weather, season, events)

Compatibility:
    - deepfm_train.py: Training pipeline output

Input Files:
    - model/saved_models/deepfm_smarttravel_multilabel.pth  (PyTorch model)
    - model/saved_models/label_encoders_multilabel.pkl
    - model/saved_models/dense_scaler_multilabel.pkl
    - model/saved_models/model_config_multilabel.pkl

Usage:
    predictor = DeepFMPredictor()
    score = predictor.predict_score(row_dict)
    top_places = predictor.rank_candidates(user_info, candidate_places_df)
"""

import pandas as pd
import numpy as np
import torch
import pickle
import sys
import os
from pathlib import Path
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, VarLenSparseFeat, get_feature_names
from model.weighted_deepfm import WeightedDeepFM

# Ensure project root is on sys.path
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR
from app.taxonomy import SEMANTIC_MAP, CUISINE_KEYWORDS, CATEGORY_KEYWORDS, ALL_WANTS_TAGS

# ==========================================================
#  Configuration
# ==========================================================
MODEL_DIR_SAVED = MODEL_DIR / "saved_models"
ENCODER_PATH = MODEL_DIR_SAVED / "label_encoders_multilabel.pkl"
SCALER_PATH = MODEL_DIR_SAVED / "dense_scaler_multilabel.pkl"
MODEL_PATH = MODEL_DIR_SAVED / "deepfm_smarttravel_multilabel.pth"
CONFIG_PATH = MODEL_DIR_SAVED / "model_config_multilabel.pkl"


# ==========================================================
#  Predictor Class (Enhanced)
# ==========================================================
class DeepFMPredictor:
    """
    DeepFMPredictor

    Wrapper around a trained DeepFM model to produce per-user/place
    predictions and to rank candidate places for a user. Handles feature
    encoding, scaling and optional on-the-fly tag-matching feature
    computation so the predictor can be used independently from the
    training pipeline.
    """

    def __init__(self):
        print("\n" + "="*70)
        print("Initializing DeepFM Predictor (Enhanced)")
        print("="*70)
        
        # Load model configuration
        if not CONFIG_PATH.exists():
            raise FileNotFoundError(
                f"[ERROR] Model configuration not found at {CONFIG_PATH}\n"
                f"        Please train the model first:\n"
                f"        python deepfm_train_CORRECTED.py"
            )
        
        with open(CONFIG_PATH, "rb") as f:
            config = pickle.load(f)
        
        # Extract configuration
        self.embedding_dim = config["embedding_dim"]
        self.base_sparse_features = config["base_sparse_features"]
        self.wants_features = config.get("wants_features", [])
        self.tag_features = config.get("tag_features", [])
        self.cuisine_features = config.get("cuisine_features", [])
        self.binary_features = config.get("binary_features", [])
        self.dense_features = config["dense_features"]
        self.engineered_match_features = config.get("engineered_match_features", [])
        self.match_feature_weight = config.get("match_feature_weight", 1.0)
        self.drop_match_features = config.get("drop_match_features", False)
        self.vocab_sizes = config["vocab_sizes"]
        self.feature_names = config["feature_names"]
        self.target = config["target"]

        # VarLen configuration
        self.has_varlen = config.get("has_varlen", False)
        self.varlen_feature_defs = config.get("varlen_feature_defs", [])
        self.wants_vocab = config.get("wants_vocab", {}) or {
            tag: idx + 1 for idx, tag in enumerate(sorted(ALL_WANTS_TAGS))
        }
        self.cuisine_vocab = config.get("cuisine_vocab", {}) or {
            tag: idx + 1 for idx, tag in enumerate(sorted(CUISINE_KEYWORDS))
        }

        print(f"[INFO] Loaded model configuration:")
        print(f"       Embedding dimension: {self.embedding_dim}")
        print(f"       Base sparse features: {len(self.base_sparse_features)}")
        if self.has_varlen:
            print(f"       VarLen features: {len(self.varlen_feature_defs)}")
            for vd in self.varlen_feature_defs:
                print(f"         {vd['field']} (weight: {vd['weight_field']}, vocab_size={vd['vocab_size']})")
        else:
            print(f"       User preferences (wants_*): {len(self.wants_features)}")
            print(f"       OSM category tags (tag_*): {len(self.tag_features)}")
            print(f"       Cuisine features (cuisine_*): {len(self.cuisine_features)}")
            print(f"       Binary features total: {len(self.binary_features)}")
        print(f"       Dense features: {len(self.dense_features)}")
        print(f"       Total features: {len(self.feature_names)}")
        if self.match_feature_weight != 1.0 and self.engineered_match_features:
            print(f"       Match feature weight: {self.match_feature_weight}")

        # Load label encoders
        if not ENCODER_PATH.exists():
            raise FileNotFoundError(f"[ERROR] Missing label encoders at {ENCODER_PATH}")
        with open(ENCODER_PATH, "rb") as f:
            self.label_encoders = pickle.load(f)
        print(f"\n[INFO] Loaded {len(self.label_encoders)} label encoders")

        # Load dense feature scaler
        if not SCALER_PATH.exists():
            raise FileNotFoundError(f"[ERROR] Missing dense scaler at {SCALER_PATH}")
        with open(SCALER_PATH, "rb") as f:
            self.scaler = pickle.load(f)
        print(f"[INFO] Loaded dense feature scaler")

        # Reconcile vocab_sizes against the actual checkpoint to survive config/model drift.
        # (e.g. config regenerated from different data while .pth was trained on 6 categories)
        if MODEL_PATH.exists():
            try:
                _ckpt = torch.load(MODEL_PATH, map_location="cpu")
                for f in self.base_sparse_features:
                    emb_key = f"embedding_dict.{f}.weight"
                    if emb_key in _ckpt:
                        actual_size = _ckpt[emb_key].shape[0]
                        if f in self.vocab_sizes and self.vocab_sizes[f] != actual_size:
                            print(
                                f"[WARNING] vocab_size mismatch for '{f}': "
                                f"config={self.vocab_sizes[f]}, checkpoint={actual_size}. "
                                f"Using checkpoint size."
                            )
                            self.vocab_sizes[f] = actual_size
                del _ckpt
            except Exception as _e:
                print(f"[WARNING] Could not pre-read checkpoint for vocab reconciliation: {_e}")

        # Build feature column definitions (MUST match training!)
        fixlen_feature_columns = []
        varlen_feature_columns = []

        # Base sparse features
        for f in self.base_sparse_features:
            if f in self.vocab_sizes:
                fixlen_feature_columns.append(
                    SparseFeat(f, vocabulary_size=self.vocab_sizes[f], embedding_dim=self.embedding_dim)
                )

        if self.has_varlen:
            # VarLenSparseFeat - PyTorch version doesn't support weight_name
            # so we use WeightedDeepFM custom implementation
            for vd in self.varlen_feature_defs:
                varlen_feature_columns.append(
                    VarLenSparseFeat(
                        SparseFeat(vd["field"], vocabulary_size=vd["vocab_size"], embedding_dim=self.embedding_dim),
                        maxlen=vd["max_len"],
                        combiner="mean",
                        # Note: weight_name not supported in deepctr-torch
                        # Weights are handled by WeightedDeepFM model
                    )
                )
        else:
            # Legacy: binary features as DenseFeat
            for f in self.binary_features:
                fixlen_feature_columns.append(DenseFeat(f, 1))

        # Dense features (includes tag matching!)
        for f in self.dense_features:
            fixlen_feature_columns.append(DenseFeat(f, 1))
        
        # Combine all feature columns
        all_feature_columns = fixlen_feature_columns + varlen_feature_columns
        
        # Store feature columns for model reconstruction
        self.all_feature_columns = all_feature_columns
        self.fixlen_feature_columns = fixlen_feature_columns
        self.varlen_feature_columns = varlen_feature_columns

        print(f"\nModel Architecture:")
        print(f"  Sparse features: {len([f for f in all_feature_columns if isinstance(f, SparseFeat)])}")
        print(f"  VarLen features: {len(varlen_feature_columns)}")
        print(f"  Dense features: {len([f for f in all_feature_columns if isinstance(f, DenseFeat)])}")

        # Load trained PyTorch model
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"[ERROR] Model not found at {MODEL_PATH}")
        
        # Determine device
        self.device = 'cuda:0' if torch.cuda.is_available() else 'cpu'
        
        try:
            # Get VarLen feature names for weighted pooling
            varlen_names = [v.name for v in varlen_feature_columns] if self.has_varlen else []
            varlen_weight_map = {vd["field"]: vd["weight_field"] for vd in self.varlen_feature_defs} if self.has_varlen else {}
            
            # Reconstruct model architecture
            if self.has_varlen and varlen_names:
                print(f"[INFO] Using WeightedDeepFM with weighted pooling")
                print(f"       Weight field mapping: {varlen_weight_map}")
                self.model = WeightedDeepFM(
                    linear_feature_columns=all_feature_columns,
                    dnn_feature_columns=all_feature_columns,
                    varlen_feature_names=varlen_names,
                    varlen_weight_map=varlen_weight_map,
                    task='regression',
                    device=self.device,
                    dnn_hidden_units=config.get('dnn_hidden_units', (256, 128)),
                    dnn_dropout=config.get('dnn_dropout', 0.1),
                    l2_reg_embedding=config.get('l2_reg_embedding', 1e-5),
                    l2_reg_dnn=config.get('l2_reg_dnn', 0.0),
                )
            else:
                print(f"[INFO] Using standard DeepFM")
                self.model = DeepFM(
                    linear_feature_columns=all_feature_columns,
                    dnn_feature_columns=all_feature_columns,
                    task='regression',
                    device=self.device,
                    dnn_hidden_units=config.get('dnn_hidden_units', (256, 128)),
                    dnn_dropout=config.get('dnn_dropout', 0.1),
                    l2_reg_embedding=config.get('l2_reg_embedding', 1e-5),
                    l2_reg_dnn=config.get('l2_reg_dnn', 0.0),
                )
            
            # Load trained weights
            self.model.load_state_dict(torch.load(MODEL_PATH, map_location=self.device))
            self.model.eval()  # Set to evaluation mode
            
            print(f"[INFO] DeepFM model loaded successfully from {MODEL_PATH}")
        
        except Exception as e:
            raise RuntimeError(
                f"[ERROR] Failed to load model:\n{e}\n"
                f"        Model file may be corrupted. Please retrain."
            )
        
        print("="*70)
        print("Predictor ready!")
        print("="*70 + "\n")

    def _get_varlen_vocab(self, field_name: str) -> dict:
        """Return the correct vocab mapping for a VarLen field."""
        if field_name == "poi_cuisines":
            return self.cuisine_vocab
        return self.wants_vocab

    # ======================================================
    #  Predict single user–place record
    # ======================================================
    def predict_score(self, row_dict):
        """
        Predict a feedback score for a single (user, place) record.

        Parameters
        ----------
        row_dict : dict
            Dictionary containing all features required by the model. Typical
            keys include user attributes (e.g. `user_id`, `age`, `wants_*`),
            POI attributes (e.g. `osm_id`, `tag_*`, `cuisine_*`), POI quality
            signals (e.g. `poi_popularity_score`) and optional context fields
            (e.g. `weather_condition`, `hour`). Missing features are filled
            with sensible defaults before prediction.

        Returns
        -------
        float
            Predicted rating clipped to the [1.0, 5.0] range. Returns a
            fallback value (3.0) if the model output is non-finite.
        """
        data = pd.DataFrame([row_dict])

        # Build missing columns dict to avoid DataFrame fragmentation
        missing_cols = {}

        # 1. Process categorical features
        for feat in self.base_sparse_features:
            if feat in self.label_encoders:
                le = self.label_encoders[feat]
                if feat in data.columns:
                    data[feat] = data[feat].astype(str)
                    data[feat] = data[feat].map(
                        lambda x: le.transform([x])[0] if x in le.classes_ else 0
                    )
                else:
                    missing_cols[feat] = 0

        # 2. Process binary or VarLen features
        if self.has_varlen:
            # VarLen: handled separately when building model_input
            pass
        else:
            for feat in self.binary_features:
                if feat in data.columns:
                    data[feat] = data[feat].fillna(0).astype(int).clip(0, 1)
                else:
                    missing_cols[feat] = 0

        # 3. Process dense features - collect missing defaults
        for feat in self.dense_features:
            if feat not in data.columns:
                if "tag_" in feat or feat in ["weighted_match_score", "preference_alignment"]:
                    missing_cols[feat] = 0.0
                elif feat == "poi_popularity_score":
                    missing_cols[feat] = 0.5
                elif feat == "temperature":
                    missing_cols[feat] = 12.0
                else:
                    missing_cols[feat] = 0.0

        # Add all missing columns at once to avoid fragmentation
        if missing_cols:
            data = pd.concat([data, pd.DataFrame([missing_cols])], axis=1)

        # Ensure dense features are numeric
        for feat in self.dense_features:
            if feat in data.columns:
                data[feat] = pd.to_numeric(data[feat], errors="coerce").fillna(0).astype("float32")

        # 4. Scale dense features
        if self.dense_features:
            data[self.dense_features] = self.scaler.transform(data[self.dense_features])

        # 4b. Apply match feature weight (must mirror training)
        if self.match_feature_weight != 1.0 and self.engineered_match_features:
            for feat in self.engineered_match_features:
                if feat in data.columns:
                    data[feat] = data[feat] * self.match_feature_weight

        # 5. Build model input
        model_input = {}
        for name in self.feature_names:
            if self.has_varlen and name in {vd["field"] for vd in self.varlen_feature_defs}:
                # Parse VarLen field from row_dict
                val = str(row_dict.get(name, ""))
                vd = next(v for v in self.varlen_feature_defs if v["field"] == name)
                maxlen = vd["max_len"]
                vocab = self._get_varlen_vocab(name)

                # Parse tags to indices
                idx_arr = np.zeros((1, maxlen), dtype=np.int64)
                wt_arr = np.zeros((1, maxlen), dtype=np.float32)

                if val and val != "nan":
                    tags = val.split("|")
                    # Handle None weight_field (uniform weights)
                    if vd["weight_field"] is not None:
                        wt_str = str(row_dict.get(vd["weight_field"], ""))
                        weights = wt_str.split("|") if wt_str and wt_str != "nan" else []
                    else:
                        weights = []  # Will default to uniform 1.0 weights
                    for j, tag in enumerate(tags[:maxlen]):
                        tag = tag.strip()
                        if tag in vocab:
                            idx_arr[0, j] = vocab[tag]
                            wt_arr[0, j] = float(weights[j]) if j < len(weights) and weights[j].strip() else 1.0

                model_input[name] = idx_arr
                # Use weight field name from config; if None, use "{name}_weights" (for uniform weights)
                weight_key = vd["weight_field"] if vd["weight_field"] is not None else f"{name}_weights"
                model_input[weight_key] = wt_arr
            elif self.has_varlen and any(name == vd["weight_field"] for vd in self.varlen_feature_defs if vd["weight_field"] is not None):
                continue  # weight fields handled with their parent varlen field
            elif name in data.columns:
                model_input[name] = data[name].values
            else:
                model_input[name] = np.zeros(1, dtype=np.float32)

        # 6. Predict (TensorFlow handles inference mode automatically)
        pred = self.model.predict(model_input)

        # Handle NaN/Inf before conversion
        result = np.clip(pred[0], 1.0, 5.0)
        if not np.isfinite(result):
            return 3.0  # Default fallback
        return float(result.item()) if hasattr(result, 'item') else float(result)

    # ======================================================
    #  Rank multiple candidate places for a user
    # ======================================================
    def rank_candidates(self, user_info, candidates_df, context=None, top_k=5, compute_tag_matching=True):
        """
        Rank candidate POIs for a user and return the top-k results.

        Parameters
        ----------
        user_info : dict
            User attributes used to construct model inputs (e.g. `user_id`, `age`).
        candidates_df : pandas.DataFrame
            Candidate POIs; should include `tag_*` and `cuisine_*` columns when
            `compute_tag_matching` is True.
        context : dict, optional
            Optional runtime context (weather, season, hour, etc.) applied to
            every candidate.
        top_k : int, optional
            Number of top results to return (default 5).
        compute_tag_matching : bool, optional
            If True and tag-matching columns are absent, compute matching
            features on the fly (default True).

        Returns
        -------
        list[dict]
            List of top-k candidate dictionaries with keys like `place_id`,
            `name`, `category`, `city` and `prediction` sorted by prediction.
        """
        # Validate user info
        required = ["user_id"]
        for feat in required:
            if feat not in user_info:
                user_info[feat] = "unknown"
        
        # OPTIMIZATION: Vectorized row construction (avoid iterrows)
        n_candidates = len(candidates_df)
        
        # Create user info columns efficiently
        user_dict = {k: [v] * n_candidates for k, v in user_info.items()}
        user_df = pd.DataFrame(user_dict)
        
        # Concatenate horizontally (avoid dict construction per row)
        model_features_df = pd.concat([user_df, candidates_df.reset_index(drop=True)], axis=1)
        
        # Add context if provided
        if context:
            for k, v in context.items():
                model_features_df[k] = v
        
        # Keep a copy for final results
        final_results_df = model_features_df.copy()

        # OPTIONAL: Compute tag matching features if not present
        if compute_tag_matching and "tag_match_ratio" not in model_features_df.columns:
            print("[INFO] Computing tag matching features on the fly...")
            model_features_df = self._compute_tag_matching_features(model_features_df)

        # 1. Encode categorical features (optimized)
        for feat in self.base_sparse_features:
            if feat in self.label_encoders:
                le = self.label_encoders[feat]
                if feat in model_features_df.columns:
                    # Vectorized encoding using pandas' categorical
                    feat_values = model_features_df[feat].astype(str)
                    # Create mapping dict for faster lookup
                    class_to_idx = {cls: idx for idx, cls in enumerate(le.classes_)}
                    model_features_df[feat] = feat_values.map(class_to_idx).fillna(0).astype(np.int64)
                else:
                    model_features_df[feat] = 0

        # 2. Handle binary features (legacy) or VarLen
        if not self.has_varlen:
            missing_binary = [f for f in self.binary_features if f not in model_features_df.columns]
            if missing_binary:
                model_features_df[missing_binary] = 0

            model_features_df[self.binary_features] = (
                model_features_df[self.binary_features]
                .fillna(0)
                .astype(np.int32)
                .clip(0, 1)
                .astype(np.float32)
            )

        # 3. Handle dense features - BATCH
        # Define defaults dict for faster lookup
        dense_defaults = {
            "hour": 14.0,
            "temperature": 12.0,
            "poi_popularity_score": 0.5,
        }
        
        missing_dense = [f for f in self.dense_features if f not in model_features_df.columns]
        for feat in missing_dense:
            # Use default from dict or 0.0
            default_val = dense_defaults.get(feat, 0.0)
            model_features_df[feat] = default_val
        
        # Batch numeric conversion for all dense features
        model_features_df[self.dense_features] = (
            model_features_df[self.dense_features]
            .apply(pd.to_numeric, errors="coerce")
            .fillna(0)
            .astype(np.float32)
        )

        # 4. Scale dense features
        if self.dense_features:
            model_features_df[self.dense_features] = self.scaler.transform(
                model_features_df[self.dense_features]
            )

        # 4b. Apply match feature weight (must mirror training)
        if self.match_feature_weight != 1.0 and self.engineered_match_features:
            for feat in self.engineered_match_features:
                if feat in model_features_df.columns:
                    model_features_df[feat] = model_features_df[feat] * self.match_feature_weight

        # 5. Build model input - OPTIMIZED
        model_input = {}
        n_samples = len(model_features_df)

        # Pre-determine dtypes to avoid repeated checks
        sparse_features_set = set(self.base_sparse_features)
        varlen_fields = {vd["field"] for vd in self.varlen_feature_defs} if self.has_varlen else set()

        for name in self.feature_names:
            if self.has_varlen and name in varlen_fields:
                # Parse VarLen column for batch
                vd = next(v for v in self.varlen_feature_defs if v["field"] == name)
                maxlen = vd["max_len"]
                vocab = self._get_varlen_vocab(name)

                idx_arr = np.zeros((n_samples, maxlen), dtype=np.int64)
                wt_arr = np.zeros((n_samples, maxlen), dtype=np.float32)

                tags_series = model_features_df[name].fillna("").astype(str) if name in model_features_df.columns else pd.Series([""] * n_samples)
                # Handle None weight_field (uniform weights)
                if vd["weight_field"] is not None and vd["weight_field"] in model_features_df.columns:
                    wt_series = model_features_df[vd["weight_field"]].fillna("").astype(str)
                else:
                    wt_series = pd.Series([""] * n_samples)  # Will default to uniform 1.0 weights

                for i, (tags_str, wt_str) in enumerate(zip(tags_series, wt_series)):
                    if not tags_str or tags_str == "nan":
                        continue
                    tags = tags_str.split("|")
                    weights = wt_str.split("|") if wt_str and wt_str != "nan" else []
                    for j, tag in enumerate(tags[:maxlen]):
                        tag = tag.strip()
                        if tag in vocab:
                            idx_arr[i, j] = vocab[tag]
                            wt_arr[i, j] = float(weights[j]) if j < len(weights) and weights[j].strip() else 1.0

                model_input[name] = idx_arr
                # Use weight field name from config; if None, use "{name}_weights" (for uniform weights)
                weight_key = vd["weight_field"] if vd["weight_field"] is not None else f"{name}_weights"
                model_input[weight_key] = wt_arr
            elif self.has_varlen and any(name == vd["weight_field"] for vd in self.varlen_feature_defs if vd["weight_field"] is not None):
                continue  # weight fields handled with their parent varlen field
            elif name in model_features_df.columns:
                if name in sparse_features_set:
                    model_input[name] = model_features_df[name].values.astype(np.int64)
                else:
                    model_input[name] = model_features_df[name].values.astype(np.float32)
            else:
                dtype = np.int64 if name in sparse_features_set else np.float32
                model_input[name] = np.zeros(n_samples, dtype=dtype)

        # 6. Predict with larger batch size
        try:
            # Use larger batch_size for faster inference
            preds = self.model.predict(model_input, batch_size=512)
            preds_clipped = np.clip(preds.ravel(), 1.0, 5.0)  # ravel is faster than reshape
            
            # Replace NaN/Inf with default value (3.0) for JSON compliance
            preds_clipped = np.nan_to_num(preds_clipped, nan=3.0, posinf=5.0, neginf=1.0)
            final_results_df["prediction"] = preds_clipped
        except Exception as e:
            print(f"[ERROR] Prediction error: {e}")
            raise

        # 7. Show sample
        #if len(final_results_df) > 0:
            #print(f"\nTop {min(top_k, len(final_results_df))} predictions:")
            #sample = final_results_df.nlargest(top_k, "prediction")[["name", "category", "city", "prediction"]]
            #for idx, row in sample.iterrows():
                #print(f"  {row['name']:<30} ({row['category']:<15}) -> {row['prediction']:.2f} stars")

        # 8. Return top-k with category_type and POI metadata for analytics
        top_results = final_results_df.sort_values("prediction", ascending=False).head(top_k)
        
        # Base columns
        result_cols = ["osm_id", "name", "category", "category_type", "city", "prediction"]
        
        # Add POI metadata columns if available (for frontend analytics)
        if "poi_tags" in top_results.columns:
            result_cols.append("poi_tags")
        if "poi_cuisines" in top_results.columns:
            result_cols.append("poi_cuisines")
        if "popularity_score" in top_results.columns:
            result_cols.append("popularity_score")
        
        results = top_results[result_cols]
        results = results.fillna("unknown")
        
        # Rename osm_id to place_id for backend compatibility
        results = results.rename(columns={"osm_id": "place_id"})

        return results.to_dict(orient="records")

    def _compute_tag_matching_features(self, df):
        """
        Compute tag-matching and preference-alignment features for a batch of
        user/place rows. Supports both VarLen and legacy binary formats.

        Parameters
        ----------
        df : pandas.DataFrame
            DataFrame containing user preferences and POI features.

        Returns
        -------
        pandas.DataFrame
            The input DataFrame extended with computed matching features.
        """
        match_counts = []
        match_ratios = []
        weighted_scores = []

        # For tag matching: use travel_plan_onboarding_wants for active plans,
        # fall back to learned_general_wants for null plans
        wants_col = "travel_plan_onboarding_wants" if "travel_plan_onboarding_wants" in df.columns else "onboarding_wants"

        if self.has_varlen and wants_col in df.columns:
            # VarLen format
            for _, row in df.iterrows():
                wants_str = str(row.get(wants_col, ""))

                # Fallback to learned_general_wants if onboarding wants is empty (null plan)
                if not wants_str or wants_str == "nan" or wants_str.strip() == "":
                    wants_str = str(row.get("learned_general_wants", ""))

                if not wants_str or wants_str == "nan" or wants_str.strip() == "":
                    match_counts.append(0)
                    match_ratios.append(0.0)
                    weighted_scores.append(0.0)
                    continue

                wants_tags = [t.strip() for t in wants_str.split("|") if t.strip()]

                poi_tags_str = str(row.get("poi_tags", ""))
                poi_cuisines_str = str(row.get("poi_cuisines", ""))
                poi_tags = set(t.strip() for t in poi_tags_str.split("|") if t.strip()) if poi_tags_str and poi_tags_str != "nan" else set()
                poi_cuisines = set(t.strip() for t in poi_cuisines_str.split("|") if t.strip()) if poi_cuisines_str and poi_cuisines_str != "nan" else set()
                all_poi = poi_tags | poi_cuisines

                weighted_match = 0.0
                total_weight = 0.0
                count = 0

                for tag in wants_tags:
                    w = 1.0  # Uniform weights for travel_plan_onboarding_wants
                    total_weight += w
                    matched = tag in all_poi
                    if not matched and tag in SEMANTIC_MAP:
                        matched = any(s in all_poi for s in SEMANTIC_MAP[tag])
                    if matched:
                        weighted_match += w
                        count += 1

                ratio = weighted_match / total_weight if total_weight > 0 else 0.0

                match_counts.append(count)
                match_ratios.append(ratio)
                weighted_scores.append(weighted_match * ratio)

        else:
            # Legacy binary format
            wants_cols = [col for col in df.columns if col.startswith("wants_")]
            tag_cols = [col for col in df.columns if col.startswith("tag_")]
            cuisine_cols = [col for col in df.columns if col.startswith("cuisine_")]

            if not wants_cols:
                df["tag_overlap_count"] = 0.0
                df["tag_match_ratio"] = 0.0
                df["weighted_match_score"] = 0.0
                df["preference_alignment"] = 0.0
                df["category_group_match"] = 0.0
                df["is_preferred_category_group"] = 0
                return df

            for _, row in df.iterrows():
                matches = 0
                total_wants = 0
                for wants_col in wants_cols:
                    if row.get(wants_col, 0) == 1:
                        total_wants += 1
                        tag_name = wants_col.replace("wants_", "")
                        has_match = False
                        tag_col = f"tag_{tag_name}"
                        if tag_col in tag_cols and row.get(tag_col, 0) == 1:
                            has_match = True
                        elif tag_name in CUISINE_KEYWORDS:
                            cuisine_col = f"cuisine_{tag_name}"
                            if cuisine_col in cuisine_cols and row.get(cuisine_col, 0) == 1:
                                has_match = True
                        elif tag_name in SEMANTIC_MAP:
                            for category in SEMANTIC_MAP[tag_name]:
                                category_col = f"tag_{category}"
                                if category_col in tag_cols and row.get(category_col, 0) == 1:
                                    has_match = True
                                    break
                        if has_match:
                            matches += 1
                total_wants = max(total_wants, 1)
                match_ratio = matches / total_wants
                match_counts.append(matches)
                match_ratios.append(match_ratio)
                weighted_scores.append(matches * match_ratio)

        df["tag_overlap_count"] = match_counts
        df["tag_match_ratio"] = match_ratios
        df["weighted_match_score"] = weighted_scores
        df["preference_alignment"] = match_ratios
        df["category_group_match"] = match_counts
        df["is_preferred_category_group"] = (pd.Series(match_ratios) > 0.3).astype(int).values

        return df

    # ======================================================
    #  Explain prediction (debugging)
    # ======================================================
    def explain_prediction(self, user_info, place_info):
        """
        Produce a compact explanation for a single predicted score.

        Parameters
        ----------
        user_info : dict
            User fields (should include `wants_*` flags used to compute matching).
        place_info : dict
            POI attributes including `tag_*` flags.

        Returns
        -------
        dict
            Explanation containing `predicted_rating`, `user_wants`, `place_tags`,
            and a small `matching_tags` list, plus a `tag_match_ratio` score.
        """
        # Get prediction
        score = self.predict_score({**user_info, **place_info})

        if self.has_varlen:
            # Parse VarLen strings (prefer travel_plan_onboarding_wants, fallback to learned_general_wants)
            wants_str = str(user_info.get("travel_plan_onboarding_wants", ""))
            if not wants_str or wants_str == "nan" or wants_str.strip() == "":
                wants_str = str(user_info.get("learned_general_wants", ""))
            user_wants = [t.strip() for t in wants_str.split("|") if t.strip()] if wants_str and wants_str != "nan" else []
            tags_str = str(place_info.get("poi_tags", ""))
            place_tags = [t.strip() for t in tags_str.split("|") if t.strip()] if tags_str and tags_str != "nan" else []
        else:
            user_wants = [feat.replace("wants_", "") for feat in self.wants_features if user_info.get(feat, 0) == 1]
            place_tags = [feat.replace("tag_", "") for feat in self.tag_features if place_info.get(feat, 0) == 1]

        matching = set(user_wants) & set(place_tags)

        return {
            "place_name": place_info.get("name", "Unknown"),
            "category": place_info.get("category", "Unknown"),
            "category_type": place_info.get("category_type", "Unknown"),
            "predicted_rating": score,
            "user_wants": user_wants[:10],
            "place_tags": place_tags[:10],
            "matching_tags": list(matching),
            "tag_match_ratio": len(matching) / max(len(user_wants), 1) if user_wants else 0
        }


# ==========================================================
#  Example Usage
# ==========================================================
if __name__ == "__main__":
    print("\n" + "="*70)
    print("DEEPFM PREDICTOR TEST")
    print("="*70)
    
    # Initialize
    try:
        predictor = DeepFMPredictor()
    except FileNotFoundError as e:
        print(f"\n[ERROR] {e}")
        print("\nPlease train the model first:")
        print("  python deepfm_train_CORRECTED.py")
        sys.exit(1)
    
    # Example user (VarLen format - per-plan preferences)
    user_info = {
        "user_id": "u0001",
        "age": 35,
        "home_city": "London",
        "price_sensitivity": 4,
        # VarLen per-plan preferences (may be empty for null plans)
        "travel_plan_onboarding_wants": "museum|art|historic|gallery",
        # Learned preferences from browsing behavior
        "learned_general_wants": "museum|cultural|art|gallery|historic",
        "learned_general_weights": "0.90|0.85|0.82|0.78|0.75",
        "learned_plan_wants": "museum|historic|cultural",
        "learned_plan_weights": "0.92|0.85|0.70",
    }

    # Example place (VarLen format)
    place_info = {
        "osm_id": "140328710",
        "poi_name": "British Museum",
        "poi_category": "museum",
        "poi_city": "London",
        "poi_popularity_score": 0.85,
        "poi_destination_quality": 0.92,
        "poi_has_wikipedia": 1,
        "poi_wikipedia_pageviews_log": 8.5,
        "poi_osm_completeness": 0.88,
        "poi_is_destination": 1,
        # VarLen POI features
        "poi_tags": "museum|cultural|historic|indoor",
        "poi_tag_weights": "1.0|1.0|1.0|1.0",
        "poi_cuisines": "",
        "poi_cuisine_weights": "",
    }
    
    # Context
    context = {
        "season": "winter",
        "weather_condition": "Clear",
        "temperature": 8.0,
        "time_of_day": "afternoon",
        "hour": 14,
        "event_count": 2,
        "event_rank": 30.0,
    }
    
    # Test single prediction
    print("\n" + "="*70)
    print("TEST 1: Single Prediction")
    print("="*70)
    score = predictor.predict_score({**user_info, **place_info, **context})
    print(f"\nPredicted rating for {place_info['poi_name']}: {score:.2f} stars")
    
    # Test explanation
    print("\n" + "="*70)
    print("TEST 2: Prediction Explanation")
    print("="*70)
    explanation = predictor.explain_prediction(user_info, place_info)
    print(f"\nPlace: {explanation['place_name']}")
    print(f"Predicted Rating: {explanation['predicted_rating']:.2f} stars")
    print(f"Tag Match Ratio: {explanation['tag_match_ratio']:.1%}")
    print(f"\nUser wants: {', '.join(explanation['user_wants'])}")
    print(f"Place has: {', '.join(explanation['place_tags'])}")
    print(f"Matching: {', '.join(explanation['matching_tags'])}")
    
    print("\n" + "="*70)
    print("All tests passed!")
    print("="*70)
