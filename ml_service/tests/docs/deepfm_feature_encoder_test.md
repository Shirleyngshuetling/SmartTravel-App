# ML Service - DeepFM Feature Encoder Test Plan

This document outlines the test plan for `tests/unit/test_deepfm_feature_encoder.py`, covering `model/deepfm/feature_encoder.py`.

## Module: `model/deepfm/feature_encoder.py`

### Overview
Validates feature preparation logic for DeepFM inference: sparse encoding, binary handling, dense defaults and scaling, VarLen parsing, and batch model-input construction.

### Plan
- Tests use a lightweight `make_loader()` helper with mocked scaler and vocab mappings.
- Both non-VarLen and VarLen paths are exercised.
- Assertions verify encoded values, default fills, dtypes, and generated model input keys.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DFE-01 | `test_encode_single_handles_defaults_scaling_and_binary` | `encode_single` | Verify single-row encoding applies defaults, clipping, and match-weight scaling | Encoded output contains expected sparse, binary, and dense values |
| DFE-02 | `test_encode_sparse_maps_unknown_values_to_zero` | `_encode_sparse` | Verify unknown categorical values map to the unknown index | Unknown labels are encoded as `0` |
| DFE-03 | `test_parse_varlen_field_single_row_uses_weights` | `_parse_varlen_field` | Verify single-row VarLen parsing uses explicit weight strings | Returns correct token index and weight arrays |
| DFE-04 | `test_parse_varlen_field_batch_defaults_weights_to_one` | `_parse_varlen_field` | Verify batch VarLen parsing defaults missing weights to `1.0` | Returns correct index arrays and default weights |
| DFE-05 | `test_encode_batch_returns_model_input_for_all_rows` | `encode_batch` | Verify batch encoding returns transformed DataFrame and model input dict | Output includes expected columns, keys, and dtypes |
