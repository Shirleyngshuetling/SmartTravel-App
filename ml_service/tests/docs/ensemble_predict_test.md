# ML Service - Ensemble Predictor Test Plan

This document outlines the test plan for `tests/unit/test_ensemble_predict.py`, covering `model/ensemble_predict.py`.

## Module: `model/ensemble_predict.py`

### Overview
Combines DeepFM and XGBoost scores using late-fusion and returns ranked candidates with clipped predictions and per-tower metadata.

### Plan
- Stub DeepFM and XGBoost tower calls with deterministic scores.
- Validate alpha guard logic and runtime alpha updates.
- Verify fused score clipping and XGBoost fallback behavior.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| ENS-01 | `test_ensemble_init_rejects_invalid_alpha` | `EnsemblePredictor.__init__` | Verify invalid alpha values are rejected | Raises `ValueError` for alpha outside `[0, 1]` |
| ENS-02 | `test_set_alpha_validates_range` | `EnsemblePredictor.set_alpha` | Verify runtime alpha update validation | Accepts valid alpha; raises `ValueError` for invalid values |
| ENS-03 | `test_rank_candidates_fuses_scores_and_clips_range` | `EnsemblePredictor.rank_candidates` | Verify late-fusion and clipping behavior | Returns fused predictions clipped to `[1.0, 5.0]` |
| ENS-04 | `test_rank_candidates_uses_xgb_fallback_when_score_missing` | `EnsemblePredictor.rank_candidates` | Verify fallback score path when XGBoost score is missing | Uses fallback XGBoost score and computes fused output |
