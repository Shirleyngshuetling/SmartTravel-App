"""Unit tests for data.deepfm modules (mongo_fetchers, postgres_fetchers, row_assembly, synthetic_merge)."""

from datetime import datetime
from pathlib import Path
from unittest.mock import MagicMock, patch
import tempfile

import pandas as pd
import pytest

pytestmark = pytest.mark.unit


# ---------------------------------------------------------------------------
# DDF-01 to DDF-03: fetch_feature_store_snapshot
# ---------------------------------------------------------------------------

def _make_fs_cursor(docs):
    """Return a DB mock where db["feature_store"].find() yields *docs*."""
    db = MagicMock()
    col = MagicMock()
    col.find.return_value = iter(docs)
    db.__getitem__.return_value = col
    return db


def test_fetch_feature_store_snapshot_user_features():
    """user_features documents are keyed by (user_id, None)."""
    from data.deepfm.mongo_fetchers import fetch_feature_store_snapshot

    doc = {
        "user_id": "u1",
        "plan_id": None,
        "type": "user_features",
        "learned_general_wants": "museum|park",
        "learned_general_weights": "1.0|1.0",
    }
    db = _make_fs_cursor([doc])
    result = fetch_feature_store_snapshot(db=db)

    assert ("u1", None) in result
    entry = result[("u1", None)]
    assert entry["learned_general_wants"] == "museum|park"


def test_fetch_feature_store_snapshot_plan_features():
    """plan_features documents are keyed by (user_id, plan_id)."""
    from data.deepfm.mongo_fetchers import fetch_feature_store_snapshot

    doc = {
        "user_id": "u2",
        "plan_id": "p42",
        "type": "plan_features",
        "travel_plan_onboarding_wants": "cafe|bar",
        "learned_plan_wants": "",
        "learned_plan_weights": "",
    }
    db = _make_fs_cursor([doc])
    result = fetch_feature_store_snapshot(db=db)

    assert ("u2", "p42") in result
    assert result[("u2", "p42")]["travel_plan_onboarding_wants"] == "cafe|bar"


def test_fetch_feature_store_snapshot_empty_db():
    """Empty collection returns empty dict."""
    from data.deepfm.mongo_fetchers import fetch_feature_store_snapshot

    db = _make_fs_cursor([])
    result = fetch_feature_store_snapshot(db=db)

    assert result == {}


# ---------------------------------------------------------------------------
# DDF-04 to DDF-06: fetch_all_user_events_by_place
# ---------------------------------------------------------------------------

def _make_events_db(signal_docs, reopen_docs=None, skipped_docs=None):
    """Build a minimal mock DB for fetch_all_user_events_by_place."""
    db = MagicMock()
    col = MagicMock()
    db.__getitem__.return_value = col

    signal_cursor = MagicMock()
    signal_cursor.sort.return_value = iter(signal_docs)

    def _find(query=None, projection=None):
        q_event = (query or {}).get("event", {})
        # Distinguish the three find() calls by query shape
        if isinstance(q_event, dict) and "$in" in q_event:
            # Main signal events cursor
            return signal_cursor
        elif q_event == "plan_reopened":
            return iter(reopen_docs or [])
        else:
            # visit_day_end_early with skipped_place_ids
            return iter(skipped_docs or [])

    col.find.side_effect = _find
    return db


def test_fetch_all_user_events_groups_by_triple():
    """Events are grouped by (user_id, place_id, plan_id)."""
    from data.deepfm.mongo_fetchers import fetch_all_user_events_by_place

    events = [
        {"event": "card_click", "user_id": "u1", "entity": {"id": "poi1"}, "plan_id": "p1", "ts": datetime(2024, 1, 1), "metrics": {}, "context": {}, "ui": {}},
        {"event": "card_impression", "user_id": "u1", "entity": {"id": "poi1"}, "plan_id": "p1", "ts": datetime(2024, 1, 2), "metrics": {}, "context": {}, "ui": {}},
        {"event": "tripbag_add", "user_id": "u2", "entity": {"id": "poi2"}, "plan_id": "p2", "ts": datetime(2024, 1, 3), "metrics": {}, "context": {}, "ui": {}},
    ]
    db = _make_events_db(events)
    result = fetch_all_user_events_by_place(db=db)

    assert ("u1", "poi1", "p1") in result
    assert len(result[("u1", "poi1", "p1")]["events"]) == 2
    assert ("u2", "poi2", "p2") in result


def test_fetch_all_user_events_injects_skipped_pois():
    """visit_day_end_early is injected into each skipped POI group."""
    from data.deepfm.mongo_fetchers import fetch_all_user_events_by_place

    signal_events = []
    skipped_events = [
        {
            "event": "visit_day_end_early",
            "user_id": "u1",
            "plan_id": "p1",
            "ts": datetime(2024, 3, 1),
            "entity": {"id": "visit"},
            "metrics": {"skipped_place_ids": ["poi99"]},
            "context": {},
        }
    ]
    db = _make_events_db(signal_events, skipped_docs=skipped_events)
    result = fetch_all_user_events_by_place(db=db)

    assert ("u1", "poi99", "p1") in result
    injected = result[("u1", "poi99", "p1")]["events"]
    assert len(injected) == 1
    assert injected[0]["entity"]["id"] == "poi99"


def test_fetch_all_user_events_filters_by_reopen():
    """Events before plan_reopened boundary are not injected."""
    from data.deepfm.mongo_fetchers import fetch_all_user_events_by_place

    reopen_ts = datetime(2024, 6, 1, 12)
    skipped_events = [
        {
            "event": "visit_day_end_early",
            "user_id": "u1",
            "plan_id": "p1",
            "ts": datetime(2024, 5, 31, 10),  # before reopen
            "entity": {"id": "visit"},
            "metrics": {"skipped_place_ids": ["poi88"]},
            "context": {},
        }
    ]
    reopen_docs = [{"event": "plan_reopened", "plan_id": "p1", "ts": reopen_ts, "entity": {"id": "p1"}}]
    db = _make_events_db([], reopen_docs=reopen_docs, skipped_docs=skipped_events)
    result = fetch_all_user_events_by_place(db=db)

    assert ("u1", "poi88", "p1") not in result


# ---------------------------------------------------------------------------
# DDF-07 to DDF-08: fetch_shown_not_interacted
# ---------------------------------------------------------------------------

def test_fetch_shown_not_interacted_emits_negatives():
    """Uninteracted recommended items emit negative rows with label no_interaction."""
    from data.deepfm.mongo_fetchers import fetch_shown_not_interacted

    rec = {
        "user_id": "u1",
        "plan_id": "p1",
        "context": {},
        "user_features": {},
        "ts": datetime(2024, 1, 1),
        "rec_id": "rec1",
        "items": [{"place_id": "poi1", "poi_tags": "museum", "poi_cuisines": ""}],
    }
    col = MagicMock()
    col.estimated_document_count.return_value = 1
    col.find.return_value = iter([rec])
    db = MagicMock()
    db.__getitem__.return_value = col

    negatives = fetch_shown_not_interacted(db=db, interacted_pairs=set())

    assert len(negatives) == 1
    assert negatives[0]["feedback_rating"] == 2.0
    assert negatives[0]["label_source"] == "no_interaction"


def test_fetch_shown_not_interacted_skips_interacted():
    """Already-interacted pairs are excluded from negatives."""
    from data.deepfm.mongo_fetchers import fetch_shown_not_interacted

    rec = {
        "user_id": "u1",
        "plan_id": "p1",
        "context": {},
        "user_features": {},
        "ts": datetime(2024, 1, 1),
        "rec_id": "rec1",
        "items": [{"place_id": "poi1", "poi_tags": "museum", "poi_cuisines": ""}],
    }
    col = MagicMock()
    col.estimated_document_count.return_value = 1
    col.find.return_value = iter([rec])
    db = MagicMock()
    db.__getitem__.return_value = col

    # Mark this pair as already interacted
    negatives = fetch_shown_not_interacted(db=db, interacted_pairs={("u1", "poi1", "p1")})

    assert len(negatives) == 0


# ---------------------------------------------------------------------------
# DDF-09: fetch_postgres_users
# ---------------------------------------------------------------------------

def test_fetch_postgres_users_defaults_nulls():
    """Null age/price_sensitivity are replaced with defaults (30/3)."""
    from data.deepfm.postgres_fetchers import fetch_postgres_users

    mock_conn = MagicMock()
    mock_cur = MagicMock()
    mock_conn.cursor.return_value = mock_cur
    mock_cur.fetchall.return_value = [("u1", None, None), ("u2", 25, 2)]

    with patch("data.deepfm.postgres_fetchers.get_postgres_conn", return_value=mock_conn):
        result = fetch_postgres_users()

    assert result["u1"]["age"] == 30
    assert result["u1"]["price_sensitivity"] == 3
    assert result["u2"]["age"] == 25
    assert result["u2"]["price_sensitivity"] == 2


# ---------------------------------------------------------------------------
# DDF-10: fetch_postgres_places (VarLen format)
# ---------------------------------------------------------------------------

def test_fetch_postgres_places_varlen_format():
    """POI tags/cuisines converted to VarLen pipe-separated format with 1.0 weights."""
    from data.deepfm.postgres_fetchers import fetch_postgres_places
    from app.taxonomy import VALID_WANTS_FEATURES, CUISINE_KEYWORDS

    # Use a tag that's in VALID_WANTS_FEATURES and a cuisine in CUISINE_KEYWORDS
    valid_tag = next(iter(VALID_WANTS_FEATURES))
    valid_cuisine = next(iter(CUISINE_KEYWORDS))

    mock_conn = MagicMock()
    mock_cur = MagicMock()
    mock_conn.cursor.return_value = mock_cur
    mock_cur.fetchall.return_value = [
        ("p1", "Museum", "museum", "London", 0.8, [valid_tag], [valid_cuisine])
    ]

    with patch("data.deepfm.postgres_fetchers.get_postgres_conn", return_value=mock_conn):
        result = fetch_postgres_places()

    place = result["p1"]
    assert place["poi_tags"] == valid_tag
    assert place["poi_tag_weights"] == "1.0"
    assert valid_cuisine in place["poi_cuisines"]
    # All weights should be "1.0"
    if place["poi_cuisine_weights"]:
        for w in place["poi_cuisine_weights"].split("|"):
            assert w == "1.0"


def test_fetch_postgres_places_parses_string_cuisine_field():
    """String cuisine payloads with separators are normalized and filtered."""
    from data.deepfm.postgres_fetchers import fetch_postgres_places
    from app.taxonomy import VALID_WANTS_FEATURES, CUISINE_KEYWORDS

    valid_tag = next(iter(VALID_WANTS_FEATURES))
    c1 = CUISINE_KEYWORDS[0]
    c2 = CUISINE_KEYWORDS[1]

    mock_conn = MagicMock()
    mock_cur = MagicMock()
    mock_conn.cursor.return_value = mock_cur
    # cuisine value is a single string, includes supported and unsupported tokens
    mock_cur.fetchall.return_value = [
        ("p2", "Food Spot", "restaurant", "London", 0.6, [valid_tag], f"{c1};unknown|{c2}")
    ]

    with patch("data.deepfm.postgres_fetchers.get_postgres_conn", return_value=mock_conn):
        result = fetch_postgres_places()

    place = result["p2"]
    assert place["poi_cuisines"] == f"{c1}|{c2}"
    assert place["poi_cuisine_weights"] == "1.0|1.0"


# ---------------------------------------------------------------------------
# DDF-11: fetch_explicit_ratings
# ---------------------------------------------------------------------------

def test_fetch_explicit_ratings_pre_visit_priority():
    """pre_visit_interest takes priority over post_visit_rating."""
    from data.deepfm.postgres_fetchers import fetch_explicit_ratings

    mock_conn = MagicMock()
    mock_cur = MagicMock()
    mock_conn.cursor.return_value = mock_cur
    mock_cur.fetchall.return_value = [("u1", "poi1", 4.0, 2.0)]

    with patch("data.deepfm.postgres_fetchers.get_postgres_conn", return_value=mock_conn):
        result = fetch_explicit_ratings()

    assert result[("u1", "poi1")]["feedback_rating"] == 4.0


# ---------------------------------------------------------------------------
# DDF-12: fetch_plan_onboarding_wants
# ---------------------------------------------------------------------------

def test_fetch_plan_onboarding_wants_expands_swipe_cards():
    """Boolean swipe columns are expanded to pipe-separated tag strings."""
    from data.deepfm.postgres_fetchers import fetch_plan_onboarding_wants
    from app.taxonomy import SWIPE_CARD_TAGS

    # Build a row that sets the first swipe card column to True
    from data.deepfm.postgres_fetchers import _CARD_KEY_MAP
    wants_cols = list(_CARD_KEY_MAP.keys())

    # Activate first column only
    row_values = [False] * len(wants_cols)
    row_values[0] = True
    row = tuple(["plan1"] + row_values)

    mock_conn = MagicMock()
    mock_cur = MagicMock()
    mock_conn.cursor.return_value = mock_cur
    mock_cur.fetchall.return_value = [row]

    with patch("data.deepfm.postgres_fetchers.get_postgres_conn", return_value=mock_conn):
        result = fetch_plan_onboarding_wants()

    assert "plan1" in result
    # The first card key's tags should be in the result
    first_card_key = _CARD_KEY_MAP[wants_cols[0]]
    expected_tags = SWIPE_CARD_TAGS[first_card_key]
    returned_tags = result["plan1"].split("|") if result["plan1"] else []
    for tag in expected_tags:
        assert tag in returned_tags


# ---------------------------------------------------------------------------
# DDF-13: load_poi_quality_lookup
# ---------------------------------------------------------------------------

def test_load_poi_quality_lookup_missing_file():
    """Missing CSV returns empty dict gracefully."""
    from data.deepfm.postgres_fetchers import load_poi_quality_lookup

    with patch("data.deepfm.postgres_fetchers.PROCESSED_DIR", Path("/nonexistent/path")):
        result = load_poi_quality_lookup()

    assert result == {}


def test_load_poi_quality_lookup_successful_load(tmp_path):
    """CSV with expected headers is loaded into osm_id-indexed lookup."""
    from data.deepfm.postgres_fetchers import load_poi_quality_lookup

    csv_path = tmp_path / "deepfm_training_dataset.csv"
    pd.DataFrame(
        {
            "osm_id": ["poi1", "poi2"],
            "distance_to_center_km": [1.2, 4.8],
            "poi_density": [10.0, 5.0],
            "osm_completeness": [0.9, 0.7],
            "is_destination_attraction": [1, 0],
            "destination_quality": [0.8, 0.6],
            "has_wikipedia": [1, 0],
            "wikipedia_pageviews_log": [2.2, 0.0],
            "extra_col": ["x", "y"],
        }
    ).to_csv(csv_path, index=False)

    with patch("data.deepfm.postgres_fetchers.PROCESSED_DIR", tmp_path):
        result = load_poi_quality_lookup()

    assert set(result.keys()) == {"poi1", "poi2"}
    assert result["poi1"]["distance_to_center_km"] == pytest.approx(1.2)
    # Ensure only expected columns were loaded (extra_col should be ignored)
    assert "extra_col" not in result["poi1"]


def test_load_poi_quality_lookup_missing_osm_id_column(tmp_path):
    """CSV without osm_id header returns empty lookup."""
    from data.deepfm.postgres_fetchers import load_poi_quality_lookup

    csv_path = tmp_path / "deepfm_training_dataset.csv"
    pd.DataFrame(
        {
            "distance_to_center_km": [1.2],
            "poi_density": [10.0],
        }
    ).to_csv(csv_path, index=False)

    with patch("data.deepfm.postgres_fetchers.PROCESSED_DIR", tmp_path):
        result = load_poi_quality_lookup()

    assert result == {}


# ---------------------------------------------------------------------------
# DDF-14 to DDF-16: build_row
# ---------------------------------------------------------------------------

def test_build_row_assembles_complete_row():
    """All CSV_COLUMNS are present in the assembled row."""
    from data.deepfm.row_assembly import build_row, CSV_COLUMNS

    row = build_row(
        user_id="u1",
        place_id="poi1",
        plan_id="p1",
        user_prof={"age": 28, "price_sensitivity": 2},
        poi_data={"poi_name": "Test Museum", "poi_category": "museum", "poi_city": "London", "poi_popularity_score": 0.7, "poi_tags": "museum", "poi_tag_weights": "1.0", "poi_cuisines": "", "poi_cuisine_weights": ""},
        poi_quality={},
        plan_onboarding={"p1": "museum|park"},
        feature_store={},
        label_info={"feedback_rating": 4.0, "label_source": "tripbag_add"},
        context={"season": "summer", "hour": 14, "time_of_day": "afternoon", "weather_condition": "Clear", "temperature": 18.0, "event_count": 1, "event_rank": 0.5},
        event_ts=datetime(2024, 6, 15, 14),
    )

    assert row is not None
    for col in CSV_COLUMNS:
        assert col in row, f"Missing column: {col}"


def test_build_row_missing_quality_uses_defaults():
    """Missing POI quality features fall back to _POI_QUALITY_DEFAULTS."""
    from data.deepfm.row_assembly import build_row, _POI_QUALITY_DEFAULTS

    row = build_row(
        user_id="u1",
        place_id="poi_unknown",
        plan_id=None,
        user_prof={},
        poi_data={},
        poi_quality={},
        plan_onboarding={},
        feature_store={},
        label_info={"feedback_rating": 2.0, "label_source": "no_interaction"},
        context={},
    )

    assert row["poi_distance_to_center"] == _POI_QUALITY_DEFAULTS["distance_to_center_km"]
    assert row["poi_density"] == _POI_QUALITY_DEFAULTS["poi_density"]
    assert row["poi_has_wikipedia"] == _POI_QUALITY_DEFAULTS["has_wikipedia"]


def test_build_row_computes_tag_match():
    """Tag matching features are computed from wants vs POI tags."""
    from data.deepfm.row_assembly import build_row

    row = build_row(
        user_id="u1",
        place_id="poi1",
        plan_id="p1",
        user_prof={"age": 30, "price_sensitivity": 3},
        poi_data={"poi_tags": "museum", "poi_cuisines": ""},
        poi_quality={},
        plan_onboarding={"p1": "museum"},
        feature_store={},
        label_info={"feedback_rating": 4.0, "label_source": "tripbag_add"},
        context={},
    )

    assert row["tag_overlap_count"] >= 1
    assert row["tag_match_ratio"] > 0.0


# ---------------------------------------------------------------------------
# DDF-17 to DDF-19: merge_with_synthetic
# ---------------------------------------------------------------------------

def test_merge_with_synthetic_zero_ratio():
    """ratio=0 returns real data unchanged."""
    from data.deepfm.synthetic_merge import merge_with_synthetic

    real_df = pd.DataFrame({
        "user_id": ["u1", "u2"],
        "osm_id": ["poi1", "poi2"],
        "plan_id": ["p1", "p2"],
        "is_synthetic": [0, 0],
    })
    result = merge_with_synthetic(real_df, synthetic_ratio=0.0)

    assert len(result) == len(real_df)
    assert list(result["user_id"]) == ["u1", "u2"]


def test_merge_with_synthetic_samples_and_dedupes():
    """Synthetic rows are sampled at ratio and duplicates are removed."""
    from data.deepfm.synthetic_merge import merge_with_synthetic

    real_df = pd.DataFrame({
        "user_id": ["u1", "u2", "u3", "u4", "u5"],
        "osm_id": ["poi1", "poi2", "poi3", "poi4", "poi5"],
        "plan_id": ["p1", "p2", "p3", "p4", "p5"],
        "is_synthetic": [0, 0, 0, 0, 0],
        "feedback_rating": [4.0, 3.5, 2.0, 4.5, 3.0],
    })
    # Synthetic data that overlaps with real on (user_id, osm_id, plan_id)
    synth_data = pd.DataFrame({
        "user_id": ["u1", "uS1", "uS2"],
        "osm_id": ["poi1", "poiS1", "poiS2"],
        "plan_id": ["p1", "pS1", "pS2"],
        "is_synthetic": [1, 1, 1],
        "feedback_rating": [2.0, 3.0, 4.0],
    })

    with tempfile.NamedTemporaryFile(suffix=".csv", delete=False) as f:
        synth_path = Path(f.name)
        synth_data.to_csv(synth_path, index=False)

    result = merge_with_synthetic(real_df, synthetic_path=synth_path, synthetic_ratio=1.0)

    # Original real rows should still be present
    assert len(result) >= len(real_df)
    # No duplicate (user_id, osm_id, plan_id) combos
    dedup = result.drop_duplicates(subset=["user_id", "osm_id", "plan_id"])
    assert len(dedup) == len(result)

    synth_path.unlink(missing_ok=True)


def test_merge_with_synthetic_missing_file():
    """Missing synthetic file returns real data unchanged."""
    from data.deepfm.synthetic_merge import merge_with_synthetic

    real_df = pd.DataFrame({
        "user_id": ["u1"],
        "osm_id": ["poi1"],
        "plan_id": ["p1"],
        "is_synthetic": [0],
    })
    result = merge_with_synthetic(real_df, synthetic_path=Path("/nonexistent/synth.csv"), synthetic_ratio=0.5)

    assert len(result) == 1
    assert list(result["user_id"]) == ["u1"]
