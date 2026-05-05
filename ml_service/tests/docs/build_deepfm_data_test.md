# ML Service - Build DeepFM Data Test Plan

This document outlines the test plan for tests/unit/test_build_deepfm_data.py, covering data/build_deepfm_data.py.

## Module: data/build_deepfm_data.py

### Overview
Orchestrates DeepFM retraining dataset construction by combining PostgreSQL lookups, MongoDB event groups, label derivation, implicit negatives, optional synthetic merge, and CSV output.

### Plan
- Orchestrator branches tested with mocked fetchers/builders and deterministic fixtures
- Early-return path tested for no events/ratings
- Synthetic merge and dedupe path tested
- limit_users whitelist filtering tested

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| BDF-01 | test_main_returns_early_when_no_events_and_no_ratings | main | Verify early return when no event or explicit rating signals exist | No CSV is written and function exits cleanly |
| BDF-02 | test_main_merges_synthetic_and_deduplicates_rows | main | Verify synthetic merge branch and duplicate removal path | merge_with_synthetic called and output CSV contains deduped user/poi/plan rows |
| BDF-03 | test_main_limit_users_filters_event_and_negative_rows | main | Verify limit_users whitelist is applied across events and negatives | Output contains rows only for whitelisted users |
