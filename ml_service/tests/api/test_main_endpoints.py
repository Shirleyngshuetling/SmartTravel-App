"""API tests for FastAPI routes defined in app.main.

These tests verify endpoint behavior using FastAPI's TestClient while mocking
external dependencies such as data loading. Application lifespan is disabled
so startup side effects like model loading and schedulers do not run.
"""

from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
import sys
from unittest.mock import patch, MagicMock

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


@patch("app.main._get_recommended")
def test_get_recommended_endpoint_delegates_to_core(mock_get_recommended, test_client):
    """Verify GET recommended endpoint delegates to core recommendation handler."""
    mock_get_recommended.return_value = {"recommendations": []}

    response = test_client.get("/api/feed/recommended", params={"user_id": "u1", "city": "London"})

    assert response.status_code == 200
    assert response.json() == {"recommendations": []}
    mock_get_recommended.assert_called_once()


@patch("app.main._get_recommended")
def test_post_recommended_endpoint_delegates_to_core(mock_get_recommended, test_client):
    """Verify POST recommended endpoint delegates to core recommendation handler."""
    mock_get_recommended.return_value = {"recommendations": []}

    response = test_client.post(
        "/api/feed/recommended",
        json={"user_id": "u1", "city": "London"},
    )

    assert response.status_code == 200
    assert response.json() == {"recommendations": []}
    mock_get_recommended.assert_called_once()


@patch("app.main.load_places")
@patch("app.main.load_user_for_recommendation")
def test_recommendation_score_not_found(mock_load_user, mock_load_places, test_client, mock_places_df):
    """Verify recommendation score endpoint returns 404 when user/place is missing."""
    mock_load_user.return_value = None
    mock_load_places.return_value = mock_places_df

    response = test_client.get(
        "/api/destination/recommendation_score",
        params={"user_id": "u1", "place_id": "123"},
    )

    assert response.status_code == 404


@patch("app.main.get_weather_for_date", return_value=("Clear", 16.0))
@patch("app.main.load_places")
@patch("app.main.load_user_for_recommendation")
def test_recommendation_score_success(
    mock_load_user,
    mock_load_places,
    _mock_weather,
    test_client,
):
    """Verify recommendation score endpoint returns model prediction payload."""
    mock_load_user.return_value = {"user_id": "u1", "age": 30}
    mock_load_places.return_value = pd.DataFrame(
        {
            "osm_id": ["123"],
            "name": ["Tower Bridge"],
            "city": ["London"],
        }
    )
    deepfm_mock = MagicMock()
    deepfm_mock.predict_score.return_value = 4.6

    with patch("app.main.predictor", None), patch("app.main.deepfm_only", deepfm_mock):
        response = test_client.get(
            "/api/destination/recommendation_score",
            params={"user_id": "u1", "place_id": "123"},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["osm_id"] == "123"
    assert data["prediction"] == 4.6


def test_also_added_missing_params_returns_400(test_client):
    """Verify tripbag also_added rejects missing required fields."""
    response = test_client.post("/api/tripbag/also_added", json={})

    assert response.status_code == 400


@patch("app.main.get_mongo_db")
def test_also_added_returns_message_when_no_cooccurrence(mock_get_mongo_db, test_client):
    """Verify also_added returns an empty recommendation payload when cooccurrence is unavailable."""
    place_cooccurrence = MagicMock()
    place_cooccurrence.find_one.return_value = None
    mock_get_mongo_db.return_value = {"place_cooccurrence": place_cooccurrence}

    response = test_client.post(
        "/api/tripbag/also_added",
        json={"user_id": "u1", "saved_places": ["123"]},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["recommendations"] == []
    assert "message" in data


@patch("app.main.aggregate_single_user")
def test_features_aggregate_single_user_success(mock_aggregate_single_user, test_client):
    """Verify features aggregate endpoint returns single-user aggregation payload."""
    mock_aggregate_single_user.return_value = {
        "type": "user_features",
        "plan_id": None,
        "learned_general_wants": "museum|cafe",
        "avg_dwell_ms": 1234,
        "total_clicks": 10,
    }

    response = test_client.post("/api/features/aggregate", json={"user_id": "u1"})

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["type"] == "user_features"
    assert data["learned_general_wants"] == "museum|cafe"


@patch("app.main.aggregate_single_user", return_value=None)
def test_features_aggregate_single_user_not_found(_mock_aggregate_single_user, test_client):
    """Verify features aggregate endpoint returns 404 when no events are available for a user."""
    response = test_client.post("/api/features/aggregate", json={"user_id": "u1"})

    assert response.status_code == 404


@patch("app.main.aggregate_all_users", return_value=7)
def test_features_aggregate_all_users_success(_mock_aggregate_all_users, test_client):
    """Verify features aggregate endpoint handles all-user mode."""
    response = test_client.post("/api/features/aggregate", json={})

    assert response.status_code == 200
    assert response.json()["users_processed"] == 7


def test_ml_aggregation_trigger_success(test_client):
    """Verify manual aggregation trigger returns started when runner accepts trigger."""
    runner = MagicMock()
    runner.trigger.return_value = True
    with patch("app.main._aggregation_runner", runner):
        response = test_client.post("/api/ml/aggregation/trigger")

    assert response.status_code == 200
    assert response.json()["status"] == "started"


def test_ml_aggregation_trigger_conflict(test_client):
    """Verify manual aggregation trigger returns 409 when already running."""
    runner = MagicMock()
    runner.trigger.return_value = False
    with patch("app.main._aggregation_runner", runner):
        response = test_client.post("/api/ml/aggregation/trigger")

    assert response.status_code == 409


def test_ml_status_endpoints_return_runner_payload(test_client):
    """Verify ML status endpoints return runner status dictionaries."""
    agg_runner = MagicMock()
    agg_runner.get_status.return_value = {"status": "idle"}
    train_runner = MagicMock()
    train_runner.get_status.return_value = {"status": "running"}

    with patch("app.main._aggregation_runner", agg_runner), patch("app.main._training_runner", train_runner):
        agg_response = test_client.get("/api/ml/aggregation/status")
        train_response = test_client.get("/api/ml/training/status")

    assert agg_response.status_code == 200
    assert agg_response.json() == {"status": "idle"}
    assert train_response.status_code == 200
    assert train_response.json() == {"status": "running"}


def test_ml_training_trigger_success(test_client):
    """Verify manual training trigger returns started when runner accepts trigger."""
    runner = MagicMock()
    runner.trigger.return_value = True
    with patch("app.main._training_runner", runner):
        response = test_client.post("/api/ml/training/trigger")

    assert response.status_code == 200
    assert response.json()["status"] == "started"


def test_ml_training_trigger_conflict(test_client):
    """Verify manual training trigger returns 409 when already running."""
    runner = MagicMock()
    runner.trigger.return_value = False
    with patch("app.main._training_runner", runner):
        response = test_client.post("/api/ml/training/trigger")

    assert response.status_code == 409


@patch("app.main.get_weather_alerts", side_effect=ValueError)
@patch("app.main.load_places")
@patch("app.main.build_travel_plan_onboarding_wants_varlen")
@patch("app.main.apply_learned_features")
@patch("app.main.expand_swipe_preferences")
@patch("app.main.load_user_for_recommendation")
def test_weather_alerts_invalid_date_returns_400(
    mock_load_user,
    mock_expand,
    mock_apply,
    mock_build,
    mock_load_places,
    _mock_weather_alerts,
    test_client,
):
    """Verify weather alerts endpoint returns 400 when downstream date parsing fails."""
    user_info = {"user_id": "u1"}
    mock_load_user.return_value = user_info
    mock_expand.return_value = user_info
    mock_apply.return_value = user_info
    mock_build.return_value = user_info
    mock_load_places.return_value = pd.DataFrame(
        {
            "osm_id": ["123"],
            "name": ["Tower Bridge"],
            "category": ["attraction"],
            "city": ["London"],
            "latitude": [51.5055],
            "longitude": [-0.0754],
            "popularity_score": [9.5],
            "poi_tags": ["attraction"],
            "poi_cuisines": [""],
        }
    )

    response = test_client.post(
        "/api/feed/weather_alerts",
        json={"user_id": "u1", "city": "London", "start_date": "bad", "end_date": "bad"},
    )

    assert response.status_code == 400


@patch("app.main.build_travel_plan_onboarding_wants_varlen")
@patch("app.main.apply_learned_features")
@patch("app.main.expand_swipe_preferences")
@patch("app.main.load_user_for_recommendation")
@patch("app.main.load_places")
def test_weather_alerts_empty_city_returns_empty_alerts(
    mock_load_places,
    mock_load_user,
    mock_expand,
    mock_apply,
    mock_build,
    test_client,
):
    """Verify weather alerts endpoint returns an empty list when no city candidates exist."""
    user_info = {"user_id": "u1"}
    mock_load_user.return_value = user_info
    mock_expand.return_value = user_info
    mock_apply.return_value = user_info
    mock_build.return_value = user_info
    mock_load_places.return_value = pd.DataFrame(
        {
            "osm_id": ["123"],
            "name": ["Tower Bridge"],
            "category": ["attraction"],
            "city": ["Paris"],
            "latitude": [51.5055],
            "longitude": [-0.0754],
            "popularity_score": [9.5],
            "poi_tags": ["attraction"],
            "poi_cuisines": [""],
        }
    )

    response = test_client.post(
        "/api/feed/weather_alerts",
        json={"user_id": "u1", "city": "London", "start_date": "2026-01-01", "end_date": "2026-01-03"},
    )

    assert response.status_code == 200
    assert response.json() == {"alerts": []}
