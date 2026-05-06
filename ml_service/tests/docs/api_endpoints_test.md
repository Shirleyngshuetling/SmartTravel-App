# ML Service - API Endpoints Test Plan

This document outlines the test plan for `tests/api/test_main_endpoints.py`, covering all FastAPI routes defined in `app/main.py`.

## Module: `app/main.py` (API routes)

### Overview
FastAPI application exposing feed, destination, tripbag, user, ML job, and weather alert endpoints. The test client disables the lifespan startup handler so no real model is loaded during testing.

### Plan
- All data loaders (`load_places`, `load_users`, `load_feedback`) are patched via `@patch`
- The ML predictor and recommendation core are mocked to return canned responses
- Mongo and Postgres connections are not established during tests
- A lifespan-disabled `TestClient` fixture is shared across all endpoint tests

## Test Plan

| Test ID | Test Name | Function / Route | Purpose | Expected Behaviour |
|---------|-----------|-----------------|---------|-------------------|
| API-01 | `test_get_nearby_endpoint` | `GET /api/destination/nearby` | Verify nearby places are returned | Returns 200 with a list of nearby places |
| API-02 | `test_get_destination_details_endpoint` | `GET /api/destination/details` | Verify details lookup returns correct place | Returns 200 with matching place object |
| API-03 | `test_destination_details_not_found` | `GET /api/destination/details` | Verify missing place returns 404 | Returns 404 for unknown place ID |
| API-04 | `test_search_destination_endpoint` | `GET /api/destination/search` | Verify search filters by city and keyword | Returns 200 with matching results list |
| API-05 | `test_search_destination_not_found` | `GET /api/destination/search` | Verify no-match search returns empty list | Returns 200 with empty results |
| API-06 | `test_related_destinations_endpoint` | `GET /api/destination/related` | Verify related places match tags/cuisine/category | Returns 200 with related place list |
| API-07 | `test_smart_recommend_missing_params` | `GET /api/feed/smart-recommend` | Verify missing required params rejected | Returns 422 Unprocessable Entity |
| API-08 | `test_onboarding_endpoint` | `POST /api/user/onboarding` | Verify binary preference flags are processed | Returns 200 with onboarding result |
| API-09 | `test_root_endpoint` | `GET /` | Verify health check route is reachable | Returns 200 with service status |
| API-10 | `test_get_recommended_endpoint_delegates_to_core` | `GET /api/feed/recommended` | Verify GET recommendation delegates to core handler | Returns 200; core function called once |
| API-11 | `test_post_recommended_endpoint_delegates_to_core` | `POST /api/feed/recommended` | Verify POST recommendation delegates to core handler | Returns 200; core function called once |
| API-12 | `test_recommendation_score_not_found` | `GET /api/feed/score` | Verify 404 when user or place is missing | Returns 404 |
| API-13 | `test_recommendation_score_success` | `GET /api/feed/score` | Verify score returned for valid user + place | Returns 200 with numeric score |
| API-14 | `test_also_added_missing_params_returns_400` | `GET /api/tripbag/also-added` | Verify missing params rejected | Returns 400 Bad Request |
| API-15 | `test_also_added_returns_message_when_no_cooccurrence` | `GET /api/tripbag/also-added` | Verify empty payload when no co-occurrence data | Returns 200 with empty also-added list |
| API-16 | `test_features_aggregate_single_user_success` | `POST /api/ml/features/aggregate` | Verify aggregation succeeds for a single user | Returns 200 with aggregation result |
| API-17 | `test_features_aggregate_single_user_not_found` | `POST /api/ml/features/aggregate` | Verify 404 when user not found | Returns 404 |
| API-18 | `test_features_aggregate_all_users_success` | `POST /api/ml/features/aggregate/all` | Verify all-user aggregation trigger succeeds | Returns 200 |
| API-19 | `test_ml_aggregation_trigger_success` | `POST /api/ml/aggregate` | Verify ML aggregation job starts correctly | Returns 200 with job started status |
| API-20 | `test_ml_aggregation_trigger_conflict` | `POST /api/ml/aggregate` | Verify 409 when aggregation already running | Returns 409 Conflict |
| API-21 | `test_ml_status_endpoints_return_runner_payload` | `GET /api/ml/status/*` | Verify status endpoints reflect runner state | Returns 200 with runner payload |
| API-22 | `test_ml_training_trigger_success` | `POST /api/ml/train` | Verify training job starts correctly | Returns 200 with job started status |
| API-23 | `test_ml_training_trigger_conflict` | `POST /api/ml/train` | Verify 409 when training already running | Returns 409 Conflict |
| API-24 | `test_weather_alerts_invalid_date_returns_400` | `GET /api/weather/alerts` | Verify malformed date rejected | Returns 400 Bad Request |
| API-25 | `test_weather_alerts_empty_city_returns_empty_alerts` | `GET /api/weather/alerts` | Verify empty city returns empty alert list | Returns 200 with empty alerts |
