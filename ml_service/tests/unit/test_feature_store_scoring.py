"""test_feature_store_scoring - Unit tests for scoring helpers.

Tests pure scoring functions in app.feature_store.scoring.
"""

from datetime import datetime, timedelta

import pytest

import sys
from pathlib import Path


TEST_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = TEST_DIR.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.feature_store import scoring


@pytest.mark.unit
def test_safe_div_returns_default_for_zero_denominator():
    """Test _safe_div returns the provided default when denominator is zero."""
    assert scoring._safe_div(10, 0, default=-1.0) == -1.0


@pytest.mark.unit
def test_time_decay_half_life_and_boundary_values():
    """Test _time_decay returns expected values for half-life and edge cases."""
    now = datetime.utcnow()
    one_half_life_ago = now - timedelta(days=scoring.DECAY_HALF_LIFE_DAYS)

    assert scoring._time_decay(one_half_life_ago, now) == pytest.approx(0.5, rel=1e-2)
    assert scoring._time_decay(None, now) == 1.0
    assert scoring._time_decay(now + timedelta(hours=1), now) == 1.0


@pytest.mark.unit
def test_beta_confidence_increases_with_more_observations():
    """Test _beta_confidence increases as observation counts grow."""
    low = scoring._beta_confidence(0.0, 0.0)
    high = scoring._beta_confidence(100.0, 100.0)

    assert 0.0 <= low <= 1.0
    assert 0.0 <= high <= 1.0
    assert high > low


@pytest.mark.unit
def test_evidence_scoring_caps_high_score_without_hard_intent():
    """Test evidence scoring caps scores when hard-intent ratio is too low."""
    score = scoring._apply_evidence_based_scoring(
        total_points=30.0,
        hard_points=1.0,
        ignore_intent_points=0.0,
        impressions=0,
        engagements=0,
        total_weighted_events=30.0,
    )

    assert score <= scoring.HIGH_INTENT_THRESHOLD


@pytest.mark.unit
def test_evidence_scoring_penalizes_low_engagement_at_high_impressions():
    """Test evidence scoring applies impression dampening for low engagement."""
    high_engagement = scoring._apply_evidence_based_scoring(
        total_points=10.0,
        hard_points=10.0,
        ignore_intent_points=0.0,
        impressions=20,
        engagements=10,
        total_weighted_events=10.0,
    )
    low_engagement = scoring._apply_evidence_based_scoring(
        total_points=10.0,
        hard_points=10.0,
        ignore_intent_points=0.0,
        impressions=20,
        engagements=0,
        total_weighted_events=10.0,
    )

    assert low_engagement < high_engagement
