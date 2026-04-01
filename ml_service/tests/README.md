# SmartTravel ML Service - Test Suite

Comprehensive pytest test suite for the SmartTravel ML API service covering all active modules.

## Test Coverage

The suite covers:
- FastAPI endpoints
- Service and utility helpers
- Training/data-processing scripts
- Predictor and ensemble behavior
- Error handling and fallback logic

## Test Structure

```
tests/
├── __init__.py
├── conftest.py                    # Shared fixtures and pytest configuration
├── api/
│   └── test_main_endpoints.py    # FastAPI endpoint tests
├── unit/
│   ├── test_context_builder.py
│   ├── test_main_utils_and_services.py
│   ├── test_place_service.py
│   ├── test_recommendation_service.py
│   ├── test_tripbag_service.py
│   ├── test_user_service.py
│   └── test_weather_alert_service.py
├── test_predictor.py
└── README.md                     
```
---

## Test Files Overview

### `api/test_main_endpoints.py` (26 tests)

FastAPI endpoint tests. Uses a lifespan-disabled `TestClient` fixture so the full model stack is mocked.

| Test | Description |
|------|-------------|
| `test_get_nearby_endpoint` | `/api/destination/nearby` returns nearby places |
| `test_get_destination_details_endpoint` | `/api/destination/details` returns matching place |
| `test_destination_details_not_found` | Returns 404 for unknown place |
| `test_search_destination_endpoint` | `/api/destination/search` filters by city + keyword |
| `test_search_destination_not_found` | Returns empty list when no match |
| `test_related_destinations_endpoint` | `/api/destination/related` matches tags/cuisine/category |
| `test_smart_recommend_missing_params` | Returns 422 when required params absent |
| `test_onboarding_endpoint` | `/api/user/onboarding` processes binary preference flags |
| `test_root_endpoint` | Root `/` returns health check |
| `test_get_recommended_endpoint_delegates_to_core` | GET `/api/feed/recommended` delegates correctly |
| `test_post_recommended_endpoint_delegates_to_core` | POST `/api/feed/recommended` delegates correctly |
| `test_recommendation_score_not_found` | Returns 404 when user or place missing |
| `test_recommendation_score_success` | Returns score for valid user+place |
| `test_also_added_missing_params_returns_400` | `/api/tripbag/also-added` returns 400 without params |
| `test_also_added_returns_message_when_no_cooccurrence` | Returns empty payload for no co-occurrence |
| `test_features_aggregate_single_user_success` | `/api/ml/features/aggregate` works for single user |
| `test_features_aggregate_single_user_not_found` | Returns 404 when user not found |
| `test_features_aggregate_all_users_success` | `/api/ml/features/aggregate/all` triggers successfully |
| `test_ml_aggregation_trigger_success` | ML aggregation job starts correctly |
| `test_ml_aggregation_trigger_conflict` | Returns 409 when aggregation already running |
| `test_ml_status_endpoints_return_runner_payload` | Status endpoints return runner state |
| `test_ml_training_trigger_success` | ML training job starts correctly |
| `test_ml_training_trigger_conflict` | Returns 409 when training already running |
| `test_weather_alerts_invalid_date_returns_400` | Returns 400 for malformed date |
| *(+ 2 more)* | Additional edge-case coverage |

---

### `unit/test_context_builder.py` (3 tests)

Tests for `app.context_builder` — builds context dicts used by ranking.

| Test | Description |
|------|-------------|
| `test_build_context_single_day_uses_weather_forecast` | Single-day context uses real weather forecast |
| `test_build_context_range_uses_monthly_average_and_fallback_when_weather_missing` | Date-range context falls back to monthly averages |
| `test_build_context_for_tripbag_uses_fallback_on_weather_error` | Tripbag context falls back gracefully on weather error |

---

### `unit/test_main_utils_and_services.py` (17 tests)

Unit tests for utility and service helpers in `app.main`.

| Test | Description |
|------|-------------|
| `test_sanitize_df` | DataFrame sanitization removes nulls and bad types |
| `test_determine_season` | Season detection from month |
| `test_determine_time_of_day` | Time-of-day bucketing |
| `test_dedupe_ranked_results_preserves_first_seen_order` | Deduplication keeps first occurrence |
| `test_expand_swipe_preferences_builds_fine_grained_flags` | Swipe prefs expand to binary feature flags |
| `test_expand_swipe_preferences_noop_when_already_expanded` | No double-expansion |
| `test_build_travel_plan_onboarding_wants_varlen_from_binary_flags` | Onboarding builds varlen want-list |
| `test_apply_learned_features_sets_empty_when_no_feature_store_docs` | Empty feature store returns empty features |
| `test_apply_learned_features_combines_general_and_plan_docs` | General + plan docs merged correctly |
| `test_load_user_for_recommendation_sets_default_wants_without_plan` | Defaults applied when no plan |
| `test_load_user_for_recommendation_merges_plan_preferences` | Plan preferences merged into user row |
| `test_apply_event_boost_applies_category_weight_and_resorts` | Event boost re-weights and re-sorts candidates |
| `test_thompson_resample_blends_prediction_and_affinity` | Thompson sampling blends score and affinity |
| `test_get_weather_alert_label_uses_template_for_significant_weather` | Alert label template applied for significant weather |
| *(+ 3 more)* | Additional helper coverage |

---

### `unit/test_place_service.py` (5 tests)

Tests for `app.place_service`.

| Test | Description |
|------|-------------|
| `test_get_destination_details_returns_match_and_none_for_unknown` | Details lookup returns match or None |
| `test_get_nearby_returns_records_for_city` | Nearby query filters by city |
| `test_search_destination_filters_city_and_keyword_with_limit` | Search respects city, keyword, and limit |
| `test_get_related_destinations_matches_tag_cuisine_or_category` | Related uses tag/cuisine/category overlap |
| `test_get_related_destinations_returns_empty_when_city_not_found` | Returns empty for unknown city |

---

### `unit/test_recommendation_service.py` (6 tests)

Tests for `app.recommendation_service`.

| Test | Description |
|------|-------------|
| `test_prepare_candidates_filters_excluded_ids_and_dedupes` | Excluded IDs removed before ranking |
| `test_rank_cold_start_sorts_by_popularity_and_scales_prediction` | Cold-start path sorts by popularity |
| `test_rank_with_ensemble_uses_predictor_when_available` | Uses ensemble predictor when loaded |
| `test_rank_with_ensemble_uses_deepfm_fallback_when_predictor_none` | Falls back to DeepFM when predictor is None |
| `test_load_behavioral_features_reads_feature_store_and_poi_ctr` | Reads feature store + POI CTR correctly |
| `test_load_thompson_doc_prefers_plan_doc_then_fallback_to_behavioral` | Thompson doc prefers plan, falls back to behavioral |

---

### `unit/test_tripbag_service.py` (4 tests)

Tests for `app.tripbag_service`.

| Test | Description |
|------|-------------|
| `test_smart_recommend_returns_none_when_saved_places_not_found` | Returns None when no saved places |
| `test_smart_recommend_returns_ranked_payload_on_success` | Returns ranked payload on success |
| `test_also_added_returns_empty_when_no_cooccurrence` | Returns empty list for no co-occurrence |
| `test_also_added_returns_ranked_payload_when_cooccurrence_exists` | Returns ranked payload for co-occurrence |

---

### `unit/test_user_service.py` (4 tests)

Tests for `app.user_service`.

| Test | Description |
|------|-------------|
| `test_load_user_from_postgres_returns_defaults_for_null_age_and_price` | Null age/price replaced with defaults |
| `test_load_user_from_postgres_returns_none_when_missing` | Returns None for unknown user |
| `test_load_plan_preferences_from_postgres_maps_bools_to_binary_flags` | Boolean columns mapped to binary flags |
| `test_load_excluded_place_ids_merges_tripbag_and_plan_ids` | Tripbag + plan IDs merged for exclusion |

---

### `unit/test_weather_alert_service.py` (3 tests)

Tests for `app.weather_alert_service`.

| Test | Description |
|------|-------------|
| `test_get_weather_alerts_raises_on_invalid_date` | Raises on malformed date string |
| `test_get_weather_alerts_returns_alerts_with_predictor` | Returns alert list when weather is significant |
| `test_get_weather_alerts_returns_empty_for_non_significant_weather` | Returns empty list for mild weather |

---

### `test_predictor.py` (6 tests)

| Test | Description |
|------|-------------|
| `test_predict_score` | `predict_score` returns valid float |
| `test_rank_candidates` | `rank_candidates` returns sorted list |
| `test_missing_features` | Missing features handled gracefully |
| `test_prediction_clipping` | Score is clipped to valid range |
| *(2 integration)* | Real model inference — skipped if model file absent |

---

### `conftest.py`

Shared fixtures available to all tests.

| Fixture | Scope | Description |
|---------|-------|-------------|
| `project_root` | session | Path to `ml_service/` directory |
| `sample_user_data` | function | Minimal user DataFrame (3 users) |
| `sample_place_data` | function | Minimal POI DataFrame (3 places) |
| `sample_context` | function | Context dict (season, weather, time) |
| `mock_predictor` | function | Mocked DeepFMPredictor |
| `mock_places_df` | function | Full POI dataset with features |
| `mock_feedback_df` | function | Feedback records with ratings |
| `test_client` | function | FastAPI TestClient (lifespan disabled) |

---

## Running Tests

```bash
# Run all tests
cd ml_service
pytest tests/ -v

# Run by file
pytest tests/api/test_main_endpoints.py -v
pytest tests/unit/test_place_service.py -v
pytest tests/test_predictor.py -v

# Run by marker
pytest tests/ -m unit           # unit tests only
pytest tests/ -m integration    # integration tests (requires model file)
pytest tests/ -m api            # API endpoint tests only
pytest tests/ -m "not integration"  # skip integration tests

# With coverage
pytest tests/ --cov=app --cov-report=html
# open htmlcov/index.html

# Parallel (requires pytest-xdist)
pytest tests/ -n auto
```

---

## Test Markers

| Marker | Description |
|--------|-------------|
| `unit` | Unit tests with mocked dependencies |
| `integration` | Integration tests requiring model files |
| `api` | FastAPI endpoint tests |
| `loader` | Data loader tests (users, places, feedback) |

---

## Mocking Strategy

**What we mock:**
- File I/O: `load_users()`, `load_places()`, `load_feedback()` via `@patch`
- Weather API: `get_weather_for_date()` → mock forecast
- Events API: `fetch_events_with_fallback()` → empty list
- ML Model: DeepFMPredictor → canned scores
- Postgres/Mongo connections: cursor/connection mocks

**What we don't mock:**
- `sanitize_df()`, `determine_season()`, `determine_time_of_day()` — tested directly
- Pandas operations — real transformations
- Data validation and sanitization logic

**Patch target rule:** Always patch where the symbol is *imported*, not where it is *defined*.
```python
# Wrong
@patch("app.services.load_places")
# Correct
@patch("app.main.load_places")
```

---

## Planned / Future Tests

The following modules are not yet covered and are candidates for future test files:

| Module | Planned file |
|--------|-------------|
| `model/deepfm_predict.py` (internals) | extend `test_predictor.py` |
| `model/ensemble_predict.py` | `test_ensemble_predict.py` |
| `model/xgboost_predict.py` | `test_xgboost_predict.py` |
| `model/xgboost_train.py` | `test_xgboost_train.py` |
| `training/build_xgboost_data.py` | `test_build_xgboost_data.py` |
| `training/fetch_overpass.py` | `test_training_fetch_overpass.py` |
| `training/fetch_wikidata.py` | `test_training_fetch_wikidata.py` |
| `training/merge_overpass_wikidata.py` | `test_training_merge_overpass_wikidata.py` |
| `training/add_google_place_id.py` | `test_training_add_google_place_id.py` |
| `training/tune_alpha.py` | `test_tune_alpha.py` |
| `app/deepfm_helpers.py` | `test_deepfm_helpers.py` |
| `app/feature_aggregator.py` | `test_feature_aggregator.py` |
| `app/model_utils.py` | `test_model_utils.py` |
| `app/abandonment_detector.py` | `test_abandonment_detector.py` |
| `app/clickstream_analyzer.py` | `test_clickstream_analyzer.py` |

---

## Troubleshooting

**`ModuleNotFoundError: No module named 'app'`**
Tests add `PROJECT_ROOT` to `sys.path` automatically. Run `pytest tests/ --collect-only` to verify collection works.

**Mock not applied**
Patch where the symbol is imported, not defined. See the patch target rule above.

**Missing test dependencies**
```bash
pip install -r requirements.txt -r requirements-test.txt
```

**Integration tests skipped**
Expected behaviour when model file is absent. Place trained model in `model/saved_models/` to enable them.

**FastAPI TestClient hanging**
Ensure the lifespan handler completes. The `test_client` fixture disables lifespan for unit/API tests.

---

## Resources

- [Pytest Documentation](https://docs.pytest.org/)
- [FastAPI Testing Guide](https://fastapi.tiangolo.com/tutorial/testing/)
- [pytest-mock Plugin](https://pytest-mock.readthedocs.io/)
- [unittest.mock](https://docs.python.org/3/library/unittest.mock.html)
- [pytest-cov](https://pytest-cov.readthedocs.io/)
