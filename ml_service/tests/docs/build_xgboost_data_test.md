# ML Service - Build XGBoost Data Test Plan

This document outlines the test plan for tests/unit/test_build_xgboost_data.py, covering data/build_xgboost_data.py.

## Module: data/build_xgboost_data.py

### Overview
Orchestrates XGBoost training data export by parsing CLI args and delegating to data.xgboost.mongo_fetchers.build_xgboost_dataset.

### Plan
- Orchestrator flow tested with mocked build_xgboost_dataset
- CLI argument parsing tested for defaults and custom values
- Empty DataFrame path tested with required feedback_score column

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| BXG-01 | test_main_passes_output_and_limit_to_builder | main | Verify CLI output/limit are passed to builder | build_xgboost_dataset called with provided output_path and limit |
| BXG-02 | test_main_uses_default_output_when_not_provided | main | Verify default output path is used when --output omitted | build_xgboost_dataset called with XGBOOST_DEFAULT_OUTPUT and limit=None |
| BXG-03 | test_main_handles_empty_feedback_score_dataframe | main | Verify orchestrator tolerates empty DataFrame when feedback_score exists | main completes without exception and logs summary |
