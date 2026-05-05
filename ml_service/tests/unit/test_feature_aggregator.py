"""test_feature_aggregator - Unit tests for feature_aggregator facade.

Focused tests for orchestration logic in app.feature_aggregator.
"""

from datetime import datetime
from unittest.mock import ANY, MagicMock, call, patch

import pytest

import sys
from pathlib import Path


TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app import feature_aggregator as fa


def _build_db_with_events(events):
    """Build a mocked Mongo-like db payload for aggregate tests.

    Parameters
    ----------
    events : list[dict]
        Event rows returned by user_events.find(...).sort("ts", 1).

    Returns
    -------
    tuple[dict, MagicMock]
        Mock db dictionary and the user_events collection mock.
    """
    user_events_col = MagicMock()
    find_result = MagicMock()
    find_result.sort.return_value = events
    user_events_col.find.return_value = find_result

    db = {
        "user_events": user_events_col,
        "feature_store": MagicMock(),
    }
    return db, user_events_col


@pytest.mark.unit
def test_aggregate_user_returns_none_when_no_matching_events():
    """Test aggregate_user returns None when no events match."""
    db, user_events_col = _build_db_with_events([])

    result = fa.aggregate_user("u001", db=db, plan_id=None)

    assert result is None
    user_events_col.find.assert_called_once_with(
        {"user_id": "u001", "plan_id": {"$in": [None, ""]}}
    )


@pytest.mark.unit
def test_aggregate_user_delegates_to_accumulator_and_document_builder():
    """Test aggregate_user delegates processing to feature_store modules."""
    events = [{"event": "card_click", "ts": datetime(2026, 1, 1, 12, 0, 0)}]
    db, user_events_col = _build_db_with_events(events)

    accumulator = MagicMock()
    accumulator.get_processed_data.return_value = {"processed": True}
    expected_doc = {"type": "user_features", "user_id": "u001", "plan_id": None}

    with patch("app.feature_aggregator.EventAccumulator", return_value=accumulator) as mock_acc, patch(
        "app.feature_aggregator.build_feature_store_doc", return_value=expected_doc
    ) as mock_build:
        result = fa.aggregate_user("u001", db=db, plan_id=None)

    assert result == expected_doc
    user_events_col.find.assert_called_once_with(
        {"user_id": "u001", "plan_id": {"$in": [None, ""]}}
    )
    mock_acc.assert_called_once_with("u001", events, ANY)
    accumulator.process.assert_called_once()
    mock_build.assert_called_once_with("u001", ANY, None, {"processed": True})


@pytest.mark.unit
def test_upsert_user_features_uses_type_user_and_plan_id_filter():
    """Test upsert_user_features writes with stable upsert filter keys."""
    db = {"feature_store": MagicMock()}
    doc = {"type": "plan_features", "user_id": "u001", "plan_id": "plan-a"}

    fa.upsert_user_features(doc, db=db)

    db["feature_store"].update_one.assert_called_once_with(
        {"type": "plan_features", "user_id": "u001", "plan_id": "plan-a"},
        {"$set": doc},
        upsert=True,
    )


@pytest.mark.unit
def test_aggregate_single_user_with_plan_aggregates_once():
    """Test aggregate_single_user with plan_id aggregates only that plan."""
    db = {"user_events": MagicMock()}
    plan_doc = {"type": "plan_features", "user_id": "u001", "plan_id": "plan-a"}

    with patch("app.feature_aggregator.get_mongo_db", return_value=db), patch(
        "app.feature_aggregator.aggregate_user", return_value=plan_doc
    ) as mock_aggregate_user, patch(
        "app.feature_aggregator.upsert_user_features"
    ) as mock_upsert:
        result = fa.aggregate_single_user("u001", plan_id="plan-a")

    assert result == plan_doc
    mock_aggregate_user.assert_called_once_with("u001", db, plan_id="plan-a")
    mock_upsert.assert_called_once_with(plan_doc, db)


@pytest.mark.unit
def test_aggregate_single_user_runs_user_and_distinct_plan_aggregations():
    """Test aggregate_single_user runs user-level and per-plan rollups."""
    db = {"user_events": MagicMock()}
    db["user_events"].distinct.return_value = ["plan-a", "", None, "plan-b"]

    with patch("app.feature_aggregator.get_mongo_db", return_value=db), patch(
        "app.feature_aggregator.aggregate_user"
    ) as mock_aggregate_user, patch(
        "app.feature_aggregator.upsert_user_features"
    ) as mock_upsert:
        mock_aggregate_user.side_effect = [
            {"type": "user_features", "user_id": "u001", "plan_id": None},
            {"type": "plan_features", "user_id": "u001", "plan_id": "plan-a"},
            None,
        ]

        result = fa.aggregate_single_user("u001")

    assert result == {"type": "user_features", "user_id": "u001", "plan_id": None}
    mock_aggregate_user.assert_has_calls(
        [
            call("u001", db, plan_id=None),
            call("u001", db, plan_id="plan-a"),
            call("u001", db, plan_id="plan-b"),
        ]
    )
    assert mock_upsert.call_count == 2


@pytest.mark.unit
def test_aggregate_all_users_calls_global_rollups_and_returns_count():
    """Test aggregate_all_users runs rollups once and returns user count."""
    db = {"user_events": MagicMock()}
    db["user_events"].distinct.return_value = ["u001", "u002"]

    with patch("app.feature_aggregator.get_mongo_db", return_value=db), patch(
        "app.feature_aggregator.aggregate_single_user"
    ) as mock_single_user, patch(
        "app.feature_aggregator.compute_place_cooccurrence"
    ) as mock_compute_cooccurrence, patch(
        "app.feature_aggregator.compute_poi_behavioral_stats"
    ) as mock_compute_poi_stats:
        count = fa.aggregate_all_users()

    assert count == 2
    mock_single_user.assert_has_calls([call("u001"), call("u002")])
    mock_compute_cooccurrence.assert_called_once_with(db)
    mock_compute_poi_stats.assert_called_once_with(db)
