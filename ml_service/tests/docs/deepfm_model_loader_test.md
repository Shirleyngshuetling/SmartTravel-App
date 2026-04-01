# ML Service - DeepFM Model Loader Test Plan

This document outlines the test plan for `tests/unit/test_deepfm_model_loader.py`, covering `model/deepfm/model_loader.py`.

## Module: `model/deepfm/model_loader.py`

### Overview
Validates helper logic in the model loader: VarLen vocab selection, checkpoint-driven vocab reconciliation, feature-column construction, and model instantiation path selection.

### Plan
- Tests instantiate `ModelLoader` using `__new__` to avoid heavy startup I/O.
- `MODEL_PATH`, `torch.load`, and model constructors are monkeypatched to isolate each branch.
- Assertions verify both expected return values and constructor-selection behavior.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DML-01 | `test_get_varlen_vocab_switches_between_vocab_maps` | `get_varlen_vocab` | Verify cuisine and wants vocab selection by field name | Returns `cuisine_vocab` for cuisines and `wants_vocab` otherwise |
| DML-02 | `test_reconcile_vocab_sizes_uses_checkpoint_shapes` | `_reconcile_vocab_sizes` | Verify vocab sizes and DNN hidden units are reconciled from checkpoint tensors | Updates vocab size and inferred hidden-unit tuple correctly |
| DML-03 | `test_build_feature_columns_non_varlen_includes_binary_and_dense` | `_build_feature_columns` | Verify non-VarLen path includes binary and dense feature columns | Produces fixlen columns for binary and dense fields |
| DML-04 | `test_build_feature_columns_varlen_adds_varlen_features` | `_build_feature_columns` | Verify VarLen path appends `VarLenSparseFeat` definitions | Produces expected VarLen column and combined feature list |
| DML-05 | `test_load_model_uses_weighted_deepfm_for_varlen` | `_load_model` | Verify weighted model constructor is used when VarLen features are present | Calls `WeightedDeepFM`, loads state dict, and sets eval mode |
| DML-06 | `test_load_model_raises_when_checkpoint_missing` | `_load_model` | Verify missing model checkpoint raises a clear error | Raises `FileNotFoundError` |
