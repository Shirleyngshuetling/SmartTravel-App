"""Unit tests for app.services.tripbag_service."""

from unittest.mock import MagicMock

import pandas as pd
import pytest

from app.services import tripbag_service as ts


pytestmark = pytest.mark.unit


def _places_df() -> pd.DataFrame:
    """Return a small in-memory places dataset for tripbag tests."""
    return pd.DataFrame(
        {
            "osm_id": ["1", "2", "3", "9"],
            "name": ["Saved", "Nearby A", "Nearby B", "Other City"],
            "city": ["London", "London", "London", "Paris"],
            "latitude": [51.5000, 51.5005, 51.5010, 48.8566],
            "longitude": [-0.1200, -0.1204, -0.1210, 2.3522],
            "poi_tags": ["museum|art", "museum|cafe", "park", "museum"],
            "poi_cuisines": ["", "coffee", "", ""],
            "category": ["museum", "cafe", "park", "museum"],
            "popularity_score": [0.9, 0.8, 0.7, 0.6],
        }
    )


def test_smart_recommend_returns_none_when_saved_places_not_found():
    """Return None when the saved tripbag places cannot be found."""
    result = ts.smart_recommend(
        predictor=None,
        deepfm_only=MagicMock(),
        user_info={"user_id": "u1"},
        places=_places_df(),
        saved_place_ids=["404"],
        context={},
    )

    assert result is None


def test_smart_recommend_returns_ranked_payload_on_success():
    """Return a ranked recommendation payload for valid saved places."""
    deepfm = MagicMock()
    deepfm.rank_candidates.return_value = [{"place_id": "2", "prediction": 4.7}]
    predictor = MagicMock()
    predictor.deepfm = deepfm

    result = ts.smart_recommend(
        predictor=predictor,
        deepfm_only=None,
        user_info={"user_id": "u1"},
        places=_places_df(),
        saved_place_ids=["1"],
        context={"season": "spring"},
        max_radius_km=5.0,
    )

    assert result is not None
    assert result["tripbag"] == ["1"]
    assert result["recommendations"][0]["place_id"] == "2"
    assert "algorithm_params" in result


def test_also_added_returns_empty_when_no_cooccurrence():
    """Return no recommendations when co-occurrence data is empty."""
    result = ts.also_added(
        predictor=None,
        deepfm_only=MagicMock(),
        user_info={"user_id": "u1"},
        places=_places_df(),
        saved_place_ids=["1"],
        context={},
        cooccurrence={},
    )

    assert result["recommendations"] == []
    assert "message" in result


def test_also_added_returns_ranked_payload_when_cooccurrence_exists():
    """Return ranked recommendations when co-occurrence data is available."""
    deepfm = MagicMock()
    deepfm.rank_candidates.return_value = [{"place_id": "2", "prediction": 4.4}]
    predictor = MagicMock()
    predictor.deepfm = deepfm

    result = ts.also_added(
        predictor=predictor,
        deepfm_only=None,
        user_info={"user_id": "u1"},
        places=_places_df(),
        saved_place_ids=["1"],
        context={"season": "spring"},
        cooccurrence={"1": {"2": 3}},
    )

    assert result is not None
    assert result["cooccurrence_places_tracked"] == 1
    assert result["recommendations"][0]["place_id"] == "2"