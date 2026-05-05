"""test_feature_store_event_processor - Unit tests for event processing.

Tests EventAccumulator behavior and wants feature resolution.
"""

from datetime import datetime, timedelta
from unittest.mock import MagicMock, patch

import pytest

import sys
from pathlib import Path


TEST_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = TEST_DIR.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.feature_store import event_processor as ep


def _build_event(
    event_type,
    ts,
    poi_tags="museum",
    metrics=None,
    plan_id=None,
    session_id="s1",
):
    """Build a user event row for EventAccumulator tests.

    Parameters
    ----------
    event_type : str
        Name of the event in user_events.event.
    ts : datetime
        Event timestamp used by ordering and time decay.
    poi_tags : str, optional
        Value for entity.poi_tags.
    metrics : dict or None, optional
        Metrics payload for the event.
    plan_id : str or None, optional
        Plan identifier used for plan-scope behaviors.
    session_id : str, optional
        Session identifier for session-level counters.

    Returns
    -------
    dict
        Event document that matches the expected schema.
    """
    return {
        "event": event_type,
        "ts": ts,
        "entity": {"poi_tags": poi_tags},
        "metrics": metrics or {},
        "plan_id": plan_id,
        "session_id": session_id,
    }


@pytest.mark.unit
def test_resolve_wants_features_maps_known_and_unknown_categories():
    """Test _resolve_wants_features normalizes known categories and rejects unknowns."""
    assert ep._resolve_wants_features(" HOSTEL ") == ["accommodation"]
    assert ep._resolve_wants_features("unknown_category") == []


@pytest.mark.unit
def test_event_accumulator_processes_events_and_dedupes_visit_day_end():
    """Test EventAccumulator updates counters and dedupes day-end events by session number."""
    now = datetime(2026, 1, 20, 12, 0, 0)
    reopen_ts = now - timedelta(minutes=20)

    events = [
        _build_event("card_impression", now - timedelta(days=1)),
        _build_event("card_click", now - timedelta(days=1) + timedelta(seconds=1)),
        _build_event(
            "card_dwell",
            now - timedelta(days=1) + timedelta(seconds=2),
            metrics={"dwell_ms": 400, "followed_by_click": True},
        ),
        _build_event(
            "modal_dwell",
            now - timedelta(days=1) + timedelta(seconds=3),
            metrics={"dwell_ms": 600},
        ),
        _build_event("tripbag_add", now - timedelta(days=1) + timedelta(seconds=4)),
        _build_event("tripbag_remove", now - timedelta(days=1) + timedelta(seconds=5)),
        _build_event(
            "feedback_submitted",
            now - timedelta(days=1) + timedelta(seconds=6),
            metrics={"rating": 5, "rating_type": "pre_visit"},
        ),
        _build_event(
            "plan_reopened",
            reopen_ts,
            poi_tags="",
            plan_id="plan-a",
            session_id="s2",
        ),
        _build_event(
            "poi_completed",
            reopen_ts - timedelta(minutes=10),
            plan_id="plan-a",
            session_id="s2",
        ),
        _build_event(
            "visit_day_end_early",
            now - timedelta(minutes=10),
            poi_tags="",
            metrics={
                "day_index": 1,
                "visit_session_number": 1,
                "completion_ratio": 0.3,
            },
            plan_id="plan-a",
            session_id="s2",
        ),
        _build_event(
            "visit_day_end_early",
            now - timedelta(minutes=5),
            poi_tags="",
            metrics={
                "day_index": 1,
                "visit_session_number": 2,
                "completion_ratio": 0.8,
            },
            plan_id="plan-a",
            session_id="s2",
        ),
        _build_event("ai_sort_used", now - timedelta(days=1) + timedelta(seconds=7)),
        _build_event("manual_reorder", now - timedelta(days=1) + timedelta(seconds=8)),
        _build_event(
            "roadmap_dwell",
            now - timedelta(days=1) + timedelta(seconds=9),
            metrics={"dwell_ms": 900},
        ),
        _build_event("visit_navigate_click", now - timedelta(days=1) + timedelta(seconds=10)),
        _build_event("media_pin_drop", now - timedelta(days=1) + timedelta(seconds=11)),
        _build_event("calendar_export", now - timedelta(days=1) + timedelta(seconds=12)),
    ]

    recommendation_logs = MagicMock()
    recommendation_logs.find_one.return_value = {"user_features": {"age": "33"}}
    db = {"recommendation_logs": recommendation_logs}

    with patch("app.feature_store.event_processor.get_mongo_db", return_value=db), patch(
        "app.feature_store.event_processor._time_decay", return_value=1.0
    ):
        acc = ep.EventAccumulator("u001", events, now)
        acc.process()

    data = acc.get_processed_data()

    assert data["total_impressions"] == 1
    assert data["total_clicks"] == 1
    assert data["tripbag_adds"] == 1
    assert data["tripbag_removes"] == 1
    assert data["feedback_count"] == 1
    assert data["user_age"] == 33
    assert data["total_pois_completed"] == 0
    assert data["total_visit_sessions"] == 1
    assert data["visit_session_completion_ratios"] == [0.8]
    assert data["ai_sort_count"] == 1
    assert data["manual_reorder_count"] == 1
    assert data["last_modal_dwell_ms"] == 600.0
    assert data["roadmap_dwell_ms_list"] == [900.0]
    assert data["wants_impressions"]["museum"] == 1
    assert data["wants_adds"]["museum"] == 1
    assert data["wants_removes"]["museum"] == 1
    assert data["wants_beta_alpha"].get("museum", 0.0) > 0
    assert data["wants_beta_beta"].get("museum", 0.0) > 0


@pytest.mark.unit
def test_event_accumulator_handles_user_age_lookup_errors_gracefully():
    """Test EventAccumulator leaves user_age as None when age lookup fails."""
    now = datetime(2026, 1, 20, 12, 0, 0)
    events = [_build_event("card_click", now)]

    with patch("app.feature_store.event_processor.get_mongo_db", side_effect=RuntimeError("db down")):
        acc = ep.EventAccumulator("u001", events, now)
        acc.process()

    assert acc.get_processed_data()["user_age"] is None
