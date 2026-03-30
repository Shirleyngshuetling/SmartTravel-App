"""build_xgboost_data
====================

Exports behavioural training data from MongoDB ``recommendation_logs`` and
``user_events`` into a flat CSV suitable for XGBoost training.

Each row represents a (user, plan, POI, time_window) quadruple from a recommendation
batch, enriched with the user's behavioural snapshot at recommendation time
and a derived feedback score from interactions within the same 24-hour window.

The 24-hour windowing allows the same (user, plan, POI) tuple to appear
multiple times — once per day — so that preference shifts over time are
captured rather than collapsed into a single row.

Data sources
------------
- MongoDB ``recommendation_logs``  - behavioural feature snapshots + recommended items
- MongoDB ``user_events``          - post-recommendation interactions (for label derivation)
- MongoDB ``poi_behavioral_stats`` - global POI CTR

Output
------
- ``data/processed/xgboost_training_data.csv``

Usage::

    python -m data.build_xgboost_data
    python -m data.build_xgboost_data --output data/processed/custom.csv
    python -m data.build_xgboost_data --limit 1000
"""

import argparse
import logging
import math
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import pandas as pd

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from database.db_connect import get_mongo_db
from model.utils import DATA_DIR
from app.taxonomy import normalise_category

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

PROCESSED_DIR = DATA_DIR / "processed"
DEFAULT_OUTPUT = PROCESSED_DIR / "xgboost_training_data.csv"


def _normalize_plan_id(raw_plan_id) -> str:
    """Normalize nullable plan IDs to a stable string key."""
    if raw_plan_id in (None, ""):
        return ""
    return str(raw_plan_id)

# ---------------------------------------------------------------------------
# Label derivation (mirrors build_deepfm_data.py logic)
# ---------------------------------------------------------------------------
HIGH_DWELL_THRESHOLD_MS = 10_000
LOW_DWELL_THRESHOLD_MS = 2_000

SIGNAL_EVENTS = {
    "card_impression", "card_dwell", "card_click", "modal_dwell",
    "marker_click", "tripbag_add", "tripbag_remove", "schedule_navigate_click",
    "itinerary_add", "itinerary_remove", "feedback_submitted",
    # Visit execution signals
    "poi_completed", "visit_navigate_click", "media_pin_drop", "media_pin_share",
    "visit_day_complete", "visit_day_end_early", "calendar_export",
}


def _derive_label(events: list, place_id: str | None = None) -> float:
    """Derive a feedback score from raw events for one (user, place) pair.

    Label scale matches DeepFM's build_deepfm_data.py and resolves
    conflicting signals by recency/final state (not score-only ordering).

        explicit_rating from feedback_submitted metrics.rating
        5.0 - poi_completed + media_pin_drop / visit_navigate_click
        4.8 - poi_completed
        1.8 - visit_skipped from visit_day_end_early
        1.6 - itinerary_remove (final state)
        1.5 - tripbag_remove (final state)
        4.3 - itinerary_add + schedule_navigate_click (active)
        4.0 - itinerary_add (active)
        3.8 - tripbag_add (active)
        3.5 - card_click + high modal dwell (>10 s)
        3.0 - card_click only
        2.5 - impression + low dwell (<2 s)
        2.0 - shown but no meaningful interaction
    """
    by_type: dict[str, list] = defaultdict(list)
    for ev in events:
        by_type[ev.get("event", "")].append(ev)

    def _latest_ts(ev_list: list):
        ts_values = [e.get("ts") for e in ev_list if e.get("ts") is not None]
        if not ts_values:
            return None
        return max(ts_values)

    # Explicit rating takes top priority
    for ev in by_type.get("feedback_submitted", []):
        rating = (ev.get("metrics") or {}).get("rating")
        if rating is not None:
            return float(rating)

    max_modal_dwell = 0
    for ev in by_type.get("modal_dwell", []):
        d = (ev.get("metrics") or {}).get("dwell_ms", 0)
        if d and d > max_modal_dwell:
            max_modal_dwell = d

    max_card_dwell = 0
    for ev in by_type.get("card_dwell", []):
        d = (ev.get("metrics") or {}).get("dwell_ms", 0)
        if d and d > max_card_dwell:
            max_card_dwell = d

    # Build place-specific skipped signal from visit_day_end_early metrics.
    # This event is injected into each skipped POI group upstream.
    target_place_id = ""
    if place_id not in (None, ""):
        target_place_id = str(place_id)
    else:
        for e in events:
            eid = (e.get("entity") or {}).get("id", "")
            if eid not in (None, ""):
                target_place_id = str(eid)
                break

    skipped_events = []
    for ev in by_type.get("visit_day_end_early", []):
        raw_skipped = (ev.get("metrics") or {}).get("skipped_place_ids", [])
        if not isinstance(raw_skipped, (list, tuple, set)):
            raw_skipped = [raw_skipped]

        skipped = {
            str(spid)
            for spid in raw_skipped
            if spid not in (None, "")
        }
        if target_place_id and target_place_id in skipped:
            skipped_events.append(ev)

    latest_poi_completed_ts = _latest_ts(by_type.get("poi_completed", []))
    latest_skipped_ts = _latest_ts(skipped_events)
    latest_tripbag_add_ts = _latest_ts(by_type.get("tripbag_add", []))
    latest_tripbag_remove_ts = _latest_ts(by_type.get("tripbag_remove", []))
    latest_itinerary_add_ts = _latest_ts(by_type.get("itinerary_add", []))
    latest_itinerary_remove_ts = _latest_ts(by_type.get("itinerary_remove", []))

    has_completion = latest_poi_completed_ts is not None
    has_skipped = latest_skipped_ts is not None

    # Resolve terminal visit outcomes by recency so skipped can override stale positives.
    if has_completion and (not has_skipped or latest_poi_completed_ts >= latest_skipped_ts):
        if by_type.get("media_pin_drop"):
            return 5.0
        if by_type.get("visit_navigate_click"):
            return 5.0
        return 4.8

    if has_skipped and (not has_completion or latest_skipped_ts > latest_poi_completed_ts):
        return 1.8

    tripbag_active = bool(by_type.get("tripbag_add")) and (
        latest_tripbag_remove_ts is None
        or (
            latest_tripbag_add_ts is not None
            and latest_tripbag_add_ts > latest_tripbag_remove_ts
        )
    )
    tripbag_removed_final = bool(by_type.get("tripbag_remove")) and (
        latest_tripbag_add_ts is None
        or (
            latest_tripbag_remove_ts is not None
            and latest_tripbag_remove_ts >= latest_tripbag_add_ts
        )
    )

    itinerary_active = bool(by_type.get("itinerary_add")) and (
        latest_itinerary_remove_ts is None
        or (
            latest_itinerary_add_ts is not None
            and latest_itinerary_add_ts > latest_itinerary_remove_ts
        )
    )
    itinerary_removed_final = bool(by_type.get("itinerary_remove")) and (
        latest_itinerary_add_ts is None
        or (
            latest_itinerary_remove_ts is not None
            and latest_itinerary_remove_ts >= latest_itinerary_add_ts
        )
    )

    if itinerary_removed_final:
        return 1.6

    if tripbag_removed_final:
        return 1.5

    if itinerary_active and by_type.get("schedule_navigate_click"):
        return 4.3

    if itinerary_active:
        return 4.0

    if tripbag_active:
        return 3.8

    if by_type.get("card_click") and max_modal_dwell > HIGH_DWELL_THRESHOLD_MS:
        return 3.5

    if by_type.get("card_click"):
        return 3.0

    if by_type.get("card_impression") and max_card_dwell < LOW_DWELL_THRESHOLD_MS:
        return 2.5

    return 2.0  # shown, no meaningful interaction


# ---------------------------------------------------------------------------
# Interaction lookup builder (24-hour windowed)
# ---------------------------------------------------------------------------
def _ts_to_window(ts) -> str:
    """Convert a datetime to a date string representing its 24-hour window."""
    if ts is None:
        return "unknown"
    return ts.strftime("%Y-%m-%d")


def _build_interaction_lookup(db) -> dict:
    """Build ``{(user_id, place_id, plan_id, date_str): [events]}`` from ``user_events``.

    Events are bucketed into 24-hour windows so that the same (user, place,
    plan) tuple on different days produces separate entries.  Only includes
    signal-bearing event types.
    """
    col = db["user_events"]
    cursor = col.find(
        {
            "event": {"$in": list(SIGNAL_EVENTS)},
            "entity.id": {"$exists": True, "$ne": ""},
        },
        {
            "user_id": 1, "plan_id": 1, "event": 1, "ts": 1,
            "entity.id": 1, "metrics": 1,
        },
    ).sort("ts", 1)

    lookup: dict[tuple, list] = defaultdict(list)
    count = 0
    for ev in cursor:
        uid = ev.get("user_id", "")
        pid = (ev.get("entity") or {}).get("id", "")
        plan_id = _normalize_plan_id(ev.get("plan_id"))
        ts = ev.get("ts")
        if uid and pid:
            window = _ts_to_window(ts)
            lookup[(uid, str(pid), plan_id, window)].append(ev)
            count += 1

    logger.info(
        "Built interaction lookup: %d events across %d (user, place, plan, window) tuples",
        count, len(lookup),
    )

    # -- Second pass: inject visit_day_end_early into each skipped POI's group --
    # The event has entity.id='visit', so it only lands in the (uid, 'visit', window) group.
    # We need each skipped POI to see it for label derivation (1.8 = skipped).
    # Also filter by plan_reopened boundaries.
    reopen_boundaries: dict = {}
    for ev in col.find({"event": "plan_reopened"}, {"entity.id": 1, "plan_id": 1, "ts": 1}):
        pid = ev.get("plan_id") or (ev.get("entity") or {}).get("id")
        if pid:
            pid = str(pid)
            ts = ev.get("ts")
            if ts is None:
                continue
            if pid not in reopen_boundaries or ts > reopen_boundaries[pid]:
                reopen_boundaries[pid] = ts

    skipped_inject_count = 0
    for ev in col.find(
        {"event": "visit_day_end_early", "metrics.skipped_place_ids": {"$exists": True}},
        {"user_id": 1, "plan_id": 1, "event": 1, "ts": 1, "entity": 1, "metrics": 1},
    ):
        uid = ev.get("user_id", "")
        if not uid:
            continue

        ev_plan_id_raw = ev.get("plan_id", "")
        ev_plan_id = str(ev_plan_id_raw) if ev_plan_id_raw not in (None, "") else ""
        ev_ts = ev.get("ts")
        reopen_ts = reopen_boundaries.get(ev_plan_id) if ev_plan_id else None
        if reopen_ts and ev_ts and ev_ts < reopen_ts:
            continue
        window = _ts_to_window(ev_ts)
        skipped_ids = (ev.get("metrics") or {}).get("skipped_place_ids", [])
        if not isinstance(skipped_ids, (list, tuple, set)):
            skipped_ids = [skipped_ids]

        for spid in skipped_ids:
            spid_str = str(spid) if spid is not None else ""
            if not spid_str:
                continue

            key = (uid, spid_str, ev_plan_id, window)

            # Stamp entity.id with target POI so label derivation can match reliably.
            injected_ev = dict(ev)
            injected_entity = dict(ev.get("entity") or {})
            injected_entity["id"] = spid_str
            injected_ev["entity"] = injected_entity
            lookup[key].append(injected_ev)
            skipped_inject_count += 1

    if skipped_inject_count:
        logger.info("Injected visit_day_end_early into %d skipped-POI groups", skipped_inject_count)

    return dict(lookup)


# ---------------------------------------------------------------------------
# Global POI CTR lookup
# ---------------------------------------------------------------------------
def _build_poi_ctr_lookup(db) -> dict:
    """Return ``{place_id: global_poi_ctr}`` from ``poi_behavioral_stats``."""
    col = db["poi_behavioral_stats"]
    lookup = {}
    for doc in col.find({}, {"place_id": 1, "global_poi_ctr": 1}):
        lookup[doc["place_id"]] = doc.get("global_poi_ctr", 0.0)
    logger.info("Loaded global POI CTR for %d places", len(lookup))
    return lookup


# ---------------------------------------------------------------------------
# Category-specific feature extraction
# ---------------------------------------------------------------------------
def _extract_category_features(behavioral: dict, poi_category: str, poi_tags: str = "") -> dict:
    """Extract per-category behavioural signals for a specific POI category.

    Returns dwell and interaction counts for the POI's category from the
    user's aggregated behavioural snapshot.
    """

    raw_cat = str(poi_category or "unknown")

    raw_first_tag = str((poi_tags or "").split("|")[0]).strip()
    first_tag = normalise_category(raw_first_tag) or raw_first_tag
    cat_key = normalise_category(first_tag) or raw_first_tag


    # avg_dwell_ms_by_category: {category: avg_ms}
    dwell_by_cat = behavioral.get("avg_dwell_ms_by_category") or {}
    cat_avg_dwell = dwell_by_cat.get(cat_key, 0.0) if isinstance(dwell_by_cat, dict) else 0.0

    # category_interactions: {category: {clicks, impressions, adds, removes, ...}}
    cat_inter = behavioral.get("category_interactions") or {}
    cat_data = cat_inter.get(cat_key, {}) if isinstance(cat_inter, dict) else {}

    contradiction_scores = behavioral.get("contradiction_scores") or {}
    contradiction_candidates = [
        first_tag,
        raw_first_tag,
        first_tag.lower() if first_tag else "",
        raw_first_tag.lower() if raw_first_tag else "",
    ]

    cat_contradiction = None
    if isinstance(contradiction_scores, dict):
        for candidate in contradiction_candidates:
            if not candidate:
                continue
            if candidate in contradiction_scores:
                raw_score = contradiction_scores.get(candidate)
                if isinstance(raw_score, dict):
                    raw_score = (
                        raw_score.get("contradiction_score")
                        if raw_score.get("contradiction_score") is not None
                        else raw_score.get("score", raw_score.get("value", 0.0))
                    )
                try:
                    cat_contradiction = float(raw_score)
                except (TypeError, ValueError):
                    cat_contradiction = 0.0
                break

    if cat_contradiction is None:
        adds = int(cat_data.get("adds", 0))
        removes = int(cat_data.get("removes", 0))
        cat_contradiction = (removes / adds) if adds > 0 else 0.0

    cat_contradiction = max(0.0, min(cat_contradiction, 1.0))


    return {
        "cat_avg_dwell_ms": float(cat_avg_dwell),
        "cat_clicks": int(cat_data.get("clicks", 0)),
        "cat_impressions": int(cat_data.get("impressions", 0)),
        "cat_adds": int(cat_data.get("adds", 0)),
        "cat_removes": int(cat_data.get("removes", 0)),
        "cat_contradiction_score": cat_contradiction,
        "cat_ctr": (
            cat_data["clicks"] / cat_data["impressions"]
            if cat_data.get("impressions", 0) > 0
            else 0.0
        ),
    }


# ---------------------------------------------------------------------------
# Row builder
# ---------------------------------------------------------------------------

# Scalar behavioural features to extract from recommendation_logs.behavioral_features
_BEHAVIORAL_KEYS = [
    "avg_dwell_ms",
    "avg_card_dwell_ms",
    "avg_modal_dwell_ms",
    "avg_roadmap_dwell_ms",
    "total_clicks",
    "total_impressions",
    "tripbag_retention_rate",
    "navigate_count",
    "manual_reorder_count",
    "ai_sort_count",
    "avg_session_duration_ms",
    "total_sessions",
    "ctr_7d",
    "last_modal_dwell_ms",
    "clicks_last_session",
    "user_age",
    "total_events",
    "navigate_rate",
    "planning_intensity_ratio",
    "ctr_last_session",
    # Visit execution features
    "total_pois_completed",
    "avg_completion_ratio",
    "total_visit_sessions",
    "total_media_pins",
    "total_pin_shares",
    "has_exported_calendar",
    "visit_navigate_click_count",
]

# DeepFM features extracted from recommendation_logs (user_features, context, items)
DEEPFM_KEYS = [
    # User Profile
    "age", "home_city", "price_sensitivity",
    # User Preferences (VarLen strings)
    "travel_plan_onboarding_wants", "learned_general_wants",
    "learned_general_weights", "learned_plan_wants", "learned_plan_weights",
    # Context
    "season", "hour", "time_of_day", "weather_condition", "temperature",
    # POI Metadata
    "poi_name", "poi_category", "poi_city", "poi_tags", "poi_cuisines",
]

# CSV column order — what xgboost_train.py and tune_alpha.py expect
CSV_COLUMNS = [
    "user_id", "plan_id", "place_id", "rec_id", "time_window",
    # User behavioural features
    *_BEHAVIORAL_KEYS,
    # Per-category behavioural features (relative to the POI's category)
    "cat_avg_dwell_ms", "cat_clicks", "cat_impressions",
    "cat_adds", "cat_removes", "cat_contradiction_score", "cat_ctr",
    # Contextual time features (from recommendation-time context.hour)
    "rec_hour_sin", "rec_hour_cos",
    # POI-level features
    "poi_popularity_score", "global_poi_ctr",
    # DeepFM features (user profile, preferences, context, POI metadata)
    *DEEPFM_KEYS,
    # Label
    "feedback_score",
]


def _build_row(
    rec: dict,
    item: dict,
    behavioral: dict,
    label: float,
    poi_ctr_lookup: dict,
    time_window: str,
) -> dict:
    """Build a single training row from a recommendation log entry + item."""
    place_id = item.get("place_id", "")
    poi_category = item.get("poi_category", "unknown")

    row = {
        "user_id": rec.get("user_id", ""),
        "plan_id": _normalize_plan_id(rec.get("plan_id")),
        "place_id": place_id,
        "rec_id": rec.get("rec_id", ""),
        "time_window": time_window,
    }

    # Scalar behavioural features (default to 0 for missing / cold-start)
    for key in _BEHAVIORAL_KEYS:
        val = behavioral.get(key)
        row[key] = float(val) if val is not None else 0.0

    # Contextual time features: cyclical encoding of recommendation request hour
    # Uses recommendation_logs.ts (actual request timestamp) 
    rec_ts = rec.get("ts")
    rec_hour = float(rec_ts.hour) if rec_ts and hasattr(rec_ts, "hour") else 12.0
    row["rec_hour_sin"] = round(math.sin(2.0 * math.pi * rec_hour / 24.0), 6)
    row["rec_hour_cos"] = round(math.cos(2.0 * math.pi * rec_hour / 24.0), 6)

    # Category-specific features
    cat_feats = _extract_category_features(
        behavioral,
        poi_category,
        item.get("poi_tags", ""),
    )
    row.update(cat_feats)

    # POI-level features
    row["poi_popularity_score"] = float(item.get("poi_popularity_score", 0.5))
    row["global_poi_ctr"] = float(
        item.get("global_poi_ctr")
        if item.get("global_poi_ctr") is not None
        else poi_ctr_lookup.get(place_id, 0.0)
    )

    # --- DeepFM features (from user_features, context, and item metadata) ---
    user_feats = rec.get("user_features") or {}
    ctx = rec.get("context") or {}

    # User profile
    row["age"] = user_feats.get("age", 30)
    row["home_city"] = user_feats.get("home_city", "")
    row["price_sensitivity"] = user_feats.get("price_sensitivity", 3)

    # User preferences (VarLen pipe-separated strings)
    row["travel_plan_onboarding_wants"] = user_feats.get("travel_plan_onboarding_wants", "")
    row["learned_general_wants"] = user_feats.get("learned_general_wants", "")
    row["learned_general_weights"] = user_feats.get("learned_general_weights", "")
    row["learned_plan_wants"] = user_feats.get("learned_plan_wants", "")
    row["learned_plan_weights"] = user_feats.get("learned_plan_weights", "")

    # Context at recommendation time
    row["season"] = ctx.get("season", "")
    row["hour"] = ctx.get("hour", 14)
    row["time_of_day"] = ctx.get("time_of_day", "")
    row["weather_condition"] = ctx.get("weather_condition", "")
    row["temperature"] = ctx.get("temperature", 15.0)

    # POI metadata (from the item in recommendation_logs)
    row["poi_name"] = item.get("poi_name", "")
    row["poi_category"] = poi_category
    row["poi_city"] = item.get("poi_city", "")
    row["poi_tags"] = item.get("poi_tags", "")
    row["poi_cuisines"] = item.get("poi_cuisines", "")

    # Label
    row["feedback_score"] = label

    return row


# ---------------------------------------------------------------------------
# Main orchestrator
# ---------------------------------------------------------------------------
def build_xgboost_dataset(output_path: str | Path, limit: int | None = None) -> pd.DataFrame:
    """Build the XGBoost training CSV from MongoDB.

    Parameters
    ----------
    output_path : path
        Where to write the CSV.
    limit : int or None
        Cap the number of recommendation_log documents processed (for testing).

    Returns the resulting DataFrame.
    """
    db = get_mongo_db()

    # Step 1: Build lookups
    logger.info("--- Step 1: Building interaction lookup from user_events ---")
    interaction_lookup = _build_interaction_lookup(db)

    logger.info("--- Step 2: Loading global POI CTR ---")
    poi_ctr_lookup = _build_poi_ctr_lookup(db)

    # Step 3: Iterate recommendation_logs
    logger.info("--- Step 3: Processing recommendation_logs ---")
    rec_col = db["recommendation_logs"]
    query = {}
    cursor = rec_col.find(query).sort("ts", -1)
    if limit:
        cursor = cursor.limit(limit)

    rows = []
    rec_count = 0
    label_counts = defaultdict(int)

    for rec in cursor:
        rec_count += 1
        uid = rec.get("user_id", "")
        if not uid:
            continue

        rec_ts = rec.get("ts")
        time_window = _ts_to_window(rec_ts)
        rec_plan_id = _normalize_plan_id(rec.get("plan_id"))

        behavioral = rec.get("behavioral_features") or {}
        items = rec.get("items") or []

        for item in items:
            pid = str(item.get("place_id", ""))
            if not pid:
                continue

            # Derive label from user interactions within the same 24h window
            events = interaction_lookup.get((uid, pid, rec_plan_id, time_window), [])



            label = _derive_label(events, place_id=pid) if events else 2.0

            # Bin for logging
            label_counts[f"{label:.1f}"] += 1

            row = _build_row(
                rec=rec,
                item=item,
                behavioral=behavioral,
                label=label,
                poi_ctr_lookup=poi_ctr_lookup,
                time_window=time_window,
            )
            rows.append(row)

    logger.info("Processed %d recommendation_logs → %d training rows", rec_count, len(rows))

    if not rows:
        logger.warning("No training rows produced. Exiting.")
        return pd.DataFrame(columns=CSV_COLUMNS)

    # Deduplicate per (user, plan, place, time_window) — allows the same
    # user-place pair in different plans and on different days.
    # Since we sorted rec_logs by ts desc, the first occurrence per window
    # has the most recent behavioural snapshot for that day.
    df = pd.DataFrame(rows)
    before = len(df)
    # df = df.drop_duplicates(subset=["user_id", "plan_id", "place_id", "time_window"], keep="first")
    logger.info("Deduplicated: %d → %d rows", before, len(df))

    # Ensure column order
    for col in CSV_COLUMNS:
        if col not in df.columns:
            df[col] = 0.0
    df = df[CSV_COLUMNS]

    # Summary
    logger.info("\n--- Label distribution ---")
    for score, count in sorted(label_counts.items()):
        logger.info("  score=%s  %d rows", score, count)
    logger.info("  TOTAL     %d rows (after dedup: %d)", sum(label_counts.values()), len(df))

    # Save
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out, index=False)
    logger.info("Saved to %s (%d rows, %d columns)", out, len(df), len(df.columns))

    return df


def main():
    parser = argparse.ArgumentParser(
        description="Export XGBoost training data from MongoDB recommendation_logs."
    )
    parser.add_argument(
        "--output", type=str, default=str(DEFAULT_OUTPUT),
        help="Output CSV path",
    )
    parser.add_argument(
        "--limit", type=int, default=None,
        help="Limit number of recommendation_log documents (for testing)",
    )
    args = parser.parse_args()

    logger.info("=" * 60)
    logger.info("BUILD XGBOOST TRAINING DATA")
    logger.info("=" * 60)

    build_xgboost_dataset(args.output, args.limit)

    logger.info("=" * 60)
    logger.info("DONE")
    logger.info("=" * 60)


if __name__ == "__main__":
    main()
