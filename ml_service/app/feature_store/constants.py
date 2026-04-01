"""app.feature_store.constants — all tunable parameters and event weights.

This module is the single source of truth for every magic number, weight,
and threshold used in the feature aggregation pipeline.  Extracted from
the top of ``feature_aggregator.py`` so that scoring, event processing,
and document building share a consistent configuration.

Categories
----------
- EVENT_WEIGHTS        : Per-event-type contribution to category scores
                         (positive = interest, negative = disinterest)
- Dwell quality        : CARD_DWELL_CLICK_WEIGHT vs no-click weight
- Feedback             : Rating scale, neutral point, base weights
- Time decay           : Half-life for exponential decay
- Evidence scoring     : Activity normalization, curve steepness, intent thresholds
- Beta-Binomial        : Prior parameters, alpha/beta increment mappings
"""

from typing import Dict

# ==========================================================================
# Event-type weights for category preference scoring
#
# Each user interaction contributes a weighted signal toward their
# category preferences.  Positive weights indicate interest; negative
# weights indicate disinterest.
#
# Weight rationale:
#   - card_click (1.0):     Baseline positive signal — user tapped the card
#   - card_dwell (0.3):     Passive signal — user looked but didn't click
#   - modal_dwell (0.5):    Stronger passive — user opened the detail modal
#   - card_impression (0.1): Very passive — card was merely shown
#   - tripbag_add (1.2):    Strong positive — user saved to trip
#   - tripbag_remove (-1.2): Strong negative — user removed from trip
#   - poi_completed (2.5):  Ground truth — user physically visited the place
#   - visit_navigate_click (1.8): Real-world navigation intent
# ==========================================================================
EVENT_WEIGHTS: Dict[str, float] = {
    "card_click":          1.0,
    "card_dwell":          0.3,
    "modal_dwell":         0.5,
    "card_impression":     0.1,
    "marker_click":        0.3,
    "tripbag_add":         1.2,
    "tripbag_remove":     -1.2,
    "schedule_navigate_click":      1.5,
    "itinerary_add":       1.6,
    "itinerary_remove":   -1.6,
    "feedback_submitted":  1.5,
    "poi_completed":       2.5,
    "visit_navigate_click":      1.8,
    "media_pin_drop":      1.3,
    "media_pin_share":     1.8,
    "calendar_export":     1.2,
    "visit_day_complete":      0.3,
    "visit_day_end_early":     -1.0,
}

# Dwell-quality signal weights: dwell followed by a click is a stronger
# positive signal than a dwell without any follow-up action.
CARD_DWELL_CLICK_WEIGHT = 0.3      # dwell + click → full dwell weight
CARD_DWELL_NO_CLICK_WEIGHT = 0.15  # dwell without click → half weight

# Feedback rating scale (assumes 1–5 stars)
# Weight is linearly scaled: rating=5 → +1.5, rating=3 → 0.0, rating=1 → -1.5
FEEDBACK_RATING_NEUTRAL = 3.0           # midpoint of 1-5 scale
FEEDBACK_RATING_MAX = 5.0               # maximum rating value
FEEDBACK_BASE_WEIGHT = 1.5              # magnitude at extremes for pre-visit ratings
FEEDBACK_POST_VISIT_BASE_WEIGHT = 1.0   # post-visit gets lower weight — pre-visit takes priority
FEEDBACK_NO_RATING_WEIGHT = 0.5         # mild positive when feedback has no rating (just tags)

# Time-decay half-life in days.  Events older than this contribute ~50%
# of their original weight; at 2× half-life they contribute ~25%, etc.
DECAY_HALF_LIFE_DAYS = 14.0

# ==========================================================================
# Evidence-Based Scoring constants
#
# These control the four-part evidence-based scoring strategy that produces
# calibrated preference scores (see feature_aggregator.py docstring).
# ==========================================================================

# 0. Activity Normalization
BASELINE_ACTIVITY_LEVEL = 100.0  # Normalize all users to this event count

# 1. Absolute Thresholding
CURVE_STEEPNESS = 0.15  # k in 1 - e^(-kx), controls approach rate to 1.0

# 2. High-Intent Overrides
HIGH_INTENT_THRESHOLD = 0.65  # Score above which we require hard actions
MIN_HARD_ACTION_RATIO = 0.5   # At least 50% of points from hard actions for >0.65

# Event classification by intent strength
HARD_INTENT_EVENTS = {
    "tripbag_add", "schedule_navigate_click", "itinerary_add", "feedback_submitted",
    "poi_completed", "visit_navigate_click", "media_pin_drop", "media_pin_share",
    "calendar_export",
}
SOFT_INTENT_EVENTS = {
    "card_click", "card_dwell", "modal_dwell", "card_impression", "marker_click",
}

# Post-commitment events: happen AFTER a POI has been added to tripbag.
# They contribute to total score but are excluded from intent ratio calculation.
IGNORE_INTENT_EVENTS = {
    "roadmap_dwell", "ai_sort_used", "manual_reorder",
    "visit_day_complete", "visit_day_end_early",
}

# 3. Impression Dampening
MIN_IMPRESSIONS_FOR_PENALTY = 5    # Only penalize if seen at least this many times
ENGAGEMENT_RATE_FLOOR = 0.1        # Engagement rates below this get penalized
IMPRESSION_PENALTY_STRENGTH = 0.5  # How much to penalize low engagement

# ==========================================================================
# Beta-Binomial Confidence constants
#
# Per-tag confidence measures how much evidence we have for the learned weight.
# Uses a Beta(alpha, beta) posterior where alpha counts positive evidence and
# beta counts negative evidence.  The uninformative prior Beta(1,1) represents
# "we know nothing" — confidence grows as observations accumulate.
#
# Positive events (alpha increments) use the same magnitude as EVENT_WEIGHTS.
# Negative events (beta increments) use the absolute value.
# Passive exposure (card_impression) adds a small beta increment (+0.1) since
#   seeing a tag without acting is weak evidence of disinterest.
#
# Confidence = 1 - Var(posterior) / Var(Beta(1,1))
#            = 1 - 12·alpha·beta / ((alpha+beta)^2·(alpha+beta+1))
#
# When confidence is low, the learned weight is shrunk toward PRIOR_WEIGHT
# so that DeepFM doesn't over-commit to an unreliable signal:
#   effective_weight = confidence × learned_score + (1 - confidence) × PRIOR_WEIGHT
# ==========================================================================
BETA_PRIOR_ALPHA = 1.0   # Uninformative prior — 1 pseudo-success
BETA_PRIOR_BETA = 1.0    # Uninformative prior — 1 pseudo-failure
PRIOR_WEIGHT = 0.5       # Neutral weight to shrink toward when uncertain

# alpha/beta increment mapping — derived from EVENT_WEIGHTS.
# Positive-weight events contribute to alpha (evidence of interest).
# Negative-weight events contribute to beta (evidence of disinterest).
# Impression is a special case: passive exposure without action -> weak beta.
BETA_ALPHA_INCREMENTS: Dict[str, float] = {
    "card_click":          1.0,
    "card_dwell":          0.3,
    "modal_dwell":         0.5,
    "marker_click":        0.3,
    "tripbag_add":         1.2,
    "schedule_navigate_click":      1.5,
    "itinerary_add":       1.6,
    # feedback_submitted is handled dynamically — weight depends on the rating value
    # Visit execution signals
    "poi_completed":       2.5,   # ground truth visit — strong positive evidence
    "visit_navigate_click":      1.8,   # real-world navigation intent
    "media_pin_drop":      1.3,   # emotional engagement at location
    "media_pin_share":     1.8,   # social sharing = satisfaction
}

BETA_BETA_INCREMENTS: Dict[str, float] = {
    "card_impression":     0.1,   # saw it, did nothing
    "tripbag_remove":      1.2,   # actively removed
    "itinerary_remove":    1.6,   # dropped from schedule
    "visit_day_end_early":     1.0,   # incomplete visit session (negative outcome)
}

CARD_DWELL_CLICK_WEIGHT = 0.3
CARD_DWELL_NO_CLICK_WEIGHT = 0.15

FEEDBACK_RATING_NEUTRAL = 3.0
FEEDBACK_RATING_MAX = 5.0
FEEDBACK_BASE_WEIGHT = 1.5
FEEDBACK_POST_VISIT_BASE_WEIGHT = 1.0
FEEDBACK_NO_RATING_WEIGHT = 0.5

DECAY_HALF_LIFE_DAYS = 14.0

# ==========================================================================
# Evidence-Based Scoring constants
# ==========================================================================
BASELINE_ACTIVITY_LEVEL = 100.0
CURVE_STEEPNESS = 0.15

HIGH_INTENT_THRESHOLD = 0.65
MIN_HARD_ACTION_RATIO = 0.5

HARD_INTENT_EVENTS = {
    "tripbag_add", "schedule_navigate_click", "itinerary_add", "feedback_submitted",
    "poi_completed", "visit_navigate_click", "media_pin_drop", "media_pin_share",
    "calendar_export",
}
SOFT_INTENT_EVENTS = {
    "card_click", "card_dwell", "modal_dwell", "card_impression", "marker_click",
}
IGNORE_INTENT_EVENTS = {
    "roadmap_dwell", "ai_sort_used", "manual_reorder",
    "visit_day_complete", "visit_day_end_early",
}

MIN_IMPRESSIONS_FOR_PENALTY = 5
ENGAGEMENT_RATE_FLOOR = 0.1
IMPRESSION_PENALTY_STRENGTH = 0.5

# ==========================================================================
# Beta-Binomial Confidence constants
# ==========================================================================
BETA_PRIOR_ALPHA = 1.0
BETA_PRIOR_BETA = 1.0
PRIOR_WEIGHT = 0.5

BETA_ALPHA_INCREMENTS: Dict[str, float] = {
    "card_click":          1.0,
    "card_dwell":          0.3,
    "modal_dwell":         0.5,
    "marker_click":        0.3,
    "tripbag_add":         1.2,
    "schedule_navigate_click":      1.5,
    "itinerary_add":       1.6,
    "poi_completed":       2.5,
    "visit_navigate_click":      1.8,
    "media_pin_drop":      1.3,
    "media_pin_share":     1.8,
}

BETA_BETA_INCREMENTS: Dict[str, float] = {
    "card_impression":     0.1,
    "tripbag_remove":      1.2,
    "itinerary_remove":    1.6,
    "visit_day_end_early":     1.0,
}
