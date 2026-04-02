# SmartTravel ML Service - Test Suite

Pytest test suite for the SmartTravel ML API service.

## Test Structure

```
tests/
├── __init__.py
├── conftest.py                    # Shared fixtures and pytest configuration
├── api/
│   └── test_main_endpoints.py    # FastAPI endpoint tests
├── unit/                         # app/ model/ data/ module unit tests
│   ├── test_context_builder.py
│   ├── test_deepfm_feature_encoder.py
│   ├── test_deepfm_finetune.py
│   ├── test_deepfm_model_loader.py
│   ├── test_deepfm_predictor.py
│   ├── test_deepfm_tag_matcher.py
│   ├── test_deepfm_train.py
│   ├── test_feature_aggregator.py
│   ├── test_feature_store_document_builder.py
│   ├── test_feature_store_event_processor.py
│   ├── test_feature_store_rollups.py
│   ├── test_feature_store_scoring.py
│   ├── test_main_utils_and_services.py
│   ├── test_model_utils.py
│   ├── test_db_connect.py
│   ├── test_place_service.py
│   ├── test_recommendation_service.py
│   ├── test_weighted_deepfm.py
│   ├── test_weighted_embedding.py
│   ├── test_tripbag_service.py
│   ├── test_user_service.py
│   ├── test_ensemble_predict.py
│   ├── test_tune_alpha.py
│   ├── test_xgboost_config.py
│   ├── test_xgboost_predict.py
│   ├── test_xgboost_train.py
│   ├── test_weather_alert_service.py
│   ├── test_data_shared.py        # tag_matching, label_derivation
│   ├── test_data_deepfm.py        # DeepFM data pipeline
│   ├── test_data_xgboost.py       # XGBoost data pipeline
│   ├── test_build_deepfm_data.py  # DeepFM build orchestrator
│   ├── test_build_xgboost_data.py # XGBoost build orchestrator
│   ├── test_data_merge.py         # Merge pipeline
│   ├── test_data_synthetic.py     # Synthetic data generation
│   ├── test_data_fetch_runtime.py # Weather router, cache
│   └── test_training_merge_overpass_wikidata.py # Overpass/Wikidata training merge
├── integration/                  # model integration smoke tests
│   └── test_predictor.py         # DeepFM integration smoke tests
├── docs/                         # Per-file test plan documents
└── README.md
```
---

## Test Documents

Individual test plans with Test ID tables are in [`docs/`](docs/).

| Test File | Document | Tests | Covers |
|-----------|----------|-------|--------|
| `api/test_main_endpoints.py` | [api_endpoints_test.md](docs/api_endpoints_test.md) | 25 | All FastAPI routes |
| `unit/test_context_builder.py` | [context_builder_test.md](docs/context_builder_test.md) | 3 | `app/utils/context_builder.py` |
| `unit/test_feature_aggregator.py` | [feature_aggregator_test.md](docs/feature_aggregator_test.md) | 6 | `app/feature_aggregator.py` |
| `unit/test_feature_store_document_builder.py` | [feature_store_document_builder_test.md](docs/feature_store_document_builder_test.md) | 3 | `app/feature_store/document_builder.py` |
| `unit/test_feature_store_event_processor.py` | [feature_store_event_processor_test.md](docs/feature_store_event_processor_test.md) | 3 | `app/feature_store/event_processor.py` |
| `unit/test_feature_store_rollups.py` | [feature_store_rollups_test.md](docs/feature_store_rollups_test.md) | 3 | `app/feature_store/cooccurrence.py`, `poi_stats.py` |
| `unit/test_feature_store_scoring.py` | [feature_store_scoring_test.md](docs/feature_store_scoring_test.md) | 5 | `app/feature_store/scoring.py` |
| `unit/test_main_utils_and_services.py` | [main_utils_and_services_test.md](docs/main_utils_and_services_test.md) | 14 | `app/main.py` utility helpers |
| `unit/test_place_service.py` | [place_service_test.md](docs/place_service_test.md) | 5 | `app/services/place_service.py` |
| `unit/test_recommendation_service.py` | [recommendation_service_test.md](docs/recommendation_service_test.md) | 6 | `app/services/recommendation_service.py` |
| `unit/test_tripbag_service.py` | [tripbag_service_test.md](docs/tripbag_service_test.md) | 4 | `app/services/tripbag_service.py` |
| `unit/test_user_service.py` | [user_service_test.md](docs/user_service_test.md) | 4 | `app/services/user_service.py` |
| `unit/test_weather_alert_service.py` | [weather_alert_service_test.md](docs/weather_alert_service_test.md) | 3 | `app/services/weather_alert_service.py` |
| `unit/test_deepfm_predictor.py` | [deepfm_predictor_test.md](docs/deepfm_predictor_test.md) | 7 | `model/deepfm_predict.py` core logic |
| `unit/test_deepfm_feature_encoder.py` | [deepfm_feature_encoder_test.md](docs/deepfm_feature_encoder_test.md) | 5 | `model/deepfm/feature_encoder.py` |
| `unit/test_deepfm_tag_matcher.py` | [deepfm_tag_matcher_test.md](docs/deepfm_tag_matcher_test.md) | 4 | `model/deepfm/tag_matcher.py` |
| `unit/test_deepfm_model_loader.py` | [deepfm_model_loader_test.md](docs/deepfm_model_loader_test.md) | 6 | `model/deepfm/model_loader.py` helper methods |
| `unit/test_deepfm_train.py` | [deepfm_train_test.md](docs/deepfm_train_test.md) | 1 | `model/deepfm_train.py` guard behavior |
| `unit/test_deepfm_finetune.py` | [deepfm_finetune_test.md](docs/deepfm_finetune_test.md) | 2 | `model/deepfm_finetune.py` guard behavior |
| `unit/test_model_utils.py` | [model_utils_test.md](docs/model_utils_test.md) | 4 | `model/utils.py` |
| `unit/test_db_connect.py` | [db_connect_test.md](docs/db_connect_test.md) | 4 | `database/db_connect.py` |
| `unit/test_weighted_embedding.py` | [weighted_embedding_test.md](docs/weighted_embedding_test.md) | 4 | `model/weighted_embedding.py` |
| `unit/test_weighted_deepfm.py` | [weighted_deepfm_test.md](docs/weighted_deepfm_test.md) | 5 | `model/weighted_deepfm.py` helper methods |
| `unit/test_ensemble_predict.py` | [ensemble_predict_test.md](docs/ensemble_predict_test.md) | 4 | `model/ensemble_predict.py` |
| `unit/test_tune_alpha.py` | [tune_alpha_test.md](docs/tune_alpha_test.md) | 7 | `model/tune_alpha.py` |
| `unit/test_xgboost_config.py` | [xgboost_config_test.md](docs/xgboost_config_test.md) | 3 | `model/xgboost_config.py` |
| `unit/test_xgboost_predict.py` | [xgboost_predict_test.md](docs/xgboost_predict_test.md) | 5 | `model/xgboost_predict.py` |
| `unit/test_xgboost_train.py` | [xgboost_train_test.md](docs/xgboost_train_test.md) | 6 | `model/xgboost_train.py` |
| `integration/test_predictor.py` | [predictor_test.md](docs/predictor_test.md) | 2 | Real-model DeepFM integration smoke |

---

## Data Pipeline Test Documents

Test plans for the data/ module covering data fetching, synthetic generation, merge pipelines, and shared utilities.

| Test File | Document | Tests | Covers |
|-----------|----------|-------|--------|
| `unit/test_data_shared.py` | [data_shared_test.md](docs/data_shared_test.md) | 20 | `data/shared/tag_matching.py`, `data/shared/label_derivation.py` |
| `unit/test_data_deepfm.py` | [data_deepfm_test.md](docs/data_deepfm_test.md) | 22 | `data/deepfm/mongo_fetchers.py`, `postgres_fetchers.py`, `row_assembly.py`, `synthetic_merge.py` |
| `unit/test_data_xgboost.py` | [data_xgboost_test.md](docs/data_xgboost_test.md) | 8 | `data/xgboost/mongo_fetchers.py` |
| `unit/test_build_deepfm_data.py` | [build_deepfm_data_test.md](docs/build_deepfm_data_test.md) | 3 | `data/build_deepfm_data.py` orchestrator flow |
| `unit/test_build_xgboost_data.py` | [build_xgboost_data_test.md](docs/build_xgboost_data_test.md) | 3 | `data/build_xgboost_data.py` orchestrator flow |
| `unit/test_data_merge.py` | [data_merge_test.md](docs/data_merge_test.md) | 29 | `data/merge/loaders.py`, `merger.py`, `feature_engineering.py`, `validation.py`, `output.py` |
| `unit/test_data_synthetic.py` | [data_synthetic_test.md](docs/data_synthetic_test.md) | 33 | `data/synthetic/users/`, `behavior/`, `calibration/`, `shared/` |
| `unit/test_data_fetch_runtime.py` | [data_fetch_runtime_test.md](docs/data_fetch_runtime_test.md) | 10 | `data/data_fetch/runtime/weather_router.py`, `cache.py` |
| `unit/test_training_merge_overpass_wikidata.py` | [training_merge_overpass_wikidata_test.md](docs/training_merge_overpass_wikidata_test.md) | 14 | `data/data_fetch/training/merge_overpass_wikidata.py` |

---

## Running Tests

```bash
cd ml_service

# All tests
pytest tests/ -v

# By subdirectory
pytest tests/unit/ -v
pytest tests/api/ -v
pytest tests/integration/ -v

# By marker
pytest tests/ -m unit
pytest tests/ -m integration       # requires trained model file
pytest tests/ -m "not integration"

# With coverage
pytest tests/ --cov=app --cov=data --cov-report=html
```

---

## Test Markers

| Marker | Description |
|--------|-------------|
| `unit` | Unit tests with mocked dependencies |
| `integration` | Integration tests requiring model files — skipped automatically if absent |
| `api` | FastAPI endpoint tests |
| `loader` | Data loader tests |
| `data` | Data pipeline tests (planned) |

---

## Shared Fixtures (`conftest.py`)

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

## Adding New Tests

1. Create `tests/unit/test_<module_name>.py` for unit tests, or `tests/integration/test_<module_name>.py` for integration/smoke tests
2. Create a matching `tests/docs/<module_name>_test.md` following the format of any existing doc in `docs/`
3. Add a row to the **Test Documents** table above

### Naming conventions

- File: `test_<module_name>.py`
- Function: `test_<function>_<scenario>`
- Marker: `@pytest.mark.unit`, `@pytest.mark.api`, or `@pytest.mark.integration`

---

## Planned Tests

| Module | Test file | Doc |
|--------|-----------|-----|
| `model/deepfm/` helpers | `test_deepfm_helpers.py` | `docs/deepfm_helpers_test.md` |
| `data/data_fetch/training/fetch_overpass.py` | `test_training_fetch_overpass.py` | `docs/training_fetch_overpass_test.md` |
| `data/data_fetch/training/fetch_wikidata.py` | `test_training_fetch_wikidata.py` | `docs/training_fetch_wikidata_test.md` |
| `data/data_fetch/training/add_google_place_id.py` | `test_training_add_google_place_id.py` | `docs/training_add_google_place_id_test.md` |

---

## Troubleshooting

**`ModuleNotFoundError: No module named 'app'`**
Tests add `PROJECT_ROOT` to `sys.path` automatically. Run `pytest tests/ --collect-only` to verify.

**Mock not applied**
Patch where the symbol is *imported*, not where it is *defined* (e.g. `@patch("app.main.load_places")` not `@patch("app.utils.load_places")`).

**Missing dependencies**
```bash
pip install -r requirements.txt -r requirements-test.txt
```

**Integration tests skipped**
Expected when no model file is present. Place a trained model in `model/saved_models/` to enable them.
