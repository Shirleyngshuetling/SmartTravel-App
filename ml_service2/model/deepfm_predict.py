"""
SmartTravel – DeepFM Predictor (Multi-Label Enhanced)
-----------------------------------------------------
Loads the trained DeepFM model and performs predictions for user–place interactions
using multi-label semantic tag features.

✅ Input:
    - model/deepfm_smarttravel_multilabel.pth
    - model/label_encoders_multilabel.pkl
    - model/dense_scaler_multilabel.pkl
    - data/processed/user_place_context_multilabel.csv (for feature reference)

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

# Ensure project root is on sys.path
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent  # ml_service2/
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR

# ==========================================================
#  Configuration
# ==========================================================
ENCODER_PATH = MODEL_DIR / "saved_models"/"label_encoders_multilabel.pkl"
SCALER_PATH = MODEL_DIR / "saved_models"/"dense_scaler_multilabel.pkl"
MODEL_PATH = MODEL_DIR /"saved_models"/ "deepfm_smarttravel_multilabel.pth"
CSV_PATH = DATA_DIR / "processed" / "user_place_context_multilabel.csv"
CONFIG_PATH = MODEL_DIR / "saved_models"/"model_config.pkl"
# ==========================================================
#  Predictor Class (Multi-Label Enhanced)
# ==========================================================
class DeepFMPredictor:
    def __init__(self):
        print("🔄 Initializing DeepFM Predictor (Multi-Label)...")
        # Load model configuration (MUST match training exactly!)

        if not CONFIG_PATH.exists():
            raise FileNotFoundError(
                f"❌ Model configuration not found at {CONFIG_PATH}\n"
                f"   Please retrain the model with the updated deepfm_train.py"
            )
        
        with open(CONFIG_PATH, "rb") as f:
            config = pickle.load(f)
        
        # Extract configuration
        EMBEDDING_DIM = config["embedding_dim"]
        self.tag_features = config["tag_features"]
        self.trip_pref_features = config["trip_pref_features"]  
        self.binary_features = config["binary_features"]  
        self.base_sparse_features = config["base_sparse_features"]
        self.dense_features = config["dense_features"]
        self.vocab_sizes = config["vocab_sizes"]
        
        print(f"✅ Loaded model configuration:")
        print(f"   • Embedding dimension: {EMBEDDING_DIM}")
        print(f"   • Base sparse features: {len(self.base_sparse_features)}")
        print(f"   • Trip pref features: {len(self.trip_pref_features)}")
        print(f"   • Tag features: {len(self.tag_features)}")
        print(f"   • Dense features: {len(self.dense_features)}")
        
        self.target = ["feedback_rating"]

        # Load label encoders
        if not ENCODER_PATH.exists():
            raise FileNotFoundError(f"❌ Missing label encoders at {ENCODER_PATH}.")
        with open(ENCODER_PATH, "rb") as f:
            self.label_encoders = pickle.load(f)
        print(f"✅ Loaded label encoders")

        # Load dense feature scaler
        if not SCALER_PATH.exists():
            raise FileNotFoundError(f"❌ Missing dense scaler at {SCALER_PATH}.")
        with open(SCALER_PATH, "rb") as f:
            self.scaler = pickle.load(f)
        print(f"✅ Loaded dense feature scaler")

        # Build feature column definitions
        fixlen_feature_columns = []
        
        # Base sparse features (categorical)
        for f in self.base_sparse_features:
            if f in self.vocab_sizes:
                fixlen_feature_columns.append(
                    SparseFeat(f, vocabulary_size=self.vocab_sizes[f], embedding_dim=EMBEDDING_DIM)
                )
        
        # Binary features (trip prefs + tags)
        for f in self.binary_features:
            if f in self.vocab_sizes:  # Should all be here with vocab_size=2
                fixlen_feature_columns.append(
                    SparseFeat(f, vocabulary_size=2, embedding_dim=EMBEDDING_DIM)
                )
        
        # Dense features
        for f in self.dense_features:
            fixlen_feature_columns.append(DenseFeat(f, 1))

        self.feature_names = get_feature_names(fixlen_feature_columns)
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        
        print(f"📊 Model architecture:")
        print(f"   • Total features: {len(self.feature_names)}")
        print(f"   • Device: {self.device}")

        # --- Load trained DeepFM model ---
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"❌ Model not found at {MODEL_PATH}.")
        
        self.model = DeepFM(
            linear_feature_columns=fixlen_feature_columns,
            dnn_feature_columns=fixlen_feature_columns,
            task="regression",
            device=self.device,
        )
        
        try:
            self.model.load_state_dict(torch.load(MODEL_PATH, map_location=self.device))
            self.model.eval()
            print(f"✅ DeepFM model loaded successfully")
        except Exception as e:
            raise RuntimeError(
                f"❌ Failed to load model weights:\n{e}\n"
                f"   Model and configuration mismatch. Please retrain the model."
            )
        
    # ======================================================
    #  Predict single user–place record
    # ======================================================
    def predict_score(self, row_dict):
        """
        Predict feedback score for one (user, place) record.
        
        Args:
            row_dict: Dictionary with user + place features including is_* tags
            
        Returns:
            float: Predicted rating
        """
        data = pd.DataFrame([row_dict])

        # 1. Separate processing for categorical vs binary features
        # Process categorical features (non-binary)
        for feat in self.base_sparse_features:
            if feat in self.label_encoders:
                le = self.label_encoders[feat]
                if feat in data.columns:
                    data[feat] = data[feat].astype(str)
                    data[feat] = data[feat].map(
                        lambda x: le.transform([x])[0] if x in le.classes_ else 0
                    )
        
        # Process binary features (trip prefs + tags) - keep as int!
        for feat in self.binary_features:
            if feat in data.columns:
                data[feat] = data[feat].fillna(0).astype(int).clip(0, 1)
            else:
                data[feat] = 0  # Missing tag = 0

        # 2. Ensure numeric dtypes for dense features
        active_dense_features = [f for f in self.dense_features if f in data.columns]
        for feat in active_dense_features:
            data[feat] = pd.to_numeric(data[feat], errors="coerce").fillna(0).astype("float32")

        # 3. Apply StandardScaler to dense features
        if active_dense_features:
            data[active_dense_features] = self.scaler.transform(data[active_dense_features])

        # 4. Build model input
        model_input = {name: data[name].values for name in self.feature_names}
        pred = self.model.predict(model_input)
        
        # Clip just in case (belt and suspenders)
        return float(np.clip(pred[0], 1.0, 5.0))

    # ======================================================
    #  Rank multiple candidate places for a user
    # ======================================================
    def rank_candidates(self, user_info, candidates_df, context=None, top_k=5):
        """
        Rank multiple candidate places for a given user using multi-label features.
        
        Args:
            user_info: Dict with user features (user_id, age, home_city, preference, etc.)
            candidates_df: DataFrame with candidate places (must include is_* tag columns)
            context: Optional dict with context features
            top_k: Number of top recommendations to return
            
        Returns:
            List of dicts with top-k ranked places
        """
        # Validate required user features
        required_user_features = ["user_id", "age", "home_city", "preference"]
        for feat in required_user_features:
            if feat not in user_info:
                # Provide defaults for missing features
                if feat == "preference":
                    user_info[feat] = "general"  # Default persona
                elif feat == "age":
                    user_info[feat] = 30  # Default age
                elif feat == "home_city":
                    user_info[feat] = "London"  # Default city
                else:
                    user_info[feat] = "unknown"
        
        # Build rows
        rows = []
        for _, place in candidates_df.iterrows():
            row = {**user_info, **place.to_dict()}
            if context:
                row.update(context)
            rows.append(row)

        # Create DataFrames
        final_results_df = pd.DataFrame(rows)
        model_features_df = final_results_df.copy()

        # 1. Encode categorical features (non-binary only)
        for feat in self.base_sparse_features:
            if feat in self.label_encoders:
                le = self.label_encoders[feat]
                if feat in model_features_df.columns:
                    model_features_df[feat] = model_features_df[feat].astype(str)
                    model_features_df[feat] = model_features_df[feat].map(
                        lambda x: le.transform([x])[0] if x in le.classes_ else 0
                    )

        # 2. Handle binary features (trip prefs + tags)
        # First, identify missing binary features
        missing_binary = [feat for feat in self.binary_features if feat not in model_features_df.columns]
        
        if missing_binary:
            # Add all missing binary features at once
            missing_df = pd.DataFrame(
                0, 
                index=model_features_df.index, 
                columns=missing_binary,
                dtype=int
            )
            model_features_df = pd.concat([model_features_df, missing_df], axis=1)
        
        # Ensure all binary features are int type (0 or 1)
        for feat in self.binary_features:
            model_features_df[feat] = model_features_df[feat].fillna(0).astype(int).clip(0, 1)

        # 3. Clean and scale dense features
        for feat in self.dense_features:
            if feat not in model_features_df.columns:
                # Provide meaningful defaults
                if feat == "distance_from_home_km":
                    model_features_df[feat] = 5.0       # typical median distance
                elif feat == "dwell_time_seconds":
                    model_features_df[feat] = 120.0     # 2 minutes
                elif feat == "hour":
                    model_features_df[feat] = 14        # afternoon
                elif feat == "temperature":
                    model_features_df[feat] = 12.0      # UK average
                elif feat == "event_count":
                    model_features_df[feat] = 0
                elif feat == "event_rank":
                    model_features_df[feat] = 0
                elif feat == "review_count":
                    model_features_df[feat] = 0
                else:
                    model_features_df[feat] = 0.0

        # Ensure numeric type
        for feat in self.dense_features:
            model_features_df[feat] = (
                pd.to_numeric(model_features_df[feat], errors="coerce")
                .fillna(0)
                .astype("float32")
            )

        # Now safe to scale (all required columns exist)
        model_features_df[self.dense_features] = self.scaler.transform(
            model_features_df[self.dense_features]
        )
        # 4. Build model input
        model_input = {}
        for name in self.feature_names:
            if name in model_features_df.columns:
                is_sparse = (name in self.label_encoders) or (name in self.binary_features)
                dtype = np.int64 if is_sparse else np.float32
                model_input[name] = model_features_df[name].to_numpy(dtype=dtype)
            else:
                print(f"⚠️ Warning: Feature '{name}' missing, using default value 0")
                is_sparse = (name in self.label_encoders) or (name in self.binary_features)
                dtype = np.int64 if is_sparse else np.float32
                model_input[name] = np.zeros(len(model_features_df), dtype=dtype)
        
        if not model_input:
            print("❌ ERROR: Model input is empty")
            return []

        # 5. Predict (no scaling needed)
        try:
            preds = self.model.predict(model_input)
            preds_clipped = np.clip(preds.reshape(-1), 1.0, 5.0)
            final_results_df["prediction"] = preds_clipped
            
        except Exception as e:
            print(f"❌ Prediction error: {e}")
            raise

        # 6. Show sample predictions
        if len(final_results_df) > 0:
            print("\n🎯 Sample predictions:")
            sample = final_results_df[["place_name", "category", "city", "prediction"]].head(3)
            for _, row in sample.iterrows():
                print(f"   {row['place_name']:<30} ({row['category']:<15}) → {row['prediction']:.2f}★")

        # 7. Return top-k
        return (
            final_results_df.sort_values("prediction", ascending=False)
            .head(top_k)[["place_id", "place_name", "category", "city", "prediction"]]
            .to_dict(orient="records")
        )
    
    # ======================================================
    #  Get tag-based explanation
    # ======================================================
    def explain_prediction(self, user_info, place_info):
        """
        Explain why a place was recommended based on matching tags.
        
        Args:
            user_info: User features dict
            place_info: Place features dict (with is_* tags)
            
        Returns:
            Dict with explanation
        """
        # Get active tags for this place
        active_tags = [tag for tag in self.tag_features if place_info.get(tag, 0) == 1]
        
        explanation = {
            "place_name": place_info.get("place_name", "Unknown"),
            "category": place_info.get("category", "Unknown"),
            "predicted_rating": self.predict_score({**user_info, **place_info}),
            "matching_tags": active_tags[:10],
            "tag_count": len(active_tags)
        }
        
        return explanation


# ==========================================================
#  Example Usage
# ==========================================================
if __name__ == "__main__":
    # Initialize predictor
    predictor = DeepFMPredictor()
    
    # Example user
    user_info = {
        "user_id": "u0001",
        "age": 35,
        "home_city": "London",
        "preference": "culture_enthusiast",
        "price_sensitivity": 4
    }
    
    # Example place (with multi-label tags)
    place_info = {
        "place_id": "google_123",
        "place_name": "British Museum",
        "category": "museum",
        "city": "London",
        "place_rating": 4.7,
        "price_level": 1,
        "lat": 51.5194,
        "lon": -0.1270,
        # Multi-label tags
        "is_museum": 1,
        "is_art": 1,
        "is_historic": 1,
        "is_cultural": 1,
        "is_attraction": 1,
        "is_food": 0,
        "is_outdoor": 0,
        # ... other tags = 0
    }
    
    # Predict single score
    print("\n" + "=" * 70)
    print("Single Prediction Test")
    print("=" * 70)
    score = predictor.predict_score({**user_info, **place_info})
    print(f"Predicted rating for {place_info['place_name']}: {score:.2f}★")
    
    # Explain prediction
    print("\n" + "=" * 70)
    print("Prediction Explanation")
    print("=" * 70)
    explanation = predictor.explain_prediction(user_info, place_info)
    print(f"Place: {explanation['place_name']}")
    print(f"Predicted Rating: {explanation['predicted_rating']:.2f}★")
    print(f"Matching Tags ({explanation['tag_count']} total):")
    for tag in explanation['matching_tags']:
        print(f"  • {tag}")