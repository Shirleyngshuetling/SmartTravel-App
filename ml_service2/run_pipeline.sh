#!/bin/bash
# ==========================================================
# SmartTravel ML Pipeline (v3)
# Full pipeline: fetch POIs → generate users+feedback → merge → train → evaluate
# ==========================================================

set -e
cd "$(dirname "$0")"  # ensure we're inside ml_service2/

echo "🚀 Starting SmartTravel ML pipeline..."

# ----------------------------------------------------------
# 1️⃣ STEP: Fetch Places for Training (Google, Geoapify, OSM)
# ----------------------------------------------------------
echo "📦 Fetching POI datasets (training mode)..."
# python -m data.data_fetch.fetch_data_pipeline --mode training

# ----------------------------------------------------------
# 2️⃣ STEP: Generate synthetic users based on UK traveller segments
# ----------------------------------------------------------
echo "👤 Generating synthetic users..."
python -m data.synthetic.generate_users

# ----------------------------------------------------------
# 3️⃣ STEP: Generate synthetic feedback based on places_combined.csv
# ----------------------------------------------------------
echo "⭐ Generating synthetic feedback from places_combined..."
python -m data.synthetic.generate_feedback_from_places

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
python -m data.merge_user_place_context

# ----------------------------------------------------------
# 6️⃣ STEP: Train DeepFM model
# ----------------------------------------------------------
echo "🧠 Training DeepFM model..."
python -m model.deepfm_train

# ----------------------------------------------------------
# 7️⃣ STEP: Evaluate DeepFM model
# ----------------------------------------------------------
echo "📊 Evaluating model performance..."
python -m model.deepfm_evaluate

# ----------------------------------------------------------
# 8️⃣ STEP: Fetch runtime context (weather + events)
# ----------------------------------------------------------
echo "🌦️ Fetching runtime context (weather & events)..."
python -m data.data_fetch.fetch_data_pipeline --mode runtime

# ----------------------------------------------------------
# 9️⃣ STEP: Log version info
# ----------------------------------------------------------
echo "🕒 Pipeline completed on $(date)" >> data/processed/version_log.txt
echo "🎉 SmartTravel ML pipeline finished successfully!"
