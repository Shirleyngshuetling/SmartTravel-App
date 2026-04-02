# ML Service - XGBoost Trainer Test Plan

This document outlines the test plan for `tests/unit/test_xgboost_train.py`, covering `model/xgboost_train.py`.

## Module: `model/xgboost_train.py`

### Overview
Handles training-data preparation, model fitting/evaluation, and persistence of model artifacts for the XGBoost tower.

### Plan
- Build compact fixture frames to exercise preprocessing logic.
- Stub heavyweight training and persistence I/O paths.
- Validate split/rebuild guards and artifact save behavior.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| XGBT-01 | `test_preprocess_fills_missing_features_and_drops_missing_labels` | `preprocess` | Verify preprocessing output contracts | Returns full feature frame, drops unlabeled rows, and fills missing feature values |
| XGBT-02 | `test_load_data_uses_chronological_train_split` | `load_data` | Verify chronological train/test split behavior | Split follows time ordering and preserves expected rows |
| XGBT-03 | `test_load_data_rebuilds_csv_when_requested` | `load_data` | Verify rebuild path when engineered CSV is missing | Calls rebuild helper and loads generated CSV |
| XGBT-04 | `test_load_data_raises_when_csv_missing_and_not_rebuilt` | `load_data` | Verify failure guard when CSV is absent and rebuild disabled | Raises `FileNotFoundError` |
| XGBT-05 | `test_preprocess_raises_when_label_column_missing` | `preprocess` | Verify label guard in preprocessing | Raises `ValueError` when target label column is missing |
| XGBT-06 | `test_save_model_artifacts_writes_model_and_feature_names` | `save_model_artifacts` | Verify artifact persistence logic | Writes model artifact and companion feature-name metadata |
