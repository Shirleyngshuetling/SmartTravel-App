"""Unit tests for shared XGBoost feature configuration."""

from __future__ import annotations

import pytest

from model import xgboost_config as cfg


pytestmark = pytest.mark.unit


def test_all_features_concatenates_groups_in_defined_order():
    """Verify ALL_FEATURES is an ordered concat of all feature groups."""
    expected = (
        cfg.USER_BEHAVIORAL_FEATURES
        + cfg.CATEGORY_FEATURES
        + cfg.CONTEXT_FEATURES
        + cfg.POI_FEATURES
    )

    assert cfg.ALL_FEATURES == expected


def test_all_features_contains_unique_feature_names():
    """Verify ALL_FEATURES has no duplicate feature names."""
    assert len(cfg.ALL_FEATURES) == len(set(cfg.ALL_FEATURES))


def test_label_col_matches_training_target_name():
    """Verify LABEL_COL stays aligned with training target column name."""
    assert cfg.LABEL_COL == "feedback_score"
