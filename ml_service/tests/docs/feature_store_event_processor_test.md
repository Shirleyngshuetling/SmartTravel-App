# ML Service - Feature Store Event Processor Test Plan

This document outlines the test plan for `tests/unit/test_feature_store_event_processor.py`, covering `app/feature_store/event_processor.py`.

## Module: `app/feature_store/event_processor.py`

### Overview
`EventAccumulator` iterates over a user's event stream, maintaining counters for impressions, clicks, dwell times, tripbag actions, ratings, session metrics, and beta distribution parameters for each category. `_resolve_wants_features` normalises raw POI tag strings to canonical taxonomy categories. `_time_decay` weights events by recency.

### Plan
- `get_mongo_db` is patched to return a mock db with a `recommendation_logs` collection for age lookup
- `_time_decay` is patched to return `1.0` in the accumulator test to isolate counter logic from decay math
- A `_build_event` helper constructs event dicts matching the `user_events` schema
- The `visit_day_end` deduplication test exercises the session-number tie-break logic directly

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| FSEP-01 | `test_resolve_wants_features_maps_known_and_unknown_categories` | `_resolve_wants_features` | Verify known categories are normalised and unknowns rejected | `"HOSTEL"` → `["accommodation"]`; `"unknown_category"` → `[]` |
| FSEP-02 | `test_event_accumulator_processes_events_and_dedupes_visit_day_end` | `EventAccumulator.process` | Verify all event types are counted correctly and `visit_day_end` is deduped by session number (latest wins) | Correct totals for impressions, clicks, adds, removes, feedback, sessions; completion ratio is `0.8` (session 2 overwrites session 1); POI completed count is `0` (plan-scoped) |
| FSEP-03 | `test_event_accumulator_handles_user_age_lookup_errors_gracefully` | `EventAccumulator.process` | Verify age lookup DB error does not crash processing | `user_age` is `None`; no exception raised |
