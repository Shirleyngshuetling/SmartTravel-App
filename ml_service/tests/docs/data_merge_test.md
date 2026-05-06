# ML Service - Data Merge Test Plan

This document outlines the test plan for tests/data/test_merge.py, covering data/merge/loaders.py, data/merge/merger.py, data/merge/feature_engineering.py, data/merge/validation.py, and data/merge/output.py.

## Module: data/merge/loaders.py

### Overview
Loads synthetic datasets (users, feedback, places) with format detection (VarLen vs legacy binary). Key functions: load_datasets, detect_feature_format, get_feature_columns.

### Plan
- CSV loading tested with in-memory DataFrames (no file I/O needed)
- Format detection tested with both VarLen and binary column sets

## Module: data/merge/merger.py

### Overview
Merges users, feedback, and places datasets with orphan detection and column standardization. Key functions: merge_datasets, _standardize_columns, fix_boolean_columns.

### Plan
- Merge logic tested with controlled DataFrames containing known orphans
- Column standardization tested with various input column names
- Boolean conversion tested with native bool and string representations

## Module: data/merge/feature_engineering.py

### Overview
Computes semantic tag matching and temporal features. Key functions: compute_tag_matching, add_temporal_features, add_distance_buckets, add_price_age_interaction.

### Plan
- VarLen and binary tag matching modes tested separately
- Temporal features tested with/without timestamp column
- Distance buckets and interaction features tested conditionally

## Module: data/merge/validation.py

### Overview
Data quality checks and missing value handling. Key functions: fill_missing_values, check_data_quality.

### Plan
- Missing value filling tested per column type (binary, VarLen, numeric, categorical)
- Quality report tested with known NaN distribution

## Module: data/merge/output.py

### Overview
Column selection and CSV saving. Key functions: select_features, save_dataset, print_summary.

### Plan
- Feature selection tested for both VarLen and binary formats
- Raw computation-only columns excluded from output

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DM-01 | test_load_datasets_returns_three_frames | load_datasets | Verify three DataFrames returned with correct row counts | Returns (users, feedback, places) with expected lengths |
| DM-02 | test_detect_feature_format_varlen | detect_feature_format | Verify VarLen format detected by travel_plan_onboarding_wants column | Returns varlen |
| DM-03 | test_detect_feature_format_binary | detect_feature_format | Verify binary format detected by wants_* columns | Returns binary |
| DM-04 | test_get_feature_columns_groups_by_type | get_feature_columns | Verify columns grouped into varlen/tag/cuisine/wants lists | Returns dict with correct column lists per type |
| DM-05 | test_merge_datasets_skips_existing_poi_features | merge_datasets | Verify place merge skipped when feedback already has POI features | Logs skip message; returns feedback copy unchanged |
| DM-06 | test_merge_datasets_drops_orphaned_feedback | merge_datasets | Verify feedback rows with no matching place are dropped | Orphaned rows (missing name) removed from merged result |
| DM-07 | test_standardize_columns_renames_poi_id | _standardize_columns | Verify poi_id renamed to osm_id and vice versa filled | Both poi_id and osm_id columns present after standardization |
| DM-08 | test_fix_boolean_columns_converts_to_int | fix_boolean_columns | Verify bool and string booleans converted to 0/1 int | All boolean columns contain only 0 and 1 as integers |
| DM-09 | test_compute_tag_matching_varlen_mode | compute_tag_matching | Verify VarLen tag matching computes overlap and ratio | Added columns match compute_tag_match_features output |
| DM-10 | test_compute_tag_matching_binary_mode | compute_tag_matching | Verify binary tag matching compares wants_* vs tag_* columns | Added columns contain match counts and ratios |
| DM-11 | test_add_temporal_features_extracts_from_timestamp | add_temporal_features | Verify hour, day_of_week, month extracted from timestamp | New columns added with correct datetime components |
| DM-12 | test_add_distance_buckets_categorizes_distance | add_distance_buckets | Verify distance values binned into categorical labels | distance_bucket column contains correct bucket labels |
| DM-13 | test_fill_missing_values_binary_columns | fill_missing_values | Verify binary features (wants_*, is_*) filled with 0 | NaN values in binary columns replaced with 0 as int |
| DM-14 | test_fill_missing_values_varlen_string_columns | fill_missing_values | Verify VarLen string columns filled with empty string | NaN values in VarLen columns replaced with empty string |
| DM-15 | test_fill_missing_values_numeric_columns | fill_missing_values | Verify numeric features filled with median | NaN values in numeric columns replaced with column median |
| DM-16 | test_check_data_quality_reports_nans_and_ratings | check_data_quality | Verify quality report includes NaN counts and rating distribution | Report dict contains nan_total, rating_mean, rating_std |
| DM-17 | test_select_features_varlen_includes_varlen_cols | select_features | Verify VarLen format includes pipe-separated columns | Output contains all CORE_FEATURES + VARLEN_FEATURE_COLS |
| DM-18 | test_select_features_excludes_raw_columns | select_features | Verify raw computation columns excluded from output | swiped_tags, negative_tags, etc. not in output |
| DM-19 | test_save_dataset_writes_csv | save_dataset | Verify DataFrame saved to CSV at specified path | CSV file exists with correct row/column count |
| DM-20 | test_compute_tag_matching_binary_handles_cuisine_semantic_and_category_paths | compute_tag_matching | Verify binary matcher covers cuisine, semantic-map, and category fallback branches | Match columns computed correctly across all three branch types |
| DM-21 | test_add_temporal_features_without_timestamp_returns_unchanged | add_temporal_features | Verify missing timestamp returns DataFrame unchanged | Original columns remain unchanged with no temporal fields added |
| DM-22 | test_add_distance_buckets_without_distance_returns_unchanged | add_distance_buckets | Verify missing distance column returns DataFrame unchanged | Original DataFrame returned without distance_bucket |
| DM-23 | test_add_price_age_interaction_requires_both_columns | add_price_age_interaction | Verify interaction feature not added when required columns missing | price_age_interaction column absent when price_level or age missing |
| DM-24 | test_add_price_age_interaction_computes_expected_values | add_price_age_interaction | Verify interaction formula price_level * (age / 100) | Computed values match expected numeric output |
| DM-25 | test_select_features_binary_includes_binary_feature_columns | select_features | Verify binary format keeps wants_*, tag_*, cuisine_* feature columns | Output includes binary feature families in selected columns |
| DM-26 | test_print_summary_varlen_includes_persona_and_varlen_sections | print_summary | Verify varlen summary output prints persona and varlen sections | Summary includes user personas, varlen columns, POI and city stats |
| DM-27 | test_print_summary_binary_includes_binary_feature_counts | print_summary | Verify binary summary output prints feature family counts | Summary includes wants_*, tag_*, and cuisine_* count lines |
| DM-28 | test_fill_missing_values_fills_categorical_unknown | fill_missing_values | Verify non-VarLen categorical NaNs filled with "unknown" | Categorical columns filled with "unknown" while VarLen columns stay empty-string |
| DM-29 | test_check_data_quality_no_nans_and_tag_stats | check_data_quality | Verify no-NaN branch and tag matching aggregates in report | Report includes nan_total=0 and avg_match_ratio/avg_overlap metrics |
