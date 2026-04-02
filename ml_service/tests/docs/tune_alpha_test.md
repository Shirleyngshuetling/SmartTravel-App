# ML Service - Tune Alpha Test Plan

This document outlines the test plan for `tests/unit/test_tune_alpha.py`, covering `model/tune_alpha.py`.

## Module: `model/tune_alpha.py`

### Overview
Tunes fusion weight alpha between DeepFM and XGBoost scores using ranking quality metrics and writes tuned parameters.

### Plan
- Validate core relevance mapping, NDCG scoring, and alpha sweep behavior.
- Stub CLI/data-loading paths for predictable main-flow assertions.
- Verify guard exits for invalid input file and missing label column.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| TAL-01 | `test_feedback_to_relevance_thresholds` | `feedback_to_relevance` | Verify rating-to-relevance mapping | Maps rating bands to expected discrete relevance buckets |
| TAL-02 | `test_ndcg_at_k_perfect_worst_and_zero_ideal` | `ndcg_at_k` | Verify ranking-quality metric behavior | Returns `1.0` for perfect ranking, lower for poor ranking, and `0.0` when ideal gain is zero |
| TAL-03 | `test_sweep_alpha_prefers_tower_with_better_rankings` | `sweep_alpha` | Verify alpha sweep objective | Selects alpha favoring the tower with consistently stronger ranking |
| TAL-04 | `test_generate_xgboost_scores_adds_missing_features_and_clips` | `generate_xgboost_scores` | Verify robust XGBoost score wrapper | Backfills required features and clips predictions to `[1.0, 5.0]` |
| TAL-05 | `test_generate_deepfm_scores_uses_fallback_on_prediction_error` | `generate_deepfm_scores` | Verify robust DeepFM score wrapper | Uses neutral fallback score on per-row prediction errors |
| TAL-06 | `test_main_exits_when_input_csv_missing` | `main` | Verify missing-input guard | Exits non-zero with clear error message |
| TAL-07 | `test_main_exits_when_label_column_is_missing` | `main` | Verify missing-label guard | Exits non-zero with clear error message |
