"""test_feature_store_document_builder - Unit tests for feature_store doc output.

Tests document shaping, scoring outputs, and user/plan key variants.
"""

from datetime import datetime, timedelta

import pytest

import sys
from pathlib import Path


TEST_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = TEST_DIR.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.feature_store.document_builder import build_feature_store_doc


def _make_processed_data(now):
    """Create processed accumulator output for document builder tests.

    Parameters
    ----------
    now : datetime
        Reference timestamp used to build first and last activity values.

    Returns
    -------
    dict
        Payload compatible with EventAccumulator.get_processed_data().
    """
    return {
        "cat_stats": {
            "museum": {
                "clicks": 3,
                "dwell_total_ms": 900,
                "impressions": 5,
                "adds": 2,
                "removes": 1,
            },
            "park": {
                "clicks": 1,
                "dwell_total_ms": 200,
                "impressions": 20,
                "adds": 1,
                "removes": 1,
            },
        },
        "cat_dwell_lists": {
            "museum": [300.0, 600.0],
            "park": [200.0],
        },
        "wants_scores": {"museum": 8.0, "park": 2.0},
        "wants_hard_scores": {"museum": 6.0, "park": 0.5},
        "wants_ignore_intent_scores": {"museum": 0.0, "park": 0.0},
        "wants_impressions": {"museum": 5, "park": 20},
        "wants_engagements": {"museum": 4, "park": 1},
        "wants_adds": {"museum": 2, "park": 1},
        "wants_removes": {"museum": 1, "park": 1},
        "wants_beta_alpha": {"museum": 5.0, "park": 0.5},
        "wants_beta_beta": {"museum": 1.0, "park": 2.0},
        "total_clicks": 4,
        "total_impressions": 25,
        "card_dwell_ms_list": [300.0, 200.0],
        "modal_dwell_ms_list": [600.0],
        "roadmap_dwell_ms_list": [1200.0],
        "tripbag_adds": 3,
        "tripbag_removes": 1,
        "navigate_count": 2,
        "ai_sort_count": 1,
        "manual_reorder_count": 2,
        "pre_visit_ratings": [5.0, 4.0],
        "post_visit_ratings": [0.0, 4.0],
        "feedback_count": 2,
        "session_ids": {"s1", "s2"},
        "total_pois_completed": 2,
        "visit_session_completion_ratios": [1.0, 0.5],
        "total_visit_sessions": 2,
        "total_media_pins": 1,
        "total_pin_shares": 1,
        "has_exported_calendar": 1,
        "visit_navigate_click_count": 1,
        "last_week_clicks": 3,
        "last_week_impressions": 10,
        "last_modal_dwell_ms": 600.0,
        "session_clicks": {"s1": 2, "s2": 1},
        "session_impressions": {"s1": 5, "s2": 5},
        "last_session_id": "s2",
        "user_age": 29,
        "first_ts": now - timedelta(hours=2),
        "last_ts": now,
        "total_events": 15,
    }


@pytest.mark.unit
def test_build_feature_store_doc_creates_user_features_payload():
    """Test build_feature_store_doc emits user_features keys and aggregates."""
    now = datetime(2026, 1, 20, 12, 0, 0)
    data = _make_processed_data(now)

    doc = build_feature_store_doc("u001", now, None, data)

    assert doc["type"] == "user_features"
    assert "learned_general_wants" in doc
    assert "learned_plan_wants" not in doc
    assert doc["learned_general_wants"].split("|")[0] == "museum"
    assert doc["tripbag_retention_rate"] == pytest.approx(0.6667, rel=1e-3)
    assert doc["avg_completion_ratio"] == pytest.approx(0.75, rel=1e-3)
    assert doc["avg_session_duration_ms"] == pytest.approx(3600000.0, rel=1e-3)
    assert doc["contradiction_scores"]["museum"] == 0.5
    assert doc["contradiction_scores"]["park"] == 1.0
    assert doc["wants_confidences"].get("museum", 0.0) > 0
    assert doc["user_age"] == 29


@pytest.mark.unit
def test_build_feature_store_doc_creates_plan_features_payload():
    """Test build_feature_store_doc emits plan_features keys when plan_id is set."""
    now = datetime(2026, 1, 20, 12, 0, 0)
    data = _make_processed_data(now)

    doc = build_feature_store_doc("u001", now, "plan-a", data)

    assert doc["type"] == "plan_features"
    assert doc["plan_id"] == "plan-a"
    assert "learned_plan_wants" in doc
    assert "learned_general_wants" not in doc


@pytest.mark.unit
def test_build_feature_store_doc_handles_no_positive_wants_scores():
    """Test build_feature_store_doc leaves learned tags empty with no positive evidence."""
    now = datetime(2026, 1, 20, 12, 0, 0)
    data = _make_processed_data(now)
    data["wants_scores"] = {"museum": 0.0, "park": -1.0}

    doc = build_feature_store_doc("u001", now, None, data)

    assert doc["learned_general_wants"] == ""
    assert doc["learned_general_weights"] == ""
    assert doc["wants_raw_scores"] == {}
    assert doc["wants_confidences"] == {}
