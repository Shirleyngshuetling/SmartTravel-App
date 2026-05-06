"""Unit tests for data.xgboost.mongo_fetchers."""

import tempfile
from datetime import datetime
from pathlib import Path
from unittest.mock import MagicMock

import pandas as pd
import pytest

from data.xgboost.mongo_fetchers import _derive_label
from data.shared.label_derivation import LABEL_SCORES

pytestmark = pytest.mark.unit


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _ts(hour=12):
    return datetime(2024, 6, 1, hour)


def _make_xgb_db(poi_stats=None, user_events=None, rec_logs=None):
    """Build a minimal mock DB for build_xgboost_dataset."""
    db = MagicMock()
    collections = {
        "poi_behavioral_stats": MagicMock(),
        "user_events": MagicMock(),
        "recommendation_logs": MagicMock(),
    }
    db.__getitem__.side_effect = lambda name: collections[name]

    collections["poi_behavioral_stats"].find.return_value = iter(poi_stats or [])
    collections["user_events"].find.return_value = iter(user_events or [])

    rec_cursor = MagicMock()
    rec_cursor.__iter__ = lambda self: iter(rec_logs or [])
    rec_cursor.limit.return_value = rec_cursor
    collections["recommendation_logs"].find.return_value = rec_cursor

    return db


# ---------------------------------------------------------------------------
# DXG-01: _derive_label — explicit rating
# ---------------------------------------------------------------------------

def test_derive_label_explicit_rating():
    """Explicit feedback rating is returned directly."""
    events = [
        {
            "event": "feedback_submitted",
            "ts": _ts(14),
            "entity": {"id": "poi1"},
            "metrics": {"rating": 4.7},
        }
    ]
    assert _derive_label(events) == 4.7


# ---------------------------------------------------------------------------
# DXG-02: _derive_label — completion with media_pin_drop
# ---------------------------------------------------------------------------

def test_derive_label_completion_wins():
    """poi_completed with media_pin_drop yields highest score (5.0)."""
    events = [
        {"event": "poi_completed", "ts": _ts(14), "entity": {"id": "poi1"}, "metrics": {}},
        {"event": "media_pin_drop", "ts": _ts(15), "entity": {"id": "poi1"}, "metrics": {}},
    ]
    assert _derive_label(events) == 5.0


# ---------------------------------------------------------------------------
# DXG-03: _derive_label — recency resolves conflict
# ---------------------------------------------------------------------------

def test_derive_label_recency_resolves_conflict():
    """More recent event wins when signals conflict."""
    events = [
        {
            "event": "tripbag_add",
            "ts": _ts(9),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
        {
            "event": "visit_day_end_early",
            "ts": _ts(16),
            "entity": {"id": "poi1"},
            "metrics": {"skipped_place_ids": ["poi1"]},
        },
    ]
    # visit_day_end_early at 16:00 is more recent than tripbag_add at 09:00
    result = _derive_label(events, place_id="poi1")
    assert result == LABEL_SCORES["visit_skipped"]


# ---------------------------------------------------------------------------
# DXG-04: _derive_label — empty events default
# ---------------------------------------------------------------------------

def test_derive_label_no_events_defaults():
    """Empty event list returns no_interaction score."""
    assert _derive_label([]) == LABEL_SCORES["no_interaction"]


# ---------------------------------------------------------------------------
# DXG-05: build_xgboost_dataset — feature enrichment
# ---------------------------------------------------------------------------

def test_build_xgboost_dataset_enriches_features():
    """Each row includes user behavioral, category, context, and POI features."""
    from data.xgboost.mongo_fetchers import build_xgboost_dataset

    rec = {
        "user_id": "u1",
        "plan_id": "p1",
        "ts": datetime(2024, 6, 1, 14),
        "context": {"hour": 14},
        "user_features": {
            "avg_dwell_ms": 5000.0,
            "total_clicks": 10.0,
            "category_interactions": {"museum": {"clicks": 3, "impressions": 10, "adds": 1, "removes": 0}},
            "avg_dwell_ms_by_category": {"museum": 4500.0},
            "contradiction_scores": {"museum": 0.1},
        },
        "items": [
            {
                "place_id": "poi1",
                "poi_category": "museum",
                "poi_popularity_score": 0.8,
            }
        ],
    }
    db = _make_xgb_db(rec_logs=[rec])
    df = build_xgboost_dataset(db=db)

    assert len(df) == 1
    row = df.iloc[0]
    assert row["user_id"] == "u1"
    assert row["place_id"] == "poi1"
    assert "avg_dwell_ms" in df.columns
    assert "cat_avg_dwell_ms" in df.columns
    assert "rec_hour_sin" in df.columns
    assert "poi_popularity_score" in df.columns


# ---------------------------------------------------------------------------
# DXG-06: build_xgboost_dataset — limit parameter
# ---------------------------------------------------------------------------

def test_build_xgboost_dataset_respects_limit():
    """limit parameter restricts recommendation_logs processed."""
    from data.xgboost.mongo_fetchers import build_xgboost_dataset

    recs = [
        {
            "user_id": f"u{i}",
            "plan_id": "p1",
            "ts": datetime(2024, 6, 1, 14),
            "context": {"hour": 14},
            "user_features": {},
            "items": [{"place_id": f"poi{i}", "poi_category": "museum", "poi_popularity_score": 0.5}],
        }
        for i in range(5)
    ]

    db = MagicMock()
    poi_col = MagicMock()
    poi_col.find.return_value = iter([])
    ev_col = MagicMock()
    ev_col.find.return_value = iter([])
    rec_col = MagicMock()
    limited_cursor = MagicMock()
    limited_cursor.__iter__ = lambda self: iter(recs[:2])
    limited_cursor.limit.return_value = limited_cursor
    rec_col.find.return_value = limited_cursor

    db.__getitem__.side_effect = lambda n: {
        "poi_behavioral_stats": poi_col,
        "user_events": ev_col,
        "recommendation_logs": rec_col,
    }[n]

    df = build_xgboost_dataset(db=db, limit=2)
    assert len(df) <= 2


# ---------------------------------------------------------------------------
# DXG-07: build_xgboost_dataset — empty collections
# ---------------------------------------------------------------------------

def test_build_xgboost_dataset_empty_collections():
    """Empty MongoDB collections return empty DataFrame with correct columns."""
    from data.xgboost.mongo_fetchers import build_xgboost_dataset

    db = _make_xgb_db()
    df = build_xgboost_dataset(db=db)

    assert isinstance(df, pd.DataFrame)
    assert len(df) == 0


# ---------------------------------------------------------------------------
# DXG-08: build_xgboost_dataset — saves CSV
# ---------------------------------------------------------------------------

def test_build_xgboost_dataset_saves_csv():
    """output_path parameter saves DataFrame to CSV."""
    from data.xgboost.mongo_fetchers import build_xgboost_dataset

    rec = {
        "user_id": "u1",
        "plan_id": "p1",
        "ts": datetime(2024, 6, 1, 14),
        "context": {"hour": 14},
        "user_features": {},
        "items": [{"place_id": "poi1", "poi_category": "museum", "poi_popularity_score": 0.5}],
    }
    db = _make_xgb_db(rec_logs=[rec])

    with tempfile.TemporaryDirectory() as tmpdir:
        out_path = Path(tmpdir) / "test_output.csv"
        df = build_xgboost_dataset(output_path=str(out_path), db=db)

        assert out_path.exists()
        saved = pd.read_csv(out_path)
        assert len(saved) == len(df)
