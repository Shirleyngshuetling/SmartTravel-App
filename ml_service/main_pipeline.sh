#!/bin/bash
# ==========================================================
# SmartTravel ML Pipeline (v3) — MAIN ENTRY POINT
# ==========================================================
# Full pipeline: data fetching -> synthetic data -> merging -> training -> evaluation
#
# This is the RECOMMENDED way to run the complete pipeline.
# Although individual components have their own scripts (see data/synthetic/ and model/),
# this main_pipeline.sh orchestrates all steps in the correct order.
#
# Prerequisites:
#   - POI data in data/processed/deepfm_training_dataset.csv
#   - API keys (OpenWeather, Wikidata, etc.) configured
#
# Usage:
#   bash main_pipeline.sh                   # Run all steps
#   bash main_pipeline.sh --skip-fetch      # Skip data fetching
#   bash main_pipeline.sh --skip-training   # Skip training
# ==========================================================

set -e  # stop if any step fails
cd "$(dirname "$0")"  # ensure we're in ml_service/

# Parse arguments
SKIP_FETCH=false
SKIP_TRAINING=false

while [[ $# -gt 0 ]]; do
    case $1 in
        --skip-fetch) SKIP_FETCH=true; shift ;;
        --skip-training) SKIP_TRAINING=true; shift ;;
        *) echo "Unknown option: $1"; exit 1 ;;
    esac
done

echo "========================================================="
echo "SmartTravel ML Pipeline (v3)"
echo "========================================================="
echo "Skip Fetch: $SKIP_FETCH"
echo "Skip Training: $SKIP_TRAINING"
echo ""

# Resolve Python interpreter (Apple Silicon-safe and conda-independent)
if [ -n "$VIRTUAL_ENV" ] && [ -x "$VIRTUAL_ENV/bin/python" ]; then
    PYTHON_BIN="$VIRTUAL_ENV/bin/python"
elif [ -x "../.venv/bin/python" ]; then
    PYTHON_BIN="../.venv/bin/python"
elif command -v python3 >/dev/null 2>&1; then
    PYTHON_BIN="$(command -v python3)"
elif command -v python >/dev/null 2>&1; then
    PYTHON_BIN="$(command -v python)"
else
    echo "Error: No Python interpreter found. Install python3 or create ../.venv."
    exit 1
fi

echo "Using Python: $PYTHON_BIN"
echo ""

# ----------------------------------------------------------
# STEP 1: Fetch training data from OSM and Wikidata
# ----------------------------------------------------------
if [ "$SKIP_FETCH" = false ]; then
    echo "[1/13] Fetching POI data from OpenStreetMap..."
    "$PYTHON_BIN" data/data_fetch/training/fetch_overpass.py

    echo "[2/13] Fetching POI data from Wikidata..."
    "$PYTHON_BIN" data/data_fetch/training/fetch_wikidata.py

    echo "[3/13] Merging OpenStreetMap and Wikidata..."
    "$PYTHON_BIN" data/data_fetch/training/merge_overpass_wikidata.py

    echo "[4/13] Adding Google Place IDs..."
    "$PYTHON_BIN" data/data_fetch/training/add_google_place_id.py
else
    echo "[1/13] Skipping data fetching (--skip-fetch enabled)"
fi

# ----------------------------------------------------------
# STEP 2: Calibrate synthetic data to real distributions
# ----------------------------------------------------------
echo "[5/13] Calibrating POI statistics..."
"$PYTHON_BIN" data/synthetic/calibration/calibrate_poi_statistics.py

echo "[6/13] Loading survey reference data..."
"$PYTHON_BIN" data/synthetic/calibration/load_survey.py

echo "[7/13] Processing survey data..."
"$PYTHON_BIN" data/synthetic/calibration/survey_processor.py

# ----------------------------------------------------------
# STEP 3: Generate synthetic users and travel plans
# ----------------------------------------------------------
echo "[8/13] Generating synthetic users and travel plans..."
"$PYTHON_BIN" -m data.synthetic.generate_users_with_swipes --seed 42

# ----------------------------------------------------------
# STEP 4: Generate user-POI interactions (feedback)
# ----------------------------------------------------------
echo "[9/13] Generating user-POI interactions..."
"$PYTHON_BIN" -m data.synthetic.generate_realistic_behavior --seed 42

# ----------------------------------------------------------
# STEP 5: Merge users + feedback + POIs -> DeepFM training data
# ----------------------------------------------------------
echo "[10/13] Merging user, feedback, and POI data..."
"$PYTHON_BIN" data/merge_user_place_context.py

# ----------------------------------------------------------
# STEP 6: Train DeepFM model
# ----------------------------------------------------------
if [ "$SKIP_TRAINING" = false ]; then
    echo "[11/13] Training DeepFM model..."
    # Saves to: model/saved_models/deepfm_smarttravel_multilabel.pth
    #           model/saved_models/label_encoders_multilabel.pkl
    #           model/saved_models/dense_scaler_multilabel.pkl
    "$PYTHON_BIN" model/deepfm_train.py
else
    echo "[11/13] Skipping training (--skip-training enabled)"
fi

# ----------------------------------------------------------
# STEP 7: Evaluate model
# ----------------------------------------------------------
if [ "$SKIP_TRAINING" = false ]; then
    echo "[12/13] Evaluating trained model..."
    "$PYTHON_BIN" model/deepfm_evaluate.py
fi

# ----------------------------------------------------------
# STEP 8: Generate runtime context (weather & events)
# ----------------------------------------------------------
echo "[13/13] Fetching runtime context (weather & events)..."
echo "  Note: This step requires runtime API keys"
"$PYTHON_BIN" data/data_fetch/runtime/fetch_weather_forecast.py
"$PYTHON_BIN" data/data_fetch/runtime/fetch_events.py

# ----------------------------------------------------------
# Pipeline complete
# ----------------------------------------------------------
echo ""
echo "========================================================="
echo "✓ SmartTravel ML pipeline completed successfully!"
echo "========================================================="
echo ""
echo "Output files generated:"
echo "  - data/processed/users.csv"
echo "  - data/processed/travel_plans.csv"
echo "  - data/processed/feedback.csv"
echo "  - data/processed/user_feedback_place.csv"
if [ "$SKIP_TRAINING" = false ]; then
    echo "  - model/saved_models/deepfm_smarttravel_multilabel.pth"
    echo "  - model/saved_models/label_encoders_multilabel.pkl"
    echo "  - model/saved_models/dense_scaler_multilabel.pkl"
fi
echo ""