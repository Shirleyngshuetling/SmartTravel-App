# SmartTravel Feed Service Documentation
This document outlines the `feedService.js` for SmartTravel test plan. It focuses on testing ML recommendations, caching, database inserts, enrichment, and logging.
- Created by Elizabeth Hickmott (psyeh8)

## Plan:
- Caching: Redis is used to cache recommendations for 30 mins. 
- ML service integration: Mock mlGetRecommended to simulate valid and empty recommendations. 
- Database insert: Postgre SQL inserts recommendations and recommendation_places are tested. 
- Mongo Logging: Ensure recommendation_logs are inserted correctly and errors should break the service. 
- Data enrichment: Recommendations are enriched with place details from Postgres. 
- Error Handling: Ensures service handles failures in ML, Redis, Postgres or Mongo.

## Test Plan: 
| Test ID | Test Name                      | Purpose                                                                      | Expected Behaviour                                                               | Pass (P) /fail (F) |
|---------|--------------------------------|------------------------------------------------------------------------------|----------------------------------------------------------------------------------|----------|
| T1c     | Cache hit                      | Ensures Redis cache returns recommendations                                  | Returns cached payload without calling ML service.                               |          |
| T2c     | Cache miss                     | Ensure ML service is called when cache empty                                 | Calls mlGetRecommended and returns enriched payload.                             |          |
| T3c     | Ml returns empty               | Handles empty ML response                                                    | Throws "ML service returned no recommendations".                                 |          |
| T4c     | User missing in Postgres       | Verify it skips postgres insert if user is not found                         | Logs warning and does not insert - service should still return recommendations   |          |
| T5c     | Postgres insert failure        | Verify it handles insert errors                                              | Roll back should occur, error logged, service returns recomendations.            |          |
| T6c     | Mongo insert failure           | Verify it handles Mongo logging errors                                       | Logs error but service should not crash and recommendations should still return. |          |
| T7c     | Enrichment with place details  | Verfiy Postgres enrichment works.                                            | Each ML recommendation enriched with the correct details of the place.           |          |
| T8c     | Recommendation caching         | Verify that caching is after enrichment                                      | Redis setex called with correct key and payload.                                 |          |
| T9c     | Redis failure                  | Verify Redis handles get/set errors                                          | Logs error but service should still continue as per usual.                       |          |
| T10c    | Context hash uniqueness        | Verify the cache key unqiueness for same user/date/city                      | Different travel_data or city should produce a different cache key.              |          |
| T11c    | Recommendation item confidence | Verify the confidence score is merged correctly.                             | Prediction/score in preserved in final recommendations.                          |          |
| T12c    | Multiple places with failures  | Verify the function can handle partial postgre failures                      | Should skip the place logs warning and rest of recommendations are processed.    |          |
| T13c    | Integration path               | Verify the full flow with Redis miss, Postgres insert, mondo log, enrichment | Returns the fully enriched recommendation payload.                               |

- Will need to mock external dependencies 
- Use jest 


## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| T1c    | @psyeh8 |  |
| T2c    | @psyeh8 |  |
| T3c    | @psyeh8 |  |
| T4c    | @psyeh8 |  | 
| T5c    | @psyeh8 |  | 
| T6c    | @psyeh8 |  | 
| T7c   | @psyeh8 |  | 
| T8c    | @psyeh8 |  | 
| T9c   | @psyeh8 |  | 
| T10c   | @psyeh8 |  | 
| T11c   | @psyeh8 |  | 
| T12c   | @psyeh8 |  | 
| T13c   | @psyeh8 |  | 

