"""
SmartTravel - DeepFM Model Trainer (v2)
---------------------------------------
Trains a DeepFM recommender on merged user–place–feedback data.

Input:
  data/processed/user_place_context.csv
Output:
  model/saved_models/deepfm_smarttravel.pth
  model/saved_models/label_encoders.pkl
"""

import pandas as pd
import torch
import pickle
from pathlib import Path
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, mean_absolute_error
from sklearn.preprocessing import LabelEncoder, StandardScaler
import seaborn as sns
import matplotlib.pyplot as plt
import sys

# --- Ensure project root path ---
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR, seed_everything
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names


# ==========================================================
#  Paths
# ==========================================================
CSV_PATH = DATA_DIR / "processed" / "user_place_context.csv"
MODEL_PATH = MODEL_DIR / "deepfm_smarttravel.pth"
ENCODER_PATH = MODEL_DIR / "label_encoders.pkl"
SCALER_PATH = MODEL_DIR / "dense_scaler.pkl" 


# ==========================================================
#  Training Function
# ==========================================================
def train():
    seed_everything(42)

    # 1️⃣ Load dataset
    df = pd.read_csv(CSV_PATH)
    print(f"✅ Loaded dataset: {df.shape[0]} rows, {df.shape[1]} columns")

    # 2️⃣ Define features
    sparse_features = ["user_id", "home_city", "preference", "place_id", "category", "city"]
    dense_features = ["age", "place_rating", "price_level"]
    target = ["feedback_rating"]

    # 3️⃣ Clean and Sanitize Numeric Features
    for feat in dense_features + target:
        if feat in df.columns:
            # Coerce to numeric, setting non-convertible values to NaN
            df[feat] = pd.to_numeric(df[feat], errors="coerce").astype(float)
    
    # Fill missing values:
    if "price_level" in df.columns:
        # Use median for missing dense features
        median_price = df["price_level"].median()
        if pd.isna(median_price): median_price = 0
        df["price_level"] = df["price_level"].fillna(median_price)
        
    if "place_rating" in df.columns:
        median_rating = df["place_rating"].median()
        if pd.isna(median_rating): median_rating = 0
        df["place_rating"] = df["place_rating"].fillna(median_rating)
        
    # Fill missing target values
    if "feedback_rating" in df.columns:
        median_feedback = df["feedback_rating"].median()
        if pd.isna(median_feedback): median_feedback = 0
        df["feedback_rating"] = df["feedback_rating"].fillna(median_feedback)
    
    print("✅ Filled missing numeric and target values and ensured correct types.")

    # 4️⃣ Scale Dense Features
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    scaler = StandardScaler()
    
    active_dense_features = [feat for feat in dense_features if feat in df.columns]

    if active_dense_features:
        df[active_dense_features] = scaler.fit_transform(df[active_dense_features])
        
        with open(SCALER_PATH, "wb") as f:
            pickle.dump(scaler, f)
        print(f"✅ Scaled dense features and saved scaler → {SCALER_PATH}")
    else:
        print("⚠️ No dense features found for scaling.")

    # 5️⃣ Encode categorical features
    label_encoders = {}
    # Dictionary to store the correct vocabulary size (num classes)
    vocab_sizes = {} 
    
    for feat in sparse_features:
        if feat not in df.columns:
            print(f"⚠️ Missing sparse feature: {feat}, skipping.")
            continue
        df[feat] = df[feat].astype(str).fillna("Unknown") # Handle NaNs in strings
        le = LabelEncoder()
        
        # Fit on all data
        df[feat] = le.fit_transform(df[feat])
        label_encoders[feat] = le
        
        # Store the actual number of unique classes found
        vocab_sizes[feat] = len(le.classes_)

    # Save label encoders
    with open(ENCODER_PATH, "wb") as f:
        pickle.dump(label_encoders, f)
    print(f"✅ Saved label encoders → {ENCODER_PATH}")

    # 6️⃣ Split train/test
    train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)

    # 7️⃣ Define DeepFM feature columns (CRITICAL FIX HERE)
    # We use the explicitly calculated vocab_sizes from step 5
    fixlen_feature_columns = (
        [SparseFeat(feat, vocabulary_size=vocab_sizes[feat], embedding_dim=8) 
         for feat in sparse_features if feat in df.columns]
        + [DenseFeat(feat, 1) for feat in active_dense_features]
    )
    feature_names = get_feature_names(fixlen_feature_columns)

    # 8️⃣ Prepare model input
    # Ensure we only use features defined in fixlen_feature_columns
    final_feature_names = [name for name in feature_names if name in train_df.columns]
    
    train_model_input = {name: train_df[name].values for name in final_feature_names}
    test_model_input = {name: test_df[name].values for name in final_feature_names}
    
    # 9️⃣ Build & compile model
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = DeepFM(
        linear_feature_columns=fixlen_feature_columns,
        dnn_feature_columns=fixlen_feature_columns,
        task="regression",
        device=device,
    )
    
    model.compile(optimizer=torch.optim.Adam(model.parameters(), lr=0.001), loss="mse", metrics=["mae"]) 

    # 🔟 Train model
    print("🧠 Training DeepFM...")
    model.fit(
        train_model_input,
        train_df[target[0]].values,
        batch_size=64,
        epochs=15,
        verbose=1,
        validation_split=0.1,
    )

    # 1️⃣1️⃣ Save model
    torch.save(model.state_dict(), MODEL_PATH)
    print(f"✅ Model saved → {MODEL_PATH}")

    # 1️⃣2️⃣ Evaluate
    print("\n📊 Evaluating trained model...")
    # The error occurred here. If the fix works, this should pass.
    preds = model.predict(test_model_input) 
    
    preds = pd.Series(preds.reshape(-1)).replace([float("inf"), -float("inf")], 0).fillna(0)
    
    true_labels = test_df[target[0]].values

    mse = mean_squared_error(true_labels, preds)
    mae = mean_absolute_error(true_labels, preds)
    print(f"📈 Evaluation — MSE: {mse:.4f}, MAE: {mae:.4f}")

    # 1️⃣3️⃣ Visualization
    plt.figure(figsize=(8, 6))
    sns.countplot(x=target[0], data=df)
    plt.title("Distribution of User Feedback Ratings (Pre-Scaled)")
    plt.show()


# ==========================================================
#  Entry point
# ==========================================================
if __name__ == "__main__":
    train()