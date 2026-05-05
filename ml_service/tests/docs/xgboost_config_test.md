# ML Service - XGBoost Config Test Plan

This document outlines the test plan for `tests/unit/test_xgboost_config.py`, covering `model/xgboost_config.py`.

## Module: `model/xgboost_config.py`

### Overview
Defines shared feature-group constants and the target label name used by XGBoost training and tuning scripts.

### Plan
- Assert `ALL_FEATURES` is built from the feature-group lists in the expected order.
- Guard against accidental duplicate feature names in the merged list.
- Validate the canonical label column name.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| XGC-01 | `test_all_features_concatenates_groups_in_defined_order` | module constants | Verify merged feature list preserves defined group order | `ALL_FEATURES` equals explicit concatenation of all feature groups |
| XGC-02 | `test_all_features_contains_unique_feature_names` | module constants | Verify merged feature list has no duplicates | Length of `ALL_FEATURES` equals length of unique set |
| XGC-03 | `test_label_col_matches_training_target_name` | module constants | Verify target label constant remains stable | `LABEL_COL` is `feedback_score` |
