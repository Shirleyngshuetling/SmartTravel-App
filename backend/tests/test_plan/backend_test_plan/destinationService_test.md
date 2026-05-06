# SmartTravel Destination Service Documentation
This document outlines the `destinationService.js` for SmartTravel, including its functionality, secure considerations, and test plans.
- Created by Elizabeth Hickmott (psyeh8)

## Plan:
- Database: PostgreSQL with paramaterised queries to prevent SQL injection
- External APIs: Google Places API is used for enrichment and failures are logged (won't break the service)
- Spatial Queries: PostGIS used for proximity calculations
- Image handling: Images normalised via helper functions 
- Categories: Category types parsed with helper functions 
- Logging : Warnings and errors logged using "logger"

## Service Functions:
|Function| Description                                                                                                                               |
|--------|-------------------------------------------------------------------------------------------------------------------------------------------|
|getDestinationDetails(destinationId) | Fetches detailed destination into from DB, enriches with Google data is avaliable, returns destination details with all available fields. |
|getNearbyDestinations(destinationId) | Retuns destinations within 5km of the source description using PostGIS spatial queries.                                                   |
|searchDestinations(query| Searches for destinations by name and returns an array of matching destination rows (up to 20)                                            |


## Test Plan
| Test ID | Function              | Purpose                                               | Expected Behaviour                                                        | Pass (P) /fail (F) |
|------|-----------------------|-------------------------------------------------------|---------------------------------------------------------------------------|----------|
| T1b  | getDestinationDetails | Fetch the destination from DB correctly               | Returns the destination object with all expected fields.                  |          |
| T2b  | getDestinationDetails | Ensure missing destination returns error              | Throws 'destination not found' error.                                     |          |
| T3b  | getDestinationDetails | Verify google Enrichment                              | Returns object enriched with 'rating', 'price', 'opening_hours', 'image'. |          |
| T4b  | getDestinationDetails | Destination with no DB images                         | Uses google photo as main image.                                          |          |
| T5b  | getNearbyDestinations | Ensure nearby destinations return                     | Returns an array of destinations within 5km.                              |          |
| T6b  | getNearbyDestinations | Verify returns no nearby destinations                 | Returns an empty array.                                                   |          |
| T7b  | getNearbyDestinations | Verfiy returns error with invalid ID                  | Throws an error - 'destination not found'.                                |          |
| T8b  | searchDestinations    | Verifies it can find matching destinations            | Returns array of matching destinations (up to 20).                        |          |
| T9b  | searchDestinations    | Verify that the system searches with case-insensitive | Returns array of matching destinations (up to 20).                        |          |
| T10b | searchDestinations    | No matches as query string is not in db               | Returns an empty array.                                                   |          |
| T11b | getDestinationDetails | Handles Google API failure                            | Returns DB data only, logs the warning.                                   |          |
| T12b | getDestinationDetails | Handles missing optional fields                       | Destination missing fields like category_type or image_urls               |          |


## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| T1b    | @psyeh8 |  |
| T2b    | @psyeh8 |  |
| T3b    | @psyeh8 |  |
| T4b    | @psyeh8 |  | 
| T5b    | @psyeh8 |  | 
| T6b    | @psyeh8 |  | 
| T7b   | @psyeh8 |  | 
| T8b    | @psyeh8 |  | 
| T9b    | @psyeh8 |  | 
| T10b   | @psyeh8 |  | 
| T11b   | @psyeh8 |  | 
| T12b   | @psyeh8 |  | 
