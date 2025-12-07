# SmartTravel ML Service - Test Suite

Comprehensive pytest test suite for the SmartTravel ML API service covering all active modules.

## Test Coverage

**24 tests** covering:
-  FastAPI endpoints (12 tests)
-  Utility functions (3 tests)
-  Data loaders (2 tests)
-  ML predictor interface (6 tests)
-  Error handling and edge cases (1 test)

## Test Structure

```
tests/
├── __init__.py
├── conftest.py               # Shared fixtures and pytest configuration
├── test_main.py              # FastAPI endpoints and utilities (18 tests)
├── test_predictor.py         # DeepFM model inference tests (6 tests)
└── README.md                 # This file
```

### Test Files Overview

**`test_main.py`** (18 tests)
- API endpoint testing for `/api/feed/*`, `/api/destination/*`, `/api/tripbag/*`
- Utility function tests: `sanitize_df`, `determine_season`, `determine_time_of_day`
- Data loader tests: `load_users`, `load_places`, `load_feedback`
- Error handling: 404 responses, invalid parameters, missing users

**`test_predictor.py`** (6 tests)
- Unit tests: Predictor interface validation (4 tests)
- Integration tests: Real model inference (2 tests, conditional on model file existence)
- Tests: `predict_score`, `rank_candidates`, missing features, prediction clipping

**`conftest.py`**
- Shared fixtures: `project_root`, `sample_user_data`, `sample_place_data`, `sample_context`, `mock_predictor`
- Pytest hooks: Auto-marker assignment, custom markers registration

## Running Tests

### Quick Start
```bash
# Run all tests
cd ml_service2
pytest tests/ -v

# Expected output: 24 passed in ~10s
```

### Common Test Commands

```bash
# Run with coverage report
pytest tests/ --cov=app --cov-report=html
# View coverage: open htmlcov/index.html

# Run specific test file
pytest tests/test_main.py -v                    # API endpoint tests
pytest tests/test_predictor.py -v               # ML model tests

# Run specific test
pytest tests/test_main.py::test_sanitize_df -v

# Run tests by marker
pytest tests/ -m unit                           # Unit tests only
pytest tests/ -m integration                    # Integration tests only
pytest tests/ -m api                            # API endpoint tests only

# Show warnings (usually hidden in pytest.ini)
pytest tests/ -o addopts="-v --tb=short" -W default

# Parallel execution (faster)
pytest tests/ -n auto                           # Requires pytest-xdist
```

### Using the Test Runner Script

```bash
# Local test runner (if available)
./ml_service2/run_tests.sh                      # All tests
./ml_service2/run_tests.sh --unit               # Unit tests only
./ml_service2/run_tests.sh --coverage           # With coverage report
./ml_service2/run_tests.sh --verbose            # Detailed output
```

### Docker Test Execution

```bash
# From project root
docker-compose -f docker-compose.test.yml run --rm ml-service-test

# Run all services tests (backend + ML)
docker-compose -f docker-compose.test.yml up --abort-on-container-exit

# Clean up
docker-compose -f docker-compose.test.yml down -v
```

## Test Markers

Tests are organized with pytest markers for selective execution:

### Available Markers

| Marker | Description | Test Count | Run Command |
|--------|-------------|------------|-------------|
| `unit` | Unit tests with mocked dependencies | 4 | `pytest -m unit` |
| `integration` | Integration tests requiring model files | 2 | `pytest -m integration` |
| `api` | FastAPI endpoint tests | 15 | `pytest -m api` |
| `loader` | Data loader tests (users, places, feedback) | 2 | `pytest -m loader` |

### Marker Examples

```bash
# Run only unit tests (fast, no external dependencies)
pytest tests/ -m unit -v

# Run integration tests (requires trained model)
pytest tests/ -m integration -v

# Run all API endpoint tests
pytest tests/ -m api -v

# Combine markers
pytest tests/ -m "unit or api" -v
pytest tests/ -m "not integration" -v        # Skip integration tests
```

## Test Fixtures

Fixtures are defined in `conftest.py` and available to all tests.

### Core Fixtures

| Fixture | Scope | Description |
|---------|-------|-------------|
| `project_root` | session | Path to ml_service2 directory |
| `sample_user_data` | function | Minimal user DataFrame (3 users) |
| `sample_place_data` | function | Minimal POI DataFrame (3 places) |
| `sample_context` | function | Context dict (season, weather, time) |
| `mock_predictor` | function | Mocked DeepFMPredictor for testing |

### test_main.py Fixtures

| Fixture | Description |
|---------|-------------|
| `mock_users_df` | Complete user dataset with all fields |
| `mock_places_df` | Complete POI dataset with features |
| `mock_feedback_df` | Feedback records with ratings |
| `test_client` | FastAPI TestClient for endpoint testing |

### Using Fixtures

```python
def test_example(sample_user_data, mock_predictor):
    """Example test using fixtures."""
    assert len(sample_user_data) == 3
    mock_predictor.predict_score.return_value = 4.5
    score = mock_predictor.predict_score({"user_id": "u001"})
    assert score == 4.5
```

## Test Coverage Status

### Current Coverage

**Module Coverage:**
- `app/main.py`: ~85% (all endpoints, utilities, loaders tested)
- `model/deepfm_predict.py`: ~60% (interface tested, internal logic partially covered)

**Critical Paths Tested:**
-  All API endpoints (`/api/feed/*`, `/api/destination/*`, `/api/tripbag/*`)
-  Data loaders with caching (`load_users`, `load_places`, `load_feedback`)
-  Context helpers (`determine_season`, `determine_time_of_day`, `sanitize_df`)
-  ML predictor interface (`predict_score`, `rank_candidates`)
-  Error handling (404s, invalid params, missing data)

**Not Yet Tested (Future Development):**
-  Other app/ modules (abandonment_detector, clickstream_analyzer, etc.)
-  Data generation scripts (synthetic data generators)
-  Model training pipeline (deepfm_train.py)

### Coverage Goals

- **Current**: 85% for actively used modules 
- **Target**: Maintain 80%+ coverage as new modules are developed
- **Focus**: Prioritize testing actively used code over future development modules

## Writing New Tests

### Test Naming Convention
```python
def test_<function_name>_<scenario>():
    """Test <what is being tested>."""
    # Arrange
    # Act
    # Assert
```

### Example Test Pattern
```python
@patch("app.main.load_places")
def test_endpoint_success(mock_load_places, test_client, mock_places_df):
    """Test successful endpoint response."""
    # Arrange
    mock_load_places.return_value = mock_places_df
    
    # Act
    response = test_client.get("/api/endpoint", params={"city": "London"})
    
    # Assert
    assert response.status_code == 200
    assert "data" in response.json()
```

## Mocking Strategy

### What We Mock

**External Dependencies:**
-  File I/O: `load_users()`, `load_places()`, `load_feedback()` with `@patch`
-  Weather API: `get_weather_for_date()` → Returns mock forecast
-  Events API: `fetch_events_with_fallback()` → Returns empty list
-  ML Model: DeepFMPredictor in API tests → Returns canned scores

**Example Mocking Pattern:**
```python
@patch("app.main.load_places")
@patch("app.main.predictor")
def test_endpoint(mock_predictor, mock_load_places, test_client):
    """Test endpoint with mocked dependencies."""
    # Arrange
    mock_load_places.return_value = pd.DataFrame([...])
    mock_predictor.rank_candidates.return_value = [...]
    
    # Act
    response = test_client.get("/api/feed/recommended", params={...})
    
    # Assert
    assert response.status_code == 200
    mock_predictor.rank_candidates.assert_called_once()
```

### What We DON'T Mock

**Internal Logic (tested directly):**
-  Don't mock: `sanitize_df()`, `determine_season()`, `determine_time_of_day()`
-  Don't mock: Pandas operations (test real transformations)
-  Don't mock: Data validation and sanitization logic

This ensures we test real business logic while avoiding slow external calls.

## Docker Test Execution

The test suite integrates with `docker-compose.test.yml` for containerized testing.

### Docker Compose Test Services

**Services:**
- `ml-service-test`: Runs pytest in isolated container
- `ml-service-api`: Runs ML API server for backend integration tests
- Supporting services: `mongo-test`, `postgres-test`, `redis-test`

### Docker Test Commands

```bash
# Run ML service tests only
docker-compose -f docker-compose.test.yml run --rm ml-service-test

# Run all tests (backend + ML) with dependencies
docker-compose -f docker-compose.test.yml up --abort-on-container-exit

# View logs
docker-compose -f docker-compose.test.yml logs ml-service-test

# Clean up containers and volumes
docker-compose -f docker-compose.test.yml down -v
```

### Docker Test Configuration

The test container is configured in `docker-compose.test.yml`:
```yaml
ml-service-test:
  build: ./ml_service2
  command: pytest tests/ -v --tb=short --color=yes
  environment:
    - PYTEST_RUNNING=1
  volumes:
    - ./ml_service2:/app
  working_dir: /app
```

## Warning Fixes

**Recent Improvements:**
-  Fixed FastAPI deprecation: Migrated from `@app.on_event("startup")` to lifespan handler
-  Fixed Pandas performance warnings: Eliminated DataFrame fragmentation (~51 warnings removed)
-  Fixed NumPy deprecation: Updated scalar conversion to use `.item()` method

**Result:** Reduced from **56 warnings** to **2 warnings** (external Google Protocol Buffers library only)

Run tests with warnings visible:
```bash
pytest tests/ -o addopts="-v --tb=short" -W default
```

## Troubleshooting

### Common Issues

**1. Import Errors**
```bash
# Error: ModuleNotFoundError: No module named 'app'
# Solution: Tests add PROJECT_ROOT to sys.path automatically
# Verify: pytest tests/ --collect-only
```

**2. Mock Not Applied**
```python
#  Wrong: @patch("load_places")
#  Correct: @patch("app.main.load_places")
# Rule: Patch where it's imported, not where it's defined
```

**3. Missing Test Dependencies**
```bash
# Error: ModuleNotFoundError: No module named 'pytest'
# Solution: Install test dependencies
pip install -r requirements.txt -r requirements-test.txt
```

**4. Model File Not Found (Integration Tests)**
```bash
# Integration tests skip automatically if model file missing
# Expected: 4 unit tests pass, 2 integration tests skipped
# To enable: Train model and place in model/saved_models/
```

**5. FastAPI TestClient Hanging**
```bash
# Issue: Test hangs on first API call
# Solution: Ensure lifespan handler completes
# Check: Model loads successfully in startup logs
```

## Adding New Tests

### Quick Start Template

```python
"""Test for new feature."""
import pytest
from unittest.mock import patch, MagicMock

@pytest.mark.unit
def test_new_feature(sample_user_data):
    """Test new feature description."""
    # Arrange
    input_data = sample_user_data
    
    # Act
    result = your_function(input_data)
    
    # Assert
    assert result is not None
    assert len(result) > 0
```

### Test Naming Conventions

- **File**: `test_<module_name>.py` (e.g., `test_main.py`)
- **Function**: `test_<function>_<scenario>` (e.g., `test_endpoint_returns_200`)
- **Markers**: Add `@pytest.mark.unit`, `@pytest.mark.api`, or `@pytest.mark.integration`

### Best Practices

1. **Arrange-Act-Assert Pattern**: Structure all tests clearly
2. **One Assertion Per Test**: Focus on testing one behavior
3. **Use Fixtures**: Reuse test data with fixtures
4. **Mock External Calls**: Keep tests fast and deterministic
5. **Descriptive Names**: Test names should explain what's being tested

## Future Test Development

As new modules become active, add tests for:

-  `app/abandonment_detector.py` → `test_abandonment_detector.py`
-  `app/clickstream_analyzer.py` → `test_clickstream_analyzer.py`
-  `app/context_reranker.py` → `test_context_reranker.py`
-  `app/feedback_learner.py` → `test_feedback_learner.py`
-  `app/monitoring.py` → `test_monitoring.py`

**Current Focus:** Maintain test coverage for actively used modules (`main.py`, `deepfm_predict.py`)

## Resources

- [Pytest Documentation](https://docs.pytest.org/)
- [FastAPI Testing Guide](https://fastapi.tiangolo.com/tutorial/testing/)
- [pytest-mock Plugin](https://pytest-mock.readthedocs.io/)
- [Pytest Markers Documentation](https://docs.pytest.org/en/stable/example/markers.html)
- [FastAPI Testing](https://fastapi.tiangolo.com/tutorial/testing/)
- [pytest-cov](https://pytest-cov.readthedocs.io/)
- [unittest.mock](https://docs.python.org/3/library/unittest.mock.html)
