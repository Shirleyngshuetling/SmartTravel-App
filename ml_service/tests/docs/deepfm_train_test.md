# ML Service - DeepFM Trainer Test Plan

This document outlines the test plan for `tests/unit/test_deepfm_train.py`, covering `model/deepfm_train.py`.

## Module: `model/deepfm_train.py`

### Overview
Trains the DeepFM multilabel model from interaction data, including preprocessing, fitting, and artifact persistence.

### Plan
- Focus on fast guard and preprocessing-path coverage that does not require full model training.
- Validate default-path resolution, target validation, encoder behavior, and VarLen fallback handling.
- Confirm graceful early return when the built model has zero trainable parameters.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DFMT-01 | `test_train_multilabel_returns_when_input_csv_missing` | `train_multilabel` | Verify missing training CSV guard | Returns early with no training when input CSV does not exist |
| DFMT-02 | `test_train_multilabel_uses_default_path_when_data_path_is_none` | `train_multilabel` | Verify default CSV fallback | Uses `DEFAULT_CSV_PATH` and returns early if it is missing |
| DFMT-03 | `test_train_multilabel_raises_when_target_missing` | `train_multilabel` | Validate required target column | Raises `ValueError` when `feedback_rating` is missing |
| DFMT-04 | `test_train_multilabel_season_encoder_includes_all_seasons` | `train_multilabel` | Validate season encoder robustness | Season encoder classes always include winter/spring/summer/autumn |
| DFMT-05 | `test_train_multilabel_varlen_missing_weight_column_uses_uniform_weights` | `train_multilabel` | Validate VarLen weight fallback | Missing weight columns fall back to uniform weight arrays |
| DFMT-06 | `test_train_multilabel_returns_when_model_has_no_trainable_params` | `train_multilabel` | Validate frozen-model guard | Returns early when model has no trainable parameters |
