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
<<<<<<< HEAD
<<<<<<< HEAD
echo "📦 Fetching POI datasets (training mode)..."
python -m data.data_fetch.fetch_data_pipeline --mode training

# ----------------------------------------------------------
# 2️⃣ STEP: Calibrate POI stats
# ----------------------------------------------------------
echo "📏 Calibrating POI stats"
python -m data.data_fetch.calibrate_poi_statistics
# ----------------------------------------------------------
# 3️⃣ STEP: Generate synthetic user and feedback based on places_combined.csv
# ----------------------------------------------------------
echo "⭐ Generating synthetic feedback from places_combined..."
python -m data.synthetic.generate_users_with_swipes
python -m data.synthetic.generate_realistic_behavior

# ----------------------------------------------------------
# 4️⃣ STEP: (Optional) Generate context (weather/events)
# ----------------------------------------------------------
if [ -f data/synthetic/generate_context.py ]; then
    echo "🌤️ Generating synthetic context..."
    python -m data.synthetic.generate_context
fi

# ----------------------------------------------------------
# 5️⃣ STEP: Merge users + feedback + places → DeepFM dataset
# ----------------------------------------------------------
echo "🔗 Merging user, feedback, and POI data..."
=======
echo "📦 Fetching training datasets..."
python -m data.data_fetch.fetch_data_pipeline --mode training

# ----------------------------------------------------------
# 2️⃣ STEP: Merge users + feedback + places for DeepFM
# ----------------------------------------------------------
echo "🔗 Merging user, feedback, and place data..."
>>>>>>> 41e1a94 (Revert "Merge branch '33-implement-password-hashing' into 'feature-backend'")
=======
echo "📦 Fetching training datasets..."
python -m data.data_fetch.fetch_data_pipeline --mode training

# ----------------------------------------------------------
# 2️⃣ STEP: Merge users + feedback + places for DeepFM
# ----------------------------------------------------------
echo "🔗 Merging user, feedback, and place data..."
>>>>>>> 41e1a94 (Revert "Merge branch '33-implement-password-hashing' into 'feature-backend'")
python -m data.merge_user_place_context

# ----------------------------------------------------------
# 3️⃣ STEP: Train DeepFM model
# ----------------------------------------------------------
echo "🧠 Training DeepFM model..."
# NOTE: The deepfm_train script saves the model, label_encoders, and dense_scaler.
python -m model.deepfm_train

# ----------------------------------------------------------
# 4️⃣ STEP: Evaluate model and log metrics (FIXED)
# ----------------------------------------------------------
echo "📊 Evaluating trained model..."
# CALL NEW STANDALONE EVALUATION SCRIPT THAT USES SAVED ARTIFACTS
python -m model.deepfm_evaluate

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