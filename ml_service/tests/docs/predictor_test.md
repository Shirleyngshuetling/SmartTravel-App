# ML Service - Predictor Integration Test Plan

This document outlines the test plan for `tests/integration/test_predictor.py`, covering integration smoke tests for `model/deepfm_predict.py`.

## Module: `model/deepfm_predict.py` (integration smoke)

### Overview
Validates the real DeepFM predictor wiring with trained model artifacts. These tests confirm the model loads and can score sample input end-to-end.

### Plan
- Integration tests are gated by environment policy: local runs require `RUN_DEEPFM_INTEGRATION=1`, while GitLab CI Linux runners run by default.
- Tests are skipped when model artifacts are missing.
- `torch` and `deepctr_torch` are required and imported via `pytest.importorskip`.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| PRED-IT-01 | `test_predictor_initialization` | `DeepFMPredictor.__init__` | Verify real predictor initializes with saved artifacts | Predictor instance is created and exposes prediction methods |
| PRED-IT-02 | `test_predictor_actual_prediction` | `DeepFMPredictor.predict_score` | Verify real model produces a valid score for sample payload | Returns a numeric score in `[1.0, 5.0]` |
