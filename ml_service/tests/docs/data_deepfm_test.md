# ML Service - Data DeepFM Test Plan

This document outlines the test plan for tests/data/test_deepfm.py, covering data/deepfm/mongo_fetchers.py, data/deepfm/postgres_fetchers.py, data/deepfm/row_assembly.py, and data/deepfm/synthetic_merge.py.

## Module: data/deepfm/mongo_fetchers.py

### Overview
Fetches MongoDB data for DeepFM training: feature store snapshots, user events grouped by (user, place, plan), and implicit negatives from recommendation logs. Key functions: fetch_feature_store_snapshot, fetch_all_user_events_by_place, fetch_shown_not_interacted.

### Plan
- MongoDB queries mocked with MagicMock cursors
- Event grouping logic tested with synthetic event dicts
- Reopen boundary filtering and skipped POI injection tested

## Module: data/deepfm/postgres_fetchers.py

### Overview
Fetches PostgreSQL data for DeepFM training: user demographics, POI metadata, explicit ratings, onboarding wants, and POI quality features from CSV. Key functions: fetch_postgres_users, fetch_postgres_places, fetch_explicit_ratings, fetch_plan_onboarding_wants, load_poi_quality_lookup.

### Plan
- PostgreSQL queries mocked with MagicMock cursors
- VarLen format conversion tested (pipe-separated tags/weights)
- CSV-based quality lookup tested with/without file

## Module: data/deepfm/row_assembly.py

### Overview
Assembles individual CSV-ready row dicts for DeepFM training. Key function: build_row.

### Plan
- build_row called with controlled inputs for all parameters
- Tag match features computed and included in output
- Missing quality features fall back to defaults

## Module: data/deepfm/synthetic_merge.py

### Overview
Merges real training data with synthetic data at a configurable ratio. Key function: merge_with_synthetic.

### Plan
- DataFrame inputs constructed with known duplicates
- Ratio sampling and deduplication verified

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DDF-01 | test_fetch_feature_store_snapshot_user_features | fetch_feature_store_snapshot | Verify user_features documents are keyed correctly | Returns dict with (user_id, None) key containing learned_general_wants |
| DDF-02 | test_fetch_feature_store_snapshot_plan_features | fetch_feature_store_snapshot | Verify plan_features documents are keyed correctly | Returns dict with (user_id, plan_id) key containing travel_plan_onboarding_wants |
| DDF-03 | test_fetch_feature_store_snapshot_empty_db | fetch_feature_store_snapshot | Verify empty collection returns empty dict | Returns empty dict |
| DDF-04 | test_fetch_all_user_events_groups_by_triple | fetch_all_user_events_by_place | Verify events grouped by (user_id, place_id, plan_id) | Each key maps to list of events for that triple |
| DDF-05 | test_fetch_all_user_events_injects_skipped_pois | fetch_all_user_events_by_place | Verify visit_day_end_early injected into skipped POI groups | Skipped POI groups contain the injected event with correct entity.id |
| DDF-06 | test_fetch_all_user_events_filters_by_reopen | fetch_all_user_events_by_place | Verify events before plan_reopened are filtered out | Pre-reopen visit_day_end_early events not injected |
| DDF-07 | test_fetch_shown_not_interacted_emits_negatives | fetch_shown_not_interacted | Verify uninteracted recommended items emit negative rows | Returns rows with feedback_rating=2.0 and label_source=no_interaction |
| DDF-08 | test_fetch_shown_not_interacted_skips_interacted | fetch_shown_not_interacted | Verify already-interacted pairs are excluded | No negative row for pairs in interacted_pairs set |
| DDF-09 | test_fetch_postgres_users_defaults_nulls | fetch_postgres_users | Verify null age/price_sensitivity replaced with defaults | Returns user with age=30, price_sensitivity=3 for null values |
| DDF-10 | test_fetch_postgres_places_varlen_format | fetch_postgres_places | Verify POI tags/cuisines converted to VarLen pipe-separated format | poi_tags and poi_cuisines are pipe-separated; weights are 1.0|1.0|... |
| DDF-11 | test_fetch_explicit_ratings_pre_visit_priority | fetch_explicit_ratings | Verify pre_visit_interest takes priority over post_visit_rating | Returns pre_visit_interest value when both exist |
| DDF-12 | test_fetch_plan_onboarding_wants_expands_swipe_cards | fetch_plan_onboarding_wants | Verify boolean swipe columns expanded to tag strings | Returns plan_id mapped to tag1|tag2|... with deduplicated tags |
| DDF-13 | test_load_poi_quality_lookup_missing_file | load_poi_quality_lookup | Verify missing CSV returns empty dict gracefully | Returns empty dict with warning logged |
| DDF-14 | test_build_row_assembles_complete_row | build_row | Verify all CSV columns populated with correct values | Row contains all CSV_COLUMNS with correct types and values |
| DDF-15 | test_build_row_missing_quality_uses_defaults | build_row | Verify missing POI quality features fall back to defaults | Quality fields use _POI_QUALITY_DEFAULTS values |
| DDF-16 | test_build_row_computes_tag_match | build_row | Verify tag matching features computed from wants vs POI tags | Row contains tag_overlap_count, tag_match_ratio, etc. |
| DDF-17 | test_merge_with_synthetic_zero_ratio | merge_with_synthetic | Verify ratio=0 returns real data unchanged | Returns real_df with is_synthetic=0 |
| DDF-18 | test_merge_with_synthetic_samples_and_dedupes | merge_with_synthetic | Verify synthetic rows sampled at ratio and deduplicated | Combined DF has correct count; duplicates removed keeping real rows first |
| DDF-19 | test_merge_with_synthetic_missing_file | merge_with_synthetic | Verify missing synthetic file returns real data unchanged | Returns real_df with warning logged |
| DDF-20 | test_fetch_postgres_places_parses_string_cuisine_field | fetch_postgres_places | Verify string cuisine payloads using separators are normalized and filtered | Supported cuisines retained in pipe-separated order with 1.0 weights |
| DDF-21 | test_load_poi_quality_lookup_successful_load | load_poi_quality_lookup | Verify quality CSV loads into osm_id-indexed lookup when file exists | Returns dict keyed by osm_id with expected quality fields loaded |
| DDF-22 | test_load_poi_quality_lookup_missing_osm_id_column | load_poi_quality_lookup | Verify CSV missing osm_id is handled gracefully | Returns empty dict with missing-key guard path |
