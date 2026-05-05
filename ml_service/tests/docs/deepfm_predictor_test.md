# ML Service - DeepFM Predictor Unit Test Plan

This document outlines the test plan for `tests/unit/test_deepfm_predictor.py`, covering `model/deepfm_predict.py`.

## Module: `model/deepfm_predict.py` (unit)

### Overview
Covers unit-level behavior of the DeepFM predictor API: score clipping, fallback handling, candidate ranking, conditional tag-matching feature computation, and explanation output in VarLen and legacy modes.

### Plan
- A `build_predictor()` helper creates `DeepFMPredictor` via `__new__` and injects mocked loader, model, and encoder dependencies.
- `compute_tag_matching_features` is patched where needed to verify conditional invocation behavior.
- No model file, torch runtime, or external services are required.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DFP-01 | `test_predict_score_clips_values_to_max_rating` | `predict_score` | Verify clipping of predictions above the valid range | Returns `5.0` when model output is greater than `5.0` |
| DFP-02 | `test_predict_score_uses_fallback_for_non_finite_output` | `predict_score` | Verify fallback behavior for non-finite predictions | Returns neutral fallback `3.0` |
| DFP-03 | `test_rank_candidates_returns_sorted_top_k_results` | `rank_candidates` | Verify descending sort, top-k truncation, and `osm_id` rename | Returns top-k rows ordered by score and keyed by `place_id` |
| DFP-04 | `test_rank_candidates_computes_matching_features_when_missing` | `rank_candidates` | Verify tag-matching features are computed when absent | Calls matching feature helper once |
| DFP-05 | `test_rank_candidates_skips_matching_when_feature_exists` | `rank_candidates` | Verify redundant feature computation is skipped | Does not call matching feature helper |
| DFP-06 | `test_explain_prediction_uses_varlen_fallback` | `explain_prediction` | Verify fallback to learned wants in VarLen mode | Explanation includes expected matching tags and ratio |
| DFP-07 | `test_explain_prediction_legacy_mode_uses_binary_features` | `explain_prediction` | Verify legacy mode uses `wants_*` and `tag_*` flags | Explanation reflects binary user wants and place tags |
