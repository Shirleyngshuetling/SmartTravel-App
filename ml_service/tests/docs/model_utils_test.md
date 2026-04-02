# ML Service - Model Utils Test Plan

This document outlines the test plan for `tests/unit/test_model_utils.py`, covering `model/utils.py`.

## Module: `model/utils.py`

### Overview
Contains shared utility helpers for reproducibility and per-user chronological train/tune splitting.

### Plan
- `model.utils` is imported through existing lightweight dependency stubs from `conftest.py`.
- Seed reproducibility is validated for Python `random` and NumPy RNG streams.
- Chronological split behavior is validated for mixed-user and singleton-user edge cases.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| MU-01 | `test_seed_everything_is_reproducible_across_calls` | `seed_everything` | Verify deterministic RNG state after reseeding | Repeated seed produces identical `random` and NumPy values |
| MU-02 | `test_sort_key_extracts_timestamp_from_rec_id` | `_sort_key` | Verify timestamp extraction from `rec_id` and fallback path | Returns parsed epoch for valid IDs and `0` when missing |
| MU-03 | `test_chronological_user_split_splits_per_user_and_preserves_order` | `chronological_user_split` | Verify per-user split and ordering behavior | Produces expected train/tune partition by user chronology |
| MU-04 | `test_chronological_user_split_returns_empty_tune_if_all_users_singleton` | `chronological_user_split` | Verify singleton users do not produce tune rows | Returns all rows in train and empty tune DataFrame |
