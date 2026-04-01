# ML Service - Place Service Test Plan

This document outlines the test plan for `tests/unit/test_place_service.py`, covering `app/services/place_service.py`.

## Module: `app/services/place_service.py`

### Overview
Provides place lookup functions used by the destination API routes: details by ID, nearby places by city, keyword search, and related destinations by tag/cuisine/category overlap.

### Plan
- A local `_places_df()` helper builds a minimal POI DataFrame for each test
- Functions are called directly with the DataFrame passed as an argument; no file I/O or database connections
- Related destination tests cover both positive matches and city-not-found edge cases

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| PS-01 | `test_get_destination_details_returns_match_and_none_for_unknown` | `get_destination_details` | Verify details lookup returns the matching row for a known ID and None for unknown | Returns correct place dict for known ID; returns `None` for unknown ID |
| PS-02 | `test_get_nearby_returns_records_for_city` | `get_nearby` | Verify nearby query returns all places for a given city | Returns list of places whose `city` matches the query |
| PS-03 | `test_search_destination_filters_city_and_keyword_with_limit` | `search_destination` | Verify search filters by city and keyword and respects the limit | Returns results matching city + keyword; count does not exceed limit |
| PS-04 | `test_get_related_destinations_matches_tag_cuisine_or_category` | `get_related_destinations` | Verify related places are found by tag, cuisine, or category overlap | Returns places sharing at least one tag, cuisine type, or category with the source place |
| PS-05 | `test_get_related_destinations_returns_empty_when_city_not_found` | `get_related_destinations` | Verify empty list returned when city has no places | Returns empty list without raising |
