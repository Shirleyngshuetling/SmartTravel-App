#!/bin/bash
# ==========================================================
# SmartTravel ML Service - Production Retraining Pipeline
# ==========================================================
# Retrains models on real user data from production databases
#
# Prerequisites:
#   - PostgreSQL with user profiles and place data
#   - MongoDB with user_events, recommendation_logs, feature_store
#   - Existing trained baseline models (from main_pipeline.sh)
#   - Database credentials configured in environment or .env
#
# Purpose:
#   When sufficient new user interactions accumulate, retrain on real data
#   to keep models fresh and improve accuracy on production behavior.
#
# Steps:
#   1. Build DeepFM training data from PostgreSQL + MongoDB
#   2. Build XGBoost training data from MongoDB recommendation_logs
#   3. Train XGBoost behavioral tower (new, independent of DeepFM)
#   4. Fine-tune DeepFM on new data (incremental, frozen embeddings)
#   5. Tune ensemble alpha weight (NDCG optimization)
#   6. Evaluate and compare new models vs. baseline
#
# Usage:
#   bash retraining_pipeline.sh                    # Run all steps
#   bash retraining_pipeline.sh --skip-build       # Skip data building (reuse existing)
#   bash retraining_pipeline.sh --skip-finetune    # Skip DeepFM fine-tuning
#   bash retraining_pipeline.sh --synthetic_ratio 0.5  # Mix 50% synthetic data
# ==========================================================

set -e  # stop if any step fails
cd "$(dirname "$0")"  # ensure we're in ml_service/

# Parse arguments
SKIP_BUILD=false
SKIP_FINETUNE=false
SKIP_XGBOOST=false
SYNTHETIC_RATIO=0.0
FINETUNE_EPOCHS=100

while [[ $# -gt 0 ]]; do
    case $1 in
        --skip-build) SKIP_BUILD=true; shift ;;
        --skip-finetune) SKIP_FINETUNE=true; shift ;;
        --skip-xgboost) SKIP_XGBOOST=true; shift ;;
        --synthetic_ratio) SYNTHETIC_RATIO="$2"; shift 2 ;;
        --finetune_epochs) FINETUNE_EPOCHS="$2"; shift 2 ;;
        *) echo "Unknown option: $1"; exit 1 ;;
    esac
done

echo "========================================================="
echo "SmartTravel ML Service - Production Retraining Pipeline"
echo "========================================================="
echo "Skip Build: $SKIP_BUILD"
echo "Skip FineT: $SKIP_FINETUNE"
echo "Skip XGBst: $SKIP_XGBOOST"
echo "Synthetic: $SYNTHETIC_RATIO"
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
# STEP 1: Build DeepFM training data from production DBs
# ----------------------------------------------------------
if [ "$SKIP_BUILD" = false ]; then
    echo "[1/5] Building DeepFM training data from production databases..."
    "$PYTHON_BIN" -m data.build_deepfm_data --synthetic_ratio "$SYNTHETIC_RATIO"
else
    echo "[1/5] Skipping DeepFM data build (--skip-build enabled)"
fi

# ----------------------------------------------------------
# STEP 2: Build XGBoost training data from MongoDB
# ----------------------------------------------------------
if [ "$SKIP_BUILD" = false ]; then
    echo "[2/5] Building XGBoost training data from MongoDB recommendation_logs..."
    "$PYTHON_BIN" -m data.build_xgboost_data
else
    echo "[2/5] Skipping XGBoost data build (--skip-build enabled)"
fi

# ----------------------------------------------------------
# STEP 3: Train XGBoost behavioral tower
# ----------------------------------------------------------
if [ "$SKIP_XGBOOST" = false ]; then
    echo "[3/5] Training XGBoost behavioral tower..."
    "$PYTHON_BIN" model/xgboost_train.py
else
    echo "[3/5] Skipping XGBoost training (--skip-xgboost enabled)"
fi

# ----------------------------------------------------------
# STEP 4: Fine-tune DeepFM on new data
# ----------------------------------------------------------
if [ "$SKIP_FINETUNE" = false ]; then
    echo "[4/5] Fine-tuning DeepFM with frozen embeddings..."
    "$PYTHON_BIN" model/deepfm_finetune.py --max_epochs "$FINETUNE_EPOCHS"
else
    echo "[4/5] Skipping DeepFM fine-tuning (--skip-finetune enabled)"
fi

# ----------------------------------------------------------
# STEP 5: Tune ensemble alpha weight
# ----------------------------------------------------------
echo "[5/5] Tuning ensemble alpha weight (NDCG optimization)..."
"$PYTHON_BIN" model/tune_alpha.py --step 0.05 --top_k 10

# ----------------------------------------------------------
# Pipeline complete
# ----------------------------------------------------------
echo ""
echo "========================================================="
echo "✓ Production Retraining Pipeline Completed Successfully!"
echo "========================================================="
echo ""
echo "Next Steps:"
echo "  1. Review alpha tuning results: data/processed/alpha_tuning_results.csv"
echo "  2. Update app/config.py DEFAULT_ALPHA if needed"
echo "  3. Deploy updated models to production"
echo "  4. Monitor model performance in real traffic"
echo "  5. Set up periodic retraining schedule (e.g., weekly/monthly)"
echo ""
echo "Models Updated:"
echo "  - model/saved_models/deepfm_smarttravel_multilabel.pth"
echo "  - model/saved_models/label_encoders_multilabel.pkl"
echo "  - model/saved_models/dense_scaler_multilabel.pkl"
echo "  - model/saved_models/xgboost_behavioral.json"
echo ""
