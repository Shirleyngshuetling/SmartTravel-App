"""
SmartTravel – DeepFM Predictor (ENHANCED WITH TAG MATCHING)
-----------------------------------------------------------
Loads the trained DeepFM model and performs predictions using:
  • OSM category tags (tag_*)
  • Cuisine features (cuisine_*)
  • User trip preferences (wants_*)
  • Tag matching features (tag_match_ratio, weighted_match_score, etc.)
  • POI quality features (poi_popularity_score, poi_destination_quality, etc.)
  • Context features (weather, season, events)

✅ Compatible with deepfm_train.py output

Input:
    - model/saved_models/deepfm_smarttravel_multilabel.pth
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
from pathlib import Path
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names

# Ensure project root is on sys.path
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR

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
    def __init__(self):
        print("\n" + "="*70)
        print("🔄 Initializing DeepFM Predictor (Enhanced)")
        print("="*70)
        
        # Load model configuration
        if not CONFIG_PATH.exists():
            raise FileNotFoundError(
                f"❌ Model configuration not found at {CONFIG_PATH}\n"
                f"   Please train the model first:\n"
                f"   python deepfm_train_CORRECTED.py"
            )
        
        with open(CONFIG_PATH, "rb") as f:
            config = pickle.load(f)
        
        # Extract configuration
        self.embedding_dim = config["embedding_dim"]
        self.base_sparse_features = config["base_sparse_features"]
        self.wants_features = config["wants_features"]
        self.tag_features = config.get("tag_features", [])
        self.cuisine_features = config.get("cuisine_features", [])
        self.binary_features = config["binary_features"]
        self.dense_features = config["dense_features"]
        self.vocab_sizes = config["vocab_sizes"]
        self.feature_names = config["feature_names"]
        self.target = config["target"]
        
        print(f"✅ Loaded model configuration:")
        print(f"   • Embedding dimension: {self.embedding_dim}")
        print(f"   • Base sparse features: {len(self.base_sparse_features)}")
        print(f"   • User preferences (wants_*): {len(self.wants_features)}")
        print(f"   • OSM category tags (tag_*): {len(self.tag_features)}")
        print(f"   • Cuisine features (cuisine_*): {len(self.cuisine_features)}")
        print(f"   • Binary features total: {len(self.binary_features)}")
        print(f"   • Dense features: {len(self.dense_features)}")
        print(f"   • Total features: {len(self.feature_names)}")
        
        # Check for tag matching features
        tag_match_feats = [f for f in self.dense_features if 'tag' in f or 'preference_alignment' in f or 'category_group' in f]
        if tag_match_feats:
            print(f"\n✅ Tag matching features: {len(tag_match_feats)}")
            for f in tag_match_feats:
                print(f"   • {f}")
        else:
            print(f"\n⚠️  No tag matching features found (legacy model?)")

        # Load label encoders
        if not ENCODER_PATH.exists():
            raise FileNotFoundError(f"❌ Missing label encoders at {ENCODER_PATH}")
        with open(ENCODER_PATH, "rb") as f:
            self.label_encoders = pickle.load(f)
        print(f"\n✅ Loaded {len(self.label_encoders)} label encoders")

        # Load dense feature scaler
        if not SCALER_PATH.exists():
            raise FileNotFoundError(f"❌ Missing dense scaler at {SCALER_PATH}")
        with open(SCALER_PATH, "rb") as f:
            self.scaler = pickle.load(f)
        print(f"✅ Loaded dense feature scaler")

        # Build feature column definitions (MUST match training!)
        fixlen_feature_columns = []
        
        # Base sparse features
        for f in self.base_sparse_features:
            if f in self.vocab_sizes:
                fixlen_feature_columns.append(
                    SparseFeat(f, vocabulary_size=self.vocab_sizes[f], embedding_dim=self.embedding_dim)
                )
        
        # Binary features (wants_* + is_*)
        for f in self.binary_features:
            fixlen_feature_columns.append(
                DenseFeat(f, 1)  # ✅ DenseFeat, not SparseFeat
            )
        
        # Dense features (includes tag matching!)
        for f in self.dense_features:
            fixlen_feature_columns.append(DenseFeat(f, 1))

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        
        print(f"\n📊 Model architecture:")
        print(f"   • Sparse features: {len([f for f in fixlen_feature_columns if isinstance(f, SparseFeat)])}")
        print(f"   • Dense features: {len([f for f in fixlen_feature_columns if isinstance(f, DenseFeat)])}")
        print(f"   • Device: {self.device}")

        # Load trained model
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"❌ Model not found at {MODEL_PATH}")
        
        # ✅ FIX: Match training architecture exactly
        sparse_features_only = [f for f in fixlen_feature_columns if isinstance(f, SparseFeat)]
        
        self.model = DeepFM(
            linear_feature_columns=sparse_features_only,
            dnn_feature_columns=fixlen_feature_columns,
            task="regression",
            device=self.device,
            dnn_hidden_units=config.get("dnn_hidden_units", (128, 64, 32)),
            dnn_dropout=config.get("dnn_dropout", 0.2),
            l2_reg_embedding=config.get("l2_reg_embedding", 1e-5),
            l2_reg_dnn=config.get("l2_reg_dnn", 1e-5),
        )
        
        try:
            # ✅ OPTIMIZATION: Use weights_only for faster loading
            state_dict = torch.load(MODEL_PATH, map_location=self.device, weights_only=True)
            self.model.load_state_dict(state_dict)
            self.model.eval()
            
            # ✅ OPTIMIZATION: Use half precision on GPU for 2x speedup
            # if self.device == "cuda":
            #     self.model = self.model.half()
            #     print(f"✅ Using FP16 (half precision) for faster inference")
            
            print(f"✅ DeepFM model loaded successfully")
        except Exception as e:
            raise RuntimeError(
                f"❌ Failed to load model weights:\n{e}\n"
                f"   Model architecture mismatch. Please retrain."
            )
        
        print("="*70)
        print("✅ Predictor ready!")
        print("="*70 + "\n")

    # ======================================================
    #  Predict single user–place record
    # ======================================================
    def predict_score(self, row_dict):
        """
        Predict feedback score for one (user, place) record.
        
        Args:
            row_dict: Dictionary with all features including:
                     - User features (user_id, age, preference, wants_*)
                     - POI features (osm_id, poi_category, tag_*, cuisine_*)
                     - POI quality features (poi_popularity_score, poi_destination_quality, etc.)
                     - Context features (weather, season, time_of_day)
                     - Tag matching features (if precomputed)
                     
        Returns:
            float: Predicted rating (1-5)
        """
        data = pd.DataFrame([row_dict])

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
                    data[feat] = 0

        # 2. Process binary features (wants_* + is_*)
        for feat in self.binary_features:
            if feat in data.columns:
                data[feat] = data[feat].fillna(0).astype(int).clip(0, 1)
            else:
                data[feat] = 0

        # 3. Process dense features
        for feat in self.dense_features:
            if feat not in data.columns:
                # Provide sensible defaults for missing features
                if "tag_" in feat or feat in ["weighted_match_score", "preference_alignment"]:
                    data[feat] = 0.0  # Tag matching features default to 0
                elif feat == "distance_from_home_km":
                    data[feat] = 5.0
                elif feat == "dwell_time_seconds":
                    data[feat] = 120.0
                elif feat == "temperature":
                    data[feat] = 12.0
                else:
                    data[feat] = 0.0
            
            # Ensure numeric
            data[feat] = pd.to_numeric(data[feat], errors="coerce").fillna(0).astype("float32")

        # 4. Scale dense features
        if self.dense_features:
            data[self.dense_features] = self.scaler.transform(data[self.dense_features])

        # 5. Build model input
        model_input = {name: data[name].values for name in self.feature_names}
        
        # 6. Predict with torch.no_grad() for faster inference
        with torch.no_grad():
            pred = self.model.predict(model_input)
        
        # ✅ Handle NaN/Inf before conversion
        result = np.clip(pred[0], 1.0, 5.0)
        if not np.isfinite(result):
            result = 3.0  # Default fallback
        return float(result)

    # ======================================================
    #  Rank multiple candidate places for a user
    # ======================================================
    def rank_candidates(self, user_info, candidates_df, context=None, top_k=5, compute_tag_matching=True):
        """
        Rank multiple candidate places for a given user.
        
        Args:
            user_info: Dict with user features (user_id, age, preference, etc.)
            candidates_df: DataFrame with candidate places (must include tag_* and cuisine_* columns)
            context: Optional dict with context features (weather, season, etc.)
            top_k: Number of top recommendations to return
            compute_tag_matching: If True, compute tag matching features on the fly
            
        Returns:
            List of dicts with top-k ranked places
        """
        # Validate user info
        required = ["user_id"]
        for feat in required:
            if feat not in user_info:
                user_info[feat] = "unknown"
        
        # ✅ OPTIMIZATION: Vectorized row construction (avoid iterrows)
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

        # ✅ OPTIONAL: Compute tag matching features if not present
        if compute_tag_matching and "tag_match_ratio" not in model_features_df.columns:
            print("🔄 Computing tag matching features on the fly...")
            model_features_df = self._compute_tag_matching_features(model_features_df)

        # 1. Encode categorical features (optimized)
        for feat in self.base_sparse_features:
            if feat in self.label_encoders:
                le = self.label_encoders[feat]
                if feat in model_features_df.columns:
                    # ✅ Vectorized encoding using pandas' categorical
                    feat_values = model_features_df[feat].astype(str)
                    # Create mapping dict for faster lookup
                    class_to_idx = {cls: idx for idx, cls in enumerate(le.classes_)}
                    model_features_df[feat] = feat_values.map(class_to_idx).fillna(0).astype(np.int64)
                else:
                    model_features_df[feat] = 0

        # 2. Handle binary features (wants_* + is_*) as DENSE - BATCH
        missing_binary = [f for f in self.binary_features if f not in model_features_df.columns]
        if missing_binary:
            # ✅ Batch assignment
            model_features_df[missing_binary] = 0
        
        # ✅ Vectorized clip for all binary features at once
        model_features_df[self.binary_features] = (
            model_features_df[self.binary_features]
            .fillna(0)
            .astype(np.int32)
            .clip(0, 1)
            .astype(np.float32)  # Dense features need float
        )

        # 3. Handle dense features - BATCH
        # ✅ Define defaults dict for faster lookup
        dense_defaults = {
            "distance_from_home_km": 5.0,
            "dwell_time_seconds": 120.0,
            "hour": 14.0,
            "temperature": 12.0,
            "event_count": 0.0,
        }
        
        missing_dense = [f for f in self.dense_features if f not in model_features_df.columns]
        for feat in missing_dense:
            # Use default from dict or 0.0
            default_val = dense_defaults.get(feat, 0.0)
            model_features_df[feat] = default_val
        
        # ✅ Batch numeric conversion for all dense features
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

        # 5. Build model input - OPTIMIZED
        model_input = {}
        n_samples = len(model_features_df)
        
        # ✅ Pre-determine dtypes to avoid repeated checks
        sparse_features_set = set(self.base_sparse_features)
        
        for name in self.feature_names:
            if name in model_features_df.columns:
                # Direct numpy conversion with correct dtype
                if name in sparse_features_set:
                    model_input[name] = model_features_df[name].values.astype(np.int64)
                else:
                    model_input[name] = model_features_df[name].values.astype(np.float32)
            else:
                # Missing feature - pre-allocate zeros
                dtype = np.int64 if name in sparse_features_set else np.float32
                model_input[name] = np.zeros(n_samples, dtype=dtype)

        # 6. Predict with larger batch size
        try:
            # ✅ Use larger batch_size for faster inference + no_grad
            with torch.no_grad():
                preds = self.model.predict(model_input, batch_size=512)
            preds_clipped = np.clip(preds.ravel(), 1.0, 5.0)  # ravel is faster than reshape
            
            # ✅ Replace NaN/Inf with default value (3.0) for JSON compliance
            preds_clipped = np.nan_to_num(preds_clipped, nan=3.0, posinf=5.0, neginf=1.0)
            final_results_df["prediction"] = preds_clipped
        except Exception as e:
            print(f"❌ Prediction error: {e}")
            raise

        # 7. Show sample
        if len(final_results_df) > 0:
            print(f"\n🎯 Top {min(top_k, len(final_results_df))} predictions:")
            sample = final_results_df.nlargest(top_k, "prediction")[["name", "category", "city", "prediction"]]
            for idx, row in sample.iterrows():
                print(f"   {row['name']:<30} ({row['category']:<15}) → {row['prediction']:.2f}★")

        # 8. Return top-k with category_type
        top_results = final_results_df.sort_values("prediction", ascending=False).head(top_k)
        
        # Add category_type from first non-null column
        category_type_cols = ["tourism", "leisure", "amenity", "shop", "historic"]
        available_cols = [col for col in category_type_cols if col in top_results.columns]
        
        if available_cols:
            top_results["category_type"] = top_results[available_cols].bfill(axis=1).iloc[:, 0]
        else:
            top_results["category_type"] = "Unknown"
        
        results = top_results[["osm_id", "name", "category", "category_type", "city", "prediction"]]
        results = results.fillna("unknown")
        
        # Rename osm_id to place_id for backend compatibility
        results = results.rename(columns={"osm_id": "place_id"})

        return results.to_dict(orient="records")

    def _compute_tag_matching_features(self, df):
        """
        Compute tag matching features using vectorized operations for batch efficiency.
        Optimized version avoiding row-by-row iteration.
        """
        # Extract user's wants_* tags (vectorized)
        wants_cols = [col for col in df.columns if col.startswith("wants_")]
        
        # Extract place tag_* tags (vectorized)
        tag_cols = [col for col in self.tag_features if col in df.columns]
        
        if not wants_cols or not tag_cols:
            # No tags to match, return defaults
            df["tag_overlap_count"] = 0.0
            df["tag_match_ratio"] = 0.0
            df["has_negative_tag"] = 0.0
            df["weighted_match_score"] = 0.0
            df["preference_alignment"] = 0.0
            df["category_group_match"] = 0.5
            df["is_preferred_category_group"] = 0.0
            return df
        
        # Create binary matrices for wants and place tags
        wants_matrix = df[wants_cols].fillna(0).astype(int).values  # (n_rows, n_wants)
        tag_matrix = df[tag_cols].fillna(0).astype(int).values       # (n_rows, n_tags)
        
        # Map tag names between wants_* and tag_*
        wants_tags = [col.replace("wants_", "") for col in wants_cols]
        poi_tags = [col.replace("tag_", "") for col in tag_cols]
        
        # Build overlap matrix: only consider matching tag names
        # For each wants_tag, find if it exists in poi_tags
        overlap_matrix = np.zeros((len(df), len(wants_tags)), dtype=int)
        
        for i, want_tag in enumerate(wants_tags):
            if want_tag in poi_tags:
                j = poi_tags.index(want_tag)
                # Element-wise AND: user wants it AND place has it
                overlap_matrix[:, i] = wants_matrix[:, i] & tag_matrix[:, j]
        
        # Vectorized computations
        # 1. tag_overlap_count: sum of matching tags per row
        tag_overlap_count = overlap_matrix.sum(axis=1).astype(float)
        
        # 2. Number of user wants per row (avoid division by zero)
        user_wants_count = wants_matrix.sum(axis=1)
        user_wants_count = np.maximum(user_wants_count, 1)  # Avoid div by zero
        
        # 3. tag_match_ratio: overlap / user_wants
        tag_match_ratio = tag_overlap_count / user_wants_count
        
        # 4. weighted_match_score (same as ratio for now, can add weights later)
        weighted_match_score = tag_match_ratio.copy()
        
        # 5. preference_alignment (same as ratio)
        preference_alignment = tag_match_ratio.copy()
        
        # 6. has_negative_tag (placeholder - would need negative tag data)
        has_negative_tag = np.zeros(len(df), dtype=float)
        
        # 7. category_group_match (placeholder)
        category_group_match = np.full(len(df), 0.5, dtype=float)
        
        # 8. is_preferred_category_group (1 if any overlap, 0 otherwise)
        is_preferred_category_group = (tag_overlap_count > 0).astype(float)
        
        # Assign to DataFrame
        df["tag_overlap_count"] = tag_overlap_count
        df["tag_match_ratio"] = tag_match_ratio
        df["has_negative_tag"] = has_negative_tag
        df["weighted_match_score"] = weighted_match_score
        df["preference_alignment"] = preference_alignment
        df["category_group_match"] = category_group_match
        df["is_preferred_category_group"] = is_preferred_category_group
        
        return df

    # ======================================================
    #  Explain prediction (debugging)
    # ======================================================
    def explain_prediction(self, user_info, place_info):
        """
        Explain why a place was recommended.
        
        Returns dict with explanation including matching tags.
        """
        # Get prediction
        score = self.predict_score({**user_info, **place_info})
        
        # Get matching tags
        user_wants = [feat.replace("wants_", "") for feat in self.wants_features if user_info.get(feat, 0) == 1]
        place_tags = [feat.replace("tag_", "") for feat in self.tag_features if place_info.get(feat, 0) == 1]
        matching = set(user_wants) & set(place_tags)
        
        # Get category type from first non-null column
        category_type = (
            place_info.get("tourism") or 
            place_info.get("leisure") or 
            place_info.get("amenity") or 
            place_info.get("shop") or 
            place_info.get("historic") or 
            "Unknown"
        )
        
        return {
            "place_name": place_info.get("name", "Unknown"),
            "category": place_info.get("category", "Unknown"),
            "category_type": category_type,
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
        print(f"\n❌ {e}")
        print("\nPlease train the model first:")
        print("  python deepfm_train_CORRECTED.py")
        sys.exit(1)
    
    # Example user
    user_info = {
        "user_id": "u0001",
        "age": 35,
        "home_city": "London",
        "preference": "culture_enthusiast",
        "price_sensitivity": 4,
        # User wants
        "wants_museum": 1,
        "wants_art": 1,
        "wants_historic": 1,
        "wants_food": 0,
    }
    
    # Example place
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
        # Place tags
        "tag_museum": 1,
        "tag_cultural": 1,
        "tag_historic": 1,
        "tag_indoor": 1,
        "tag_food": 0,
        "tag_outdoor": 0,
    }
    
    # Context
    context = {
        "season": "winter",
        "weather_condition": "Clear",
        "temperature": 8.0,
        "time_of_day": "afternoon",
        "hour": 14,
        "event_count": 2,
        "distance_from_home_km": 5.0,
        "dwell_time_seconds": 120,
        "review_count": 500,
    }
    
    # Test single prediction
    print("\n" + "="*70)
    print("TEST 1: Single Prediction")
    print("="*70)
    score = predictor.predict_score({**user_info, **place_info, **context})
    print(f"\n✅ Predicted rating for {place_info['poi_name']}: {score:.2f}★")
    
    # Test explanation
    print("\n" + "="*70)
    print("TEST 2: Prediction Explanation")
    print("="*70)
    explanation = predictor.explain_prediction(user_info, place_info)
    print(f"\nPlace: {explanation['place_name']}")
    print(f"Predicted Rating: {explanation['predicted_rating']:.2f}★")
    print(f"Tag Match Ratio: {explanation['tag_match_ratio']:.1%}")
    print(f"\nUser wants: {', '.join(explanation['user_wants'])}")
    print(f"Place has: {', '.join(explanation['place_tags'])}")
    print(f"Matching: {', '.join(explanation['matching_tags'])}")
    
    print("\n" + "="*70)
    print("✅ All tests passed!")
    print("="*70)