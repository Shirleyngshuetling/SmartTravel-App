# ML Service - Tripbag Service Test Plan

This document outlines the test plan for `tests/unit/test_tripbag_service.py`, covering `app/services/tripbag_service.py`.

## Module: `app/services/tripbag_service.py`

### Overview
Provides two tripbag-specific recommendation functions: `smart_recommend` (re-ranks saved places using the ML pipeline) and `also_added` (surfaces places frequently co-added by other users via co-occurrence data).

### Plan
- Mongo db is passed directly as a mock dict with `MagicMock` collections
- `get_mongo_db` is patched where the function fetches its own db connection
- The ranking pipeline is patched to return controlled payloads
- Co-occurrence collection returns controlled `find_one` results to exercise both empty and populated paths

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| TB-01 | `test_smart_recommend_returns_none_when_saved_places_not_found` | `smart_recommend` | Verify `None` returned when user has no saved places | Returns `None` without raising |
| TB-02 | `test_smart_recommend_returns_ranked_payload_on_success` | `smart_recommend` | Verify ranked payload returned when saved places exist | Returns ranked place list with expected structure |
| TB-03 | `test_also_added_returns_empty_when_no_cooccurrence` | `also_added` | Verify empty list returned when no co-occurrence data exists for the place | Returns empty list without raising |
| TB-04 | `test_also_added_returns_ranked_payload_when_cooccurrence_exists` | `also_added` | Verify ranked payload returned when co-occurrence neighbours exist | Returns list of co-added places sorted by co-occurrence frequency |
