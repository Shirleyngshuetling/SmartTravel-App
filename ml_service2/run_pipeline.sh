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