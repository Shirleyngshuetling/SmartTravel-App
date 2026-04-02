# ML Service - XGBoost Predictor Test Plan

This document outlines the test plan for `tests/unit/test_xgboost_predict.py`, covering `model/xgboost_predict.py`.

## Module: `model/xgboost_predict.py`

### Overview
Builds ranking features for candidates, loads serialized model artifacts, and returns score predictions with optional debug details.

### Plan
- Stub model and artifact loading to avoid external dependencies.
- Verify category feature extraction from behavioral summaries.
- Validate feature-matrix alignment, clipping, and ranking outputs.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| XGBP-01 | `test_extract_category_features_prefers_contradiction_scores_dict` | `_extract_category_features` | Verify contradiction score dictionary is used when available | Uses provided contradiction score and expected category aggregates |
| XGBP-02 | `test_extract_category_features_falls_back_to_remove_add_ratio` | `_extract_category_features` | Verify fallback contradiction heuristic | Computes contradiction score from remove/add ratio |
| XGBP-03 | `test_build_feature_matrix_aligns_columns_and_fills_defaults` | `XGBoostPredictor._build_feature_matrix` | Verify feature matrix contract | Matrix matches configured feature list and fills missing values with defaults |
| XGBP-04 | `test_predict_candidates_clips_to_valid_rating_range` | `XGBoostPredictor.predict_candidates` | Verify output clipping | Predictions are clipped to `[1.0, 5.0]` |
| XGBP-05 | `test_rank_candidates_sorts_descending_and_limits_top_k` | `XGBoostPredictor.rank_candidates` | Verify ranking behavior | Results are sorted descending and truncated to `top_k` |
