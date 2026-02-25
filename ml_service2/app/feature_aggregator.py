"""feature_aggregator
====================

Background aggregation job that reads ``user_events`` from MongoDB,
computes per-user behavioural features, and upserts them into the
``feature_store`` collection.  At inference time ``main.py`` looks up
the user's document and overrides ``wants_*`` preferences before
calling ``rank_candidates()``.  Clickstream features (dwell, CTR, etc.)
are stored for the XGBoost tower but NOT used by the base DeepFM model.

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
from collections import Counter
from datetime import datetime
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
    "card_dwell":          0.3,   # passive — lower weight
    "modal_dwell":         0.5,
    "card_impression":     0.1,   # very passive
    "marker_click":        0.8,
    "tripbag_add":         2.0,   # strong positive
    "tripbag_remove":     -1.0,   # negative signal
    "navigate_click":      1.5,   # strong intent
    "itinerary_add":       2.0,   # strong positive
    "itinerary_remove":   -0.5,
    "feedback_submitted":  1.5,   # explicit signal
}

# Time-decay half-life in days.  Events older than this contribute ~50 %
# of their original weight; at 2× half-life they contribute ~25 %, etc.
DECAY_HALF_LIFE_DAYS = 14.0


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
    # Per-wants-feature dwell lists (for dwell_quality)
    wants_dwell_lists: Dict[str, List[float]] = {}

    # Per-wants-feature weighted score (with time decay applied)
    # Keys are fine-grained feature names like "pub", "museum", "cafe"
    wants_scores: Dict[str, float] = {}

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

    for ev in events:
        event_type = ev.get("event", "")
        raw_category = (ev.get("entity") or {}).get("category", "")
        metrics = ev.get("metrics") or {}
        event_ts = ev.get("ts")
        session_ids.add(ev.get("session_id"))

        # Normalise category: handles spaces→underscores and compound "a;b" types
        category = normalise_category(raw_category)

        # --- Category interaction tracking ---
        if category:
            cat_key = category
            if cat_key not in cat_stats:
                cat_stats[cat_key] = {
                    "clicks": 0, "dwell_total_ms": 0,
                    "impressions": 0, "adds": 0, "removes": 0,
                }

        # --- Per-event-type logic ---
        if event_type == "card_impression":
            total_impressions += 1
            if category:
                cat_stats[category]["impressions"] += 1

        elif event_type == "card_click":
            total_clicks += 1
            if category:
                cat_stats[category]["clicks"] += 1

        elif event_type == "card_dwell":
            dwell = metrics.get("dwell_ms", 0)
            if dwell:
                card_dwell_ms_list.append(float(dwell))
                if category:
                    cat_key = category
                    cat_stats[cat_key]["dwell_total_ms"] += float(dwell)
                    cat_dwell_lists.setdefault(cat_key, []).append(float(dwell))
                    for _wf in _resolve_wants_features(cat_key):
                        wants_dwell_lists.setdefault(_wf, []).append(float(dwell))

        elif event_type == "modal_dwell":
            dwell = metrics.get("dwell_ms", 0)
            if dwell:
                modal_dwell_ms_list.append(float(dwell))
                if category:
                    cat_key = category
                    cat_stats[cat_key]["dwell_total_ms"] += float(dwell)
                    cat_dwell_lists.setdefault(cat_key, []).append(float(dwell))
                    for _wf in _resolve_wants_features(cat_key):
                        wants_dwell_lists.setdefault(_wf, []).append(float(dwell))

        elif event_type == "marker_click":
            total_clicks += 1

        elif event_type == "tripbag_add":
            tripbag_adds += 1
            if category:
                cat_stats[category]["adds"] += 1

        elif event_type == "tripbag_remove":
            tripbag_removes += 1
            if category:
                cat_stats[category]["removes"] += 1

        elif event_type == "navigate_click":
            navigate_count += 1

        elif event_type == "itinerary_add":
            if category:
                cat_stats[category]["adds"] += 1

        elif event_type == "itinerary_remove":
            if category:
                cat_stats[category]["removes"] += 1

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

        # --- Accumulate wants_* scores (with time decay) ---
        weight = EVENT_WEIGHTS.get(event_type, 0.0)
        if weight != 0.0 and category:
            decay = _time_decay(event_ts, now)
            features = _resolve_wants_features(category)
            per_feat_weight = (weight * decay) / max(len(features), 1)
            for f in features:
                wants_scores[f] = wants_scores.get(f, 0.0) + per_feat_weight

    # ---------------------------------------------------------------------------
    # Compute preferred_categories (normalize to 0-1)
    #
    # Keys are fine-grained wants_* feature names (e.g. "pub", "museum").
    # Only features with a positive score are stored (sparse).
    # ---------------------------------------------------------------------------
    max_score = max(wants_scores.values()) if wants_scores else 1.0
    if max_score <= 0:
        max_score = 1.0

    preferred_categories = {
        feat: round(min(max(score / max_score, 0.0), 1.0), 4)
        for feat, score in wants_scores.items()
        if score > 0
    }

    # ---------------------------------------------------------------------------
    # Compute negative_wants from categories with net negative scores
    # These are tags the user has actively rejected (tripbag_remove, etc.)
    # ---------------------------------------------------------------------------
    negative_categories = {
        feat: abs(score)
        for feat, score in wants_scores.items()
        if score < 0
    }

    # ---------------------------------------------------------------------------
    # Convert to VarLen format (pipe-separated strings)
    # Sort by weight descending for consistent ordering
    # ---------------------------------------------------------------------------
    sorted_positive = sorted(
        preferred_categories.items(), key=lambda x: x[1], reverse=True
    )
    learned_wants = "|".join(tag for tag, _ in sorted_positive) if sorted_positive else ""
    learned_weights = "|".join(f"{w:.4f}" for _, w in sorted_positive) if sorted_positive else ""

    sorted_negative = sorted(
        negative_categories.items(), key=lambda x: x[1], reverse=True
    )
    negative_wants = "|".join(tag for tag, _ in sorted_negative) if sorted_negative else ""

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
    # Compute per-category average dwell
    # ---------------------------------------------------------------------------
    avg_dwell_ms_by_category: Dict[str, float] = {}
    for cat_key, dwell_list in cat_dwell_lists.items():
        if dwell_list:
            avg_dwell_ms_by_category[cat_key] = round(
                sum(dwell_list) / len(dwell_list), 2
            )

    # ---------------------------------------------------------------------------
    # Compute dwell_quality per wants-feature (normalized 0-1)
    #
    # Keys match preferred_categories (e.g. "pub", "museum").
    # A score of 1.0 means this category has the deepest average dwell;
    # lower scores indicate shallower / skimming engagement.
    # ---------------------------------------------------------------------------
    wants_avg_dwell: Dict[str, float] = {
        f: sum(dwells) / len(dwells)
        for f, dwells in wants_dwell_lists.items()
        if dwells
    }
    max_wants_dwell = max(wants_avg_dwell.values()) if wants_avg_dwell else 1.0
    if max_wants_dwell <= 0:
        max_wants_dwell = 1.0

    dwell_quality: Dict[str, float] = {
        f: round(avg / max_wants_dwell, 4)
        for f, avg in wants_avg_dwell.items()
    }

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

    ctr = _safe_div(total_clicks, total_impressions)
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
        # =====================================================================
        "learned_wants": learned_wants,
        "learned_weights": learned_weights,
        "negative_wants": negative_wants,

        # Intermediate format (still useful for debugging/analysis)
        "preferred_categories": preferred_categories,
        "dwell_quality": dwell_quality,
        "avg_dwell_ms": round(avg_dwell_ms, 2),

        # Raw counts
        "category_interactions": category_interactions,
        "avg_dwell_ms_by_category": avg_dwell_ms_by_category,

        # Engagement
        "total_clicks": total_clicks,
        "total_impressions": total_impressions,
        "click_through_rate": round(ctr, 4),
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

        # Feedback
        "avg_pre_visit_rating": round(
            sum(pre_visit_ratings) / len(pre_visit_ratings), 2
        ) if pre_visit_ratings else 0.0,
        "avg_post_visit_rating": round(
            sum(post_visit_ratings) / len(post_visit_ratings), 2
        ) if post_visit_ratings else 0.0,
        "feedback_count": feedback_count,

        # Session
        "total_sessions": total_sessions,
        "avg_session_duration_ms": round(avg_session_duration_ms, 2),
        "first_active_at": first_ts or now,
        "last_active_at": last_ts or now,
    }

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
    logger.info("feature_store upserted for user %s plan %s", doc["user_id"], plan_label)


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
        logger.info("Aggregated user %s (%d/%d)", uid, count, len(user_ids))

    # Recompute global place co-occurrence after all users are processed
    compute_place_cooccurrence(db)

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
    logger.info("place_cooccurrence updated: %d places tracked", len(trimmed))
    return trimmed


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
            print(f"Done ({result['type']}). preferred_categories: {result['preferred_categories']}")
            print(f"  dwell_quality: {result['dwell_quality']}")
            print(f"  avg_dwell_ms: {result['avg_dwell_ms']}")
            print(f"  total_clicks: {result['total_clicks']}, CTR: {result['click_through_rate']}")
        else:
            print(f"No events found for {label}")
    else:
        print("Aggregating features for ALL users (user-level + per-plan)...")
        n = aggregate_all_users()
        print(f"Done. Processed {n} users.")
