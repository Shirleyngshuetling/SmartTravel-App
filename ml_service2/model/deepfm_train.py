"""
SmartTravel - DeepFM Trainer with MULTI-LABEL CATEGORY FEATURES
---------------------------------------------------------------
Trains DeepFM using multi-hot semantic tags instead of single category.

Key Enhancement:
  Instead of: sparse_features = ["user_id", "category"]
  We use: sparse_features = ["user_id", "category", "is_museum", "is_historic", 
                              "is_art", "is_food", "is_outdoor", ...]

This allows DeepFM to learn tag relationships automatically:
  - museum + historic often co-occur
  - art_gallery + art are semantically related
  - food + outdoor might indicate outdoor dining preference

Input:
  data/processed/user_place_context_multilabel.csv (with binary tag features)
  
Output:
  model/deepfm_smarttravel.pth
  model/label_encoders.pkl
"""
import numpy as np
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
# Paths
# ==========================================================
CSV_PATH = DATA_DIR / "processed" / "user_place_context_multilabel.csv"
MODEL_PATH = MODEL_DIR / "saved_models"/"deepfm_smarttravel_multilabel.pth"
ENCODER_PATH = MODEL_DIR / "saved_models"/"label_encoders_multilabel.pkl"
SCALER_PATH = MODEL_DIR / "saved_models"/"dense_scaler_multilabel.pkl"

# ==========================================================
# Training Function with Multi-Label Features
# ==========================================================
def train_multilabel():
    seed_everything(42)

    # 1️⃣ Load dataset
    if not CSV_PATH.exists():
        print(f"❌ ERROR: {CSV_PATH} not found!")
        print("   Please run the multi-label data preparation pipeline first:")
        print("   1. python fetch_places_google_multilabel.py")
        print("   2. python fetch_overpass_multilabel.py")
        print("   3. python prepare_multilabel_training_data.py")
        return
    
    df = pd.read_csv(CSV_PATH)
    print(f"✅ Loaded dataset: {df.shape[0]} rows, {df.shape[1]} columns")
    print("\n📊 Rating distribution:")
    print(df["feedback_rating"].value_counts().sort_index())
    print(f"Mean: {df['feedback_rating'].mean():.2f}, Std: {df['feedback_rating'].std():.2f}")
    
    # Extract multi-label binary tag features
    all_tag_features = [col for col in df.columns if col.startswith("is_")]
    tag_usage = df[all_tag_features].sum().sort_values(ascending=False)
    top_tags = tag_usage.head(50).index.tolist()
    tag_features = top_tags
    print(f"\n🏷️  Using top {len(tag_features)} tags (from {len(all_tag_features)} total)")

    # 2️⃣ Define features
    base_sparse_features = [
        "user_id", "home_city", "preference", "place_id", "category", "city",
        "time_of_day", "weather_condition", "interaction_type", "season"
    ]
    
    # Trip preference binary features
    trip_pref_features = [col for col in df.columns if col.startswith("wants_")]
    
    # All binary features (trip prefs + semantic tags)
    binary_features = trip_pref_features + tag_features
    
    # Dense features
    dense_features = [
        "age", "place_rating", "price_level",
        "hour", "temperature", "event_count", "event_rank",
        "review_count", "distance_from_home_km", "dwell_time_seconds"
    ]
    
    target = ["feedback_rating"]

    # 3️⃣ Clean numeric features
    for feat in dense_features + target:
        if feat in df.columns:
            df[feat] = pd.to_numeric(df[feat], errors="coerce").astype(float)
    
    # Fill missing dense features
    for feat in dense_features:
        if feat in df.columns:
            median_val = df[feat].median()
            df[feat] = df[feat].fillna(median_val if not pd.isna(median_val) else 0)
    
    # Fill missing target
    if "feedback_rating" in df.columns:
        median_feedback = df["feedback_rating"].median()
        df["feedback_rating"] = df["feedback_rating"].fillna(median_feedback if not pd.isna(median_feedback) else 0)
    
    print("✅ Cleaned numeric features")

    # 4️⃣ Scale dense features
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    scaler = StandardScaler()
    
    active_dense_features = [feat for feat in dense_features if feat in df.columns]

    if active_dense_features:
        df[active_dense_features] = scaler.fit_transform(df[active_dense_features])
        
        with open(SCALER_PATH, "wb") as f:
            pickle.dump(scaler, f)
        print(f"✅ Scaled dense features → {SCALER_PATH}")

    # 5️⃣ Encode categorical features (base + tags)
    label_encoders = {}
    vocab_sizes = {}
    
    # FIX: Process categorical features (non-binary)
    for feat in base_sparse_features:
        if feat not in df.columns:
            print(f"⚠️ Missing feature: {feat}, skipping")
            continue
        
        df[feat] = df[feat].astype(str).fillna("Unknown")
        le = LabelEncoder()
        df[feat] = le.fit_transform(df[feat])
        label_encoders[feat] = le
        vocab_sizes[feat] = len(le.classes_)

    # FIX: Process binary features (trip prefs + tags)
    for feat in binary_features:
        if feat not in df.columns:
            print(f"⚠️ Missing binary feature: {feat}, skipping")
            continue
        
        # Ensure binary (0 or 1)
        df[feat] = df[feat].fillna(0).astype(int).clip(0, 1)
        
        # Create a dummy LabelEncoder for consistency
        le = LabelEncoder()
        le.classes_ = np.array([0, 1])
        label_encoders[feat] = le
        vocab_sizes[feat] = 2

    # Save label encoders
    with open(ENCODER_PATH, "wb") as f:
        pickle.dump(label_encoders, f)
    print(f"✅ Saved label encoders → {ENCODER_PATH}")

    # 6️⃣ Split train/test
    train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)

    # 7️⃣ Define DeepFM feature columns
    fixlen_feature_columns = []
    EMBEDDING_DIM = 8

    # Add base sparse features
    for feat in base_sparse_features:
        if feat in vocab_sizes:
            fixlen_feature_columns.append(
                SparseFeat(feat, vocabulary_size=vocab_sizes[feat], embedding_dim=EMBEDDING_DIM)
            )

    # Add ALL binary features: trip prefs + tags
    for feat in binary_features:  # binary_features = trip_pref_features + tag_features
        if feat in df.columns:
            fixlen_feature_columns.append(
                SparseFeat(feat, vocabulary_size=2, embedding_dim=EMBEDDING_DIM)
            )

    # Add dense features
    for feat in active_dense_features:
        fixlen_feature_columns.append(DenseFeat(feat, 1))
    
    feature_names = get_feature_names(fixlen_feature_columns)
    print(f"\n📊 DeepFM feature count: {len(feature_names)}")
    
    # Save model configuration
    MODEL_CONFIG = {
        "embedding_dim": EMBEDDING_DIM,
        "tag_features": tag_features,
        "base_sparse_features": base_sparse_features,
        "trip_pref_features": trip_pref_features,
        "binary_features": binary_features,
        "dense_features": active_dense_features,
        "vocab_sizes": vocab_sizes,
    }
    
    CONFIG_PATH = MODEL_DIR / "model_config.pkl"
    with open(CONFIG_PATH, "wb") as f:
        pickle.dump(MODEL_CONFIG, f)
    print(f"✅ Saved model configuration → {CONFIG_PATH}")

    # 8️⃣ Prepare model input
    train_model_input = {name: train_df[name].values for name in feature_names}
    test_model_input = {name: test_df[name].values for name in feature_names}

    # 9️⃣ Build & compile model
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = DeepFM(
        linear_feature_columns=fixlen_feature_columns,
        dnn_feature_columns=fixlen_feature_columns,
        task="regression",
        device=device,
    )
    
    model.compile(
        optimizer=torch.optim.Adam(model.parameters(), lr=0.001, weight_decay=1e-5),
        loss="mse",
        metrics=["mse"],
    )


    # 🔟 Train model
    print("\n🧠 Training DeepFM with multi-label semantic tags...") 

    history = model.fit(
        train_model_input,
        train_df["feedback_rating"].values,  # [0, 1] range
        batch_size=64,
        epochs=10,
        validation_data=(test_model_input, test_df["feedback_rating"].values)
    )

    # 1️⃣1️⃣ Print metrics
    print("\n📉 Training & Validation Metrics per Epoch")
    epochs = len(history.history['loss'])

    for i in range(epochs):
        print(
            f"Epoch {i+1:02d} | "
            f"train_loss={history.history['loss'][i]:.4f} | "
            f"train_mse={history.history['mse'][i]:.4f} | "
            f"val_mse={history.history['val_mse'][i]:.4f}"
        )

    # 1️⃣2️⃣ Save model
    torch.save(model.state_dict(), MODEL_PATH)
    print(f"\n✅ Model saved → {MODEL_PATH}")

    # 1️⃣3️⃣ Evaluate
    print("\n📊 Evaluating trained model...")
    preds = model.predict(test_model_input)
    preds = pd.Series(preds.reshape(-1)).replace([float("inf"), -float("inf")], np.nan).fillna(0)

    true_labels = test_df["feedback_rating"].values

    mse = mean_squared_error(true_labels, preds)
    mae = mean_absolute_error(true_labels, preds)
    print(f"📈 Evaluation — MSE: {mse:.4f}, MAE: {mae:.4f}")
    
    # 1️⃣4️⃣ Tag statistics
    print("\n🏷️  Multi-Label Tag Statistics:")
    tag_usage = df[tag_features].sum().sort_values(ascending=False)
    print(f"   Most common tags:")
    for tag, count in tag_usage.head(10).items():
        print(f"     {tag}: {count} ({count/len(df)*100:.1f}%)")

    # 1️⃣5️⃣ Visualization
    plt.figure(figsize=(8, 6))
    sns.countplot(x=target[0], data=df)
    plt.title("Distribution of User Feedback Ratings")
    plt.show()


# ==========================================================
# Entry point
# ==========================================================
if __name__ == "__main__":
    train_multilabel()