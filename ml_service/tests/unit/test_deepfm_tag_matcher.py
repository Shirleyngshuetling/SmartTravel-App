"""Unit tests for DeepFM tag matching feature computation."""

from __future__ import annotations

from types import SimpleNamespace

import pandas as pd
import pytest


pytestmark = pytest.mark.unit


def test_compute_tag_matching_varlen_counts_overlap(import_deepfm_module):
    """Verify VarLen matching computes overlap and ratio features."""
    module = import_deepfm_module("model.deepfm.tag_matcher")
    loader = SimpleNamespace(has_varlen=True)

    result = module.compute_tag_matching_features(
        pd.DataFrame(
            {
                "travel_plan_onboarding_wants": ["museum|cafe"],
                "poi_tags": ["museum"],
                "poi_cuisines": ["cafe"],
            }
        ),
        loader,
    )

    assert result["tag_overlap_count"].iloc[0] == 2
    assert result["tag_match_ratio"].iloc[0] == pytest.approx(1.0)
    assert result["weighted_match_score"].iloc[0] == pytest.approx(2.0)
    assert result["is_preferred_category_group"].iloc[0] == 1


def test_compute_tag_matching_varlen_falls_back_to_learned_wants(import_deepfm_module):
    """Verify VarLen matching falls back when onboarding wants are empty."""
    module = import_deepfm_module("model.deepfm.tag_matcher")
    loader = SimpleNamespace(has_varlen=True)

    result = module.compute_tag_matching_features(
        pd.DataFrame(
            {
                "travel_plan_onboarding_wants": [""],
                "learned_general_wants": ["museum"],
                "poi_tags": ["museum|park"],
                "poi_cuisines": [""],
            }
        ),
        loader,
    )

    assert result["tag_overlap_count"].iloc[0] == 1
    assert result["tag_match_ratio"].iloc[0] == pytest.approx(1.0)


def test_compute_tag_matching_binary_matches_tags_and_cuisines(import_deepfm_module):
    """Verify binary matching checks tag_ and cuisine_ feature columns."""
    module = import_deepfm_module("model.deepfm.tag_matcher")
    loader = SimpleNamespace(has_varlen=False)

    result = module.compute_tag_matching_features(
        pd.DataFrame(
            {
                "wants_museum": [1],
                "wants_asian": [1],
                "tag_museum": [1],
                "cuisine_asian": [1],
            }
        ),
        loader,
    )

    assert result["tag_overlap_count"].iloc[0] == 2
    assert result["tag_match_ratio"].iloc[0] == pytest.approx(1.0)
    assert result["weighted_match_score"].iloc[0] == pytest.approx(2.0)


def test_compute_tag_matching_binary_no_wants_returns_zeros(import_deepfm_module):
    """Verify binary matching returns zeroed features when wants_ columns are absent."""
    module = import_deepfm_module("model.deepfm.tag_matcher")
    loader = SimpleNamespace(has_varlen=False)

    result = module.compute_tag_matching_features(
        pd.DataFrame(
            {
                "tag_museum": [1],
            }
        ),
        loader,
    )

    assert result["tag_overlap_count"].iloc[0] == 0.0
    assert result["tag_match_ratio"].iloc[0] == 0.0
    assert result["weighted_match_score"].iloc[0] == 0.0
    assert result["is_preferred_category_group"].iloc[0] == 0
