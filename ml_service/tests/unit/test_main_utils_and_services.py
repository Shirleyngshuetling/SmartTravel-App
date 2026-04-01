"""Unit tests for service and utility helpers used by main routes.

This module contains unit tests for small, reusable helpers extracted from the
main application flow. The tests focus on deterministic business logic such as
DataFrame sanitization, temporal context building, preference expansion,
learned-feature application, event-based score boosting, Thompson resampling,
and weather alert label generation.
"""

from datetime import datetime
from unittest.mock import MagicMock, patch

import numpy as np
import pandas as pd
import pytest

from app.utils.response_formatter import sanitize_df, dedupe_ranked_results
from app.utils.context_builder import determine_season, determine_time_of_day
from app.services.user_service import (
    expand_swipe_preferences,
    build_travel_plan_onboarding_wants_varlen,
    apply_learned_features,
    load_user_for_recommendation,
)
from app.services.recommendation_service import apply_event_boost, thompson_resample
from app.services.weather_alert_service import get_weather_alert_label


pytestmark = pytest.mark.unit


def test_sanitize_df():
    """Ensure DataFrames are converted into JSON-safe values.

    Infinite and missing values should be replaced with the sentinel string
    ``"unknown"`` so the result can be serialized safely.
    """
    df = pd.DataFrame({"a": [1, np.inf, -np.inf, np.nan], "b": ["x", "y", None, "z"]})

    result = sanitize_df(df)

    assert result["a"].iloc[1] == "unknown"
    assert result["a"].iloc[2] == "unknown"
    assert result["a"].iloc[3] == "unknown"
    assert result["b"].iloc[2] == "unknown"


def test_determine_season():
    """Map calendar dates to the expected meteorological seasons."""
    assert determine_season(datetime(2025, 1, 15)) == "winter"
    assert determine_season(datetime(2025, 4, 10)) == "spring"
    assert determine_season(datetime(2025, 7, 20)) == "summer"
    assert determine_season(datetime(2025, 10, 5)) == "autumn"
    assert determine_season(datetime(2025, 12, 25)) == "winter"


def test_determine_time_of_day():
    """Map 24-hour clock values to morning, afternoon, or evening buckets."""
    assert determine_time_of_day(8) == "morning"
    assert determine_time_of_day(11) == "morning"
    assert determine_time_of_day(12) == "afternoon"
    assert determine_time_of_day(16) == "afternoon"
    assert determine_time_of_day(17) == "evening"
    assert determine_time_of_day(23) == "evening"


def test_dedupe_ranked_results_preserves_first_seen_order():
    """Keep only the first occurrence of each place_id while preserving order."""
    ranked = [
        {"place_id": "123", "prediction": 4.7},
        {"place_id": "456", "prediction": 4.5},
        {"place_id": "123", "prediction": 4.4},
        {"place_id": "", "prediction": 4.2},
    ]

    deduped = dedupe_ranked_results(ranked)

    assert [item["place_id"] for item in deduped] == ["123", "456"]


def test_expand_swipe_preferences_builds_fine_grained_flags():
    """Expand high-level onboarding wants into fine-grained wants_* flags."""
    user_info = {
        "user_id": "u001",
        "wants_chill_cafe": 1,
        "wants_art_history": 0,
    }

    expanded = expand_swipe_preferences(user_info)

    assert expanded["wants_cafe"] == 1
    assert expanded["wants_bakery"] == 1
    assert expanded["wants_museum"] == 0


def test_expand_swipe_preferences_noop_when_already_expanded():
    """Leave user preferences unchanged when fine-grained tags already exist."""
    user_info = {
        "user_id": "u001",
        "wants_pub": 1,
        "wants_chill_cafe": 0,
    }

    expanded = expand_swipe_preferences(dict(user_info))

    assert expanded == user_info


def test_build_travel_plan_onboarding_wants_varlen_from_binary_flags():
    """Convert binary wants_* flags into a pipe-separated VarLen feature."""
    user_info = {
        "user_id": "u001",
        "wants_cafe": 1,
        "wants_museum": 0,
        "wants_pub": 1,
    }

    built = build_travel_plan_onboarding_wants_varlen(user_info)
    tags = set(filter(None, built["travel_plan_onboarding_wants"].split("|")))

    assert tags == {"cafe", "pub"}


def test_apply_learned_features_sets_empty_when_no_feature_store_docs():
    """Fill learned-feature fields with empty defaults when no docs exist."""
    fs_mock = MagicMock()
    fs_mock.find_one.side_effect = [None, None]

    with patch("app.services.user_service.get_mongo_db", return_value={"feature_store": fs_mock}):
        user_info = {"user_id": "u001"}
        updated = apply_learned_features(user_info, "u001", plan_id="plan_1")

    assert updated["has_learned_features"] is False
    assert updated["learned_general_wants"] == ""
    assert updated["learned_plan_wants"] == ""


def test_apply_learned_features_combines_general_and_plan_docs():
    """Apply both general and plan-specific learned preferences when present."""
    general_doc = {
        "learned_general_wants": "museum|gallery",
        "learned_general_weights": "0.9|0.8",
    }
    plan_doc = {
        "learned_plan_wants": "restaurant|bar",
        "learned_plan_weights": "0.7|0.6",
    }
    fs_mock = MagicMock()
    fs_mock.find_one.side_effect = [general_doc, plan_doc]

    with patch("app.services.user_service.get_mongo_db", return_value={"feature_store": fs_mock}):
        user_info = {"user_id": "u001"}
        updated = apply_learned_features(user_info, "u001", plan_id="plan_1")

    assert updated["has_learned_features"] is True
    assert updated["learned_general_wants"] == "museum|gallery"
    assert updated["learned_plan_wants"] == "restaurant|bar"


def test_load_user_for_recommendation_sets_default_wants_without_plan():
    """Default all high-level wants to zero when no travel plan is provided."""
    with patch("app.services.user_service.load_user_from_postgres") as mock_user_load:
        mock_user_load.return_value = {
            "user_id": "u001",
            "age": 30,
            "price_sensitivity": 3,
        }

        user_info = load_user_for_recommendation("u001", plan_id=None)

    assert user_info["wants_chill_cafe"] == 0
    assert user_info["wants_dining_nightlife"] == 0
    assert user_info["wants_attractions"] == 0


def test_load_user_for_recommendation_merges_plan_preferences():
    """Merge plan preference flags into the loaded user profile."""
    with patch("app.services.user_service.load_user_from_postgres") as mock_user_load, patch(
        "app.services.user_service.load_plan_preferences_from_postgres"
    ) as mock_plan_load:
        mock_user_load.return_value = {
            "user_id": "u001",
            "age": 30,
            "price_sensitivity": 3,
        }
        mock_plan_load.return_value = {
            "wants_chill_cafe": 1,
            "wants_nature": 1,
        }

        user_info = load_user_for_recommendation("u001", plan_id="plan_1")

    assert user_info["wants_chill_cafe"] == 1
    assert user_info["wants_nature"] == 1


def test_apply_event_boost_applies_category_weight_and_resorts():
    """Boost event-relevant POIs and re-sort results by adjusted score."""
    results = [
        {"place_id": "123", "prediction": 4.0},
        {"place_id": "456", "prediction": 4.0},
    ]
    candidates = pd.DataFrame(
        {
            "osm_id": ["123", "456"],
            "poi_tags": ["bar|restaurant", "park"],
            "category": ["nightlife", "nature"],
        }
    )
    events = pd.DataFrame({"category": ["Music", "Music", "Sports"]})

    boosted = apply_event_boost(results, candidates, events)

    assert boosted[0]["place_id"] == "123"
    assert boosted[0]["event_boost"] > boosted[1]["event_boost"]
    assert boosted[0]["prediction"] > 4.0


def test_thompson_resample_blends_prediction_and_affinity():
    """Blend model prediction with sampled tag affinity during reranking."""
    ranked = [
        {"place_id": "123", "prediction": 5.0},
        {"place_id": "456", "prediction": 3.0},
    ]
    candidates = pd.DataFrame(
        {
            "osm_id": ["123", "456"],
            "poi_tags": ["museum", "park"],
            "category": ["museum", "park"],
        }
    )
    fs_doc = {
        "wants_beta_alpha": {"museum": 2.0},
        "wants_beta_beta": {"museum": 1.0},
    }

    with patch("app.services.recommendation_service.np.random.beta", return_value=0.9):
        reranked = thompson_resample(
            results=ranked,
            candidates_df=candidates,
            fs_doc=fs_doc,
            epsilon=0.5,
            top_k=2,
        )

    assert len(reranked) == 2
    assert reranked[0]["place_id"] == "123"
    assert reranked[0]["slot_score"] > reranked[1]["slot_score"]
    assert reranked[0]["thompson_affinity"] == 0.9


def test_get_weather_alert_label_uses_template_for_significant_weather():
    """Use a weather-specific template when significant conditions are present."""
    with patch("app.services.weather_alert_service.random.choice", return_value="Stay dry on {day}"):
        label = get_weather_alert_label("Rain", "Tuesday", temp=9.0)

    assert label == "Stay dry on Tuesday"