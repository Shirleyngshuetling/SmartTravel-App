"""Unit tests for data.shared.tag_matching and data.shared.label_derivation."""

from datetime import datetime

import pytest

from data.shared.tag_matching import _safe_str, compute_tag_match_features
from data.shared.label_derivation import (
    normalize_plan_id,
    determine_season,
    determine_time_of_day,
    derive_label_from_events,
    _best_context,
    LABEL_SCORES,
)
from app.taxonomy import SEMANTIC_MAP

pytestmark = pytest.mark.unit


# ---------------------------------------------------------------------------
# DS-01 to DS-04: _safe_str
# ---------------------------------------------------------------------------

def test_safe_str_returns_empty_for_none():
    """None input returns empty string."""
    assert _safe_str(None) == ""


def test_safe_str_returns_empty_for_nan():
    """float('nan') returns empty string."""
    assert _safe_str(float("nan")) == ""


def test_safe_str_returns_empty_for_nan_string():
    """String 'nan' returns empty string."""
    assert _safe_str("nan") == ""


def test_safe_str_returns_string_for_normal_value():
    """Normal string value is returned as-is."""
    assert _safe_str("museum") == "museum"
    assert _safe_str("cafe|park") == "cafe|park"


# ---------------------------------------------------------------------------
# DS-05 to DS-08: compute_tag_match_features
# ---------------------------------------------------------------------------

def test_compute_tag_match_exact_matches():
    """Exact tag matches are counted correctly."""
    row = {
        "travel_plan_onboarding_wants": "museum|park",
        "poi_tags": "museum|cafe",
        "poi_cuisines": "",
    }
    result = compute_tag_match_features(row)

    assert result["tag_overlap_count"] == 1
    assert result["tag_match_ratio"] > 0.0


def test_compute_tag_match_semantic_matches():
    """Semantic matches via SEMANTIC_MAP are counted in tag_overlap_count."""
    # Pick a tag that has semantic synonyms and use one of the synonyms as the POI tag
    # "cafe" in SEMANTIC_MAP maps to ["cafe", "food", ...]; use "food" as the POI tag
    row = {
        "travel_plan_onboarding_wants": "cafe",
        "poi_tags": "food",
        "poi_cuisines": "",
    }
    result = compute_tag_match_features(row)
    # The tag "cafe" should match "food" via SEMANTIC_MAP
    assert result["tag_overlap_count"] >= 1


def test_compute_tag_match_no_wants():
    """Empty wants returns all zeros."""
    row = {
        "travel_plan_onboarding_wants": "",
        "learned_general_wants": "",
        "poi_tags": "museum|park",
        "poi_cuisines": "italian",
    }
    result = compute_tag_match_features(row)

    assert result["tag_overlap_count"] == 0
    assert result["tag_match_ratio"] == 0.0
    assert result["weighted_match_score"] == 0.0
    assert result["preference_alignment"] == 0.0
    assert result["category_group_match"] == 0
    assert result["is_preferred_category_group"] == 0


def test_compute_tag_match_falls_back_to_learned_wants():
    """learned_general_wants is used when travel_plan_onboarding_wants is empty."""
    row = {
        "travel_plan_onboarding_wants": "",
        "learned_general_wants": "museum",
        "poi_tags": "museum",
        "poi_cuisines": "",
    }
    result = compute_tag_match_features(row)

    assert result["tag_overlap_count"] == 1
    assert result["tag_match_ratio"] == 1.0


# ---------------------------------------------------------------------------
# DS-09 to DS-15: derive_label_from_events
# ---------------------------------------------------------------------------

def _ts(year=2024, month=6, day=1, hour=12):
    return datetime(year, month, day, hour)


def test_derive_label_explicit_rating_priority():
    """Explicit rating takes highest priority over all other signals."""
    events = [
        {
            "event": "feedback_submitted",
            "metrics": {"rating": 4.5},
            "ts": _ts(hour=14),
            "entity": {"id": "poi1"},
        },
        {
            "event": "tripbag_add",
            "ts": _ts(hour=10),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
    ]
    rating, source, details, context = derive_label_from_events(events, place_id="poi1")

    assert rating == 4.5
    assert source == "explicit_rating"
    assert details["explicit_rating"] == 4.5


def test_derive_label_completion_over_skipped():
    """poi_completed wins over visit_day_end_early when more recent."""
    events = [
        {
            "event": "visit_day_end_early",
            "ts": _ts(hour=10),
            "entity": {"id": "poi1"},
            "metrics": {"skipped_place_ids": ["poi1"]},
        },
        {
            "event": "poi_completed",
            "ts": _ts(hour=14),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
    ]
    rating, source, _, _ = derive_label_from_events(events, place_id="poi1")

    assert rating >= 4.8
    assert source == "poi_completed"


def test_derive_label_skipped_overrides_stale_positive():
    """visit_skipped overrides an older tripbag_add."""
    events = [
        {
            "event": "tripbag_add",
            "ts": _ts(hour=9),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
        {
            "event": "visit_day_end_early",
            "ts": _ts(hour=15),
            "entity": {"id": "poi1"},
            "metrics": {"skipped_place_ids": ["poi1"]},
        },
    ]
    rating, source, _, _ = derive_label_from_events(events, place_id="poi1")

    assert rating == LABEL_SCORES["visit_skipped"]
    assert source == "visit_skipped"


def test_derive_label_tripbag_removed_final():
    """Final tripbag removal overrides older tripbag_add."""
    events = [
        {
            "event": "tripbag_add",
            "ts": _ts(hour=9),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
        {
            "event": "tripbag_remove",
            "ts": _ts(hour=16),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
    ]
    rating, source, _, _ = derive_label_from_events(events, place_id="poi1")

    assert rating == LABEL_SCORES["tripbag_remove"]
    assert source == "tripbag_remove"


def test_derive_label_no_interaction_default():
    """Only an impression with no strong interaction returns no_interaction."""
    events = [
        {
            "event": "card_impression",
            "ts": _ts(hour=12),
            "entity": {"id": "poi1"},
            "metrics": {"dwell_ms": 500},
        },
    ]
    rating, source, _, _ = derive_label_from_events(events, place_id="poi1")

    assert rating == LABEL_SCORES["no_interaction"]
    assert source == "no_interaction"


def test_derive_label_click_high_dwell():
    """card_click with modal_dwell > 10s yields click_high_dwell label."""
    events = [
        {
            "event": "card_click",
            "ts": _ts(hour=12),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
        {
            "event": "modal_dwell",
            "ts": _ts(hour=12),
            "entity": {"id": "poi1"},
            "metrics": {"dwell_ms": 15_000},
        },
    ]
    rating, source, _, _ = derive_label_from_events(events, place_id="poi1")

    assert rating == LABEL_SCORES["click_high_dwell"]
    assert source == "click_high_dwell"


def test_derive_label_itinerary_state_resolution():
    """Active itinerary returns itinerary_add; removed itinerary returns itinerary_remove."""
    # Active state: add is more recent than remove
    events_active = [
        {
            "event": "itinerary_remove",
            "ts": _ts(hour=9),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
        {
            "event": "itinerary_add",
            "ts": _ts(hour=14),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
    ]
    rating, source, _, _ = derive_label_from_events(events_active, place_id="poi1")
    assert rating == LABEL_SCORES["itinerary_add"]
    assert source == "itinerary_add"

    # Removed state: remove is more recent than add
    events_removed = [
        {
            "event": "itinerary_add",
            "ts": _ts(hour=9),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
        {
            "event": "itinerary_remove",
            "ts": _ts(hour=14),
            "entity": {"id": "poi1"},
            "metrics": {},
        },
    ]
    rating, source, _, _ = derive_label_from_events(events_removed, place_id="poi1")
    assert rating == LABEL_SCORES["itinerary_remove"]
    assert source == "itinerary_remove"


# ---------------------------------------------------------------------------
# DS-16: normalize_plan_id
# ---------------------------------------------------------------------------

def test_normalize_plan_id_handles_none_and_empty():
    """None and empty string both normalize to empty string."""
    assert normalize_plan_id(None) == ""
    assert normalize_plan_id("") == ""
    assert normalize_plan_id("plan123") == "plan123"


# ---------------------------------------------------------------------------
# DS-17: determine_season
# ---------------------------------------------------------------------------

def test_determine_season_all_months():
    """All 12 months map to correct meteorological season."""
    season_map = {
        1: "winter", 2: "winter", 12: "winter",
        3: "spring", 4: "spring", 5: "spring",
        6: "summer", 7: "summer", 8: "summer",
        9: "autumn", 10: "autumn", 11: "autumn",
    }
    for month, expected in season_map.items():
        dt = datetime(2024, month, 15)
        assert determine_season(dt) == expected, f"month {month} should be {expected}"


# ---------------------------------------------------------------------------
# DS-18: determine_time_of_day
# ---------------------------------------------------------------------------

def test_determine_time_of_day_boundaries():
    """Hour maps to correct time-of-day period at boundaries."""
    assert determine_time_of_day(0) == "morning"
    assert determine_time_of_day(11) == "morning"
    assert determine_time_of_day(12) == "afternoon"
    assert determine_time_of_day(16) == "afternoon"
    assert determine_time_of_day(17) == "evening"
    assert determine_time_of_day(23) == "evening"


# ---------------------------------------------------------------------------
# DS-19 to DS-20: _best_context
# ---------------------------------------------------------------------------

def test_best_context_uses_weather_event():
    """Context with weather_condition is preferred over fallback."""
    events = [
        {
            "event": "card_click",
            "ts": _ts(hour=10),
            "entity": {"id": "poi1"},
            "context": {"weather_condition": "Rain", "temperature": 9.0, "season": "winter"},
        },
        {
            "event": "card_impression",
            "ts": _ts(hour=9),
            "entity": {"id": "poi1"},
            "context": {},
        },
    ]
    ctx = _best_context(events)

    assert ctx["weather_condition"] == "Rain"
    assert ctx["temperature"] == 9.0
    assert ctx["season"] == "winter"


def test_best_context_fallback_derives_season():
    """Fallback derives season from most recent event timestamp."""
    events = [
        {
            "event": "card_impression",
            "ts": datetime(2024, 7, 15, 14),
            "entity": {"id": "poi1"},
            "context": {},
        },
    ]
    ctx = _best_context(events)

    assert ctx["season"] == "summer"
    assert ctx["weather_condition"] == "Clear"
    assert ctx["temperature"] == 15.0
