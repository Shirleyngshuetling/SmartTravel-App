# ML Service - Data XGBoost Test Plan

This document outlines the test plan for tests/data/test_xgboost.py, covering data/xgboost/mongo_fetchers.py.

## Module: data/xgboost/mongo_fetchers.py

### Overview
Extracts recommendation logs and user events from MongoDB into a flat DataFrame for XGBoost training. Each row represents a (user, plan, POI, time_window) quadruple enriched with behavioral snapshot and derived feedback score. Key functions: _derive_label, build_xgboost_dataset.

### Plan
- MongoDB queries mocked with MagicMock cursors
- Label derivation mirrors DeepFM logic (tested with same event scenarios)
- Feature enrichment (user behavioral, category, context, POI) tested with controlled rec data

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DXG-01 | test_derive_label_explicit_rating | _derive_label | Verify explicit feedback rating returned directly | Returns the submitted rating value |
| DXG-02 | test_derive_label_completion_wins | _derive_label | Verify poi_completed with media_pin_drop yields highest score | Returns 5.0 |
| DXG-03 | test_derive_label_recency_resolves_conflict | _derive_label | Verify more recent event wins when signals conflict | Returns label from the most recent terminal event |
| DXG-04 | test_derive_label_no_events_defaults | _derive_label | Verify empty event list returns no_interaction | Returns 2.0 |
| DXG-05 | test_build_xgboost_dataset_enriches_features | build_xgboost_dataset | Verify each row includes user behavioral, category, context, and POI features | DataFrame contains all expected columns with correct types |
| DXG-06 | test_build_xgboost_dataset_respects_limit | build_xgboost_dataset | Verify limit parameter restricts recommendation_logs processed | Processes at most limit recommendation logs |
| DXG-07 | test_build_xgboost_dataset_empty_collections | build_xgboost_dataset | Verify empty MongoDB collections return empty DataFrame | Returns DataFrame with correct columns but 0 rows |
| DXG-08 | test_build_xgboost_dataset_saves_csv | build_xgboost_dataset | Verify output_path parameter saves DataFrame to CSV | CSV file written at specified path with correct content |
