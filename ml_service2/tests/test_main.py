"""test_main - Pytest Suite for SmartTravel ML API
==================================================

Test coverage for main.py endpoints and utility functions.

Test Categories
---------------
- Data loaders (users, places, feedback)
- Context helpers (season, time_of_day)
- FastAPI endpoints (feed, destination, tripbag)
- Error handling and edge cases

Fixtures
--------
- mock_users_df: Sample user data
- mock_places_df: Sample POI data
- test_client: FastAPI TestClient for API testing
- mock_predictor: Mocked DeepFMPredictor

Run Tests
---------
    pytest tests/test_main.py -v
    pytest tests/test_main.py -v --cov=app.main
"""

import pytest
from datetime import datetime
from unittest.mock import patch, MagicMock
import pandas as pd
import numpy as np
from fastapi.testclient import TestClient

# Import the app and utilities to test
import sys
from pathlib import Path

# Add project root to path
TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.main import (
    app,
    sanitize_df,
    determine_season,
    determine_time_of_day,
    load_places,
)


# ==========================================================
# FIXTURES
# ==========================================================


@pytest.fixture
def mock_users_df():
    """Sample user DataFrame for testing."""
    return pd.DataFrame(
        {
            "user_id": ["u001", "u002", "u003"],
            "home_city": ["London", "Manchester", "Edinburgh"],
            "age": [25, 35, 45],
            "travel_style": ["adventure", "relaxation", "culture"],
        }
    )


@pytest.fixture
def mock_places_df():
    """Sample POI DataFrame for testing."""
    return pd.DataFrame(
        {
            "osm_id": ["123", "456", "789"],
            "name": ["Tower Bridge", "Big Ben", "British Museum"],
            "category": ["attraction", "attraction", "museum"],
            "category_type": ["tourism", "tourism", "culture"],
            "city": ["London", "London", "London"],
            "latitude": [51.5055, 51.5007, 51.5194],
            "longitude": [-0.0754, -0.1246, -0.1270],
            "popularity_score": [9.5, 9.8, 9.2],
            "tag_museum": [0, 0, 1],
            "tag_bridge": [1, 0, 0],
            "is_outdoor": [1, 1, 0],
            "cuisine_british": [0, 0, 0],
        }
    )


@pytest.fixture
def mock_feedback_df():
    """Sample feedback DataFrame for testing."""
    return pd.DataFrame(
        {
            "user_id": ["u001", "u002"],
            "place_id": ["123", "456"],
            "rating": [4.5, 5.0],
            "timestamp": [datetime.now(), datetime.now()],
        }
    )


@pytest.fixture
def test_client():
    """FastAPI TestClient for endpoint testing."""
    return TestClient(app)


@pytest.fixture
def mock_predictor():
    """Mock DeepFMPredictor for testing without loading actual model."""
    mock = MagicMock()
    mock.rank_candidates.return_value = [
        {
            "osm_id": "123",
            "name": "Tower Bridge",
            "prediction": 4.5,
            "tag_match_score": 0.8,
        },
        {
            "osm_id": "456",
            "name": "Big Ben",
            "prediction": 4.3,
            "tag_match_score": 0.7,
        },
    ]
    mock.predict_score.return_value = 4.5
    return mock


# ==========================================================
# UTILITY FUNCTION TESTS
# ==========================================================


def test_sanitize_df():
    """Test DataFrame sanitization for JSON safety."""
    df = pd.DataFrame({"a": [1, np.inf, -np.inf, np.nan], "b": ["x", "y", None, "z"]})

    result = sanitize_df(df)

    assert result["a"].iloc[1] == "unknown"  # inf → unknown
    assert result["a"].iloc[2] == "unknown"  # -inf → unknown
    assert result["a"].iloc[3] == "unknown"  # nan → unknown
    assert result["b"].iloc[2] == "unknown"  # None → unknown


def test_determine_season():
    """Test meteorological season mapping."""
    assert determine_season(datetime(2025, 1, 15)) == "winter"
    assert determine_season(datetime(2025, 4, 10)) == "spring"
    assert determine_season(datetime(2025, 7, 20)) == "summer"
    assert determine_season(datetime(2025, 10, 5)) == "autumn"
    assert determine_season(datetime(2025, 12, 25)) == "winter"


def test_determine_time_of_day():
    """Test hour-to-time-of-day mapping."""
    assert determine_time_of_day(8) == "morning"
    assert determine_time_of_day(11) == "morning"
    assert determine_time_of_day(12) == "afternoon"
    assert determine_time_of_day(16) == "afternoon"
    assert determine_time_of_day(17) == "evening"
    assert determine_time_of_day(23) == "evening"


# ==========================================================
# DATA LOADER TESTS (with mocking)
# ==========================================================




# ==========================================================
# API ENDPOINT TESTS
# ==========================================================


@patch("app.main.load_places")
def test_get_trending_endpoint(mock_load_places, test_client, mock_places_df):
    """Test /api/feed/trending endpoint."""
    mock_load_places.return_value = mock_places_df

    response = test_client.get("/api/feed/trending", params={"city": "London"})

    assert response.status_code == 200
    data = response.json()
    assert len(data) > 0
    assert data[0]["name"] == "Big Ben"  # Highest popularity_score


@patch("app.main.load_places")
def test_get_nearby_endpoint(mock_load_places, test_client, mock_places_df):
    """Test /api/feed/nearby endpoint."""
    mock_load_places.return_value = mock_places_df

    response = test_client.get("/api/feed/nearby", params={"city": "London"})

    assert response.status_code == 200
    data = response.json()
    assert len(data) > 0


@patch("app.main.load_places")
def test_get_destination_details_endpoint(
    mock_load_places, test_client, mock_places_df
):
    """Test /api/destination/details endpoint."""
    mock_load_places.return_value = mock_places_df

    response = test_client.get(
        "/api/destination/details", params={"place_id": "123"}
    )

    assert response.status_code == 200
    data = response.json()
    assert data["osm_id"] == "123"
    assert data["name"] == "Tower Bridge"


@patch("app.main.load_places")
def test_destination_details_not_found(mock_load_places, test_client, mock_places_df):
    """Test /api/destination/details with non-existent place_id."""
    mock_load_places.return_value = mock_places_df

    response = test_client.get(
        "/api/destination/details", params={"place_id": "999"}
    )

    assert response.status_code == 404


@patch("app.main.load_places")
def test_search_destination_endpoint(mock_load_places, test_client, mock_places_df):
    """Test /api/destination/search endpoint."""
    mock_load_places.return_value = mock_places_df

    response = test_client.get(
        "/api/destination/search", params={"city": "London", "keyword": "bridge"}
    )

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["name"] == "Tower Bridge"



def test_smart_recommend_missing_params(test_client):
    """Test /api/tripbag/smart_recommend with missing required params."""
    response = test_client.post("/api/tripbag/smart_recommend", json={})

    assert response.status_code == 400


def test_onboarding_endpoint(test_client):
    """Test /api/user/onboarding endpoint."""
    payload = {"user_id": "u999", "preferences": ["museum", "outdoor"]}

    response = test_client.post("/api/user/onboarding", json=payload)

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["user_id"] == "u999"
    assert data["preferences"] == ["museum", "outdoor"]


def test_root_endpoint(test_client):
    """Test root / endpoint for service health check."""
    response = test_client.get("/")

    assert response.status_code == 200
    data = response.json()
    assert "message" in data
    assert "endpoints" in data


# ==========================================================
# EDGE CASE & ERROR HANDLING TESTS
# ==========================================================


# ==========================================================
# INTEGRATION TEST NOTES
# ==========================================================

"""
Integration Test Recommendations
---------------------------------

For full end-to-end testing with real data:

1. **Database Integration Tests**:
   - Test with actual PostgreSQL and MongoDB instances
   - Use pytest-docker or testcontainers-python for isolated DB instances

2. **Model Integration Tests**:
   - Load actual DeepFM model weights
   - Test inference latency and accuracy on sample data
   - Validate feature engineering consistency

3. **External API Tests**:
   - Mock or use sandbox APIs for weather/events
   - Test retry logic and fallback behavior
   - Validate timeout handling

4. **Performance Tests**:
   - Use pytest-benchmark for endpoint latency
   - Test with realistic candidate set sizes (1000+ POIs)
   - Profile memory usage with cProfile

Example:
    pytest tests/test_main.py --benchmark-only
    pytest tests/test_main.py --cov=app.main --cov-report=html
"""
