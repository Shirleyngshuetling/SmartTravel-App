"""
SmartTravel - DeepFM Model Evaluator (Multi-Label)
-----------------------------------------------------------
Evaluates the trained DeepFM model on test set with proper handling of:
  • Multi-label semantic tags
  • Scaled/unscaled targets
  • Comprehensive metrics and visualizations
"""

import pandas as pd
import torch
import pickle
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
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR

# ==========================================================
#  Paths
# ==========================================================
CSV_PATH = DATA_DIR / "processed" / "user_place_context_multilabel.csv"
MODEL_PATH = MODEL_DIR / "saved_models"/ "deepfm_smarttravel_multilabel.pth"
ENCODER_PATH = MODEL_DIR / "saved_models" / "label_encoders_multilabel.pkl"
SCALER_PATH = MODEL_DIR / "saved_models" / "dense_scaler_multilabel.pkl"
CONFIG_PATH = MODEL_DIR / "saved_models"/"model_config_multilabel.pkl"
METRICS_PATH = DATA_DIR / "processed" / "metrics_log.csv"


# ==========================================================
#  Main Evaluation Function
# ==========================================================
def evaluate_model():
    """
    Evaluate the trained DeepFM model on test set.
    Returns evaluation metrics and prediction statistics.
    """
    
    print("\n" + "=" * 70)
    print("📊 DEEPFM MODEL EVALUATION")
    print("=" * 70)
    
    # ======================================================
    # Step 1: Load Model Configuration
    # ======================================================
    print("\n1️⃣ Loading model configuration...")
    
    if not CONFIG_PATH.exists():
        raise FileNotFoundError(
            f"❌ Model configuration not found at {CONFIG_PATH}\n"
            f"   Please train the model first using deepfm_train.py"
        )
    
    with open(CONFIG_PATH, "rb") as f:
        config = pickle.load(f)
    
    # Extract config
    EMBEDDING_DIM = config["embedding_dim"]
    tag_features = config["tag_features"]
    base_sparse_features = config["base_sparse_features"]
    dense_features = config["dense_features"]
    vocab_sizes = config["vocab_sizes"]
    use_scaled_target = config.get("use_scaled_target", False)
    
    print(f"✅ Configuration loaded:")
    print(f"   • Embedding dimension: {EMBEDDING_DIM}")
    print(f"   • Base sparse features: {len(base_sparse_features)}")
    print(f"   • Tag features: {len(tag_features)}")
    print(f"   • Dense features: {len(dense_features)}")
    print(f"   • Target scaling: {'Yes [0,1] → [1,5]' if use_scaled_target else 'No [1,5] direct'}")
    
    # ======================================================
    # Step 2: Load Dataset
    # ======================================================
    print("\n2️⃣ Loading dataset...")
    
    if not CSV_PATH.exists():
        raise FileNotFoundError(f"❌ Dataset not found at {CSV_PATH}")
    
    df = pd.read_csv(CSV_PATH)
    print(f"✅ Loaded {len(df)} rows, {len(df.columns)} columns")
    
    # ======================================================
    # Step 3: Load Preprocessing Artifacts
    # ======================================================
    print("\n3️⃣ Loading preprocessing artifacts...")
    
    with open(ENCODER_PATH, "rb") as f:
        label_encoders = pickle.load(f)
    
    with open(SCALER_PATH, "rb") as f:
        scaler = pickle.load(f)
    
    print(f"✅ Loaded label encoders and scaler")
    
    # ======================================================
    # Step 4: Preprocess Data (Match Training Exactly)
    # ======================================================
    print("\n4️⃣ Preprocessing data...")
    
    # Clean numeric features
    for feat in dense_features + ["feedback_rating"]:
        if feat in df.columns:
            df[feat] = pd.to_numeric(df[feat], errors="coerce").fillna(0).astype(float)
    
    # Create scaled target if model was trained with scaling
    if use_scaled_target:
        df = df.copy()
        df["feedback_rating_scaled"] = (df["feedback_rating"] - 1.0) / 4.0
        target_col = "feedback_rating_scaled"
    else:
        target_col = "feedback_rating"
    
    # Apply StandardScaler to dense features
    if dense_features:
        df[dense_features] = scaler.transform(df[dense_features])
    
    # Apply LabelEncoder to sparse features
    for feat, le in label_encoders.items():
        if feat in df.columns:
            df[feat] = df[feat].astype(str).fillna("Unknown")
            df[feat] = df[feat].map(
                lambda x: le.transform([x])[0] if x in le.classes_ else 0
            )
            df[feat] = df[feat].astype(int)
    
    # Ensure tag features are binary
    for feat in tag_features:
        if feat in df.columns:
            df[feat] = df[feat].fillna(0).astype(int)
    
    print(f"✅ Preprocessing complete")
    
    # ======================================================
    # Step 5: Split Data (Same as Training)
    # ======================================================
    print("\n5️⃣ Splitting data...")
    
    train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)
    print(f"✅ Train: {len(train_df)} samples")
    print(f"✅ Test:  {len(test_df)} samples")
    
    # ======================================================
    # Step 6: Build Feature Columns (Match Training)
    # ======================================================
    print("\n6️⃣ Building feature columns...")
    
    fixlen_feature_columns = []
    
    # Base sparse features
    for feat in base_sparse_features:
        if feat in vocab_sizes:
            fixlen_feature_columns.append(
                SparseFeat(feat, vocabulary_size=vocab_sizes[feat], embedding_dim=EMBEDDING_DIM)
            )
    
    # Tag features
    for feat in tag_features:
        fixlen_feature_columns.append(
            SparseFeat(feat, vocabulary_size=2, embedding_dim=EMBEDDING_DIM)
        )
    
    # Dense features
    for feat in dense_features:
        fixlen_feature_columns.append(DenseFeat(feat, 1))
    
    feature_names = get_feature_names(fixlen_feature_columns)
    print(f"✅ Built {len(feature_names)} features")
    
    # ======================================================
    # Step 7: Prepare Model Input
    # ======================================================
    print("\n7️⃣ Preparing model input...")
    
    test_model_input = {name: test_df[name].values for name in feature_names}
    print(f"✅ Test input prepared")
    
    # ======================================================
    # Step 8: Load Model
    # ======================================================
    print("\n8️⃣ Loading trained model...")
    
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"❌ Model not found at {MODEL_PATH}")
    
    device = "cuda" if torch.cuda.is_available() else "cpu"
    
    model = DeepFM(
        linear_feature_columns=fixlen_feature_columns,
        dnn_feature_columns=fixlen_feature_columns,
        task="regression",
        device=device
    )
    
    model.load_state_dict(torch.load(MODEL_PATH, map_location=device))
    model.eval()
    
    print(f"✅ Model loaded on {device}")
    
    # ======================================================
    # Step 9: Make Predictions
    # ======================================================
    print("\n9️⃣ Making predictions...")
    
    with torch.no_grad():
        preds = model.predict(test_model_input)
    
    # Scale back to [1,5] if needed
    if use_scaled_target:
        preds_original = preds * 4.0 + 1.0
        print(f"✅ Scaled predictions back to [1,5] range")
    else:
        preds_original = preds
    
    # Clip to valid range
    preds_original = np.clip(preds_original.reshape(-1), 1.0, 5.0)
    true_labels = test_df["feedback_rating"].values  # Always original scale
    
    print(f"✅ Generated {len(preds_original)} predictions")
    
    # ======================================================
    # Step 10: Calculate Metrics
    # ======================================================
    print("\n🔟 Calculating metrics...")
    
    mse = mean_squared_error(true_labels, preds_original)
    mae = mean_absolute_error(true_labels, preds_original)
    rmse = np.sqrt(mse)
    
    # Additional statistics
    pred_mean = preds_original.mean()
    pred_std = preds_original.std()
    pred_min = preds_original.min()
    pred_max = preds_original.max()
    
    true_mean = true_labels.mean()
    true_std = true_labels.std()
    true_min = true_labels.min()
    true_max = true_labels.max()
    
    # ======================================================
    # Step 11: Display Results
    # ======================================================
    print("\n" + "=" * 70)
    print("📈 EVALUATION RESULTS")
    print("=" * 70)
    
    print("\n🎯 Error Metrics:")
    print(f"   MSE:  {mse:.4f}")
    print(f"   RMSE: {rmse:.4f}")
    print(f"   MAE:  {mae:.4f}")
    
    print("\n📊 Prediction Statistics:")
    print(f"   Mean: {pred_mean:.2f}  (True: {true_mean:.2f})")
    print(f"   Std:  {pred_std:.2f}  (True: {true_std:.2f})")
    print(f"   Min:  {pred_min:.2f}  (True: {true_min:.2f})")
    print(f"   Max:  {pred_max:.2f}  (True: {true_max:.2f})")
    
    # Distribution comparison
    print("\n📊 Rating Distribution:")
    print("   Range        Predicted   True")
    print("   " + "-" * 40)
    
    for low, high in [(1.0, 2.0), (2.0, 3.0), (3.0, 4.0), (4.0, 5.0)]:
        pred_count = ((preds_original >= low) & (preds_original < high)).sum()
        true_count = ((true_labels >= low) & (true_labels < high)).sum()
        pred_pct = pred_count / len(preds_original) * 100
        true_pct = true_count / len(true_labels) * 100
        print(f"   [{low:.1f}, {high:.1f})   {pred_count:5d} ({pred_pct:5.1f}%)  {true_count:5d} ({true_pct:5.1f}%)")
    
    # Exact 5.0 (include upper bound)
    pred_count_5 = (preds_original == 5.0).sum()
    true_count_5 = (true_labels == 5.0).sum()
    pred_pct_5 = pred_count_5 / len(preds_original) * 100
    true_pct_5 = true_count_5 / len(true_labels) * 100
    print(f"   [5.0]        {pred_count_5:5d} ({pred_pct_5:5.1f}%)  {true_count_5:5d} ({true_pct_5:5.1f}%)")
    
    # ======================================================
    # Step 12: Model Health Check
    # ======================================================
    print("\n🏥 Model Health Check:")
    
    health_status = []
    
    # Check 1: Prediction variance
    if pred_std < 0.1:
        health_status.append("⚠️  Low prediction variance - model may be predicting constants")
    elif pred_std < 0.3:
        health_status.append("⚠️  Moderate prediction variance - model could be more diverse")
    else:
        health_status.append("✅ Good prediction variance")
    
    # Check 2: Mean alignment
    mean_diff = abs(pred_mean - true_mean)
    if mean_diff > 0.5:
        health_status.append(f"⚠️  Prediction mean differs from true mean by {mean_diff:.2f}")
    else:
        health_status.append("✅ Prediction mean aligned with true mean")
    
    # Check 3: MAE threshold
    if mae > 0.8:
        health_status.append(f"⚠️  High MAE ({mae:.2f}) - model needs improvement")
    elif mae > 0.5:
        health_status.append(f"⚠️  Moderate MAE ({mae:.2f}) - model is acceptable")
    else:
        health_status.append(f"✅ Good MAE ({mae:.2f}) - model performs well")
    
    for status in health_status:
        print(f"   {status}")
    
    # ======================================================
    # Step 13: Save Metrics
    # ======================================================
    print("\n💾 Saving metrics...")
    
    log_entry = pd.DataFrame([{
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "total_samples": len(df),
        "train_samples": len(train_df),
        "test_samples": len(test_df),
        "MSE": round(mse, 4),
        "RMSE": round(rmse, 4),
        "MAE": round(mae, 4),
        "pred_mean": round(pred_mean, 2),
        "pred_std": round(pred_std, 2),
        "true_mean": round(true_mean, 2),
        "true_std": round(true_std, 2),
        "scaled_target": use_scaled_target,
        "embedding_dim": EMBEDDING_DIM,
        "num_tags": len(tag_features)
    }])
    
    if METRICS_PATH.exists():
        existing = pd.read_csv(METRICS_PATH)
        combined = pd.concat([existing, log_entry], ignore_index=True)
        combined.to_csv(METRICS_PATH, index=False)
    else:
        log_entry.to_csv(METRICS_PATH, index=False)
    
    print(f"✅ Metrics saved to {METRICS_PATH}")
    
    # ======================================================
    # Step 14: Sample Predictions
    # ======================================================
    print("\n🎲 Sample Predictions (first 10):")
    print("   True    Pred    Error")
    print("   " + "-" * 30)
    
    for i in range(min(10, len(true_labels))):
        error = preds_original[i] - true_labels[i]
        print(f"   {true_labels[i]:.1f}     {preds_original[i]:.2f}    {error:+.2f}")
    
    print("\n" + "=" * 70)
    print("✅ EVALUATION COMPLETE!")
    print("=" * 70 + "\n")
    
    return {
        "mse": mse,
        "rmse": rmse,
        "mae": mae,
        "predictions": preds_original,
        "true_labels": true_labels,
        "pred_stats": {
            "mean": pred_mean,
            "std": pred_std,
            "min": pred_min,
            "max": pred_max
        }
    }


# ==========================================================
#  Entry Point
# ==========================================================
if __name__ == "__main__":
    try:
        results = evaluate_model()
        print(f"📊 Final MAE: {results['mae']:.4f}")
        print(f"📊 Final RMSE: {results['rmse']:.4f}")
        
    except Exception as e:
        print(f"\n❌ Evaluation failed: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)