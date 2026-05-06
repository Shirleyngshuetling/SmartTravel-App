# ML Service - Feature Store Document Builder Test Plan

This document outlines the test plan for `tests/unit/test_feature_store_document_builder.py`, covering `app/feature_store/document_builder.py`.

## Module: `app/feature_store/document_builder.py`

### Overview
Shapes raw accumulator output (`EventAccumulator.get_processed_data()`) into a structured `feature_store` document ready for MongoDB upsert. Produces either a `user_features` document (no plan) or a `plan_features` document (with plan ID), including learned want tags, weights, confidence scores, engagement metrics, and contradiction scores.

### Plan
- No external dependencies; `build_feature_store_doc` is a pure function
- A shared `_make_processed_data(now)` helper builds a fully populated accumulator payload
- Edge cases test score filtering (zero/negative wants scores)

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| FSDB-01 | `test_build_feature_store_doc_creates_user_features_payload` | `build_feature_store_doc` | Verify `user_features` doc shape, metrics, and learned tags | `type=user_features`; `learned_general_wants` present (sorted by score); correct retention rate, completion ratio, session duration, contradiction scores, and confidence values |
| FSDB-02 | `test_build_feature_store_doc_creates_plan_features_payload` | `build_feature_store_doc` | Verify `plan_features` doc shape when `plan_id` is set | `type=plan_features`; `plan_id` matches; `learned_plan_wants` present; `learned_general_wants` absent |
| FSDB-03 | `test_build_feature_store_doc_handles_no_positive_wants_scores` | `build_feature_store_doc` | Verify learned fields are empty when all want scores are zero or negative | `learned_general_wants=""`, `learned_general_weights=""`, `wants_raw_scores={}`, `wants_confidences={}` |
