# ML Service - Feature Aggregator Test Plan

This document outlines the test plan for `tests/unit/test_feature_aggregator.py`, covering `app/feature_aggregator.py`.

## Module: `app/feature_aggregator.py`

### Overview
Orchestrates the full feature aggregation pipeline: queries `user_events`, passes events through `EventAccumulator`, builds a `feature_store` document, and upserts it to Mongo. Exposes `aggregate_single_user` (one user, all plans) and `aggregate_all_users` (all users + global rollups).

### Plan
- `get_mongo_db` is patched to return a mock db dict with `MagicMock` collections
- `EventAccumulator` and `build_feature_store_doc` are patched at the `app.feature_aggregator` import path
- `upsert_user_features`, `compute_place_cooccurrence`, and `compute_poi_behavioral_stats` are patched to verify call counts without writing to a real DB
- `user_events.distinct` returns a controlled list to drive per-plan aggregation loops

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| FA-01 | `test_aggregate_user_returns_none_when_no_matching_events` | `aggregate_user` | Verify None returned when no events match user+plan filter | Returns `None`; `find` called with correct filter dict |
| FA-02 | `test_aggregate_user_delegates_to_accumulator_and_document_builder` | `aggregate_user` | Verify processing delegated to `EventAccumulator` and `build_feature_store_doc` | Returns built doc; accumulator and builder each called once |
| FA-03 | `test_upsert_user_features_uses_type_user_and_plan_id_filter` | `upsert_user_features` | Verify upsert uses stable filter keys (`type`, `user_id`, `plan_id`) | `update_one` called with correct filter and `upsert=True` |
| FA-04 | `test_aggregate_single_user_with_plan_aggregates_once` | `aggregate_single_user` | Verify only one aggregation run when `plan_id` is explicit | `aggregate_user` called once; `upsert_user_features` called once |
| FA-05 | `test_aggregate_single_user_runs_user_and_distinct_plan_aggregations` | `aggregate_single_user` | Verify user-level + per-distinct-plan rollups run when no `plan_id` given | `aggregate_user` called for `plan_id=None` plus each unique plan; empty/None plan IDs skipped |
| FA-06 | `test_aggregate_all_users_calls_global_rollups_and_returns_count` | `aggregate_all_users` | Verify per-user aggregation + co-occurrence + POI stats all run; correct user count returned | `aggregate_single_user` called per user; `compute_place_cooccurrence` and `compute_poi_behavioral_stats` each called once; returns `2` | 
