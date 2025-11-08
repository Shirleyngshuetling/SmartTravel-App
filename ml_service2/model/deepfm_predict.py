import pandas as pd
import torch
import pickle
import numpy as np
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names
from model.utils import MODEL_DIR, DATA_DIR
from pathlib import Path

ENCODER_PATH = MODEL_DIR / "label_encoders.pkl"
MODEL_PATH = MODEL_DIR / "deepfm_smarttravel.pth"
CSV_PATH = DATA_DIR / "processed" / "user_place_context.csv"

class DeepFMPredictor:
    def __init__(self):
        df = pd.read_csv(CSV_PATH)

        # --- Match features used during training ---
        self.sparse_features = ["user_id", "home_city", "preference", "place_id", "category", "city", "weather"]
        self.dense_features = ["age", "place_rating", "price_level", "temp", "event_count", "avg_rank"]

        # ✅ Load encoders trained and saved during training
        try:
            with open(ENCODER_PATH, "rb") as f:
                self.label_encoders = pickle.load(f)
            print(f"✅ Loaded label encoders from {ENCODER_PATH}")
        except FileNotFoundError:
            raise RuntimeError(
                f"❌ Could not find label encoders file at {ENCODER_PATH}. "
                f"Please train the model first to generate it."
            )

        # --- Build feature column definitions ---
        self.vocab_sizes = {f: len(self.label_encoders[f].classes_) for f in self.sparse_features}

        fixlen_feature_columns = [
            SparseFeat(f, vocabulary_size=self.vocab_sizes[f], embedding_dim=8)
            for f in self.sparse_features
        ] + [DenseFeat(f, 1) for f in self.dense_features]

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
    
    # --- Predict for one (user, place, context) record ---
    def predict_score(self, row_dict):
        data = pd.DataFrame([row_dict])
        for f in self.sparse_features:
            if f in data.columns:
                data[f] = data[f].astype("category").cat.codes % self.vocab_sizes[f]
        model_input = {name: data[name].values for name in self.feature_names}

        with open(MODEL_DIR / "label_encoders.pkl", "rb") as f:
            label_encoders = pickle.load(f)

        # Apply the same encoding
        for feat, le in label_encoders.items():
            if feat in data.columns:
                data[feat] = data[feat].astype(str)
                data[feat] = data[feat].map(
                    lambda x: le.transform([x])[0] if x in le.classes_ else -1
                )
        pred = self.model.predict(model_input)
        return float(pred[0])

    # --- Rank multiple candidate places ---
    def rank_candidates(self, user_info, candidates_df, context, top_k=5):
        rows = []
        for _, place in candidates_df.iterrows():
            rows.append({**user_info, **place.to_dict(), **context})
        preds_df = pd.DataFrame(rows)

        # --- 1️⃣ Encode categorical features using saved encoders ---
        for feat, le in self.label_encoders.items():
            if feat in preds_df.columns:
                preds_df[feat] = preds_df[feat].astype(str)
                preds_df[feat] = preds_df[feat].map(
                    lambda x: le.transform([x])[0] if x in le.classes_ else 0
                )

        # --- 2️⃣ Ensure numeric dtype for dense features ---
        for feat in self.dense_features:
            if feat in preds_df.columns:
                preds_df[feat] = pd.to_numeric(preds_df[feat], errors="coerce").fillna(0).astype("float32")

        # --- 3️⃣ Build model input (proper dtypes) ---
        model_input = {}
        for feat in self.sparse_features:
            model_input[feat] = preds_df[feat].to_numpy(dtype=np.int64)
        for feat in self.dense_features:
            model_input[feat] = preds_df[feat].to_numpy(dtype=np.float32)

        # --- 4️⃣ Predict ---
        preds = self.model.predict(model_input)
        preds_df["prediction"] = preds.reshape(-1)

        # --- 5️⃣ Return top-k results ---
        return (
            preds_df.sort_values("prediction", ascending=False)
            .head(top_k)[["place_name", "category", "city", "prediction"]]
            .to_dict(orient="records")
        )
