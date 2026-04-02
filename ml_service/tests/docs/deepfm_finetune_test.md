# ML Service - DeepFM Fine-tune Test Plan

This document outlines the test plan for `tests/unit/test_deepfm_finetune.py`, covering `model/deepfm_finetune.py`.

## Module: `model/deepfm_finetune.py`

### Overview
Fine-tunes a pre-trained DeepFM model using configurable data and checkpoints, then saves updated artifacts.

### Plan
- Cover guard behavior with minimal runtime setup.
- Validate early return/error handling for missing config and missing data paths.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DFMF-01 | `test_finetune_raises_when_config_is_missing` | `finetune` | Verify missing-config guard | Raises `FileNotFoundError` when baseline config is unavailable |
| DFMF-02 | `test_finetune_returns_when_data_csv_missing` | `finetune` | Verify missing-data guard | Returns early when fine-tune CSV is unavailable |
