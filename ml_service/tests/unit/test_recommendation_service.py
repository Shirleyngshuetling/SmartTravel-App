"""Unit tests for app.services.recommendation_service."""

from unittest.mock import MagicMock, patch

import pandas as pd
import pytest

from app.services import recommendation_service as rs


pytestmark = pytest.mark.unit


def test_prepare_candidates_filters_excluded_ids_and_dedupes():
    """Filter excluded place IDs and remove duplicate candidate rows."""
    places = pd.DataFrame(
        {
            "osm_id": ["1", "1", "2", "3"],
            "name": ["A", "A duplicate", "B", "C"],
            "category": ["museum", "museum", None, "park"],
            "city": ["London", "London", "London", "London"],
            "latitude": [1.0, 1.0, 2.0, 3.0],
            "longitude": [1.0, 1.0, 2.0, 3.0],
            "popularity_score": [0.9, 0.8, 0.7, 0.6],
            "poi_tags": ["museum", "museum", None, "park"],
            "poi_cuisines": ["", "", None, ""],
        }
    )

    out = rs.prepare_candidates(
        places=places,
        city="London",
        excluded_ids={"2"},
        client_exclude_ids=["3"],
    )

    assert list(out["osm_id"]) == ["1"]
    assert out.iloc[0]["name"] == "A"


def test_rank_cold_start_sorts_by_popularity_and_scales_prediction():
    """Rank cold-start candidates by popularity and scale predictions to model range."""
    candidates = pd.DataFrame(
        {
            "osm_id": ["1", "2"],
            "name": ["Popular", "Less Popular"],
            "category": ["museum", "park"],
            "city": ["London", "London"],
            "popularity_score": [0.9, 0.5],
            "poi_tags": ["museum", "park"],
            "poi_cuisines": ["", ""],
        }
    )

    ranked = rs.rank_cold_start(candidates, limit=2)

    assert ranked[0]["place_id"] == "1"
    assert ranked[0]["prediction"] == pytest.approx(4.5)


def test_rank_with_ensemble_uses_predictor_when_available():
    """Use the ensemble predictor when it is available."""
    predictor = MagicMock()
    predictor.alpha = 0.8
    predictor.rank_candidates.return_value = [{"place_id": "1", "prediction": 4.1}]

    out = rs.rank_with_ensemble(
        predictor=predictor,
        deepfm_only=None,
        user_info={},
        candidates=pd.DataFrame({"osm_id": ["1"]}),
        context={},
        behavioral={},
        poi_ctr_lookup={},
        top_k=5,
    )

    assert out == [{"place_id": "1", "prediction": 4.1}]
    predictor.rank_candidates.assert_called_once()


def test_rank_with_ensemble_uses_deepfm_fallback_when_predictor_none():
    """Use the DeepFM fallback when no ensemble predictor is available."""
    deepfm = MagicMock()
    deepfm.rank_candidates.return_value = [{"place_id": "1", "prediction": 4.0}]

    out = rs.rank_with_ensemble(
        predictor=None,
        deepfm_only=deepfm,
        user_info={},
        candidates=pd.DataFrame({"osm_id": ["1"]}),
        context={},
        behavioral={},
        poi_ctr_lookup={},
        top_k=5,
    )

    assert out == [{"place_id": "1", "prediction": 4.0}]
    deepfm.rank_candidates.assert_called_once()


def test_load_behavioral_features_reads_feature_store_and_poi_ctr():
    """Load user behavioral features and POI CTR values from the feature store."""
    fs = MagicMock()
    fs.find_one.return_value = {"user_id": "u1", "avg_dwell_ms": 1000}
    poi_stats = MagicMock()
    poi_stats.find.return_value = [{"place_id": "1", "global_poi_ctr": 0.25}]
    db = {"feature_store": fs, "poi_behavioral_stats": poi_stats}

    with patch("app.services.recommendation_service.get_mongo_db", return_value=db):
        behavioral, ctr = rs.load_behavioral_features("u1", ["1", "2"])

    assert behavioral["user_id"] == "u1"
    assert ctr == {"1": 0.25}


def test_load_thompson_doc_prefers_plan_doc_then_fallback_to_behavioral():
    """Prefer plan-specific Thompson data and fall back to behavioral features."""
    fs = MagicMock()
    fs.find_one.side_effect = [{"type": "plan_features", "plan_id": "p1"}]
    db = {"feature_store": fs}

    with patch("app.services.recommendation_service.get_mongo_db", return_value=db):
        doc = rs.load_thompson_doc("u1", "p1", behavioral={})

    assert doc["type"] == "plan_features"

    fs2 = MagicMock()
    fs2.find_one.return_value = None
    db2 = {"feature_store": fs2}
    behavioral = {"type": "user_features", "user_id": "u1"}

    with patch("app.services.recommendation_service.get_mongo_db", return_value=db2):
        doc2 = rs.load_thompson_doc("u1", None, behavioral=behavioral)

    assert doc2 is behavioral
