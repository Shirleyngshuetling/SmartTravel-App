"""Unit tests for app.services.user_service database-facing helpers."""

from unittest.mock import MagicMock, patch

import pytest

from app.config import DEFAULT_AGE, DEFAULT_PRICE_SENSITIVITY
from app.services import user_service as us


pytestmark = pytest.mark.unit


def _mock_conn_with_cursor(cursor: MagicMock) -> MagicMock:
    """Return a mock database connection bound to the given cursor."""
    conn = MagicMock()
    conn.cursor.return_value = cursor
    return conn


def test_load_user_from_postgres_returns_defaults_for_null_age_and_price():
    """Return default age and price sensitivity when database values are null."""
    cursor = MagicMock()
    cursor.fetchone.return_value = ["u1", None, None]

    with patch("app.services.user_service.get_postgres_conn", return_value=_mock_conn_with_cursor(cursor)):
        out = us.load_user_from_postgres("u1")

    assert out == {
        "user_id": "u1",
        "age": DEFAULT_AGE,
        "price_sensitivity": DEFAULT_PRICE_SENSITIVITY,
    }


def test_load_user_from_postgres_returns_none_when_missing():
    """Return None when the requested user is not found."""
    cursor = MagicMock()
    cursor.fetchone.return_value = None

    with patch("app.services.user_service.get_postgres_conn", return_value=_mock_conn_with_cursor(cursor)):
        out = us.load_user_from_postgres("u404")

    assert out is None


def test_load_plan_preferences_from_postgres_returns_selected_preferences_list():
    """Map normalized plan preference rows into selected_preferences."""
    cursor = MagicMock()
    cursor.fetchall.return_value = [
        ("plan-1", "chill_cafe"),
        ("plan-1", "art_history"),
        ("plan-1", "nature"),
        ("plan-1", "attractions"),
    ]

    with patch("app.services.user_service.get_postgres_conn", return_value=_mock_conn_with_cursor(cursor)):
        out = us.load_plan_preferences_from_postgres("plan-1")

    assert out["selected_preferences"] == ["chill_cafe", "art_history", "nature", "attractions"]


def test_load_excluded_place_ids_merges_tripbag_and_plan_ids():
    """Merge excluded place IDs from tripbag items and plan schedule entries."""
    cursor = MagicMock()
    cursor.fetchall.side_effect = [[("1",), ("2",)], [("3",), ("2",)]]

    with patch("app.services.user_service.get_postgres_conn", return_value=_mock_conn_with_cursor(cursor)):
        out = us.load_excluded_place_ids("u1", plan_id="plan-1")

    assert out == {"1", "2", "3"}
