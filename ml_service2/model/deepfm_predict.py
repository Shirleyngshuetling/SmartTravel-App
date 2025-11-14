"""
SmartTravel – DeepFM Predictor
------------------------------
Loads the trained DeepFM model and performs predictions for user–place interactions.

FIX: Refactored rank_candidates to use a separate DataFrame for encoding/scaling,
preventing the human-readable 'category' and 'city' columns from being overwritten.

✅ Input:
    - model/deepfm_smarttravel.pth
    - model/label_encoders.pkl
    - model/dense_scaler.pkl
    - data/processed/user_place_context.csv (for feature reference)

✅ Usage:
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

# Ensure (project root) is on sys.path so 'model' package can be imported
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent  # ml_service2/
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

# Using the correct DATA_DIR from utils
from model.utils import DATA_DIR, MODEL_DIR

# ==========================================================
#  Configuration
# ==========================================================
ENCODER_PATH = MODEL_DIR / "label_encoders.pkl"
SCALER_PATH = MODEL_DIR / "dense_scaler.pkl"
MODEL_PATH = MODEL_DIR / "deepfm_smarttravel.pth"
CSV_PATH = DATA_DIR / "processed" / "user_place_context.csv"


# ==========================================================
#  Predictor Class
# ==========================================================
class DeepFMPredictor:
    def __init__(self):
        # --- Match training-time features ---
        self.sparse_features = ["user_id", "home_city", "preference", "place_id", "category", "city"]
        self.dense_features = ["age", "place_rating", "price_level"]
        self.target = ["feedback_rating"]

        # --- Load label encoders ---
        if not ENCODER_PATH.exists():
            raise FileNotFoundError(f"❌ Missing label encoders file at {ENCODER_PATH}. Train the model first.")
        with open(ENCODER_PATH, "rb") as f:
            self.label_encoders = pickle.load(f)
        print(f"✅ Loaded label encoders from {ENCODER_PATH}")

        # --- Load dense feature scaler ---
        if not SCALER_PATH.exists():
            raise FileNotFoundError(f"❌ Missing dense scaler file at {SCALER_PATH}. Ensure it was saved during training.")
        with open(SCALER_PATH, "rb") as f:
            self.scaler = pickle.load(f)
        print(f"✅ Loaded dense feature scaler from {SCALER_PATH}")


        # --- Build feature column definitions (matching trainer) ---
        self.vocab_sizes = {f: len(self.label_encoders[f].classes_) for f in self.sparse_features if f in self.label_encoders}
        
        active_sparse_features = [f for f in self.sparse_features if f in self.vocab_sizes]
        active_dense_features = [f for f in self.dense_features]

        fixlen_feature_columns = [
            SparseFeat(f, vocabulary_size=self.vocab_sizes[f], embedding_dim=8)
            for f in active_sparse_features
        ] + [DenseFeat(f, 1) for f in active_dense_features]

        self.feature_names = get_feature_names(fixlen_feature_columns)
        self.device = "cuda" if torch.cuda.is_available() else "cpu"

        # --- Load trained DeepFM model ---
        self.model = DeepFM(
            linear_feature_columns=fixlen_feature_columns,
            dnn_feature_columns=fixlen_feature_columns,
            task="regression",
            device=self.device,
        )
        self.model.load_state_dict(torch.load(MODEL_PATH, map_location=self.device))
        self.model.eval()
        print("✅ DeepFM model loaded and ready for prediction")

    # ======================================================
    #  Predict single user–place record
    # ======================================================
    def predict_score(self, row_dict):
        """Predict feedback score for one (user, place) record."""
        data = pd.DataFrame([row_dict])

        # 1. Apply label encoders to categorical features
        for feat, le in self.label_encoders.items():
            if feat in data.columns:
                data[feat] = data[feat].astype(str)
                data[feat] = data[feat].map(
                    lambda x: le.transform([x])[0] if x in le.classes_ else 0
                )

        # 2. Ensure numeric dtypes
        active_dense_features = [f for f in self.dense_features if f in data.columns]
        for feat in active_dense_features:
            data[feat] = pd.to_numeric(data[feat], errors="coerce").fillna(0).astype("float32")

        # 3. Apply StandardScaler to dense features
        if active_dense_features:
            data[active_dense_features] = self.scaler.transform(data[active_dense_features])

        # 4. Build model input
        model_input = {name: data[name].values for name in self.feature_names}
        pred = self.model.predict(model_input)
        return float(pred[0])

    # ======================================================
    #  Rank multiple candidate places for a user
    # ======================================================
    def rank_candidates(self, user_info, candidates_df, context=None, top_k=5):
        """
        Rank multiple candidate places for a given user.
        """
        rows = []
        for _, place in candidates_df.iterrows():
            row = {**user_info, **place.to_dict()}
            if context:
                row.update(context)
            rows.append(row)

        # 1. Create two DataFrames: one for final output, one for model input features
        final_results_df = pd.DataFrame(rows)
        model_features_df = final_results_df.copy() # Features for encoding/scaling

        # --- 2. Encode categorical features (on model_features_df) ---
        for feat, le in self.label_encoders.items():
            if feat in model_features_df.columns:
                model_features_df[feat] = model_features_df[feat].astype(str)
                # Map unknown values to 0
                model_features_df[feat] = model_features_df[feat].map(
                    lambda x: le.transform([x])[0] if x in le.classes_ else 0
                )

        # --- 3. Clean and Scale dense features (on model_features_df) ---
        active_dense_features = [f for f in self.dense_features if f in model_features_df.columns]
        
        for feat in active_dense_features:
            # Clean up before scaling
            model_features_df[feat] = pd.to_numeric(model_features_df[feat], errors="coerce").fillna(0).astype("float32")
        
        # Apply StandardScaler
        if active_dense_features:
            model_features_df[active_dense_features] = self.scaler.transform(model_features_df[active_dense_features])


        # --- 4. Build model input ---
        model_input = {}
        for name in self.feature_names:
            if name in model_features_df.columns:
                is_sparse = name in self.label_encoders
                dtype = np.int64 if is_sparse else np.float32
                model_input[name] = model_features_df[name].to_numpy(dtype=dtype)
        
        if not model_input:
            print("ERROR: Model input is empty after processing features.")
            return []

        # --- 5. Predict ---
        preds = self.model.predict(model_input)
        final_results_df["prediction"] = preds.reshape(-1)

        # --- 6. Return top-k ranked places (using original string columns) ---
        
        print("Decoded sample rows:")
        print(final_results_df[["place_name", "category", "city", "prediction"]].head())

        # The 'category' and 'city' columns in final_results_df are still the original strings
        return (
            final_results_df.sort_values("prediction", ascending=False)
            .head(top_k)[["place_id", "place_name", "category", "city", "prediction"]]
            .to_dict(orient="records")
        )