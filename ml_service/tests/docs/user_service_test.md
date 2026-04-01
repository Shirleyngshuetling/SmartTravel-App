# ML Service - User Service Test Plan

This document outlines the test plan for `tests/unit/test_user_service.py`, covering `app/services/user_service.py`.

## Module: `app/services/user_service.py`

### Overview
Loads user data from PostgreSQL: user profile rows (with age/price defaults), travel plan preferences (mapped to binary flags), and the combined set of place IDs to exclude from recommendations (tripbag items + plan items).

### Plan
- Postgres connections are replaced by a `_mock_conn_with_cursor` helper that builds a mock connection/cursor chain
- `cursor.fetchone` and `cursor.fetchall` return values drive each test scenario
- No real database is required

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| US-01 | `test_load_user_from_postgres_returns_defaults_for_null_age_and_price` | `load_user_from_postgres` | Verify null `age` and `price_preference` are replaced with defaults | Returns user dict with default age and price values filled in |
| US-02 | `test_load_user_from_postgres_returns_none_when_missing` | `load_user_from_postgres` | Verify `None` returned when user ID does not exist in DB | Returns `None` without raising |
| US-03 | `test_load_plan_preferences_from_postgres_maps_bools_to_binary_flags` | `load_plan_preferences_from_postgres` | Verify boolean preference columns are mapped to `0`/`1` binary flags | Returns dict with correct binary values for each preference key |
| US-04 | `test_load_excluded_place_ids_merges_tripbag_and_plan_ids` | `load_excluded_place_ids` | Verify tripbag place IDs and plan place IDs are merged into one exclusion set | Returns combined set of IDs from both sources; no duplicates |
