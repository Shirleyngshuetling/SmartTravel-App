# ML Service - Recommendation Service Test Plan

This document outlines the test plan for `tests/unit/test_recommendation_service.py`, covering `app/services/recommendation_service.py`.

## Module: `app/services/recommendation_service.py`

### Overview
Core ranking logic for the feed recommendation pipeline: candidate preparation (exclusion + dedup), cold-start ranking by popularity, ensemble/DeepFM ranking, behavioral feature loading from the Mongo feature store, and Thompson document selection.

### Plan
- Candidate DataFrames are built with a local `_candidates_df()` helper
- The ensemble predictor and DeepFM predictor are passed as `MagicMock` objects to test both hot-path and fallback paths
- Mongo `feature_store` and `poi_behavioral_stats` collections are mocked via `patch("app.services.recommendation_service.get_mongo_db")`
- Thompson doc preference order (plan doc → behavioral doc) is verified by controlling `find_one` return values

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| RS-01 | `test_prepare_candidates_filters_excluded_ids_and_dedupes` | `prepare_candidates` | Verify excluded place IDs are removed and duplicates deduplicated before ranking | Returned DataFrame contains no excluded IDs and no duplicate `place_id` rows |
| RS-02 | `test_rank_cold_start_sorts_by_popularity_and_scales_prediction` | `rank_cold_start` | Verify cold-start path sorts by popularity score and scales the prediction | Results sorted descending by popularity; prediction score scaled to expected range |
| RS-03 | `test_rank_with_ensemble_uses_predictor_when_available` | `rank_with_ensemble` | Verify ensemble predictor is used when loaded | Predictor's `rank_candidates` called; results reflect predictor scores |
| RS-04 | `test_rank_with_ensemble_uses_deepfm_fallback_when_predictor_none` | `rank_with_ensemble` | Verify DeepFM fallback used when ensemble predictor is `None` | DeepFM `rank_candidates` called instead; results returned normally |
| RS-05 | `test_load_behavioral_features_reads_feature_store_and_poi_ctr` | `load_behavioral_features` | Verify feature store doc and POI CTR are read and merged correctly | Returned dict contains both feature store fields and `global_poi_ctr` values |
| RS-06 | `test_load_thompson_doc_prefers_plan_doc_then_fallback_to_behavioral` | `load_thompson_doc` | Verify plan-scoped Thompson doc is preferred; falls back to behavioral doc when absent | Returns plan doc when present; returns behavioral doc when plan doc is `None` |
