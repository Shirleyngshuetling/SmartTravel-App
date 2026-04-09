# Feed Service Test Plan for SmartTravelApp

This document outlines the backend feed service test plan for the recommendation fallback behavior.

- Created by psyew6

## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)

## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| f1    | Fallback on ML error | Valid | `mlGetRecommended` throws, with `city`, `exclude_ids`, `page_size` | Service returns `source=popularity_fallback` and uses city+exclude filtering in fallback query. | P |
| f2    | Fallback on empty ML output | Valid | `mlGetRecommended` returns `recommendations=[]` | Service returns popularity-ranked recommendations from the fallback query. | P |
| f3    | Empty result when both paths empty | Valid | ML errors and fallback query returns no rows | Service returns empty `recommendations` and does not crash. | P |

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| f1    | @psyew6 | @psyew6 |
| f2    | @psyew6 | @psyew6 |
| f3    | @psyew6 | @psyew6 |
