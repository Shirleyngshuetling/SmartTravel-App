# ML Service - Weighted DeepFM Test Plan

This document outlines the test plan for `tests/unit/test_weighted_deepfm.py`, covering `model/weighted_deepfm.py`.

## Module: `model/weighted_deepfm.py`

### Overview
Adds helper logic for resolving per-feature weight tensors and applying weighted/unweighted pooling in DeepFM VarLen feature processing.

### Plan
- Build bare `WeightedDeepFM` instances via `__new__` for helper-level unit tests.
- Validate weight-key resolution priority and fallback patterns.
- Verify fallback to unweighted pooling when no weight tensor is found.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| WDFM-01 | `test_resolve_weights_prefers_explicit_weight_map_entry` | `_resolve_weights` | Verify explicit `varlen_weight_map` key has highest priority | Returns tensor slice for mapped weight field |
| WDFM-02 | `test_resolve_weights_falls_back_to_default_suffix_key` | `_resolve_weights` | Verify default `feature_weights` naming fallback | Returns tensor slice for suffix-based key |
| WDFM-03 | `test_resolve_weights_uses_semantic_tag_weight_pattern` | `_resolve_weights` | Verify semantic tag replacement fallback is applied | Returns tensor slice for semantic key |
| WDFM-04 | `test_resolve_weights_returns_none_when_key_not_found` | `_resolve_weights` | Verify no-match path returns `None` | Returns `None` when candidate keys are absent |
| WDFM-05 | `test_apply_weighted_pooling_uses_unweighted_fallback_when_missing_weights` | `_apply_weighted_pooling` | Verify unweighted fallback path when weights are unavailable | Calls fallback pooling and returns fallback tensor |
