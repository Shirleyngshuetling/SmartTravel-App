"""Unit tests for data.build_deepfm_data orchestrator."""

from __future__ import annotations

from datetime import datetime

import pandas as pd
import pytest

pytestmark = pytest.mark.unit


_MIN_COLUMNS = ["user_id", "osm_id", "plan_id", "feedback_rating"]


def _fake_row_builder(**kwargs):
    """Return a minimal row shape required by orchestrator output flow."""
    return {
        "user_id": kwargs["user_id"],
        "osm_id": kwargs["place_id"],
        "plan_id": kwargs["plan_id"],
        "feedback_rating": float(kwargs["label_info"]["feedback_rating"]),
    }


def _install_common_stubs(monkeypatch, module):
    """Install common deterministic stubs shared across tests."""
    monkeypatch.setattr(module, "get_mongo_db", lambda: object())
    monkeypatch.setattr(module, "fetch_feature_store_snapshot", lambda _db: {})
    monkeypatch.setattr(module, "fetch_plan_onboarding_wants", lambda: {})
    monkeypatch.setattr(module, "load_poi_quality_lookup", lambda: {})
    monkeypatch.setattr(module, "build_row", _fake_row_builder)
    monkeypatch.setattr(module, "normalize_plan_id", lambda plan_id: "" if plan_id is None else str(plan_id))
    monkeypatch.setattr(module, "derive_label_from_events", lambda events, place_id=None: (3.5, "derived", {}, {}))
    monkeypatch.setattr(module, "CSV_COLUMNS", list(_MIN_COLUMNS))


def test_main_returns_early_when_no_events_and_no_ratings(tmp_path, monkeypatch):
    """main() exits early without writing output when no events and no explicit ratings exist."""
    from data import build_deepfm_data as module

    _install_common_stubs(monkeypatch, module)
    monkeypatch.setattr(module, "fetch_postgres_users", lambda: {"u1": {"age": 30, "price_sensitivity": 3}})
    monkeypatch.setattr(module, "fetch_postgres_places", lambda: {})
    monkeypatch.setattr(module, "fetch_explicit_ratings", lambda: {})
    monkeypatch.setattr(module, "fetch_all_user_events_by_place", lambda _db: {})
    monkeypatch.setattr(module, "fetch_shown_not_interacted", lambda _db, _pairs: (_ for _ in ()).throw(AssertionError("should not be called")))

    out_path = tmp_path / "retrain.csv"
    module.main(["--output", str(out_path)])

    assert not out_path.exists()


def test_main_merges_synthetic_and_deduplicates_rows(tmp_path, monkeypatch):
    """main() merges synthetic rows when requested and dedupes on user/poi/plan."""
    from data import build_deepfm_data as module

    _install_common_stubs(monkeypatch, module)

    monkeypatch.setattr(module, "fetch_postgres_users", lambda: {"u1": {"age": 28, "price_sensitivity": 2}})
    monkeypatch.setattr(
        module,
        "fetch_postgres_places",
        lambda: {
            "poi1": {"poi_name": "Museum", "poi_category": "museum", "poi_city": "London", "poi_popularity_score": 0.8},
            "poi2": {"poi_name": "Park", "poi_category": "park", "poi_city": "London", "poi_popularity_score": 0.7},
            "poi3": {"poi_name": "Cafe", "poi_category": "cafe", "poi_city": "London", "poi_popularity_score": 0.6},
        },
    )
    monkeypatch.setattr(module, "fetch_explicit_ratings", lambda: {("u1", "poi2"): {"feedback_rating": 4.2, "label_source": "explicit_rating"}})
    monkeypatch.setattr(
        module,
        "fetch_all_user_events_by_place",
        lambda _db: {
            ("u1", "poi1", "p1"): {
                "events": [{"ts": datetime(2024, 1, 1, 12)}],
                "plan_id": "p1",
                "poi_meta": {},
            }
        },
    )
    monkeypatch.setattr(
        module,
        "fetch_shown_not_interacted",
        lambda _db, _pairs: [
            {
                "user_id": "u1",
                "place_id": "poi3",
                "plan_id": "p3",
                "feedback_rating": 2.0,
                "label_source": "no_interaction",
                "context": {},
            }
        ],
    )

    merge_calls: dict[str, object] = {}

    def _fake_merge(df: pd.DataFrame, synthetic_ratio: float = 0.0):
        merge_calls["called"] = True
        merge_calls["ratio"] = synthetic_ratio
        # Return one duplicate row to ensure dedupe path is exercised.
        return pd.concat([df, df.iloc[[0]]], ignore_index=True)

    monkeypatch.setattr(module, "merge_with_synthetic", _fake_merge)

    out_path = tmp_path / "retrain_with_synth.csv"
    module.main(["--output", str(out_path), "--synthetic_ratio", "0.5"])

    assert merge_calls.get("called") is True
    assert merge_calls.get("ratio") == pytest.approx(0.5)
    assert out_path.exists()

    df = pd.read_csv(out_path)
    assert len(df) == 3
    assert set(df["osm_id"]) == {"poi1", "poi2", "poi3"}


def test_main_limit_users_filters_event_and_negative_rows(tmp_path, monkeypatch):
    """main() applies --limit_users whitelist before row assembly."""
    from data import build_deepfm_data as module

    _install_common_stubs(monkeypatch, module)

    # Dict insertion order matters for limit_users; first user should be kept.
    monkeypatch.setattr(
        module,
        "fetch_postgres_users",
        lambda: {
            "u1": {"age": 30, "price_sensitivity": 3},
            "u2": {"age": 31, "price_sensitivity": 2},
        },
    )
    monkeypatch.setattr(
        module,
        "fetch_postgres_places",
        lambda: {
            "poi1": {"poi_name": "Museum", "poi_category": "museum", "poi_city": "London", "poi_popularity_score": 0.8},
            "poi2": {"poi_name": "Park", "poi_category": "park", "poi_city": "London", "poi_popularity_score": 0.7},
        },
    )
    monkeypatch.setattr(module, "fetch_explicit_ratings", lambda: {})
    monkeypatch.setattr(
        module,
        "fetch_all_user_events_by_place",
        lambda _db: {
            ("u1", "poi1", "p1"): {"events": [{"ts": datetime(2024, 1, 1, 12)}], "plan_id": "p1", "poi_meta": {}},
            ("u2", "poi2", "p2"): {"events": [{"ts": datetime(2024, 1, 1, 13)}], "plan_id": "p2", "poi_meta": {}},
        },
    )
    monkeypatch.setattr(
        module,
        "fetch_shown_not_interacted",
        lambda _db, _pairs: [
            {
                "user_id": "u2",
                "place_id": "poi2",
                "plan_id": "p2",
                "feedback_rating": 2.0,
                "label_source": "no_interaction",
                "context": {},
            }
        ],
    )
    monkeypatch.setattr(module, "merge_with_synthetic", lambda df, synthetic_ratio=0.0: df)

    out_path = tmp_path / "limit_users.csv"
    module.main(["--output", str(out_path), "--limit_users", "1"])

    df = pd.read_csv(out_path)
    assert set(df["user_id"]) == {"u1"}
