"""API tests for FastAPI routes defined in app.main.

These tests verify endpoint behavior using FastAPI's TestClient while mocking
external dependencies such as data loading. Application lifespan is disabled
so startup side effects like model loading and schedulers do not run.
"""

from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
import sys
from unittest.mock import patch

import pandas as pd
import pytest
from fastapi.testclient import TestClient


TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.main import app


pytestmark = pytest.mark.api


@pytest.fixture
def mock_places_df():
    """Return a small in-memory places dataset for endpoint tests."""
    return pd.DataFrame(
        {
            "osm_id": ["123", "456", "789"],
            "name": ["Tower Bridge", "Big Ben", "British Museum"],
            "category": ["attraction", "attraction", "museum"],
            "tags": [["tourism"], ["tourism"], ["culture"]],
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
    """Return a small in-memory feedback dataset for future API tests."""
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
    """Yield a FastAPI test client with lifespan disabled."""
    @asynccontextmanager
    async def _no_lifespan(_app):
        yield

    original_lifespan = app.router.lifespan_context
    app.router.lifespan_context = _no_lifespan
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.router.lifespan_context = original_lifespan


@patch("app.main.load_places")
def test_get_nearby_endpoint(mock_load_places, test_client, mock_places_df):
    """Verify the nearby feed endpoint returns at least one place."""
    mock_load_places.return_value = mock_places_df

    response = test_client.get("/api/feed/nearby", params={"city": "London"})

    assert response.status_code == 200
    data = response.json()
    assert len(data) > 0


@patch("app.main.load_places")
def test_get_destination_details_endpoint(mock_load_places, test_client, mock_places_df):
    """Verify destination details returns the matching place payload."""
    mock_load_places.return_value = mock_places_df

    response = test_client.get("/api/destination/details", params={"place_id": "123"})

    assert response.status_code == 200
    data = response.json()
    assert data["osm_id"] == "123"
    assert data["name"] == "Tower Bridge"


@patch("app.main.load_places")
def test_destination_details_not_found(mock_load_places, test_client, mock_places_df):
    """Verify destination details returns 404 for an unknown place ID."""
    mock_load_places.return_value = mock_places_df

    response = test_client.get("/api/destination/details", params={"place_id": "999"})

    assert response.status_code == 404


@patch("app.main.load_places")
def test_search_destination_endpoint(mock_load_places, test_client, mock_places_df):
    """Verify destination search returns matching places for a keyword."""
    mock_load_places.return_value = mock_places_df

    with patch("app.main.search_destination") as mock_search_destination:
        mock_search_destination.return_value = [
            {
                "osm_id": "123",
                "name": "Tower Bridge",
                "category": "attraction",
                "city": "London",
            }
        ]

        response = test_client.get(
            "/api/destination/search", params={"city": "London", "keyword": "bridge"}
        )

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["name"] == "Tower Bridge"


@patch("app.main.load_places")
def test_search_destination_not_found(mock_load_places, test_client, mock_places_df):
    """Verify destination search returns 404 when no places match."""
    mock_load_places.return_value = mock_places_df

    with patch("app.main.search_destination") as mock_search_destination:
        mock_search_destination.return_value = []

        response = test_client.get(
            "/api/destination/search", params={"city": "London", "keyword": "volcano"}
        )

    assert response.status_code == 404


@patch("app.main.load_places")
def test_related_destinations_endpoint(mock_load_places, test_client, mock_places_df):
    """Verify related destinations returns category-relevant places."""
    mock_load_places.return_value = mock_places_df

    with patch("app.main.get_related_destinations") as mock_get_related:
        mock_get_related.return_value = [
            {
                "osm_id": "789",
                "name": "British Museum",
                "category": "museum",
                "city": "London",
            }
        ]

        response = test_client.get(
            "/api/destination/related", params={"city": "London", "category": "museum"}
        )

    assert response.status_code == 200
    data = response.json()
    assert len(data) >= 1
    assert any(row["category"] == "museum" for row in data)


def test_smart_recommend_missing_params(test_client):
    """Verify smart tripbag recommendations reject missing required fields."""
    response = test_client.post("/api/tripbag/smart_recommend", json={})

    assert response.status_code == 400


def test_onboarding_endpoint(test_client):
    """Verify onboarding accepts preferences and echoes a success payload."""
    payload = {"user_id": "u999", "preferences": ["museum", "outdoor"]}

    response = test_client.post("/api/user/onboarding", json=payload)

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["user_id"] == "u999"
    assert data["preferences"] == ["museum", "outdoor"]


def test_root_endpoint(test_client):
    """Verify the root endpoint returns service metadata and endpoint list."""
    response = test_client.get("/")

    assert response.status_code == 200
    data = response.json()
    assert "message" in data
    assert "endpoints" in data
