# SmartTravel Interaction Service Documentation
This document outlines the `interactionService.js` for SmartTravel test plan. It focuses on testing wishlist management and user interaction recording.
- Created by Elizabeth Hickmott (psyeh8) 

## Plan:
- Database safety: Use parameterised queries to prevent SQL injection
- MongoDB safety: Ensure inserts and updates handle errors. 
- Wishlist logic: Test both adding new items and reactivating existing ones. 
- Interaction recording: Test event logging, context enrichment, and feature store update.

## Test Plan: 

| Test ID | Test Name                           | Purpose                                                             | Expected Behaviour                                                                           | Pass (P) /fail (F) |
|---------|-------------------------------------|---------------------------------------------------------------------|----------------------------------------------------------------------------------------------|----------|
| T1d     | Add new wishlist item               | Verify that a new place is added correctly.                         | Returns confirmation message, item stored in tripbag_items.                                  |          |
| T2d     | Add existing wishlist item          | Verify that an existing removed item is re-added.                   | Returns confirmation message, is_removed set to false and user_rating updated.               |          |
| T3d     | Remove wishlist item                | Verify that an item is marked removed.                              | Returns confirmation message, is_removed = true and removed_at updated.                      |          |
| T4d     | Remove non-existent item            | Ensure no error if item does not exist.                             | Returns confirmation message and DB should be unchanged.                                     |          |
| T5d     | Invalid input handling              | Check error handling for invalid IDs.                               | Throws an error.                                                                             |          |
| T6d     | Record valid view event             | Ensure view events are recorded correctly.                          | MongoDB user_interactions collection updated with correct context, metrics, and device info. |          |
| T7d     | Record click event                  | Ensure click events are recorded.                                   | MongoDB updated and avg_click_rate recalculated in feature store.                            |          |
| T8d     | Record with missing optional fields | Verify handling when optional fields are missing.                   | Event still recorded and a default applied for missing fields.                               |          |
| T9d     | Record invalid user/rec IDs         | Ensure service handles unknown IDs.                                 | Event is not recorded and an error should be logged but service does not crash.              |          |
| T10d    | Feature store aggregation           | Verify avg_click_rate calculation                                   | Aggregation correctly calculates clicks/total and updates user_features collection.          |          |
| T11d    | Postgres context retrieval fail     | Simulate Postgres error when fetching travel_date, rank and weather | Event recording continues, context fields set to null and error logged.                      |          |
| T12d    | Mongo insert falure                 | Simulate MongoDB insert error                                       | Error logged but the service does not crash.                                                 |          |

- Will need to mock postgres and mongo clients. 
- Use jest 

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| T1d   | @psyeh8 |  |
| T2d    | @psyeh8 |  |
| T3d    | @psyeh8 |  |
| T4d    | @psyeh8 |  | 
| T5d    | @psyeh8 |  | 
| T6d    | @psyeh8 |  | 
| T7d   | @psyeh8 |  | 
| T8d    | @psyeh8 |  | 
| T9d   | @psyeh8 |  | 
| T10d   | @psyeh8 |  | 
| T11d   | @psyeh8 |  | 
| T12d   | @psyeh8 |  | 