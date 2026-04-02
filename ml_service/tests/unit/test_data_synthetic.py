"""Unit tests for data.synthetic modules (users, behavior, calibration, shared)."""

import pickle
import tempfile
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd
import pytest

pytestmark = pytest.mark.unit


# ---------------------------------------------------------------------------
# DSY-01 to DSY-03: generate_users
# ---------------------------------------------------------------------------

def test_generate_users_assigns_personas():
    """Each user is assigned a valid global persona."""
    from data.synthetic.users.user_generator import generate_users
    from data.synthetic.shared.personas import GLOBAL_PERSONAS

    df = generate_users(n_users=20, seed=42)

    assert len(df) == 20
    for persona in df["global_persona"]:
        assert persona in GLOBAL_PERSONAS


def test_generate_users_age_in_range():
    """User ages fall within their persona's age range."""
    from data.synthetic.users.user_generator import generate_users
    from data.synthetic.shared.personas import GLOBAL_PERSONAS

    df = generate_users(n_users=50, seed=7)

    for _, row in df.iterrows():
        persona = GLOBAL_PERSONAS[row["global_persona"]]
        min_age, max_age = persona.age_range
        assert min_age <= row["age"] <= max_age, (
            f"User age {row['age']} out of range {persona.age_range} for {row['global_persona']}"
        )


def test_generate_users_reproducible_with_seed():
    """Same seed produces identical DataFrames."""
    from data.synthetic.users.user_generator import generate_users

    df1 = generate_users(n_users=30, seed=99)
    df2 = generate_users(n_users=30, seed=99)

    pd.testing.assert_frame_equal(df1, df2)


# ---------------------------------------------------------------------------
# DSY-04 to DSY-06: generate_travel_plans
# ---------------------------------------------------------------------------

def _make_users_df(n=10):
    from data.synthetic.users.user_generator import generate_users
    return generate_users(n_users=n, seed=42)


def test_generate_travel_plans_null_plan_ratio():
    """Null plan fraction approximately matches configured null_plan_ratio."""
    from data.synthetic.users.plan_generator import generate_travel_plans

    users_df = _make_users_df(50)
    plans_df = generate_travel_plans(users_df, plans_per_user=(1, 1), null_plan_ratio=0.4, seed=42)

    null_fraction = plans_df["is_null_plan"].mean()
    assert abs(null_fraction - 0.4) < 0.15, f"Null fraction {null_fraction:.2f} too far from 0.4"


def test_generate_travel_plans_null_plan_empty_wants():
    """Null plans have empty travel_plan_onboarding_wants."""
    from data.synthetic.users.plan_generator import generate_travel_plans

    users_df = _make_users_df(20)
    plans_df = generate_travel_plans(users_df, plans_per_user=(1, 1), null_plan_ratio=1.0, seed=42)

    for _, plan in plans_df[plans_df["is_null_plan"]].iterrows():
        assert plan["travel_plan_onboarding_wants"] == ""


def test_generate_travel_plans_active_plan_has_tags():
    """Active plans have non-empty travel_plan_onboarding_wants."""
    from data.synthetic.users.plan_generator import generate_travel_plans

    users_df = _make_users_df(20)
    plans_df = generate_travel_plans(users_df, plans_per_user=(1, 1), null_plan_ratio=0.0, seed=42)

    active_plans = plans_df[~plans_df["is_null_plan"]]
    # At least some active plans should have tags (persona-dependent but > 0 typically)
    assert len(active_plans) > 0
    # At least one active plan should have non-empty wants (culture_seeker always has high weights)
    assert active_plans["travel_plan_onboarding_wants"].str.len().max() > 0


# ---------------------------------------------------------------------------
# DSY-07 to DSY-09: compute_tag_match_score
# ---------------------------------------------------------------------------

def test_compute_tag_match_score_positive_match():
    """Matching tags yield positive score."""
    from data.synthetic.behavior.poi_loader import compute_tag_match_score

    score = compute_tag_match_score(
        user_wants={"museum", "park"},
        poi_tags={"museum"},
        poi_cuisines=set(),
    )
    assert score > 0.0


def test_compute_tag_match_score_negative_penalty():
    """Negative tags reduce the score."""
    from data.synthetic.behavior.poi_loader import compute_tag_match_score

    base_score = compute_tag_match_score(
        user_wants={"museum"},
        poi_tags={"museum", "bar"},
        poi_cuisines=set(),
    )
    penalized_score = compute_tag_match_score(
        user_wants={"museum"},
        poi_tags={"museum", "bar"},
        poi_cuisines=set(),
        negative_tags={"bar"},
    )
    assert penalized_score < base_score


def test_compute_tag_match_score_semantic_partial():
    """Semantic matches give partial credit (0.5 per match)."""
    from data.synthetic.behavior.poi_loader import compute_tag_match_score
    from app.taxonomy import SEMANTIC_MAP

    # Find a tag with semantic synonyms
    tag = "cafe"
    assert tag in SEMANTIC_MAP
    synonym = SEMANTIC_MAP[tag][1]  # Use second synonym to avoid exact match

    # user wants "cafe", POI has a semantic synonym → partial credit
    score_semantic = compute_tag_match_score(
        user_wants={tag},
        poi_tags={synonym},
        poi_cuisines=set(),
    )
    # Direct match score
    score_direct = compute_tag_match_score(
        user_wants={tag},
        poi_tags={tag},
        poi_cuisines=set(),
    )
    # Semantic match should give some credit but less than or equal to direct
    assert 0 < score_semantic <= score_direct


# ---------------------------------------------------------------------------
# DSY-10: compute_poi_quality_score
# ---------------------------------------------------------------------------

def test_compute_poi_quality_score_weighted_combination():
    """Quality score uses correct weights: 0.35q + 0.20c + 0.25p + 0.10w + 0.10v."""
    from data.synthetic.behavior.poi_loader import compute_poi_quality_score

    poi = {
        "destination_quality": 1.0,
        "osm_completeness": 1.0,
        "popularity": 1.0,
        "has_wikipedia": 1,
        "wikipedia_pageviews": 10.0,  # Normalized: min(10/10, 1) = 1.0
    }
    score = compute_poi_quality_score(poi)
    expected = 0.35 * 1.0 + 0.20 * 1.0 + 0.25 * 1.0 + 0.10 * 1 + 0.10 * 1.0
    assert abs(score - expected) < 1e-6


# ---------------------------------------------------------------------------
# DSY-11 to DSY-12: compute_context_score
# ---------------------------------------------------------------------------

def test_compute_context_score_seasonal_boost():
    """Season-appropriate POIs get a score > 1.0."""
    from data.synthetic.behavior.rating_simulator import compute_context_score

    score = compute_context_score(
        poi_tags={"museum"},
        poi_cuisines=set(),
        season="winter",       # winter boosts museum
        time_of_day="afternoon",
        weather="Clear",
    )
    assert score > 1.0


def test_compute_context_score_weather_penalty():
    """Outdoor POIs are penalized in bad weather (score < 1.0)."""
    from data.synthetic.behavior.rating_simulator import compute_context_score
    from app.taxonomy import OUTDOOR_POI_TAGS

    outdoor_tag = next(iter(OUTDOOR_POI_TAGS))
    score = compute_context_score(
        poi_tags={outdoor_tag},
        poi_cuisines=set(),
        season="summer",
        time_of_day="afternoon",
        weather="Rain",
    )
    assert score < 1.0


# ---------------------------------------------------------------------------
# DSY-13 to DSY-14: simulate_rating
# ---------------------------------------------------------------------------

def test_simulate_rating_clipped_to_range():
    """Rating is always in [1.0, 5.0] regardless of inputs."""
    from data.synthetic.behavior.rating_simulator import simulate_rating

    for _ in range(20):
        rating = simulate_rating(
            user_wants={"museum", "park"},
            negative_tags={"bar"},
            poi_tags={"park"},
            poi_cuisines=set(),
            poi_quality={"destination_quality": 0.5, "osm_completeness": 0.5, "popularity": 0.5, "has_wikipedia": 0, "wikipedia_pageviews": 0},
            season="summer",
            time_of_day="afternoon",
            weather="Clear",
            distance_km=5.0,
        )
        assert 1.0 <= rating <= 5.0, f"Rating {rating} out of [1.0, 5.0]"


def test_simulate_rating_distance_penalty():
    """Rating at 0km > rating at max_distance_km (given same other inputs)."""
    from data.synthetic.behavior.rating_simulator import simulate_rating
    import random

    random.seed(42)
    poi_quality = {"destination_quality": 0.8, "osm_completeness": 0.8, "popularity": 0.8, "has_wikipedia": 1, "wikipedia_pageviews": 5.0}

    # Average over multiple seeds to reduce noise
    close_ratings = []
    far_ratings = []
    for seed in range(30):
        random.seed(seed)
        close_ratings.append(simulate_rating(
            user_wants={"museum"},
            negative_tags=set(),
            poi_tags={"museum"},
            poi_cuisines=set(),
            poi_quality=poi_quality,
            season="summer",
            time_of_day="afternoon",
            weather="Clear",
            distance_km=0.0,
            noise_std=0.0,  # No noise for deterministic comparison
        ))
        random.seed(seed)
        far_ratings.append(simulate_rating(
            user_wants={"museum"},
            negative_tags=set(),
            poi_tags={"museum"},
            poi_cuisines=set(),
            poi_quality=poi_quality,
            season="summer",
            time_of_day="afternoon",
            weather="Clear",
            distance_km=10.0,
            noise_std=0.0,
        ))

    assert np.mean(close_ratings) > np.mean(far_ratings)


# ---------------------------------------------------------------------------
# DSY-15: generate_feedback
# ---------------------------------------------------------------------------

def test_generate_feedback_null_plan_uses_latent_tastes():
    """Null plan users get wants from GLOBAL_PERSONA_LATENT_TASTES."""
    from data.synthetic.behavior.feedback_generator import generate_feedback, GLOBAL_PERSONA_LATENT_TASTES
    from data.synthetic.users.user_generator import generate_users
    from data.synthetic.users.plan_generator import generate_travel_plans

    users_df = generate_users(n_users=5, seed=42)
    plans_df = generate_travel_plans(users_df, plans_per_user=(1, 1), null_plan_ratio=1.0, seed=42)

    # Build minimal poi_features
    poi_features = {
        "poi1": {
            "poi_tags": {"cafe", "museum"},
            "poi_cuisines": set(),
            "popularity": 0.7,
            "destination_quality": 0.6,
            "osm_completeness": 0.5,
            "has_wikipedia": 0,
            "wikipedia_pageviews": 0.0,
            "category": "museum",
            "city": "London",
            "latitude": 51.5,
            "longitude": -0.1,
        }
    }

    df = generate_feedback(
        users_df=users_df,
        plans_df=plans_df,
        poi_features=poi_features,
        n_interactions_per_plan=(1, 1),
        seed=42,
    )

    assert len(df) > 0
    # Verify user_wants are populated (latent tastes assigned)
    non_empty_wants = df["user_wants"].str.len() > 0
    assert non_empty_wants.any()


# ---------------------------------------------------------------------------
# DSY-16: load_survey_weights
# ---------------------------------------------------------------------------

def test_load_survey_weights_missing_file():
    """Missing pickle file returns None without raising exception."""
    from data.synthetic.calibration.load_survey import load_survey_weights

    with patch(
        "data.synthetic.calibration.load_survey.SURVEY_CALIBRATION_PKL",
        Path("/nonexistent/survey_calibration.pkl"),
    ):
        result = load_survey_weights()

    assert result is None


# ---------------------------------------------------------------------------
# DSY-17 to DSY-18: get_exploration_radius
# ---------------------------------------------------------------------------

def test_get_exploration_radius_samples_distribution():
    """Returns a value from the distribution list when present."""
    from data.synthetic.calibration.load_survey import get_exploration_radius

    survey = {"exploration_radius": {"distribution": [2.0, 5.0, 10.0], "mean": 5.0}}
    result = get_exploration_radius(survey, user_persona="young_budget")

    assert result in [2.0, 5.0, 10.0]


def test_get_exploration_radius_falls_back_to_mean():
    """Mean is used when no distribution key present."""
    from data.synthetic.calibration.load_survey import get_exploration_radius

    survey = {"exploration_radius": {"mean": 7.5}}
    result = get_exploration_radius(survey, user_persona="young_budget")

    assert result == 7.5


# ---------------------------------------------------------------------------
# DSY-19 to DSY-20: sample_dwell_time
# ---------------------------------------------------------------------------

def test_sample_dwell_time_uses_survey_distribution():
    """Dwell time sampled within one of the configured survey time ranges."""
    from data.synthetic.calibration.load_survey import sample_dwell_time

    survey = {
        "dwell_time": {
            "somewhat_interested": {
                "ranges": {"Medium browse (30-60 seconds)": (30, 60)},
                "probabilities": {"Medium browse (30-60 seconds)": 1.0},
            }
        }
    }
    result = sample_dwell_time(survey, interest_level="somewhat_interested")

    assert isinstance(result, int)
    assert 30 <= result <= 60


def test_sample_dwell_time_fallback_defaults():
    """Fallback defaults returned when no survey data (somewhat_interested: 20-60s)."""
    from data.synthetic.calibration.load_survey import sample_dwell_time

    result = sample_dwell_time(None, interest_level="somewhat_interested")

    assert isinstance(result, int)
    assert 20 <= result <= 60


# ---------------------------------------------------------------------------
# DSY-21: generate_default_calibration
# ---------------------------------------------------------------------------

def test_generate_default_calibration_has_all_keys():
    """Default calibration contains all required top-level sections."""
    from data.synthetic.calibration.survey_processor import generate_default_calibration

    calib = generate_default_calibration()

    required_keys = [
        "exploration_radius",
        "dwell_time",
        "tag_match_influence",
        "negative_tag_penalty",
        "weather_sensitivity",
        "event_interest",
    ]
    for key in required_keys:
        assert key in calib, f"Missing key: {key}"


# ---------------------------------------------------------------------------
# DSY-22: process_exploration_radius
# ---------------------------------------------------------------------------

def test_process_exploration_radius_maps_responses():
    """Text responses are mapped to numeric km values and returned as dict."""
    from data.synthetic.calibration.survey_processor import process_exploration_radius

    responses = pd.Series([
        "1-3 km (short transit/bike ride)",
        "3-5 km",
        "5-10 km",
    ])
    result = process_exploration_radius(responses)

    assert "mean" in result
    assert "std" in result
    assert "distribution" in result
    assert isinstance(result["distribution"], list)
    assert len(result["distribution"]) == 3
    assert result["mean"] > 0


# ---------------------------------------------------------------------------
# DSY-23 to DSY-24: build_rating_proxy
# ---------------------------------------------------------------------------

def test_build_rating_proxy_uses_osm_rating():
    """Raw OSM rating used when available (not replaced by fallback)."""
    from data.synthetic.calibration.calibrate_poi_statistics import build_rating_proxy

    df = pd.DataFrame({"rating": [4.2], "destination_quality": [0.5], "popularity_score": [0.5], "wikipedia_pageviews_log": [0.0]})
    result = build_rating_proxy(df)

    # Should use the raw rating (4.2) rather than the formula
    assert abs(result.iloc[0] - 4.2) < 0.01


def test_build_rating_proxy_fallback_formula():
    """Fallback formula used when no OSM rating: 3.0 + quality*1.7 + (pop-0.5)*0.6 + wiki*0.15, clipped."""
    from data.synthetic.calibration.calibrate_poi_statistics import build_rating_proxy

    quality = 0.8
    popularity = 0.7
    wiki = 2.0
    df = pd.DataFrame({
        "rating": [None],
        "destination_quality": [quality],
        "popularity_score": [popularity],
        "wikipedia_pageviews_log": [wiki],
    })
    result = build_rating_proxy(df)

    expected = 3.0 + quality * 1.7 + (popularity - 0.5) * 0.6 + wiki * 0.15
    # Should be clipped to [1.3, 4.9] by the fallback logic then [1.0, 5.0] overall
    expected_clipped = max(1.0, min(5.0, expected))
    assert abs(result.iloc[0] - expected_clipped) < 0.01


# ---------------------------------------------------------------------------
# DSY-25: calibrate_poi_statistics
# ---------------------------------------------------------------------------

def test_calibrate_poi_statistics_missing_file():
    """Missing POI dataset returns False without raising exception."""
    from data.synthetic.calibration.calibrate_poi_statistics import calibrate_poi_statistics

    with patch(
        "data.synthetic.calibration.calibrate_poi_statistics.DEEPFM_DATASET",
        Path("/nonexistent/deepfm_training_dataset.csv"),
    ):
        result = calibrate_poi_statistics()

    assert result is False


# ---------------------------------------------------------------------------
# DSY-26: PLAN_PERSONAS validation
# ---------------------------------------------------------------------------

def test_plan_persona_tag_weights_valid():
    """All plan personas have valid tag weights in [0.0, 1.0] and explore_radius_km > 0."""
    from data.synthetic.shared.personas import PLAN_PERSONAS

    for name, persona in PLAN_PERSONAS.items():
        assert persona.explore_radius_km > 0, f"{name}: explore_radius_km must be > 0"
        for tag, weight in persona.tag_weights.items():
            assert 0.0 <= weight <= 1.0, f"{name}: weight for '{tag}' is {weight}, out of [0, 1]"


# ---------------------------------------------------------------------------
# DSY-27 to DSY-33: I/O and POI extraction coverage gaps
# ---------------------------------------------------------------------------

def test_save_users_writes_csv(tmp_path):
    """save_users writes a CSV that round-trips expected user rows."""
    from data.synthetic.users.user_generator import generate_users, save_users

    users_df = generate_users(n_users=3, seed=11)
    out_path = tmp_path / "users.csv"

    returned = save_users(users_df, path=str(out_path))

    assert returned == str(out_path)
    loaded = pd.read_csv(out_path)
    assert len(loaded) == len(users_df)
    assert set(loaded.columns) == set(users_df.columns)


def test_save_travel_plans_writes_csv(tmp_path):
    """save_travel_plans writes a CSV that round-trips generated plan rows."""
    from data.synthetic.users.plan_generator import generate_travel_plans, save_travel_plans

    users_df = _make_users_df(4)
    plans_df = generate_travel_plans(users_df, plans_per_user=(1, 1), seed=9)
    out_path = tmp_path / "plans.csv"

    returned = save_travel_plans(plans_df, path=str(out_path))

    assert returned == str(out_path)
    loaded = pd.read_csv(out_path)
    assert len(loaded) == len(plans_df)
    assert set(loaded.columns) == set(plans_df.columns)


def test_save_feedback_writes_csv(tmp_path):
    """save_feedback writes generated feedback rows to CSV."""
    from data.synthetic.behavior.feedback_generator import generate_feedback, save_feedback
    from data.synthetic.users.user_generator import generate_users
    from data.synthetic.users.plan_generator import generate_travel_plans

    users_df = generate_users(n_users=3, seed=42)
    plans_df = generate_travel_plans(users_df, plans_per_user=(1, 1), null_plan_ratio=0.0, seed=42)
    poi_features = {
        "poi1": {
            "poi_tags": {"museum"},
            "poi_cuisines": set(),
            "popularity": 0.7,
            "destination_quality": 0.8,
            "osm_completeness": 0.8,
            "has_wikipedia": 1,
            "wikipedia_pageviews": 2.0,
            "category": "museum",
            "city": "London",
            "latitude": 51.5,
            "longitude": -0.1,
        }
    }
    feedback_df = generate_feedback(
        users_df=users_df,
        plans_df=plans_df,
        poi_features=poi_features,
        n_interactions_per_plan=(1, 1),
        seed=12,
    )
    out_path = tmp_path / "feedback.csv"

    returned = save_feedback(feedback_df, path=str(out_path))

    assert returned == str(out_path)
    loaded = pd.read_csv(out_path)
    assert len(loaded) == len(feedback_df)
    assert set(loaded.columns) == set(feedback_df.columns)


def test_load_poi_dataset_reads_csv(tmp_path):
    """load_poi_dataset loads a CSV file from explicit path."""
    from data.synthetic.behavior.poi_loader import load_poi_dataset

    poi_csv = tmp_path / "poi.csv"
    pd.DataFrame(
        {
            "osm_id": ["poi1"],
            "popularity_score": [0.7],
            "destination_quality": [0.8],
            "osm_completeness": [0.9],
            "has_wikipedia": [1],
            "wikipedia_pageviews_log": [2.0],
            "poi_category": ["museum"],
            "poi_city": ["London"],
            "tag_museum": [1],
            "cuisine_italian": [0],
        }
    ).to_csv(poi_csv, index=False)

    df = load_poi_dataset(path=poi_csv)

    assert len(df) == 1
    assert "osm_id" in df.columns


def test_load_poi_dataset_missing_file_raises():
    """Missing POI dataset path raises FileNotFoundError."""
    from data.synthetic.behavior.poi_loader import load_poi_dataset

    with pytest.raises(FileNotFoundError):
        load_poi_dataset(path=Path("/nonexistent/poi_dataset.csv"))


def test_extract_poi_features_builds_lookup_and_skips_empty_osm_id():
    """extract_poi_features skips empty-string osm_id and builds expected POI lookup rows."""
    from data.synthetic.behavior.poi_loader import extract_poi_features

    df = pd.DataFrame(
        {
            "osm_id": ["poi1", "", None],
            "tag_museum": [1, 0, 1],
            "tag_park": [0, 1, 0],
            "cuisine_italian": [1, 0, 0],
            "popularity_score": [0.9, 0.1, 0.3],
            "destination_quality": [0.8, 0.2, 0.4],
            "osm_completeness": [0.7, 0.1, 0.2],
            "has_wikipedia": [1, 0, 0],
            "wikipedia_pageviews_log": [3.0, 0.0, 0.0],
            "poi_category": ["museum", "park", "unknown"],
            "poi_city": ["London", "Manchester", "Leeds"],
        }
    )

    features = extract_poi_features(df)

    assert "poi1" in features
    # Current implementation stringifies NaN osm_id values to "nan".
    assert "nan" in features
    assert features["poi1"]["poi_tags"] == {"museum"}
    assert features["poi1"]["poi_cuisines"] == {"italian"}
    assert features["poi1"]["category"] == "museum"
    assert features["poi1"]["city"] == "London"


def test_extract_poi_features_defaults_missing_numeric_fields():
    """Missing numeric quality fields default to baseline values."""
    from data.synthetic.behavior.poi_loader import extract_poi_features

    df = pd.DataFrame(
        {
            "osm_id": ["poi2"],
            "tag_museum": [0],
            "cuisine_italian": [0],
        }
    )

    features = extract_poi_features(df)
    poi = features["poi2"]

    assert poi["popularity"] == pytest.approx(0.5)
    assert poi["destination_quality"] == pytest.approx(0.0)
    assert poi["osm_completeness"] == pytest.approx(0.0)
    assert poi["has_wikipedia"] == 0
    assert poi["wikipedia_pageviews"] == pytest.approx(0.0)
