"""Unit tests for data.merge modules (loaders, merger, feature_engineering, validation, output)."""

import tempfile
from io import StringIO
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

pytestmark = pytest.mark.unit


# ---------------------------------------------------------------------------
# DM-01: load_datasets
# ---------------------------------------------------------------------------

def test_load_datasets_returns_three_frames(tmp_path):
    """load_datasets returns (users, feedback, places) DataFrames with correct row counts."""
    from data.merge.loaders import load_datasets

    users = pd.DataFrame({"user_id": ["u1", "u2"], "age": [25, 35]})
    feedback = pd.DataFrame({"user_id": ["u1"], "osm_id": ["poi1"], "feedback_rating": [4.0]})
    places = pd.DataFrame({"osm_id": ["poi1", "poi2"], "name": ["Museum", "Park"]})

    u_path = tmp_path / "users.csv"
    f_path = tmp_path / "feedback.csv"
    p_path = tmp_path / "places.csv"
    users.to_csv(u_path, index=False)
    feedback.to_csv(f_path, index=False)
    places.to_csv(p_path, index=False)

    u, f, p = load_datasets(users_path=u_path, feedback_path=f_path, places_path=p_path)

    assert len(u) == 2
    assert len(f) == 1
    assert len(p) == 2


# ---------------------------------------------------------------------------
# DM-02 to DM-03: detect_feature_format
# ---------------------------------------------------------------------------

def test_detect_feature_format_varlen():
    """VarLen format detected by travel_plan_onboarding_wants column."""
    from data.merge.loaders import detect_feature_format

    df = pd.DataFrame({"travel_plan_onboarding_wants": ["museum|park"]})
    assert detect_feature_format(df) == "varlen"


def test_detect_feature_format_binary():
    """Binary format detected by wants_* columns."""
    from data.merge.loaders import detect_feature_format

    df = pd.DataFrame({"wants_museum": [1], "wants_cafe": [0]})
    assert detect_feature_format(df) == "binary"


# ---------------------------------------------------------------------------
# DM-04: get_feature_columns
# ---------------------------------------------------------------------------

def test_get_feature_columns_groups_by_type():
    """Columns grouped into varlen/tag/cuisine/wants lists."""
    from data.merge.loaders import get_feature_columns

    df = pd.DataFrame({
        "travel_plan_onboarding_wants": ["museum"],
        "poi_tags": ["museum|park"],
        "poi_cuisines": [""],
        "tag_museum": [1],
        "tag_park": [0],
        "cuisine_italian": [1],
        "wants_nature": [1],
    })
    result = get_feature_columns(df, fmt="varlen")

    assert "travel_plan_onboarding_wants" in result["varlen"]
    assert "tag_museum" in result["tag"]
    assert "cuisine_italian" in result["cuisine"]
    assert "wants_nature" in result["wants"]


# ---------------------------------------------------------------------------
# DM-05 to DM-06: merge_datasets
# ---------------------------------------------------------------------------

def test_merge_datasets_skips_existing_poi_features():
    """Place merge is skipped when feedback already has POI tag features."""
    from data.merge.merger import merge_datasets

    users = pd.DataFrame({"user_id": ["u1"], "age": [30], "price_sensitivity": [3]})
    feedback = pd.DataFrame({
        "user_id": ["u1"],
        "osm_id": ["poi1"],
        "feedback_rating": [4.0],
        "tag_cafe": [1],     # POI feature already present
        "age": [30],
    })
    places = pd.DataFrame({"osm_id": ["poi1"], "name": ["Cafe"]})

    result = merge_datasets(users, feedback, places)

    # Row count should match feedback (no rows dropped by place merge)
    assert len(result) == 1


def test_merge_datasets_drops_orphaned_feedback():
    """Feedback rows with no matching place are dropped."""
    from data.merge.merger import merge_datasets

    users = pd.DataFrame({"user_id": ["u1"], "age": [30], "price_sensitivity": [3]})
    feedback = pd.DataFrame({
        "user_id": ["u1", "u1"],
        "osm_id": ["poi1", "poi_orphan"],
        "feedback_rating": [4.0, 3.0],
    })
    places = pd.DataFrame({"osm_id": ["poi1"], "name": ["Museum"]})

    result = merge_datasets(users, feedback, places)

    # Orphaned row (poi_orphan has no matching place → name=NaN) should be dropped
    assert len(result) == 1
    assert "poi1" in result["osm_id"].values


# ---------------------------------------------------------------------------
# DM-07: _standardize_columns
# ---------------------------------------------------------------------------

def test_standardize_columns_renames_poi_id():
    """poi_id is renamed to osm_id and poi_id is added when osm_id exists."""
    from data.merge.merger import _standardize_columns

    df = pd.DataFrame({"osm_id": ["poi1"], "name": ["Museum"]})
    result = _standardize_columns(df)

    assert "osm_id" in result.columns
    assert "poi_id" in result.columns
    assert result["poi_id"].iloc[0] == "poi1"


# ---------------------------------------------------------------------------
# DM-08: fix_boolean_columns
# ---------------------------------------------------------------------------

def test_fix_boolean_columns_converts_to_int():
    """Bool and string booleans converted to 0/1 int."""
    from data.merge.merger import fix_boolean_columns

    df = pd.DataFrame({
        "flag_native": [True, False, True],
        "flag_str": ["True", "False", "True"],
    })
    result = fix_boolean_columns(df)

    assert result["flag_native"].tolist() == [1, 0, 1]
    assert result["flag_str"].tolist() == [1, 0, 1]
    assert result["flag_native"].dtype == int
    assert result["flag_str"].dtype == int


# ---------------------------------------------------------------------------
# DM-09: compute_tag_matching (varlen mode)
# ---------------------------------------------------------------------------

def test_compute_tag_matching_varlen_mode():
    """VarLen tag matching computes overlap and ratio columns."""
    from data.merge.feature_engineering import compute_tag_matching

    df = pd.DataFrame({
        "travel_plan_onboarding_wants": ["museum|park"],
        "learned_general_wants": [""],
        "poi_tags": ["museum"],
        "poi_cuisines": [""],
    })
    result = compute_tag_matching(df, fmt="varlen")

    assert "tag_overlap_count" in result.columns
    assert "tag_match_ratio" in result.columns
    assert result["tag_overlap_count"].iloc[0] >= 1
    assert result["tag_match_ratio"].iloc[0] > 0.0


# ---------------------------------------------------------------------------
# DM-10: compute_tag_matching (binary mode)
# ---------------------------------------------------------------------------

def test_compute_tag_matching_binary_mode():
    """Binary tag matching compares wants_* vs tag_* columns."""
    from data.merge.feature_engineering import compute_tag_matching

    df = pd.DataFrame({
        "wants_museum": [1, 0],
        "wants_cafe": [0, 1],
        "tag_museum": [1, 0],
        "tag_cafe": [0, 1],
    })
    result = compute_tag_matching(df, fmt="binary")

    assert "tag_overlap_count" in result.columns
    assert "tag_match_ratio" in result.columns
    assert result["tag_match_ratio"].iloc[0] == 1.0
    assert result["tag_match_ratio"].iloc[1] == 1.0


# ---------------------------------------------------------------------------
# DM-11: add_temporal_features
# ---------------------------------------------------------------------------

def test_add_temporal_features_extracts_from_timestamp():
    """hour, day_of_week, month are extracted from timestamp column."""
    from data.merge.feature_engineering import add_temporal_features

    df = pd.DataFrame({"timestamp": ["2024-06-15 14:30:00", "2024-12-25 09:00:00"]})
    result = add_temporal_features(df)

    assert "hour" in result.columns
    assert "day_of_week" in result.columns
    assert "month" in result.columns
    assert result["hour"].iloc[0] == 14
    assert result["month"].iloc[0] == 6
    assert result["month"].iloc[1] == 12


# ---------------------------------------------------------------------------
# DM-12: add_distance_buckets
# ---------------------------------------------------------------------------

def test_add_distance_buckets_categorizes_distance():
    """Distance values binned into categorical bucket labels."""
    from data.merge.feature_engineering import add_distance_buckets

    df = pd.DataFrame({"distance_from_home_km": [5.0, 25.0, 150.0]})
    result = add_distance_buckets(df)

    assert "distance_bucket" in result.columns
    buckets = result["distance_bucket"].tolist()
    assert buckets[0] == "very_close"
    assert buckets[1] == "close"
    assert buckets[2] == "very_far"


# ---------------------------------------------------------------------------
# DM-13 to DM-15: fill_missing_values
# ---------------------------------------------------------------------------

def test_fill_missing_values_binary_columns():
    """Binary features (wants_*, is_*) NaN filled with 0."""
    from data.merge.validation import fill_missing_values

    df = pd.DataFrame({
        "wants_museum": [1.0, float("nan")],
        "is_weekend": [float("nan"), 0.0],
    })
    result = fill_missing_values(df)

    assert result["wants_museum"].tolist() == [1, 0]
    assert result["is_weekend"].tolist() == [0, 0]
    assert result["wants_museum"].dtype == int


def test_fill_missing_values_varlen_string_columns():
    """VarLen string columns NaN filled with empty string."""
    from data.merge.validation import fill_missing_values

    df = pd.DataFrame({
        "travel_plan_onboarding_wants": ["museum|park", None],
        "poi_tags": [None, "cafe"],
    })
    result = fill_missing_values(df)

    assert result["travel_plan_onboarding_wants"].iloc[1] == ""
    assert result["poi_tags"].iloc[0] == ""


def test_fill_missing_values_numeric_columns():
    """Numeric features NaN filled with column median."""
    from data.merge.validation import fill_missing_values

    df = pd.DataFrame({
        "age": [20.0, float("nan"), 40.0],
    })
    result = fill_missing_values(df)

    assert not result["age"].isna().any()
    # Median of [20, 40] = 30.0
    assert result["age"].iloc[1] == 30.0


# ---------------------------------------------------------------------------
# DM-16: check_data_quality
# ---------------------------------------------------------------------------

def test_check_data_quality_reports_nans_and_ratings():
    """Quality report includes nan_total, rating_mean, rating_std."""
    from data.merge.validation import check_data_quality

    df = pd.DataFrame({
        "feedback_rating": [4.0, 3.5, 5.0, float("nan")],
        "age": [25, float("nan"), 35, 45],
    })
    report = check_data_quality(df)

    assert "nan_total" in report
    assert report["nan_total"] == 2
    assert "rating_mean" in report
    assert "rating_std" in report
    assert abs(report["rating_mean"] - (4.0 + 3.5 + 5.0) / 3) < 0.01


# ---------------------------------------------------------------------------
# DM-17 to DM-18: select_features
# ---------------------------------------------------------------------------

def test_select_features_varlen_includes_varlen_cols():
    """VarLen format output contains CORE_FEATURES + VARLEN_FEATURE_COLS."""
    from data.merge.output import select_features, CORE_FEATURES, VARLEN_FEATURE_COLS

    # Build a DataFrame with all required columns
    all_cols = list(set(CORE_FEATURES + VARLEN_FEATURE_COLS))
    df = pd.DataFrame({col: [1] for col in all_cols})

    result = select_features(df, fmt="varlen")

    for col in VARLEN_FEATURE_COLS:
        if col in df.columns:
            assert col in result.columns


def test_select_features_excludes_raw_columns():
    """Raw computation columns are excluded from output."""
    from data.merge.output import select_features, CORE_FEATURES, VARLEN_FEATURE_COLS, RAW_COLS

    all_cols = list(set(CORE_FEATURES + VARLEN_FEATURE_COLS + RAW_COLS))
    df = pd.DataFrame({col: [1] for col in all_cols})

    result = select_features(df, fmt="varlen")

    for raw_col in RAW_COLS:
        assert raw_col not in result.columns


# ---------------------------------------------------------------------------
# DM-19: save_dataset
# ---------------------------------------------------------------------------

def test_save_dataset_writes_csv(tmp_path):
    """DataFrame is saved to CSV at the specified path."""
    from data.merge.output import save_dataset

    df = pd.DataFrame({"user_id": ["u1", "u2"], "feedback_rating": [4.0, 3.5]})
    out_path = tmp_path / "output.csv"

    returned_path = save_dataset(df, output_path=out_path)

    assert returned_path == out_path
    assert out_path.exists()
    loaded = pd.read_csv(out_path)
    assert len(loaded) == 2
    assert list(loaded.columns) == list(df.columns)


# ---------------------------------------------------------------------------
# DM-20 to DM-29: branch coverage gaps
# ---------------------------------------------------------------------------

def test_compute_tag_matching_binary_handles_cuisine_semantic_and_category_paths():
    """Binary matcher handles cuisine, semantic, and category fallback branches."""
    from app.taxonomy import CATEGORY_KEYWORDS, CUISINE_KEYWORDS, SEMANTIC_MAP
    from data.merge.feature_engineering import compute_tag_matching

    cuisine_tag = CUISINE_KEYWORDS[0]
    semantic_tag = next(iter(SEMANTIC_MAP.keys()))
    semantic_match = SEMANTIC_MAP[semantic_tag][0]
    category_only = next(
        (c for c in CATEGORY_KEYWORDS if c not in SEMANTIC_MAP and c not in CUISINE_KEYWORDS),
        None,
    )

    if category_only is None:
        pytest.skip("No category keyword available outside semantic/cuisine maps")

    df = pd.DataFrame([
        {
            f"wants_{cuisine_tag}": 1,
            f"cuisine_{cuisine_tag}": 1,
        },
        {
            f"wants_{semantic_tag}": 1,
            f"tag_{semantic_match}": 1,
        },
        {
            f"wants_{category_only}": 1,
        },
    ]).fillna(0)

    result = compute_tag_matching(df, fmt="binary")

    # cuisine and semantic paths should each produce a positive match
    assert result["tag_overlap_count"].iloc[0] == 1
    assert result["tag_overlap_count"].iloc[1] == 1
    # category fallback row should execute without raising and keep ratio in range
    assert 0.0 <= result["tag_match_ratio"].iloc[2] <= 1.0


def test_add_temporal_features_without_timestamp_returns_unchanged():
    """No timestamp column should return DataFrame unchanged."""
    from data.merge.feature_engineering import add_temporal_features

    df = pd.DataFrame({"user_id": ["u1"], "age": [30]})
    result = add_temporal_features(df.copy())

    assert list(result.columns) == ["user_id", "age"]


def test_add_distance_buckets_without_distance_returns_unchanged():
    """No distance column should return DataFrame unchanged."""
    from data.merge.feature_engineering import add_distance_buckets

    df = pd.DataFrame({"user_id": ["u1"], "age": [30]})
    result = add_distance_buckets(df.copy())

    assert list(result.columns) == ["user_id", "age"]


def test_add_price_age_interaction_requires_both_columns():
    """Interaction feature is not added when either required column is missing."""
    from data.merge.feature_engineering import add_price_age_interaction

    df_missing_price = pd.DataFrame({"age": [20, 40]})
    df_missing_age = pd.DataFrame({"price_level": [1, 3]})

    out1 = add_price_age_interaction(df_missing_price.copy())
    out2 = add_price_age_interaction(df_missing_age.copy())

    assert "price_age_interaction" not in out1.columns
    assert "price_age_interaction" not in out2.columns


def test_add_price_age_interaction_computes_expected_values():
    """Interaction feature equals price_level * (age / 100)."""
    from data.merge.feature_engineering import add_price_age_interaction

    df = pd.DataFrame({"price_level": [2, 4], "age": [25, 50]})
    result = add_price_age_interaction(df.copy())

    assert result["price_age_interaction"].tolist() == [0.5, 2.0]


def test_select_features_binary_includes_binary_feature_columns():
    """Binary format includes wants_*, tag_*, and cuisine_* columns."""
    from data.merge.output import select_features

    df = pd.DataFrame({
        "user_id": ["u1"],
        "feedback_rating": [4.0],
        "wants_museum": [1],
        "tag_museum": [1],
        "cuisine_italian": [0],
    })

    result = select_features(df, fmt="binary")

    assert "wants_museum" in result.columns
    assert "tag_museum" in result.columns
    assert "cuisine_italian" in result.columns


def test_print_summary_varlen_includes_persona_and_varlen_sections(capsys):
    """Summary prints persona and VarLen sections when corresponding columns are present."""
    from data.merge.output import print_summary

    df = pd.DataFrame({
        "user_id": ["u1", "u2"],
        "poi_id": ["p1", "p2"],
        "poi_city": ["London", "Manchester"],
        "feedback_rating": [4.0, 3.0],
        "preference": ["culture", "nature"],
        "travel_plan_onboarding_wants": ["museum", "park"],
        "poi_tags": ["museum", "park"],
    })

    print_summary(df, fmt="varlen")
    output = capsys.readouterr().out

    assert "TRAINING DATA PREPARATION COMPLETE" in output
    assert "User Personas:" in output
    assert "VarLen preference columns:" in output
    assert "Unique POIs:" in output
    assert "Cities:" in output


def test_print_summary_binary_includes_binary_feature_counts(capsys):
    """Binary summary prints wants/tag/cuisine feature count lines."""
    from data.merge.output import print_summary

    df = pd.DataFrame({
        "user_id": ["u1"],
        "feedback_rating": [4.0],
        "wants_museum": [1],
        "tag_museum": [1],
        "cuisine_italian": [0],
    })

    print_summary(df, fmt="binary")
    output = capsys.readouterr().out

    assert "User wants_* features:" in output
    assert "POI tag_* features:" in output
    assert "POI cuisine_* features:" in output


def test_fill_missing_values_fills_categorical_unknown():
    """Non-VarLen categorical columns are filled with 'unknown'."""
    from data.merge.validation import fill_missing_values

    df = pd.DataFrame({
        "poi_category": [None, "museum"],
        "travel_plan_onboarding_wants": [None, "park"],
    })
    result = fill_missing_values(df)

    assert result["poi_category"].iloc[0] == "unknown"
    # VarLen columns should still be empty-string filled, not "unknown"
    assert result["travel_plan_onboarding_wants"].iloc[0] == ""


def test_check_data_quality_no_nans_and_tag_stats():
    """Quality report includes no-NaN branch and tag matching aggregate stats."""
    from data.merge.validation import check_data_quality

    df = pd.DataFrame({
        "feedback_rating": [4.0, 2.0],
        "tag_match_ratio": [0.5, 1.0],
        "tag_overlap_count": [1, 2],
    })
    report = check_data_quality(df)

    assert report["nan_total"] == 0
    assert "nan_by_column" not in report
    assert report["avg_match_ratio"] == pytest.approx(0.75)
    assert report["avg_overlap"] == pytest.approx(1.5)
