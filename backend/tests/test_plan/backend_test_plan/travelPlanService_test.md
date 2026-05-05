# SmartTravel Travel Plan Service Documentation
This document outlines the `travelPlanService.js` for SmartTravel test plan. It focuses on testing CRUD (create, read, update, delete) operations, database inserts/updates, and error handling.
- Created by Elizabeth Hickmott (psyeh8)

## Plan:
- PostgreSQL: mock the client to test queries without a real database.
- CRUD operations: create, read, update and delete the travel plans.
- Edge cases: Test invalid inputs and missing fields
- SQL injection prevention: Ensure the parameterised queries protect the database.
- Error handling: Ensures the service failures in PostgreSQL 



## Test Plan

| Test ID | Test Name                         | Purpose                                      | Expected Behaviour                                 | Pass (P) /fail (F) |
|---------|-----------------------------------|----------------------------------------------|----------------------------------------------------|--------------------|
| T1e     | Create travel plan valid          | Ensure a travel plan can be created          | Returns newly created plan object with plan_id.    |                    |
| T2e     | Create travel plan missing fields | Test behavior with missing required fields   | Throws error.                                      |                    |
| T3e     | Create travel plan invalid dates  | Check invalid start/end dates                | Throws error.                                      |                    |
| T4e     | Get travel plan valid             | Retrieve an existing travel plan             | Returns the correct travel plan object.            |                    |
| T5e     | Get travel plan nonexistent       | Attempt to retrieve plan that does not exist | Returns null                                       |                    |
| T6e     | Update travel plan valid          | Invalid fields or types                      | Returns the updated travel plan object             |                    |
| T7e     | Update travel plan invalid fields | Attempt to update a non-existent plan        | Throws error                                       |                    |
| T8e     | Update travel plan nonexistent    | Ensure Unauthorised access is blocked        | Throws error                                       |                    |
| T9e     | Delete travel plan valid          | Delete an existing travel plan               | Returns confirmation message                       |                    |
| T10e    | Delete travel plan nonexistent    | Attempt to delete a plan that does not exist | Returns confirmation message/ throw error          |                    |
| T11e    | SQL injection attempt             | Ensure queries are parameterized             | The database should be unchanged, error thrown     |                    |
| T12e    | Database connection failure       | Simulate PostgreSQL connection failure       | Throws error                                       |                    |
| T13e    | Update plan with partial fields   | Update only some of the fields               | Returns the updated test plan with modified fields |                    |

- Will need to mock the database
- Use jest 
- Need to clean after each test due to shared database

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| T1e    | @psyeh8 |  |
| T2e    | @psyeh8 |  |
| T3e    | @psyeh8 |  |
| T4e    | @psyeh8 |  | 
| T5e    | @psyeh8 |  | 
| T6e    | @psyeh8 |  | 
| T7e   | @psyeh8 |  | 
| T8e   | @psyeh8 |  | 
| T9e   | @psyeh8 |  | 
| T10e   | @psyeh8 |  | 
| T11e   | @psyeh8 |  | 
| T12e   | @psyeh8 |  | 
| T13e   | @psyeh8 |  | 