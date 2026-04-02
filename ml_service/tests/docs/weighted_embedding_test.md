# ML Service - Weighted Embedding Test Plan

This document outlines the test plan for `tests/unit/test_weighted_embedding.py`, covering `model/weighted_embedding.py`.

## Module: `model/weighted_embedding.py`

### Overview
Implements weighted and unweighted pooling helpers for variable-length embedding sequences.

### Plan
- Use deterministic tensors to validate weighted mean and weighted sum behavior.
- Verify mask handling excludes padded sequence positions.
- Validate constructor input checks for unsupported pooling modes.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| WE-01 | `test_weighted_pooling_invalid_mode_raises_value_error` | `WeightedSequencePoolingLayer.__init__` | Verify invalid pooling mode is rejected | Raises `ValueError` for unsupported mode |
| WE-02 | `test_weighted_pooling_mean_applies_weights_and_mask` | `WeightedSequencePoolingLayer.forward` | Verify weighted mean uses both weights and sequence mask | Returns expected normalized pooled vectors |
| WE-03 | `test_weighted_pooling_sum_applies_weights_without_normalization` | `WeightedSequencePoolingLayer.forward` | Verify weighted sum does not divide by total weight | Returns expected weighted sums |
| WE-04 | `test_unweighted_mean_pool_respects_padding_mask` | `unweighted_mean_pool` | Verify unweighted pooling excludes padded entries | Returns expected masked mean vectors |
