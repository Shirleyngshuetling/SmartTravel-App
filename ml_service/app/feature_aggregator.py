"""feature_aggregator - thin facade over ``app.feature_store``.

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

The job is idempotent - each run fully recomputes from raw events.

Architecture
------------
All heavy lifting lives in the ``app.feature_store`` sub-package:
- ``constants.py``       - Event weights, scoring thresholds, beta priors
- ``scoring.py``         - Pure scoring functions (time decay, evidence scoring)
- ``event_processor.py`` - EventAccumulator class (event loop + accumulators)
- ``document_builder.py``- Build feature_store doc from processed data
- ``cooccurrence.py``    - Place co-occurrence computation
- ``poi_stats.py``       - POI behavioral stats (global CTR)

This module re-exports constants and functions for backward compatibility
so that existing imports (e.g. from ``main.py`` and tests) continue to work.
"""

from __future__ import annotations

import sys
import logging
from datetime import datetime
from pathlib import Path
from typing import Any

# Ensure project root is importable
_PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(_PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(_PROJECT_ROOT))

# ---------------------------------------------------------------------------
# Re-export constants for backward compatibility
# ---------------------------------------------------------------------------
from app.feature_store.constants import (
    EVENT_WEIGHTS,
    CARD_DWELL_CLICK_WEIGHT,
    CARD_DWELL_NO_CLICK_WEIGHT,
    FEEDBACK_RATING_NEUTRAL,
    FEEDBACK_RATING_MAX,
    FEEDBACK_BASE_WEIGHT,
    FEEDBACK_POST_VISIT_BASE_WEIGHT,
    FEEDBACK_NO_RATING_WEIGHT,
    DECAY_HALF_LIFE_DAYS,
    BASELINE_ACTIVITY_LEVEL,
    CURVE_STEEPNESS,
    HIGH_INTENT_THRESHOLD,
    MIN_HARD_ACTION_RATIO,
    HARD_INTENT_EVENTS,
    SOFT_INTENT_EVENTS,
    IGNORE_INTENT_EVENTS,
    MIN_IMPRESSIONS_FOR_PENALTY,
    ENGAGEMENT_RATE_FLOOR,
    IMPRESSION_PENALTY_STRENGTH,
    BETA_PRIOR_ALPHA,
    BETA_PRIOR_BETA,
    PRIOR_WEIGHT,
    BETA_ALPHA_INCREMENTS,
    BETA_BETA_INCREMENTS,
)

# ---------------------------------------------------------------------------
# Re-export scoring helpers for backward compatibility
# ---------------------------------------------------------------------------
from app.feature_store.scoring import (
    _safe_div,
    _time_decay,
    _beta_confidence,
    _apply_evidence_based_scoring,
)

# ---------------------------------------------------------------------------
# Re-export event processor helper
# ---------------------------------------------------------------------------
from app.feature_store.event_processor import _resolve_wants_features

# ---------------------------------------------------------------------------
# Re-export cooccurrence and poi_stats
# ---------------------------------------------------------------------------
from app.feature_store.cooccurrence import compute_place_cooccurrence
from app.feature_store.poi_stats import compute_poi_behavioral_stats

# ---------------------------------------------------------------------------
# Local imports
# ---------------------------------------------------------------------------
from database.db_connect import get_mongo_db
from app.feature_store.event_processor import EventAccumulator
from app.feature_store.document_builder import build_feature_store_doc

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Core: aggregate events for one user (optionally scoped to a plan)
# ---------------------------------------------------------------------------
def aggregate_user(
    user_id: str, db=None, plan_id: str | None = None
) -> dict[str, Any] | None:
    """Aggregate ``user_events`` for *user_id* and return a feature_store doc.

    Parameters
    ----------
    user_id : str
        The user to aggregate.
    db : optional
        MongoDB database handle.
    plan_id : str or None
        - ``None`` (default): aggregate events where ``plan_id`` is null
          (general exploration without an active plan).
        - A plan UUID string: aggregate only events tagged with that plan.

    Returns ``None`` if the user has no matching events.
    """
    if db is None:
        db = get_mongo_db()

    events_col = db["user_events"]

    if plan_id is not None:
        query = {"user_id": user_id, "plan_id": plan_id}
    else:
        query = {"user_id": user_id, "plan_id": {"$in": [None, ""]}}

    cursor = events_col.find(query).sort("ts", 1)
    events = list(cursor)

    if not events:
        return None

    now = datetime.utcnow()

    accumulator = EventAccumulator(user_id, events, now)
    accumulator.process()

    return build_feature_store_doc(user_id, now, plan_id, accumulator.get_processed_data())


# ---------------------------------------------------------------------------
# Upsert into feature_store
# ---------------------------------------------------------------------------
def upsert_user_features(doc: dict[str, Any], db=None) -> None:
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


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------
def aggregate_single_user(user_id: str, plan_id: str | None = None) -> dict[str, Any] | None:
    """Aggregate and upsert features for a single user (optionally one plan).

    If *plan_id* is given, only that plan's events are aggregated.
    If *plan_id* is ``None``, aggregates the user-level (no-plan) events
    **and** all distinct plans found in their events.
    """
    db = get_mongo_db()

    if plan_id is not None:
        doc = aggregate_user(user_id, db, plan_id=plan_id)
        if doc:
            upsert_user_features(doc, db)
        return doc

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

    # Recompute global place co-occurrence after all users are processed
    compute_place_cooccurrence(db)

    # Recompute global POI behavioral stats (e.g. global CTR per POI)
    compute_poi_behavioral_stats(db)

    return count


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
