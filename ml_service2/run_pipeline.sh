#!/bin/bash
# ==========================================================
# SmartTravel ML Pipeline (v2)
# Full pipeline for data fetching → merging → training → evaluation
# Usage: bash run_pipeline.sh
# ==========================================================

set -e  # stop if any step fails
cd "$(dirname "$0")"  # ensure we're in mlservice2/

echo "🚀 Starting SmartTravel ML pipeline..."

# ----------------------------------------------------------
# 1️⃣ STEP: Fetch training data (Google, Geopify, OSM)
# ----------------------------------------------------------
echo "📦 Fetching training datasets..."
python -m data.data_fetch.fetch_data_pipeline --mode training

# ----------------------------------------------------------
# 2️⃣ STEP: Merge users + feedback + places for DeepFM
# ----------------------------------------------------------
echo "🔗 Merging user, feedback, and place data..."
python -m data.merge_user_place_context

# ----------------------------------------------------------
# 3️⃣ STEP: Train DeepFM model
# ----------------------------------------------------------
echo "🧠 Training DeepFM model..."
python -m model.deepfm_train

# ----------------------------------------------------------
# 4️⃣ STEP: Evaluate model and log metrics
# ----------------------------------------------------------
echo "📊 Evaluating trained model..."
python - <<'EOF'
import pandas as pd, torch, os
from datetime import datetime
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names
from model.utils import DATA_DIR, MODEL_DIR
from sklearn.metrics import mean_squared_error, mean_absolute_error
from sklearn.model_selection import train_test_split

df = pd.read_csv(DATA_DIR / "processed" / "user_place_context.csv")
sparse_features = ["user_id","home_city","preference","place_id","category","city"]
dense_features = ["age","place_rating","price_level"]
target = ["feedback_rating"]

for f in sparse_features:
    df[f] = df[f].astype("category").cat.codes

train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)
fixlen_feature_columns = [SparseFeat(f, vocabulary_size=df[f].nunique(), embedding_dim=8)
                          for f in sparse_features] + [DenseFeat(f, 1) for f in dense_features]
feature_names = get_feature_names(fixlen_feature_columns)
device = "cuda" if torch.cuda.is_available() else "cpu"

model = DeepFM(linear_feature_columns=fixlen_feature_columns,
               dnn_feature_columns=fixlen_feature_columns,
               task="regression", device=device)
model.load_state_dict(torch.load(MODEL_DIR / "deepfm_smarttravel.pth", map_location=device))

preds = model.predict({n: test_df[n].values for n in feature_names})
mse = mean_squared_error(test_df[target].values, preds)
mae = mean_absolute_error(test_df[target].values, preds)

metrics_path = DATA_DIR / "processed" / "metrics_log.csv"
log_entry = pd.DataFrame([{
    "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    "samples": len(df),
    "train_samples": len(train_df),
    "test_samples": len(test_df),
    "MSE": round(mse, 4),
    "MAE": round(mae, 4)
}])
if os.path.exists(metrics_path):
    existing = pd.read_csv(metrics_path)
    pd.concat([existing, log_entry], ignore_index=True).to_csv(metrics_path, index=False)
else:
    log_entry.to_csv(metrics_path, index=False)

print(f"✅ Evaluation complete — MSE: {mse:.4f}, MAE: {mae:.4f}")
print(f"📈 Logged metrics to {metrics_path}")
EOF

# ----------------------------------------------------------
# 5️⃣ STEP: Fetch runtime context (weather/events)
# ----------------------------------------------------------
echo "🌦️ Fetching runtime context (weather & events)..."
python -m data.data_fetch.fetch_data_pipeline --mode runtime

# ----------------------------------------------------------
# 6️⃣ STEP: Log version info
# ----------------------------------------------------------
echo "🕒 Pipeline completed on $(date)" >> data/processed/version_log.txt
echo "🎉 SmartTravel pipeline finished successfully."
