"""feature_aggregator
====================

Background aggregation job that reads ``user_events`` from MongoDB,
computes per-user behavioural features, and upserts them into the
``feature_store`` collection.  At inference time ``main.py`` looks up
the user's document and overrides ``wants_*`` preferences before
calling ``rank_candidates()``.  Clickstream features (dwell, CTR, etc.)
are stored for the XGBoost tower but NOT used by the base DeepFM model.

Evidence-Based Scoring Strategy
--------------------------------
Unlike traditional max normalization, this module uses a four-part
evidence-based scoring system to produce more reliable learned preferences:

**0. Activity Normalization (Session Size Correction)**
   - Normalizes points to BASELINE_ACTIVITY_LEVEL (100 events)
   - Formula: normalized = (points / total_weighted_events) * 100
   - Prevents active users (1000 events) from saturating all categories
   - Ensures casual users (20 events) aren't under-penalized
   - Example:
     * Active user: Museum 30pts / 200 total → 15 normalized
     * Casual user: Museum 5pts / 20 total → 25 normalized
   - **Critical fix**: Without this, long sessions inflate ALL scores

**1. Absolute Thresholding (The Evidence Bar)**
   - Uses asymptotic curve: score = 1 - e^(-0.15 × normalized_points)
   - Applied to normalized (activity-adjusted) points
   - Requires substantial relative preference to approach 1.0
   - Prevents premature saturation from few interactions

**2. High-Intent Overrides (The "True Interest" Check)**
   - Separates hard actions (tripbag_add, navigate, itinerary_add, feedback)
     from soft actions (clicks, dwells, impressions)
   - Excludes post-commitment actions (roadmap_dwell, ai_sort_used, manual_reorder)
     from intent calculation as they happen after tripbag commitment
   - Tags can only exceed 0.65 if ≥50% of points come from hard actions
   - Ensures high scores reflect genuine interest, not just passive browsing

**3. Impression Dampening (The "Ignored" Penalty)**
   - Tracks engagement_rate = (clicks + adds) / impressions
   - If user sees a tag 5+ times with <10% engagement → penalty applied
   - Reduces scores for tags consistently ignored despite exposure
   - Example: Museum cards shown 50 times, clicked 1 → strong penalty

This approach produces more calibrated scores than max normalization:
- Normalizes for user activity level (new!)
- Requires evidence (not just relative strength)
- Distinguishes genuine interest from passive exposure
- Penalizes ignored categories

Usage
-----
Run standalone::

    python -m app.feature_aggregator          # all users
    python -m app.feature_aggregator u0001    # single user

Or call from FastAPI (main.py) on a schedule / endpoint::

    from app.feature_aggregator import aggregate_all_users
    await aggregate_all_users()

The job is idempotent — each run fully recomputes from raw events.
"""

import math
import sys
import logging
import numpy as np
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

# Ensure project root is importable
_PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(_PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(_PROJECT_ROOT))

from database.db_connect import get_mongo_db
from app.taxonomy import (
    CATEGORY_TO_WANTS,
    VALID_WANTS_FEATURES,
    normalise_category,
)

logger = logging.getLogger(__name__)

# Event-type weights for category preference scoring
EVENT_WEIGHTS: Dict[str, float] = {
    "card_click":          1.0,
    "card_dwell":          0.3,   # passive — base weight (see CARD_DWELL_CLICK_WEIGHT)
    "modal_dwell":         0.5,
    "card_impression":     0.1,   # very passive
    "marker_click":        0.3,
    "tripbag_add":         1.2,   # positive
    "tripbag_remove":     -1.2,   # negative signal
    "schedule_navigate_click":      1.5,   # strong intent
    "itinerary_add":       1.6,   # mild positive
    "itinerary_remove":   -1.6,
    "feedback_submitted":  1.5,   # explicit signal
    # Visit execution signals (from VisitScreen)
    "poi_completed":       2.5,   # ground truth — user physically visited
    "visit_navigate_click":      1.8,   # real-world navigation (stronger than explore navigate)
    "media_pin_drop":      1.3,   # emotional engagement at location
    "media_pin_share":     1.8,   # social validation = high satisfaction
    "calendar_export":     1.2,   # plan commitment (applies to all POIs in plan)
    "visit_day_complete":      0.3,   # day-level completion (not POI-specific)
    "visit_day_end_early":     -1.0,   # handled specially — incomplete transaction
}

# Dwell-quality signal weights: dwell followed by a click is a stronger
# positive signal than a dwell without any follow-up action.
CARD_DWELL_CLICK_WEIGHT = 0.3    # dwell + click → full dwell weight
CARD_DWELL_NO_CLICK_WEIGHT = 0.15  # dwell without click → half weight

# Feedback rating scale (assumes 1–5 stars)
# Weight is linearly scaled: rating=5 → +1.5, rating=3 → 0.0, rating=1 → -1.5
FEEDBACK_RATING_NEUTRAL = 3.0    # midpoint of 1-5 scale
FEEDBACK_RATING_MAX = 5.0        # maximum rating value
FEEDBACK_BASE_WEIGHT = 1.5            # magnitude at the extremes for pre-visit ratings
FEEDBACK_POST_VISIT_BASE_WEIGHT = 1.0 # post-visit gets lower weight — pre-visit takes priority
FEEDBACK_NO_RATING_WEIGHT = 0.5       # mild positive when feedback has no rating attached (just tags)

# Time-decay half-life in days.  Events older than this contribute ~50 %
# of their original weight; at 2× half-life they contribute ~25 %, etc.
DECAY_HALF_LIFE_DAYS = 14.0

# ==========================================================================
# Advanced Scoring Strategy (Evidence-Based Learning)
# ==========================================================================

# 1. Absolute Thresholding: Asymptotic curve (1 - e^(-kx))
#    Score approaches 1.0 only with substantial evidence
BASELINE_ACTIVITY_LEVEL = 100.0  # Normalize all users to this event count
CURVE_STEEPNESS = 0.15  # k in 1 - e^(-kx), controls approach rate

# 2. High-Intent Overrides: Require hard actions for high scores
#    Tags need strong intent signals to exceed this threshold
HIGH_INTENT_THRESHOLD = 0.65  # Score above which we require hard actions
MIN_HARD_ACTION_RATIO = 0.5 # At least 50% of points from hard actions for >0.65

# Event classification by intent strength
HARD_INTENT_EVENTS = {
    "tripbag_add", "schedule_navigate_click", "itinerary_add", "feedback_submitted",
    "poi_completed", "visit_navigate_click", "media_pin_drop", "media_pin_share",
    "calendar_export",
}
SOFT_INTENT_EVENTS = {
    "card_click", "card_dwell", "modal_dwell", "card_impression", "marker_click",
}

# Post-commitment events that should be excluded from intent ratio calculation
# These events happen AFTER a POI has been added to tripbag (post-commitment actions)
# They contribute to total score but are ignored when checking hard-intent threshold
IGNORE_INTENT_EVENTS = {"roadmap_dwell", "ai_sort_used", "manual_reorder", "visit_day_complete", "visit_day_end_early"}

# 3. Impression Dampening: Penalize frequently ignored tags
MIN_IMPRESSIONS_FOR_PENALTY = 5  # Only penalize if seen at least this many times
ENGAGEMENT_RATE_FLOOR = 0.1  # Engagement rates below this get penalized
IMPRESSION_PENALTY_STRENGTH = 0.5  # How much to penalize low engagement


# Beta-Binomial Confidence Estimation

# Per-tag confidence measures how much evidence we have for the learned weight.
# Uses a Beta(alpha, beta) posterior where alpha counts positive evidence and beta counts
# negative evidence.  The uninformative prior Beta(1,1) represents "we know
# nothing" — confidence grows as observations accumulate.
#
# Positive events (alpha increments) use the same magnitude as EVENT_WEIGHTS
# Negative events (beta increments) use the absolute value
# Passive exposure (card_impression) adds a small beta increment (+0.1) since
#   seeing a tag without acting is weak evidence of disinterest.
#
# Confidence = 1 - Var(posterior) / Var(Beta(1,1))
#            = 1 - 12·alpha·beta / ((alpha+beta)^2·(alpha+beta+1))
#
# When confidence is low, the learned weight is shrunk toward PRIOR_WEIGHT
# so that DeepFM doesn't over-commit to an unreliable signal:
#   effective_weight = confidence × learned_score + (1 - confidence) × PRIOR_WEIGHT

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


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _resolve_wants_features(category: str) -> List[str]:
    """Map a POI display category to fine-grained wants_* feature name(s).

    Lookup order:
    1. Explicit entry in CATEGORY_TO_WANTS
    2. If the normalised category itself is in VALID_WANTS_FEATURES, use it as-is
    3. Otherwise return [] (event contributes to cat_stats but not to scoring)
    """
    if not category:
        return []
    key = normalise_category(category)
    if not key:
        return []
    if key in CATEGORY_TO_WANTS:
        return CATEGORY_TO_WANTS[key]
    if key in VALID_WANTS_FEATURES:
        return [key]
    return []


def _safe_div(a: float, b: float, default: float = 0.0) -> float:
    return a / b if b else default


def _time_decay(event_ts: datetime, now: datetime) -> float:
    """Exponential decay factor in [0, 1] based on event age.

    Uses ``DECAY_HALF_LIFE_DAYS`` so that an event exactly one half-life
    old gets multiplied by 0.5.
    """
    if event_ts is None:
        return 1.0
    age_days = (now - event_ts).total_seconds() / 86400.0
    if age_days <= 0:
        return 1.0
    return math.exp(-math.log(2) * age_days / DECAY_HALF_LIFE_DAYS)


def _beta_confidence(observed_alpha: float, observed_beta: float) -> float:
    """Compute confidence from a Beta-Binomial posterior.

    Parameters
    ----------
    observed_alpha : float
        Accumulated positive evidence (excluding prior).
    observed_beta : float
        Accumulated negative evidence (excluding prior).

    Returns
    -------
    float
        Confidence in [0, 1].  0 = no observations (posterior == prior),
        1 = infinite observations (zero posterior variance).

    The posterior is Beta(alpha, beta) where alpha = BETA_PRIOR_ALPHA + observed_alpha
    and beta = BETA_PRIOR_BETA + observed_beta.

    Confidence = 1 - Var(posterior) / Var(prior)
    Var(Beta(a,b)) = a·b / ((a+b)^2 · (a+b+1))
    Prior variance  = Var(Beta(1,1)) = 1/(4·3) = 1/12 ≈ 0.0833
    """
    a = BETA_PRIOR_ALPHA + observed_alpha
    b = BETA_PRIOR_BETA + observed_beta
    ab = a + b
    posterior_var = (a * b) / (ab * ab * (ab + 1.0))
    prior_var = 1.0 / 12.0  # Var(Beta(1,1))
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
    
    Parameters
    ----------
    total_points : float
        Total accumulated points from all interactions (time-decayed, weighted).
    hard_points : float
        Points from high-intent actions only (tripbag_add, navigate, etc.).
    ignore_intent_points : float
        Points from post-commitment actions (roadmap_dwell, ai_sort, manual_reorder)
        that should be excluded from intent ratio calculation.
    impressions : int
        Number of times user saw POIs with this tag.
    engagements : int
        Number of times user actively engaged (clicks, adds, removes).
    total_weighted_events : float
        Total weighted event count for this user (normalizes for activity level).
    
    Returns
    -------
    float
        Final calibrated score in [0, 1] range.
    
    Strategy
    --------
    0. **Activity Normalization**: Scale points by user's total activity
       - Normalizes to BASELINE_ACTIVITY_LEVEL (100 events)
       - Prevents active users from saturating all categories
       - Formula: normalized = (points / total_events) * BASELINE
    
    1. **Absolute Thresholding**: Use asymptotic curve (1 - e^(-kx))
       - Requires substantial evidence to approach 1.0
       - Applied to normalized points (activity-adjusted)
    
    2. **High-Intent Override**: Require hard actions for scores > 0.65
       - At least 50% of points must be from hard actions
       - Excludes post-commitment events from denominator (roadmap_dwell, ai_sort, manual_reorder)
       - These post-commitment actions still contribute to total score but don't dilute intent ratio
       - Caps score at 0.65 if only soft engagement exists
    
    3. **Impression Dampening**: Penalize frequently ignored tags
       - If engagement_rate < 10% and seen 5+ times → penalty
       - Reduces score for tags user consistently skips
    """
    if total_points <= 0 or total_weighted_events <= 0:
        return 0.0
    
    # 0. Activity Normalization: Normalize to baseline activity level
    #    This ensures active users (1000 events) and casual users (20 events)
    #    are compared on equal footing
    #    Example:
    #      - Active user: 30 points / 200 total * 100 baseline = 15 normalized
    #      - Casual user: 5 points / 20 total * 100 baseline = 25 normalized
    normalized_points = (total_points / total_weighted_events) * BASELINE_ACTIVITY_LEVEL
    
    # 1. Absolute Thresholding: Asymptotic curve on normalized points
    #    score = 1 - e^(-k * normalized_points)
    #    With k=0.15 and normalized: 10pts → ~0.78, 20pts → ~0.95, 50pts → ~0.9997
    base_score = 1.0 - math.exp(-CURVE_STEEPNESS * normalized_points)
    
    # 2. High-Intent Override: Cap score if insufficient hard actions
    #    Exclude post-commitment events from denominator (they happen after tripbag add)
    #    This prevents dilution from roadmap_dwell, ai_sort_used, manual_reorder
    #    Tags exceeding 65 need at least 50% of points from hard actions
    if base_score > HIGH_INTENT_THRESHOLD:
        # Calculate intent-relevant points (exclude post-commitment actions)
        intent_relevant_points = total_points - ignore_intent_points
        hard_ratio = hard_points / intent_relevant_points if intent_relevant_points > 0 else 0.0
        if hard_ratio < MIN_HARD_ACTION_RATIO:
            # Cap at threshold if not enough hard intent
            base_score = min(base_score, HIGH_INTENT_THRESHOLD)
    
    # 3. Impression Dampening: Penalize low engagement rates
    if impressions >= MIN_IMPRESSIONS_FOR_PENALTY:
        engagement_rate = engagements / impressions if impressions > 0 else 0.0
        
        if engagement_rate < ENGAGEMENT_RATE_FLOOR:
            # Apply penalty proportional to how far below floor
            penalty_factor = engagement_rate / ENGAGEMENT_RATE_FLOOR
            # Blend between full penalty (0.0) and no penalty (1.0)
            dampening = 1.0 - IMPRESSION_PENALTY_STRENGTH * (1.0 - penalty_factor)
            base_score *= dampening
    
    return float(np.clip(base_score, 0.0, 1.0))


# ---------------------------------------------------------------------------
# Core: aggregate events for one user (optionally scoped to a plan)
# ---------------------------------------------------------------------------
def aggregate_user(
    user_id: str, db=None, plan_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """Aggregate ``user_events`` for *user_id* and return a feature_store doc.

    Parameters
    ----------
    user_id : str
        The user to aggregate.
    db : optional
        MongoDB database handle.
    plan_id : str or None
        - ``None`` (default): aggregate events where ``plan_id`` is null
          (general exploration without an active plan).  These form the
          user's baseline / overall learned preferences.
        - A plan UUID string: aggregate only events tagged with that plan.
          These form per-plan learned preferences.

    Returns ``None`` if the user has no matching events.
    """
    if db is None:
        db = get_mongo_db()

    events_col = db["user_events"]

    if plan_id is not None:
        query = {"user_id": user_id, "plan_id": plan_id}
    else:
        # Events with no plan — general exploration
        query = {"user_id": user_id, "plan_id": {"$in": [None, ""]}}

    cursor = events_col.find(query).sort("ts", 1)
    events: List[Dict[str, Any]] = list(cursor)

    if not events:
        return None

    now = datetime.utcnow()

    # Extract timestamps early (for session stats)
    first_ts = events[0].get("ts")
    last_ts = events[-1].get("ts")

    # -- Accumulators --
    # Per-category interaction counts
    cat_stats: Dict[str, Dict[str, float]] = {}  # {category: {clicks, dwell_total_ms, impressions, adds, removes}}
    # Per-category dwell lists (for avg_dwell_ms_by_category)
    cat_dwell_lists: Dict[str, List[float]] = {}
    # Per-wants-feature weighted score (with time decay applied)
    # Keys are fine-grained feature names like "pub", "museum", "cafe"
    wants_scores: Dict[str, float] = {}  # Total points (all events)
    wants_hard_scores: Dict[str, float] = {}  # Points from hard intent actions only
    wants_ignore_intent_scores: Dict[str, float] = {}  # Points from post-commitment actions
    wants_impressions: Dict[str, int] = {}  # Impression counts per tag
    wants_engagements: Dict[str, int] = {}  # Engagement counts (clicks, adds, removes)
    wants_adds: Dict[str, int] = {}  # Add counts per tag (tripbag_add + itinerary_add)
    wants_removes: Dict[str, int] = {}  # Remove counts per tag (tripbag_remove + itinerary_remove)

    # Beta-Binomial confidence accumulators (per wants-feature tag)
    # alpha = positive evidence, beta = negative evidence (both start at prior)
    wants_beta_alpha: Dict[str, float] = {}  # accumulated alpha increments (excl. prior)
    wants_beta_beta: Dict[str, float] = {}   # accumulated beta increments (excl. prior)

    # Global counters
    total_clicks = 0
    total_impressions = 0
    card_dwell_ms_list: List[float] = []
    modal_dwell_ms_list: List[float] = []
    roadmap_dwell_ms_list: List[float] = []

    tripbag_adds = 0
    tripbag_removes = 0
    navigate_count = 0
    ai_sort_count = 0
    manual_reorder_count = 0

    pre_visit_ratings: List[float] = []
    post_visit_ratings: List[float] = []
    feedback_count = 0

    session_ids = set()

    # -- Visit execution accumulators --
    total_pois_completed = 0
    visit_session_completion_ratios: List[float] = []  # completion ratios from visit_day_complete/visit_day_end_early
    total_visit_sessions = 0
    total_media_pins = 0
    total_pin_shares = 0
    has_exported_calendar = 0
    visit_navigate_click_count = 0

    # -- Reopen boundaries: { plan_id: latest_reopened_ts } --
    reopen_boundaries: Dict[str, Any] = {}
    for ev in events:
        if ev.get("event") == "plan_reopened":
            pid = ev.get("plan_id")
            if pid:
                ts = ev.get("ts")
                if pid not in reopen_boundaries or ts > reopen_boundaries[pid]:
                    reopen_boundaries[pid] = ts

    # -- Day-end dedup buffer: { (plan_id, day_index): event } keyed by highest session number --
    day_end_events: Dict[tuple, dict] = {}

    # -- New feature accumulators --
    one_week_ago = now - timedelta(days=7)
    last_week_clicks: int = 0
    last_week_impressions: int = 0
    last_modal_dwell_ms: float = 0.0
    session_clicks: Dict[str, int] = {}
    session_impressions: Dict[str, int] = {}  # impressions per session (for session CTR)
    last_session_id: str = ""           # most recent session seen in event loop

    # Resolve user age from recommendation_logs (ML service stores it there
    # from Postgres on every recommendation call — single indexed lookup).
    user_age: Optional[int] = None
    try:
        rec_log = db["recommendation_logs"].find_one(
            {"user_id": user_id},
            sort=[("ts", -1)],
            projection={"user_features.age": 1},
        )
        if rec_log:
            age_val = (rec_log.get("user_features") or {}).get("age")
            if age_val is not None:
                user_age = int(age_val)
    except Exception:
        pass  # age is optional — aggregation continues without it

    for ev in events:
        event_type = ev.get("event", "")
        entity = ev.get("entity") or {}
        raw_poi_tags = entity.get("poi_tags", "")
        metrics = ev.get("metrics") or {}
        event_ts = ev.get("ts")
        session_ids.add(ev.get("session_id"))

        # --- Track most recent session & prev_modal_dwell_ms context field ---
        sid = ev.get("session_id", "")
        if sid:
            last_session_id = sid

        # Normalise POI tag from event payload (single string value only).
        entity_tag = None
        if isinstance(raw_poi_tags, str) and raw_poi_tags.strip():
            entity_tag = normalise_category(raw_poi_tags)

        features = _resolve_wants_features(entity_tag) if entity_tag else []

        # --- Category interaction tracking ---
        if entity_tag and entity_tag not in cat_stats:
            cat_stats[entity_tag] = {
                "clicks": 0, "dwell_total_ms": 0,
                "impressions": 0, "adds": 0, "removes": 0,
            }

        # --- Per-event-type logic ---
        if event_type == "card_impression":
            total_impressions += 1
            if entity_tag:
                cat_stats[entity_tag]["impressions"] += 1
            if event_ts and event_ts >= one_week_ago:
                last_week_impressions += 1
            if sid:
                session_impressions[sid] = session_impressions.get(sid, 0) + 1

        elif event_type == "card_click":
            total_clicks += 1
            if entity_tag:
                cat_stats[entity_tag]["clicks"] += 1
            if event_ts and event_ts >= one_week_ago:
                last_week_clicks += 1
            if sid:
                session_clicks[sid] = session_clicks.get(sid, 0) + 1

        elif event_type == "card_dwell":
            dwell = metrics.get("dwell_ms", 0)
            if dwell:
                card_dwell_ms_list.append(float(dwell))
                if entity_tag:
                    cat_stats[entity_tag]["dwell_total_ms"] += float(dwell)
                    cat_dwell_lists.setdefault(entity_tag, []).append(float(dwell))

        elif event_type == "modal_dwell":
            dwell = metrics.get("dwell_ms", 0)
            if dwell:
                modal_dwell_ms_list.append(float(dwell))
                last_modal_dwell_ms = float(dwell)  # track most recent modal dwell
                if entity_tag:
                    cat_stats[entity_tag]["dwell_total_ms"] += float(dwell)
                    cat_dwell_lists.setdefault(entity_tag, []).append(float(dwell))

        elif event_type == "marker_click":
            pass  # map interaction — no impression counterpart, excluded from click counts/CTR

        elif event_type == "tripbag_add":
            tripbag_adds += 1
            if entity_tag:
                cat_stats[entity_tag]["adds"] += 1

        elif event_type == "tripbag_remove":
            tripbag_removes += 1
            if entity_tag:
                cat_stats[entity_tag]["removes"] += 1

        elif event_type == "schedule_navigate_click":
            navigate_count += 1

        elif event_type == "itinerary_add":
            if entity_tag:
                cat_stats[entity_tag]["adds"] += 1

        elif event_type == "itinerary_remove":
            if entity_tag:
                cat_stats[entity_tag]["removes"] += 1

        elif event_type == "ai_sort_used":
            ai_sort_count += 1

        elif event_type == "manual_reorder":
            manual_reorder_count += 1

        elif event_type == "roadmap_dwell":
            dwell = metrics.get("dwell_ms", 0)
            if dwell:
                roadmap_dwell_ms_list.append(float(dwell))

        elif event_type == "feedback_submitted":
            feedback_count += 1
            rating = metrics.get("rating")
            rating_type = metrics.get("rating_type", "")
            if rating is not None:
                if rating_type == "pre_visit":
                    pre_visit_ratings.append(float(rating))
                elif rating_type == "post_visit":
                    post_visit_ratings.append(float(rating))

        # --- Visit execution events (with reopen filtering + day-end dedup) ---
        elif event_type in ("poi_completed", "visit_day_complete", "visit_day_end_early"):
            # Skip events that predate the latest plan reopen
            ev_plan_id = ev.get("plan_id") or ""
            reopen_ts = reopen_boundaries.get(ev_plan_id)
            if reopen_ts and event_ts and event_ts < reopen_ts:
                continue  # this event belongs to a pre-reopen epoch

            if event_type == "poi_completed":
                total_pois_completed += 1
                if entity_tag:
                    cat_stats[entity_tag]["clicks"] += 1

            elif event_type in ("visit_day_complete", "visit_day_end_early"):
                # Dedup by (plan_id, day_index): keep highest visit_session_number
                day_idx = metrics.get("day_index")
                session_num = metrics.get("visit_session_number", 0)
                dedup_key = (ev_plan_id, day_idx)
                existing = day_end_events.get(dedup_key)
                if existing is None or session_num > (existing.get("metrics") or {}).get("visit_session_number", 0):
                    day_end_events[dedup_key] = ev

        elif event_type == "visit_navigate_click":
            visit_navigate_click_count += 1

        elif event_type == "media_pin_drop":
            total_media_pins += 1

        elif event_type == "media_pin_share":
            total_pin_shares += 1

        elif event_type == "calendar_export":
            has_exported_calendar = 1

        # --- Accumulate wants_* scores (with time decay) ---
        weight = EVENT_WEIGHTS.get(event_type, 0.0)
        # Dwell-quality signal: use higher weight when dwell was followed by click
        if event_type == "card_dwell":
            followed_by_click = metrics.get("followed_by_click", False)
            weight = CARD_DWELL_CLICK_WEIGHT if followed_by_click else CARD_DWELL_NO_CLICK_WEIGHT
        # Feedback signal: scale weight by rating (positive → interest, negative → disinterest)
        # rating=5 → +1.5, rating=3 → 0.0 (neutral, skipped), rating=1 → -1.5
        if event_type == "feedback_submitted":
            rating = metrics.get("rating")
            rating_type = metrics.get("rating_type", "")
            if rating is not None:
                base = FEEDBACK_POST_VISIT_BASE_WEIGHT if rating_type == "post_visit" else FEEDBACK_BASE_WEIGHT
                rating_normalized = (float(rating) - FEEDBACK_RATING_NEUTRAL) / (FEEDBACK_RATING_MAX - FEEDBACK_RATING_NEUTRAL)
                weight = base * rating_normalized
            else:
                weight = FEEDBACK_NO_RATING_WEIGHT
        if weight != 0.0 and features:
            decay = _time_decay(event_ts, now)
            per_feat_weight = (weight * decay) / max(len(features), 1)

            # Classify event by intent type
            # Only count positive-rated feedback as hard intent — negative feedback
            # is a disinterest signal, not evidence of genuine high interest.
            is_hard_intent = event_type in HARD_INTENT_EVENTS and weight > 0
            is_ignore_intent = event_type in IGNORE_INTENT_EVENTS
            
            for f in features:
                # Total points (all events)
                wants_scores[f] = wants_scores.get(f, 0.0) + per_feat_weight
                
                # Hard intent points (subset)
                if is_hard_intent:
                    wants_hard_scores[f] = wants_hard_scores.get(f, 0.0) + per_feat_weight
                
                # Post-commitment points (excluded from intent ratio calculation)
                if is_ignore_intent:
                    wants_ignore_intent_scores[f] = wants_ignore_intent_scores.get(f, 0.0) + per_feat_weight
        
        # Track impressions for dampening calculation
        if event_type == "card_impression" and features:
            for f in features:
                wants_impressions[f] = wants_impressions.get(f, 0) + 1
        
        # Track engagements (active interactions)
        if event_type in {"card_click", "tripbag_add", "tripbag_remove",
                          "itinerary_add", "itinerary_remove", "schedule_navigate_click",
                          "poi_completed", "visit_navigate_click", "media_pin_drop"} and features:
            for f in features:
                wants_engagements[f] = wants_engagements.get(f, 0) + 1

        # Beta-Binomial: accumulate alpha (positive evidence) and beta (negative evidence)
        # per wants-feature tag, with time decay applied to recent events
        if entity_tag:
            alpha_inc = BETA_ALPHA_INCREMENTS.get(event_type, 0.0)
            beta_inc = BETA_BETA_INCREMENTS.get(event_type, 0.0)
            # Feedback: route to alpha or beta based on rating-derived weight
            if event_type == "feedback_submitted":
                if weight > 0:
                    alpha_inc, beta_inc = weight, 0.0
                elif weight < 0:
                    alpha_inc, beta_inc = 0.0, abs(weight)
                else:
                    alpha_inc, beta_inc = 0.0, 0.0
            if alpha_inc > 0 or beta_inc > 0:
                decay = _time_decay(event_ts, now)
                features = _resolve_wants_features(entity_tag)
                per_feat_div = max(len(features), 1)
                if alpha_inc > 0:
                    inc = (alpha_inc * decay) / per_feat_div
                    for f in features:
                        wants_beta_alpha[f] = wants_beta_alpha.get(f, 0.0) + inc
                if beta_inc > 0:
                    inc = (beta_inc * decay) / per_feat_div
                    for f in features:
                        wants_beta_beta[f] = wants_beta_beta.get(f, 0.0) + inc
        # Track per-tag adds and removes for contradiction detection
        if event_type in {"tripbag_add", "itinerary_add"} and features:
            for f in features:
                wants_adds[f] = wants_adds.get(f, 0) + 1
        if event_type in {"tripbag_remove", "itinerary_remove"} and features:
            for f in features:
                wants_removes[f] = wants_removes.get(f, 0) + 1

    # -- Phase 2: Aggregate deduped day-end events --
    total_visit_sessions = len(day_end_events)
    for (_pid, _didx), de_ev in day_end_events.items():
        de_type = de_ev.get("event", "")
        de_metrics = de_ev.get("metrics") or {}
        if de_type == "visit_day_complete":
            if de_metrics.get("total_count", 0) > 0:
                visit_session_completion_ratios.append(1.0)
        elif de_type == "visit_day_end_early":
            visit_session_completion_ratios.append(float(de_metrics.get("completion_ratio", 0.0)))

    # ---------------------------------------------------------------------------
    # Compute preferred_categories with Evidence-Based Scoring
    #
    # Keys are fine-grained wants_* feature names (e.g. "pub", "museum").
    # Only features with a positive score are stored (sparse).
    #
    # STRATEGY (4-part):
    #   0. Activity Normalization: Scale by total weighted events to prevent
    #      active users from saturating all categories
    #   1. Absolute Thresholding: Asymptotic curve (1 - e^(-kx)) on normalized points
    #   2. High-Intent Override: Tags need hard actions (tripbag_add, navigate)
    #      to exceed 0.65. Post-commitment actions (roadmap_dwell, ai_sort, manual_reorder)
    #      are excluded from intent ratio calculation.
    #   3. Impression Dampening: Penalize tags frequently seen but rarely engaged
    # ---------------------------------------------------------------------------
    
    # Calculate total weighted event count (sum of all positive points across tags)
    # This represents the user's overall activity level
    total_weighted_events = sum(pts for pts in wants_scores.values() if pts > 0)
    
    if total_weighted_events <= 0:
        # No positive interactions at all
        preferred_categories = {}
    else:
        preferred_categories = {}
        
        for feat, total_points in wants_scores.items():
            if total_points <= 0:
                continue  # Skip negative or zero scores
            
            hard_points = wants_hard_scores.get(feat, 0.0)
            ignore_intent_points = wants_ignore_intent_scores.get(feat, 0.0)
            impressions = wants_impressions.get(feat, 0)
            engagements = wants_engagements.get(feat, 0)
            
            # Apply evidence-based scoring with activity normalization
            score = _apply_evidence_based_scoring(
                total_points=total_points,
                hard_points=hard_points,
                ignore_intent_points=ignore_intent_points,
                impressions=impressions,
                engagements=engagements,
                total_weighted_events=total_weighted_events,
            )
            
            if score > 0:
                preferred_categories[feat] = round(score, 4)

    # ---------------------------------------------------------------------------
    # Apply Beta-Binomial confidence shrinkage to learned weights
    #
    # Each tag's heuristic score (point estimate) is shrunk toward PRIOR_WEIGHT
    # proportional to how uncertain we are about that tag:
    #   effective = confidence × score + (1 - confidence) × PRIOR_WEIGHT
    #
    # High confidence (many consistent events) -> weight ≈ learned score
    # Low confidence (few events or contradictory) -> weight ≈ 0.5 (neutral)
    # ---------------------------------------------------------------------------
    confidence_adjusted = {}
    wants_confidences = {}
    for feat, score in preferred_categories.items():
        obs_alpha = wants_beta_alpha.get(feat, 0.0)
        obs_beta = wants_beta_beta.get(feat, 0.0)
        conf = _beta_confidence(obs_alpha, obs_beta)
        wants_confidences[feat] = round(conf, 4)
        adjusted = conf * score + (1.0 - conf) * PRIOR_WEIGHT
        confidence_adjusted[feat] = round(adjusted, 4)

    # ---------------------------------------------------------------------------
    # Convert to VarLen format (pipe-separated strings)
    # Sort by confidence-adjusted weight descending for consistent ordering
    # ---------------------------------------------------------------------------
    sorted_positive = sorted(
        confidence_adjusted.items(), key=lambda x: x[1], reverse=True
    )
    learned_tags = "|".join(tag for tag, _ in sorted_positive) if sorted_positive else ""
    learned_tag_weights = "|".join(f"{w:.4f}" for _, w in sorted_positive) if sorted_positive else ""

    # ---------------------------------------------------------------------------
    # Build category_interactions for raw storage
    # ---------------------------------------------------------------------------
    category_interactions = {}
    for cat_key, stats in cat_stats.items():
        category_interactions[cat_key] = {
            "clicks": int(stats["clicks"]),
            "dwell_total_ms": int(stats["dwell_total_ms"]),
            "impressions": int(stats["impressions"]),
            "adds": int(stats["adds"]),
            "removes": int(stats["removes"]),
        }

    # ---------------------------------------------------------------------------
    # Compute per-tag contradiction scores (add/remove oscillation)
    #
    # contradiction_score = removes / adds  (0 = no contradiction, 1 = full reversal)
    # Only computed for tags that have at least one add event — tags with
    # removes but zero adds are not meaningful (likely data from before the
    # tag was properly tracked).
    #
    # High contradiction (> 0.4) signals user indecision about a category.
    # Downstream, the ranking endpoint can dampen scores for contradictory tags.
    # ---------------------------------------------------------------------------
    contradiction_scores: Dict[str, float] = {}
    all_contradiction_tags = set(wants_adds.keys()) | set(wants_removes.keys())
    for feat in all_contradiction_tags:
        adds = wants_adds.get(feat, 0)
        removes = wants_removes.get(feat, 0)
        if adds > 0 and removes > 0:
            contradiction_scores[feat] = round(
                min(removes / adds, 1.0), 4
            )

    # ---------------------------------------------------------------------------
    # Compute per-category average dwell
    # ---------------------------------------------------------------------------
    avg_dwell_ms_by_category: Dict[str, float] = {}
    for cat_key, dwell_list in cat_dwell_lists.items():
        if dwell_list:
            avg_dwell_ms_by_category[cat_key] = round(
                sum(dwell_list) / len(dwell_list), 2
            )

    # ---------------------------------------------------------------------------
    # Compute aggregate metrics
    # ---------------------------------------------------------------------------
    all_dwell = card_dwell_ms_list + modal_dwell_ms_list
    avg_dwell_ms = (sum(all_dwell) / len(all_dwell)) if all_dwell else 0.0

    avg_card_dwell_ms = (
        sum(card_dwell_ms_list) / len(card_dwell_ms_list)
    ) if card_dwell_ms_list else 0.0

    avg_modal_dwell_ms = (
        sum(modal_dwell_ms_list) / len(modal_dwell_ms_list)
    ) if modal_dwell_ms_list else 0.0

    avg_roadmap_dwell_ms = (
        sum(roadmap_dwell_ms_list) / len(roadmap_dwell_ms_list)
    ) if roadmap_dwell_ms_list else 0.0

    retention = _safe_div(
        tripbag_adds - tripbag_removes, tripbag_adds
    ) if tripbag_adds > 0 else 0.0

    # Session stats & timestamps
    total_sessions = len(session_ids)
    first_ts = events[0].get("ts")
    last_ts = events[-1].get("ts")
    if total_sessions > 1 and first_ts and last_ts:
        total_duration_ms = (last_ts - first_ts).total_seconds() * 1000
        avg_session_duration_ms = total_duration_ms / total_sessions
    else:
        avg_session_duration_ms = 0.0

    # ---------------------------------------------------------------------------
    # Compute new behavioural / contextual features
    # ---------------------------------------------------------------------------
    # ctr_7d: click-through rate over the past 7 days
    ctr_7d = _safe_div(last_week_clicks, last_week_impressions)

    # avg_clicks_per_session: mean card clicks across sessions
    avg_clicks_per_session = _safe_div(
        sum(session_clicks.values()), len(session_clicks)
    ) if session_clicks else 0.0

    # clicks_last_session: card clicks in the most recent session
    clicks_last_session: int = session_clicks.get(last_session_id, 0) if last_session_id else 0

    # total_events: total number of raw events for this user
    total_events = len(events)

    # navigate_rate: navigate_count / total_events
    navigate_rate = _safe_div(navigate_count, total_events)

    # planning_intensity_ratio: (manual_reorder_count + ai_sort_count) / tripbag_net_items
    tripbag_net_items = max(tripbag_adds - tripbag_removes, 0)
    planning_intensity_ratio = _safe_div(
        manual_reorder_count + ai_sort_count, tripbag_net_items
    )

    # ctr_last_session: click-through rate in the most recent session
    session_imps = session_impressions.get(last_session_id, 0) if last_session_id else 0
    ctr_last_session = _safe_div(clicks_last_session, session_imps)

    # ---------------------------------------------------------------------------
    # Build the feature_store document
    # ---------------------------------------------------------------------------
    doc_type = "plan_features" if plan_id else "user_features"
    doc: Dict[str, Any] = {
        "type": doc_type,
        "user_id": user_id,
        "plan_id": plan_id,  # None for user-level, UUID string for plan-level
        "updated_at": now,

        # =====================================================================
        # DeepFM VarLen features (direct model input format)
        # Field names differ by doc type:
        #   user_features → learned_general_wants/weights (from null-plan browsing)
        #   plan_features → learned_plan_wants/weights (from in-plan browsing)
        # =====================================================================
        "avg_dwell_ms": round(avg_dwell_ms, 2),

        # Raw counts
        "category_interactions": category_interactions,
        "contradiction_scores": contradiction_scores,  # per-tag add/remove oscillation (0-1)
        "avg_dwell_ms_by_category": avg_dwell_ms_by_category,

        # Engagement
        "total_clicks": total_clicks,
        "total_impressions": total_impressions,
        "avg_card_dwell_ms": round(avg_card_dwell_ms, 2),
        "avg_modal_dwell_ms": round(avg_modal_dwell_ms, 2),

        # Tripbag
        "tripbag_add_count": tripbag_adds,
        "tripbag_remove_count": tripbag_removes,
        "tripbag_retention_rate": round(retention, 4),

        # Roadmap
        "navigate_count": navigate_count,
        "ai_sort_count": ai_sort_count,
        "manual_reorder_count": manual_reorder_count,
        "avg_roadmap_dwell_ms": round(avg_roadmap_dwell_ms, 2),

        # Feedback (0 values excluded from length/average so unrated entries don't skew results)
        "avg_pre_visit_rating": round(
            sum(pre_visit_ratings) / len([r for r in pre_visit_ratings if r != 0]), 2
        ) if any(r != 0 for r in pre_visit_ratings) else 0.0,
        "avg_post_visit_rating": round(
            sum(post_visit_ratings) / len([r for r in post_visit_ratings if r != 0]), 2
        ) if any(r != 0 for r in post_visit_ratings) else 0.0,
        "feedback_count": feedback_count,

        # Session
        "total_sessions": total_sessions,
        "avg_session_duration_ms": round(avg_session_duration_ms, 2),
        "first_active_at": first_ts or now,
        "last_active_at": last_ts or now,

        # New features
        "ctr_7d":                    round(ctr_7d, 4),
        "last_modal_dwell_ms":       round(last_modal_dwell_ms, 2),
        "avg_clicks_per_session":    round(avg_clicks_per_session, 2),
        "clicks_last_session":       clicks_last_session,
        "total_events":              total_events,
        "navigate_rate":             round(navigate_rate, 4),
        "planning_intensity_ratio":  round(planning_intensity_ratio, 4),
        "ctr_last_session":          round(ctr_last_session, 4),

        # Visit execution features
        "total_pois_completed":  total_pois_completed,
        "avg_completion_ratio":  round(
            sum(visit_session_completion_ratios) / len(visit_session_completion_ratios), 4
        ) if visit_session_completion_ratios else 0.0,
        "total_visit_sessions":  total_visit_sessions,
        "total_media_pins":      total_media_pins,
        "total_pin_shares":      total_pin_shares,
        "has_exported_calendar": has_exported_calendar,
        "visit_navigate_click_count":  visit_navigate_click_count,
    }

    # user_age is optional — only include when at least one event had it
    if user_age is not None:
        doc["user_age"] = user_age

    # Add VarLen fields with the correct names per doc type
    if doc_type == "user_features":
        # Null-plan browsing → learned general preferences
        doc["learned_general_wants"] = learned_tags
        doc["learned_general_weights"] = learned_tag_weights
    else:
        # In-plan browsing → learned plan preferences
        doc["learned_plan_wants"] = learned_tags
        doc["learned_plan_weights"] = learned_tag_weights

    # Per-tag Beta-Binomial posteriors: store the true α/β so Thompson Sampling
    # can sample directly without lossy reconstruction.
    doc["wants_beta_alpha"] = {k: round(v, 4) for k, v in wants_beta_alpha.items()}
    doc["wants_beta_beta"] = {k: round(v, 4) for k, v in wants_beta_beta.items()}
    # Confidence + raw (pre-shrinkage) scores kept for debugging / observability.
    doc["wants_confidences"] = wants_confidences
    doc["wants_raw_scores"] = {k: round(v, 4) for k, v in preferred_categories.items()}

    return doc


# ---------------------------------------------------------------------------
# Upsert into feature_store
# ---------------------------------------------------------------------------
def upsert_user_features(doc: Dict[str, Any], db=None) -> None:
    """Upsert a feature_store document (user-level or plan-level)."""
    if db is None:
        db = get_mongo_db()

    fs = db["feature_store"]
    fs.update_one(
        {
            "type": doc["type"],
            "user_id": doc["user_id"],
            "plan_id": doc.get("plan_id"),
        },
        {"$set": doc},
        upsert=True,
    )
    plan_label = doc.get("plan_id") or "(general)"
    #logger.info("feature_store upserted for user %s plan %s", doc["user_id"], plan_label)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------
def aggregate_single_user(user_id: str, plan_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Aggregate and upsert features for a single user (optionally one plan).

    If *plan_id* is given, only that plan's events are aggregated.
    If *plan_id* is ``None``, aggregates the user-level (no-plan) events
    **and** all distinct plans found in their events.
    """
    db = get_mongo_db()

    if plan_id is not None:
        # Single plan requested
        doc = aggregate_user(user_id, db, plan_id=plan_id)
        if doc:
            upsert_user_features(doc, db)
        return doc

    # Full aggregation: user-level + all plans
    result = None

    # 1) User-level (plan_id is null)
    doc = aggregate_user(user_id, db, plan_id=None)
    if doc:
        upsert_user_features(doc, db)
        result = doc

    # 2) Per-plan
    plan_ids = db["user_events"].distinct("plan_id", {
        "user_id": user_id,
        "plan_id": {"$nin": [None, ""]},
    })
    for pid in plan_ids:
        if not pid:
            continue
        plan_doc = aggregate_user(user_id, db, plan_id=pid)
        if plan_doc:
            upsert_user_features(plan_doc, db)

    return result


def aggregate_all_users() -> int:
    """Aggregate features for every user found in ``user_events``.

    For each user, computes:
    - A ``user_features`` doc from events with no plan (general exploration)
    - A ``plan_features`` doc for each distinct plan_id in their events

    Returns the number of users processed.
    """
    db = get_mongo_db()
    user_ids = db["user_events"].distinct("user_id")
    count = 0
    for uid in user_ids:
        aggregate_single_user(uid)
        count += 1
        #logger.info("Aggregated user %s (%d/%d)", uid, count, len(user_ids))

    # Recompute global place co-occurrence after all users are processed
    compute_place_cooccurrence(db)

    # Recompute global POI behavioral stats (e.g. global CTR per POI)
    compute_poi_behavioral_stats(db)

    return count


# ---------------------------------------------------------------------------
# Place co-occurrence (global, cross-user)
# ---------------------------------------------------------------------------
def compute_place_cooccurrence(
    db=None, top_k: int = 20
) -> Dict[str, Dict[str, int]]:
    """Build a place co-occurrence map from ``tripbag_add`` events.

    Groups all ``tripbag_add`` events by ``session_id``, then counts how
    often each pair of places appears in the same session.  Only sessions
    with 2+ distinct adds contribute.

    The result is stored in the ``place_cooccurrence`` collection as a
    single document::

        {
            "type": "place_cooccurrence",
            "updated_at": <datetime>,
            "cooccurrence": {
                "<place_id>": {"<other_id>": count, ...},  # top-k per place
                ...
            }
        }

    Returns the cooccurrence dict (may be empty if no data).
    """
    if db is None:
        db = get_mongo_db()

    # Aggregate tripbag_add events grouped by session
    pipeline = [
        {"$match": {"event": "tripbag_add", "entity.id": {"$exists": True}}},
        {"$group": {
            "_id": "$session_id",
            "place_ids": {"$addToSet": "$entity.id"},
        }},
        # Only sessions where 2+ distinct places were added
        {"$match": {"place_ids.1": {"$exists": True}}},
    ]

    sessions = list(db["user_events"].aggregate(pipeline))

    # Count pairwise co-occurrences (bidirectional)
    cooccurrence: Dict[str, Counter] = {}
    for sess in sessions:
        place_ids = [pid for pid in sess["place_ids"] if pid]
        for i, pid_a in enumerate(place_ids):
            for pid_b in place_ids[i + 1:]:
                cooccurrence.setdefault(pid_a, Counter())[pid_b] += 1
                cooccurrence.setdefault(pid_b, Counter())[pid_a] += 1

    # Keep only top-k co-occurring places per place
    trimmed: Dict[str, Dict[str, int]] = {}
    for place_id, counter in cooccurrence.items():
        trimmed[place_id] = dict(counter.most_common(top_k))

    # Upsert into a dedicated collection (no feature_store schema conflict)
    doc = {
        "type": "place_cooccurrence",
        "updated_at": datetime.utcnow(),
        "cooccurrence": trimmed,
    }
    db["place_cooccurrence"].update_one(
        {"type": "place_cooccurrence"},
        {"$set": doc},
        upsert=True,
    )
    #logger.info("place_cooccurrence updated: %d places tracked", len(trimmed))
    return trimmed


# ---------------------------------------------------------------------------
# Global POI behavioral stats (cross-user)
# ---------------------------------------------------------------------------
def compute_poi_behavioral_stats(db=None) -> int:
    """Compute global behavioral stats for each POI and store in ``poi_behavioral_stats``.

    Currently computes:
    - **global_poi_ctr**: click-through rate across all users and events
      ``card_click`` count / ``card_impression`` count per ``entity.id``.

    Returns the number of POIs with stats written.
    """
    if db is None:
        db = get_mongo_db()

    # Aggregate impressions and clicks per POI across all users
    pipeline = [
        {"$match": {
            "event": {"$in": ["card_impression", "card_click"]},
            "entity.id": {"$exists": True, "$ne": ""},
        }},
        {"$group": {
            "_id": {
                "place_id": "$entity.id",
                "event": "$event",
            },
            "count": {"$sum": 1},
        }},
    ]

    raw = list(db["user_events"].aggregate(pipeline))

    # Pivot into {place_id: {impressions, clicks}}
    poi_counts: Dict[str, Dict[str, int]] = {}
    for row in raw:
        pid = row["_id"]["place_id"]
        evt = row["_id"]["event"]
        if pid not in poi_counts:
            poi_counts[pid] = {"impressions": 0, "clicks": 0}
        if evt == "card_impression":
            poi_counts[pid]["impressions"] = row["count"]
        elif evt == "card_click":
            poi_counts[pid]["clicks"] = row["count"]

    # Upsert per-POI documents
    col = db["poi_behavioral_stats"]
    now = datetime.utcnow()
    written = 0
    for place_id, counts in poi_counts.items():
        imps = counts["impressions"]
        clicks = counts["clicks"]
        global_poi_ctr = clicks / imps if imps > 0 else 0.0

        col.update_one(
            {"place_id": place_id},
            {"$set": {
                "place_id": place_id,
                "global_poi_ctr": round(global_poi_ctr, 6),
                "total_impressions": imps,
                "total_clicks": clicks,
                "updated_at": now,
            }},
            upsert=True,
        )
        written += 1

    logger.info("poi_behavioral_stats updated: %d POIs", written)
    return written


# ---------------------------------------------------------------------------
# CLI entry point
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    if len(sys.argv) > 1:
        target_user = sys.argv[1]
        target_plan = sys.argv[2] if len(sys.argv) > 2 else None
        label = f"user={target_user}"
        if target_plan:
            label += f" plan={target_plan}"
        print(f"Aggregating features for {label}")
        result = aggregate_single_user(target_user, plan_id=target_plan)
        if result:
            learned_key = "learned_general_wants" if result["type"] == "user_features" else "learned_plan_wants"
            print(f"Done ({result['type']}). {learned_key}: {result.get(learned_key, '')[:80]}")
            print(f"  avg_dwell_ms: {result['avg_dwell_ms']}")
            print(f"  total_clicks: {result['total_clicks']}, CTR_7d: {result['ctr_7d']}")
        else:
            print(f"No events found for {label}")
    else:
        print("Aggregating features for ALL users (user-level + per-plan)...")

        n = aggregate_all_users()
        print(f"Done. Processed {n} users.")
