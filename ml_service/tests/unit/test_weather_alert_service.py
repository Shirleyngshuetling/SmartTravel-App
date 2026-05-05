"""Unit tests for app.services.weather_alert_service."""

from datetime import datetime
from unittest.mock import MagicMock, patch

import pandas as pd
import pytest

from app.services import weather_alert_service as ws


pytestmark = pytest.mark.unit


def _candidates_df() -> pd.DataFrame:
    """Return a small in-memory candidate places dataset for alert tests."""
    return pd.DataFrame(
        {
            "osm_id": ["1", "2"],
            "name": ["Museum", "Cafe"],
            "category": ["museum", "cafe"],
            "city": ["London", "London"],
            "latitude": [51.5, 51.51],
            "longitude": [-0.12, -0.121],
            "poi_tags": ["museum", "cafe"],
            "poi_cuisines": ["", "coffee"],
        }
    )


def test_get_weather_alerts_raises_on_invalid_date():
    """Raise a ValueError when the provided date range is invalid."""
    with pytest.raises(ValueError):
        ws.get_weather_alerts(
            predictor=None,
            deepfm_only=None,
            user_info={},
            candidates=_candidates_df(),
            city="London",
            start_date="bad",
            end_date="bad",
        )


def test_get_weather_alerts_returns_alerts_with_predictor():
    """Return weather alerts with recommendations when significant weather is detected."""
    predictor = MagicMock()
    predictor.rank_candidates.return_value = [{"place_id": "1", "prediction": 4.8}]

    today = datetime.now().date().isoformat()

    with patch("app.services.weather_alert_service.get_weather_for_date", return_value=("Rain", 9.0)):
        alerts = ws.get_weather_alerts(
            predictor=predictor,
            deepfm_only=None,
            user_info={"user_id": "u1"},
            candidates=_candidates_df(),
            city="London",
            start_date=today,
            end_date=today,
        )

    assert len(alerts) == 1
    assert alerts[0]["recommendations"][0]["place_id"] == "1"
    assert "label" in alerts[0]


def test_get_weather_alerts_returns_empty_for_non_significant_weather():
    """Return no alerts when the weather conditions are not significant."""
    predictor = MagicMock()

    today = datetime.now().date().isoformat()

    with patch("app.services.weather_alert_service.get_weather_for_date", return_value=("Clear", 20.0)):
        alerts = ws.get_weather_alerts(
            predictor=predictor,
            deepfm_only=None,
            user_info={"user_id": "u1"},
            candidates=_candidates_df(),
            city="London",
            start_date=today,
            end_date=today,
        )

    assert alerts == []
    predictor.rank_candidates.assert_not_called()
