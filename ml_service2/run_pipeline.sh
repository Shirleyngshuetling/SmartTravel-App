#!/bin/bash
# ==========================================================
# SmartTravel ML Pipeline (v2)
# Full pipeline for data fetching → merging → training → evaluation
# Usage: bash run_pipeline.sh
# ==========================================================

set -e  # stop if any step fails
cd "$(dirname "$0")"  # ensure we're in mlservice2/

echo "Starting SmartTravel ML pipeline..."

# ----------------------------------------------------------
# STEP 1: Fetch training data (OSM, Wikidata)
# ----------------------------------------------------------
echo "Fetching POI datasets..."
# python -m data.data_fetch.training.fetch_overpass
# python -m data.data_fetch.training.fetch_wikidata

echo "Merging OSM and Wikidata"
python -m data.data_fetch.merge_overpass_wikidata
echo "Adding google place id"
python -m data.data_fetch.add_google_place_id.py

# ----------------------------------------------------------
# STEP 2: Calibrate 
# ----------------------------------------------------------
echo "Calibrating POI stats"
python -m data.synthetic.calibration.calibrate_poi_statistics

echo "Loading survey data"
python -m data.synthetic.calibration.load_survey

echo "Processing survey data"
python -m data.synthetic.calibration.survey_processor

# ----------------------------------------------------------
# STEP 3: Generate synthetic user and feedback based on places_combined.csv
# ----------------------------------------------------------
echo "Generating synthetic feedback from places_combined..."
python -m data.synthetic.generate_users_with_swipes
python -m data.synthetic.generate_realistic_behavior

# ----------------------------------------------------------
# STEP 4: (Optional) Generate context (weather/events)
# ----------------------------------------------------------
if [ -f data/synthetic/generate_context.py ]; then
    echo "🌤️ Generating synthetic context..."
    python -m data.synthetic.generate_context
fi

# ----------------------------------------------------------
# STEP 5: Merge users + feedback + places → DeepFM dataset
# ----------------------------------------------------------
echo "Merging user, feedback, and POI data..."
python -m data.merge_user_place_context

# ----------------------------------------------------------
# STEP 6: Train DeepFM model
# ----------------------------------------------------------
echo "Training DeepFM model..."
# NOTE: The deepfm_train script saves the model, label_encoders, and dense_scaler.
python -m model.deepfm_train

# ----------------------------------------------------------
# STEP 7: Evaluate model and log metrics (FIXED)
# ----------------------------------------------------------
echo "Evaluating trained model..."
# CALL NEW STANDALONE EVALUATION SCRIPT THAT USES SAVED ARTIFACTS
python -m model.deepfm_evaluate

# ----------------------------------------------------------
# STEP 8: Fetch runtime context (weather/events)
# ----------------------------------------------------------
echo "Fetching runtime context (weather & events)..."
python -m data.data_fetch.fetch_data_pipeline --mode runtime

# ----------------------------------------------------------
# STEP 9: Log version info
# ----------------------------------------------------------
echo "SmartTravel pipeline finished successfully."