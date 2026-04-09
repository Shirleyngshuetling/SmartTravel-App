# Feed Service Test Plan for SmartTravelApp

This document outlines the backend feed service test plan for the recommendation fallback behavior.

- Created by psyew6

## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)

## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| T1c    | Fallback on ML error | Valid | `mlGetRecommended` throws, with `city`, `exclude_ids`, `page_size` | Service returns `source=popularity_fallback` and uses city + exclude filtering in fallback query. | P |
| T2c    | Fallback on empty ML output | Valid | `mlGetRecommended` returns `recommendations=[]` | Service returns popularity-ranked recommendations from the fallback query. | P |
| T3c    | Empty result when both paths empty | Valid | ML errors and fallback query returns no rows | Service returns empty `recommendations` and does not crash. | P |

Reference implementation:
- Service: `backend/src/services/feedService.js`
- Tests: `backend/tests/services/feedService.test.js`

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| T1c    | @psyew6 | @psyew6 |
| T2c    | @psyew6 | @psyew6 |
| T3c    | @psyew6 | @psyew6 |
