"""test_feature_store_rollups - Unit tests for cooccurrence and POI stats jobs.

Tests standalone rollup helpers in app.feature_store.cooccurrence and poi_stats.
"""

from unittest.mock import MagicMock, patch

import pytest

import sys
from pathlib import Path


TEST_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = TEST_DIR.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.feature_store.cooccurrence import compute_place_cooccurrence
from app.feature_store.poi_stats import compute_poi_behavioral_stats


@pytest.mark.unit
def test_compute_place_cooccurrence_counts_pairs_and_trims_top_k():
    """Test compute_place_cooccurrence counts pair frequency and trims neighbors."""
    db = {
        "user_events": MagicMock(),
        "place_cooccurrence": MagicMock(),
    }
    db["user_events"].aggregate.return_value = [
        {"_id": "s1", "place_ids": ["p1", "p2", "p3"]},
        {"_id": "s2", "place_ids": ["p1", "p2"]},
    ]

    result = compute_place_cooccurrence(db=db, top_k=1)

    assert result["p1"] == {"p2": 2}
    assert db["place_cooccurrence"].update_one.call_count == 1
    assert db["place_cooccurrence"].update_one.call_args.kwargs["upsert"] is True


@pytest.mark.unit
def test_compute_place_cooccurrence_uses_default_db_when_missing_arg():
    """Test compute_place_cooccurrence loads db from get_mongo_db when db is None."""
    db = {
        "user_events": MagicMock(),
        "place_cooccurrence": MagicMock(),
    }
    db["user_events"].aggregate.return_value = []

    with patch("app.feature_store.cooccurrence.get_mongo_db", return_value=db):
        result = compute_place_cooccurrence(db=None)

    assert result == {}
    db["place_cooccurrence"].update_one.assert_called_once()


@pytest.mark.unit
def test_compute_poi_behavioral_stats_writes_ctr_per_place():
    """Test compute_poi_behavioral_stats writes global CTR values per place."""
    db = {
        "user_events": MagicMock(),
        "poi_behavioral_stats": MagicMock(),
    }
    db["user_events"].aggregate.return_value = [
        {"_id": {"place_id": "p1", "event": "card_impression"}, "count": 10},
        {"_id": {"place_id": "p1", "event": "card_click"}, "count": 3},
        {"_id": {"place_id": "p2", "event": "card_click"}, "count": 1},
    ]

    written = compute_poi_behavioral_stats(db=db)

    assert written == 2
    assert db["poi_behavioral_stats"].update_one.call_count == 2

    set_docs = [
        c.args[1]["$set"] for c in db["poi_behavioral_stats"].update_one.call_args_list
    ]
    by_place = {doc["place_id"]: doc for doc in set_docs}

    assert by_place["p1"]["global_poi_ctr"] == 0.3
    assert by_place["p2"]["global_poi_ctr"] == 0.0
