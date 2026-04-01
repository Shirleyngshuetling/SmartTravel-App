"""app.feature_store.scoring - pure scoring functions.

All functions here are pure (no side effects, no I/O) and depend only
on constants from ``app.feature_store.constants``.

Functions
---------
_safe_div                    : Safe division with configurable default
_time_decay                  : Exponential decay based on event age (14-day half-life)
_beta_confidence             : Beta-Binomial posterior confidence estimate
_apply_evidence_based_scoring: Four-part strategy producing calibrated [0,1] scores
"""

import math
import numpy as np
from datetime import datetime

from app.feature_store.constants import (
    DECAY_HALF_LIFE_DAYS,
    BETA_PRIOR_ALPHA, BETA_PRIOR_BETA,
    BASELINE_ACTIVITY_LEVEL, CURVE_STEEPNESS,
    HIGH_INTENT_THRESHOLD, MIN_HARD_ACTION_RATIO,
    MIN_IMPRESSIONS_FOR_PENALTY, ENGAGEMENT_RATE_FLOOR,
    IMPRESSION_PENALTY_STRENGTH,
)


def _safe_div(a: float, b: float, default: float = 0.0) -> float:
    """Safe division that returns *default* when denominator is zero."""
    return a / b if b else default


def _time_decay(event_ts: datetime, now: datetime) -> float:
    """Exponential decay factor in [0, 1] based on event age.

    Uses ``DECAY_HALF_LIFE_DAYS`` (14 days) so that an event exactly
    one half-life old gets multiplied by 0.5.  Events older than
    2× half-life contribute only ~25% of their original weight.
    """
    if event_ts is None:
        return 1.0
    age_days = (now - event_ts).total_seconds() / 86400.0
    if age_days <= 0:
        return 1.0
    return math.exp(-math.log(2) * age_days / DECAY_HALF_LIFE_DAYS)


def _beta_confidence(observed_alpha: float, observed_beta: float) -> float:
    """Compute confidence from a Beta-Binomial posterior.

    The posterior is Beta(alpha, beta) where:
      alpha = BETA_PRIOR_ALPHA + observed_alpha
      beta  = BETA_PRIOR_BETA  + observed_beta

    Confidence = 1 - Var(posterior) / Var(prior)
    Prior variance = Var(Beta(1,1)) = 1/(4·3) = 1/12

    Returns a value in [0, 1]:
      0 = no observations (posterior == prior, maximum uncertainty)
      1 = infinite observations (zero posterior variance, full confidence)

    When confidence is low, the learned weight is shrunk toward PRIOR_WEIGHT
    so that DeepFM doesn't over-commit to an unreliable signal.
    """
    a = BETA_PRIOR_ALPHA + observed_alpha
    b = BETA_PRIOR_BETA + observed_beta
    ab = a + b
    posterior_var = (a * b) / (ab * ab * (ab + 1.0))
    prior_var = 1.0 / 12.0
    return float(np.clip(1.0 - posterior_var / prior_var, 0.0, 1.0))


def _apply_evidence_based_scoring(
    total_points: float,
    hard_points: float,
    ignore_intent_points: float,
    impressions: int,
    engagements: int,
    total_weighted_events: float,
) -> float:
    """Apply four-part evidence-based scoring strategy with activity normalization.

    Produces a calibrated score in [0, 1] for a single wants-feature tag.

    Strategy
    --------
    0. **Activity Normalization**: Scale points by user's total activity
       so that active users (1000 events) and casual users (20 events)
       are compared on equal footing.
       Formula: normalized = (points / total_weighted_events) * BASELINE_ACTIVITY_LEVEL

    1. **Absolute Thresholding**: Use asymptotic curve (1 - e^(-kx))
       on normalized points.  Requires substantial evidence to approach 1.0.

    2. **High-Intent Override**: Cap score at 0.65 if insufficient hard actions.
       At least 50% of points must come from hard actions (tripbag_add, navigate,
       poi_completed, etc.).  Post-commitment events (roadmap_dwell, ai_sort,
       manual_reorder) are excluded from the denominator.

    3. **Impression Dampening**: Penalize tags frequently seen but rarely engaged.
       If engagement_rate < 10% and seen 5+ times, apply proportional penalty.

    Parameters
    ----------
    total_points : float
        Total accumulated points from all interactions (time-decayed, weighted).
    hard_points : float
        Points from high-intent actions only.
    ignore_intent_points : float
        Points from post-commitment actions (excluded from intent ratio).
    impressions : int
        Number of times the user saw POIs with this tag.
    engagements : int
        Number of times the user actively engaged (clicks, adds, etc.).
    total_weighted_events : float
        Total weighted event count for this user (normalizes for activity level).

    Returns
    -------
    float
        Final calibrated score in [0, 1] range.
    """
    if total_points <= 0 or total_weighted_events <= 0:
        return 0.0

    # 0. Activity Normalization
    normalized_points = (total_points / total_weighted_events) * BASELINE_ACTIVITY_LEVEL

    # 1. Absolute Thresholding
    base_score = 1.0 - math.exp(-CURVE_STEEPNESS * normalized_points)

    # 2. High-Intent Override
    if base_score > HIGH_INTENT_THRESHOLD:
        intent_relevant_points = total_points - ignore_intent_points
        hard_ratio = hard_points / intent_relevant_points if intent_relevant_points > 0 else 0.0
        if hard_ratio < MIN_HARD_ACTION_RATIO:
            base_score = min(base_score, HIGH_INTENT_THRESHOLD)

    # 3. Impression Dampening
    if impressions >= MIN_IMPRESSIONS_FOR_PENALTY:
        engagement_rate = engagements / impressions if impressions > 0 else 0.0
        if engagement_rate < ENGAGEMENT_RATE_FLOOR:
            penalty_factor = engagement_rate / ENGAGEMENT_RATE_FLOOR
            dampening = 1.0 - IMPRESSION_PENALTY_STRENGTH * (1.0 - penalty_factor)
            base_score *= dampening

    return float(np.clip(base_score, 0.0, 1.0))
