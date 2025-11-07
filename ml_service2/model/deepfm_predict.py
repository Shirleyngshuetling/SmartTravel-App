import pandas as pd
import torch
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names
from .utils import MODEL_DIR, DATA_DIR

MODEL_PATH = MODEL_DIR / "deepfm_smarttravel.pth"
CSV_PATH = DATA_DIR / "smarttravel_sample.csv"

class DeepFMPredictor:
    def __init__(self):
        df = pd.read_csv(CSV_PATH)
        self.sparse_features = ["user_id", "destination", "weather"]
        self.dense_features = ["temp", "budget"]

        # Encode categories exactly as during training
        for feat in self.sparse_features:
            df[feat] = df[feat].astype("category").cat.codes

        self.vocab_sizes = {f: df[f].nunique() for f in self.sparse_features}

        fixlen_feature_columns = [
            SparseFeat(f, vocabulary_size=self.vocab_sizes[f], embedding_dim=8)
            for f in self.sparse_features
        ] + [DenseFeat(f, 1) for f in self.dense_features]

        self.feature_names = get_feature_names(fixlen_feature_columns)

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.model = DeepFM(
            linear_feature_columns=fixlen_feature_columns,
            dnn_feature_columns=fixlen_feature_columns,
            task="regression",
            device=self.device,
        )
        self.model.load_state_dict(torch.load(MODEL_PATH, map_location=self.device))
        self.model.eval()

    def predict_score(self, user_id, destination, weather, temp, budget):
        # Convert categorical values to integer codes (dummy logic for demo)
        user_code = hash(user_id) % self.vocab_sizes["user_id"]
        dest_code = hash(destination) % self.vocab_sizes["destination"]
        weather_code = hash(weather) % self.vocab_sizes["weather"]

        data = pd.DataFrame([{
            "user_id": user_code,
            "destination": dest_code,
            "weather": weather_code,
            "temp": temp,
            "budget": budget
        }])

        model_input = {name: data[name].values for name in self.feature_names}
        pred = self.model.predict(model_input)
        return float(pred[0])
    
    def rank_destinations(self, user_id: str, candidates, weather: str, temp: float, budget: float, top_k: int = 5):
        rows = []
        for dest in candidates:
            rows.append({
                "user_id": user_id,
                "destination": dest,
                "weather": weather,
                "temp": temp,
                "budget": budget,
            })
        df = pd.DataFrame(rows)
        preds = self.model.predict(df)
        df["score"] = preds["prediction"]
        return df.sort_values("score", ascending=False).head(top_k)[["destination","score"]].to_dict(orient="records")

    def rank_candidates(self, user_id, candidates, weather, temp, budget, top_k=3):
        results = []
        for name in candidates:
            score = self.predict_score(user_id, name, weather, temp, budget)
            results.append({"name": name, "score": score})
        results.sort(key=lambda x: x["score"], reverse=True)
        return results[:top_k]