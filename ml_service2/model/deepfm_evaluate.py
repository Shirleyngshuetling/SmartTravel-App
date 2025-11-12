"""
SmartTravel - DeepFM Model Evaluator
------------------------------------
Loads the trained DeepFM model, encoders, and scaler to calculate 
evaluation metrics (MSE, MAE) on the test set.

This script should be used in the ML pipeline (Step 4) to ensure 
consistent preprocessing.
"""

import pandas as pd
import torch
import pickle
import os
import sys
from datetime import datetime
from pathlib import Path
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, mean_absolute_error
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names
import numpy as np

# --- Ensure project root path ---
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent.parent # ml_service2/
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

# Adjust paths to relative to project root
from model.utils import DATA_DIR, MODEL_DIR

# ==========================================================
#  Paths
# ==========================================================
CSV_PATH = DATA_DIR / "processed" / "user_place_context.csv"
MODEL_PATH = MODEL_DIR / "deepfm_smarttravel.pth"
ENCODER_PATH = MODEL_DIR / "label_encoders.pkl"
SCALER_PATH = MODEL_DIR / "dense_scaler.pkl" 
METRICS_PATH = DATA_DIR / "processed" / "metrics_log.csv"


# ==========================================================
#  Evaluation Function
# ==========================================================
def evaluate_model():
    # 1. Load Data and Artifacts
    df = pd.read_csv(CSV_PATH)
    
    with open(ENCODER_PATH, "rb") as f:
        label_encoders = pickle.load(f)
    
    with open(SCALER_PATH, "rb") as f:
        scaler = pickle.load(f)

    # 2. Define Features
    sparse_features = ["user_id", "home_city", "preference", "place_id", "category", "city"]
    dense_features = ["age", "place_rating", "price_level"]
    target = ["feedback_rating"]
    active_dense_features = [feat for feat in dense_features if feat in df.columns]

    # 3. Apply Preprocessing (Matching Trainer)
    
    # Clean numeric data just in case
    for feat in active_dense_features + target:
        if feat in df.columns:
            df[feat] = pd.to_numeric(df[feat], errors="coerce").fillna(0).astype(float)

    # Apply StandardScaler
    if active_dense_features:
        df[active_dense_features] = scaler.transform(df[active_dense_features])

    # Apply LabelEncoder (CRITICAL STEP)
    vocab_sizes = {}
    for feat, le in label_encoders.items():
        if feat in df.columns:
            df[feat] = df[feat].astype(str).fillna("Unknown")
            
            # Map values using the loaded encoder. 
            # If a value is unknown (not in le.classes_), use 0 (often reserved for unknown).
            df[feat] = df[feat].map(
                lambda x: le.transform([x])[0] if x in le.classes_ else 0
            )
            df[feat] = df[feat].astype(int)
            vocab_sizes[feat] = len(le.classes_) # Use vocab size from the encoder

    # 4. Split and Define Model Input
    train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)
    
    fixlen_feature_columns = (
        [SparseFeat(feat, vocabulary_size=vocab_sizes[feat], embedding_dim=8) 
         for feat in sparse_features if feat in vocab_sizes]
        + [DenseFeat(feat, 1) for feat in active_dense_features]
    )
    feature_names = get_feature_names(fixlen_feature_columns)
    
    final_feature_names = [name for name in feature_names if name in test_df.columns]
    test_model_input = {name: test_df[name].values for name in final_feature_names}

    # 5. Load Model and Predict
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = DeepFM(linear_feature_columns=fixlen_feature_columns,
                   dnn_feature_columns=fixlen_feature_columns,
                   task="regression", device=device)
    model.load_state_dict(torch.load(MODEL_PATH, map_location=device))
    model.eval()
    
    preds = model.predict(test_model_input)
    
    # 6. Calculate Metrics and Log
    preds = pd.Series(preds.reshape(-1)).replace([float("inf"), -float("inf")], np.nan).fillna(0)
    true_labels = test_df[target[0]].values
    
    mse = mean_squared_error(true_labels, preds)
    mae = mean_absolute_error(true_labels, preds)

    log_entry = pd.DataFrame([{
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "samples": len(df),
        "train_samples": len(train_df),
        "test_samples": len(test_df),
        "MSE": round(mse, 4),
        "MAE": round(mae, 4)
    }])
    
    if os.path.exists(METRICS_PATH):
        existing = pd.read_csv(METRICS_PATH)
        pd.concat([existing, log_entry], ignore_index=True).to_csv(METRICS_PATH, index=False)
    else:
        log_entry.to_csv(METRICS_PATH, index=False)

    print(f"✅ Evaluation complete — MSE: {mse:.4f}, MAE: {mae:.4f}")
    print(f"📈 Logged metrics to {METRICS_PATH}")

if __name__ == "__main__":
    evaluate_model()