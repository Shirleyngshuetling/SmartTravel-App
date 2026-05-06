# SmartTravel Feed Service Documentation

This document outlines the current `feedService.js` test coverage.

- Created by Elizabeth Hickmott (psyeh8)

## Plan

- ML recommendation path is primary.
- Popularity fallback path is used when ML fails or returns no recommendations.
- Fallback query must honor city filtering and `exclude_ids` filtering.
- Postgres enrichment and Mongo recommendation logging remain active after fallback.

## Test Plan

Reference test suite: `backend/tests/services/feedService.test.js`

| Test ID | Test Name | Purpose | Expected Behaviour | Pass (P) / fail (F) |
|---------|-----------|---------|--------------------|---------------------|
| T1c | Fallback on ML error | Ensure fallback activates when ML request throws | Returns `source: popularity_fallback`; fallback SQL includes city and exclude filters; returns popularity-ranked rows | P |
| T2c | Fallback on empty ML result | Ensure fallback activates when ML returns empty recommendations | Returns popularity fallback results and warning log for empty ML payload | P |
| T3c | Empty result when fallback empty | Ensure service handles no rows from both ML and fallback | Returns empty recommendations with `source: popularity_fallback` without crashing | P |

## Notes

- This plan reflects the implementation in `backend/src/services/feedService.js` where Redis caching is not part of the current feed path.
- External dependencies are mocked in Jest (`mlClient`, PostgreSQL client, Mongo client, logger).

## Test Allocations

| Test ID | Who created item in test plan | Who is assigned |
|---------|-------------------------------|-----------------|
| T1c | @psyeh8 | |
| T2c | @psyeh8 | |
| T3c | @psyeh8 | |

