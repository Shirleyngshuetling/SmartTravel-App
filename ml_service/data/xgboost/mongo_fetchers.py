"""data.xgboost.mongo_fetchers - MongoDB fetching for XGBoost training data.

Extracts recommendation_logs and user_events into a flat CSV suitable
for XGBoost training.  Each row represents a (user, plan, POI, time_window)
quadruple enriched with the user's behavioural snapshot and a derived
feedback score.
"""

from __future__ import annotations

import logging
import math
from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, List, Optional

import pandas as pd

from database.db_connect import get_mongo_db
from data.shared.label_derivation import (
    LABEL_SCORES,
    SIGNAL_EVENTS,
    HIGH_DWELL_THRESHOLD_MS,
    LOW_DWELL_THRESHOLD_MS,
    normalize_plan_id,
)

logger = logging.getLogger(__name__)


def _normalize_plan_id(raw_plan_id: Any) -> str:
    """Normalize nullable plan IDs to a stable string key."""
    if raw_plan_id in (None, ""):
        return ""
    return str(raw_plan_id)


def _derive_label(events: list, place_id: Optional[str] = None) -> float:
    """Derive a feedback score from raw events for one (user, place) pair.

    Label scale matches DeepFM's build_deepfm_data.py and resolves
    conflicting signals by recency/final state (not score-only ordering).
    """
    by_type: Dict[str, list] = defaultdict(list)
    for ev in events:
        by_type[ev.get("event", "")].append(ev)

    def _latest_ts(ev_list: list) -> Optional[datetime]:
        ts_values = [e.get("ts") for e in ev_list if e.get("ts") is not None]
        return max(ts_values) if ts_values else None

    max_card_dwell = 0
    for ev in by_type.get("card_dwell", []):
        dwell = (ev.get("metrics") or {}).get("dwell_ms", 0)
        if dwell and dwell > max_card_dwell:
            max_card_dwell = dwell

    max_modal_dwell = 0
    for ev in by_type.get("modal_dwell", []):
        dwell = (ev.get("metrics") or {}).get("dwell_ms", 0)
        if dwell and dwell > max_modal_dwell:
            max_modal_dwell = dwell

    # Priority 1: explicit feedback_submitted with rating
    for ev in by_type.get("feedback_submitted", []):
        rating = (ev.get("metrics") or {}).get("rating")
        if rating is not None:
            return float(rating)

    # Build place-specific skipped signal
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
        skipped = {str(spid) for spid in raw_skipped if spid not in (None, "")}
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

    if has_completion and (not has_skipped or latest_poi_completed_ts >= latest_skipped_ts):
        if by_type.get("media_pin_drop"):
            return LABEL_SCORES["poi_completed_pin"]
        if by_type.get("visit_navigate_click"):
            return LABEL_SCORES["poi_completed_navigate"]
        return LABEL_SCORES["poi_completed"]

    if has_skipped and (not has_completion or latest_skipped_ts > latest_poi_completed_ts):
        return LABEL_SCORES["visit_skipped"]

    tripbag_active = bool(by_type.get("tripbag_add")) and (
        latest_tripbag_remove_ts is None
        or (latest_tripbag_add_ts is not None and latest_tripbag_add_ts > latest_tripbag_remove_ts)
    )
    tripbag_removed_final = bool(by_type.get("tripbag_remove")) and (
        latest_tripbag_add_ts is None
        or (latest_tripbag_remove_ts is not None and latest_tripbag_remove_ts >= latest_tripbag_add_ts)
    )

    itinerary_active = bool(by_type.get("itinerary_add")) and (
        latest_itinerary_remove_ts is None
        or (latest_itinerary_add_ts is not None and latest_itinerary_add_ts > latest_itinerary_remove_ts)
    )
    itinerary_removed_final = bool(by_type.get("itinerary_remove")) and (
        latest_itinerary_add_ts is None
        or (latest_itinerary_remove_ts is not None and latest_itinerary_remove_ts >= latest_itinerary_add_ts)
    )

    if itinerary_removed_final:
        return LABEL_SCORES["itinerary_remove"]
    if tripbag_removed_final:
        return LABEL_SCORES["tripbag_remove"]
    if itinerary_active and by_type.get("schedule_navigate_click"):
        return LABEL_SCORES["itinerary_navigate"]
    if itinerary_active:
        return LABEL_SCORES["itinerary_add"]
    if tripbag_active:
        return LABEL_SCORES["tripbag_add"]
    if by_type.get("card_click") and max_modal_dwell > HIGH_DWELL_THRESHOLD_MS:
        return LABEL_SCORES["click_high_dwell"]
    if by_type.get("card_click"):
        return LABEL_SCORES["click_only"]
    if by_type.get("card_impression") and max_card_dwell < LOW_DWELL_THRESHOLD_MS:
        return LABEL_SCORES["impression_low_dwell"]
    return LABEL_SCORES["no_interaction"]


def build_xgboost_dataset(
    output_path: Optional[str] = None,
    limit: Optional[int] = None,
    db=None,
) -> pd.DataFrame:
    """Build the XGBoost training dataset from MongoDB.

    Parameters
    ----------
    output_path : str, optional
        Path to save the CSV.  If None, the DataFrame is returned but not saved.
    limit : int, optional
        Limit the number of recommendation_logs to process.
    db : optional
        MongoDB database handle.

    Returns
    -------
    pd.DataFrame
        The training dataset.
    """
    if db is None:
        db = get_mongo_db()

    logger.info("Building XGBoost training dataset from MongoDB...")

    # Load POI behavioral stats for global_poi_ctr
    poi_stats = {}
    for stat in db["poi_behavioral_stats"].find({}, {"place_id": 1, "global_poi_ctr": 1}):
        poi_stats[str(stat["place_id"])] = stat.get("global_poi_ctr", 0.0)
    logger.info("Loaded %d POI behavioral stats", len(poi_stats))

    # Load user events grouped by (user_id, place_id)
    event_groups: Dict[tuple, list] = defaultdict(list)
    for ev in db["user_events"].find(
        {"event": {"$in": list(SIGNAL_EVENTS)}, "entity.id": {"$exists": True, "$ne": ""}},
        {"user_id": 1, "plan_id": 1, "event": 1, "ts": 1, "entity": 1, "metrics": 1},
    ):
        uid = ev.get("user_id", "")
        entity = ev.get("entity") or {}
        pid = entity.get("id", "")
        if uid and pid:
            plan_id = _normalize_plan_id(ev.get("plan_id"))
            event_groups[(uid, pid, plan_id)].append(ev)

    logger.info("Grouped %d events into %d (user, place, plan) triples",
                sum(len(v) for v in event_groups.values()), len(event_groups))

    # Process recommendation_logs
    rows: List[Dict[str, Any]] = []
    cursor = db["recommendation_logs"].find(
        {},
        {"user_id": 1, "plan_id": 1, "context": 1, "user_features": 1, "items": 1, "ts": 1},
    )
    if limit:
        cursor = cursor.limit(limit)

    for rec in cursor:
        uid = rec.get("user_id", "")
        if not uid:
            continue
        plan_id = _normalize_plan_id(rec.get("plan_id"))
        rec_ts = rec.get("ts")
        user_features = rec.get("user_features") or {}
        context = rec.get("context") or {}

        for item in rec.get("items") or []:
            pid = str(item.get("place_id", ""))
            if not pid:
                continue

            # Derive label from events
            events = event_groups.get((uid, pid, plan_id), [])
            label = _derive_label(events, place_id=pid) if events else LABEL_SCORES["no_interaction"]

            # Build row
            row: Dict[str, Any] = {
                "user_id": uid,
                "plan_id": plan_id,
                "place_id": pid,
                "feedback_score": label,
                "time_window": rec_ts.date().isoformat() if rec_ts else "",
            }

            # User behavioral features
            for key in [
                "avg_dwell_ms", "avg_card_dwell_ms", "avg_modal_dwell_ms",
                "avg_roadmap_dwell_ms", "total_clicks", "total_impressions",
                "tripbag_retention_rate", "navigate_count", "manual_reorder_count",
                "ai_sort_count", "avg_session_duration_ms", "total_sessions",
                "ctr_7d", "last_modal_dwell_ms", "clicks_last_session",
                "user_age", "total_events", "navigate_rate",
                "planning_intensity_ratio", "ctr_last_session",
                "total_pois_completed", "avg_completion_ratio",
                "total_visit_sessions", "total_media_pins", "total_pin_shares",
                "has_exported_calendar", "visit_navigate_click_count",
            ]:
                row[key] = float(user_features.get(key, 0.0)) if user_features.get(key) is not None else 0.0

            # Category features
            poi_category = item.get("poi_category", "unknown")
            cat_inter = user_features.get("category_interactions") or {}
            cat_data = cat_inter.get(poi_category, {}) if isinstance(cat_inter, dict) else {}
            dwell_by_cat = user_features.get("avg_dwell_ms_by_category") or {}
            contradiction_scores = user_features.get("contradiction_scores") or {}

            row["cat_avg_dwell_ms"] = float(dwell_by_cat.get(poi_category, 0.0)) if isinstance(dwell_by_cat, dict) else 0.0
            row["cat_clicks"] = int(cat_data.get("clicks", 0))
            row["cat_impressions"] = int(cat_data.get("impressions", 0))
            row["cat_adds"] = int(cat_data.get("adds", 0))
            row["cat_removes"] = int(cat_data.get("removes", 0))
            row["cat_contradiction_score"] = float(contradiction_scores.get(poi_category, 0.0)) if isinstance(contradiction_scores, dict) else 0.0
            row["cat_ctr"] = (row["cat_clicks"] / row["cat_impressions"]) if row["cat_impressions"] > 0 else 0.0

            # Context features
            hour = context.get("hour", 14)
            row["rec_hour_sin"] = math.sin(2 * math.pi * hour / 24)
            row["rec_hour_cos"] = math.cos(2 * math.pi * hour / 24)

            # POI features
            row["poi_popularity_score"] = float(item.get("poi_popularity_score", 0.5))
            row["global_poi_ctr"] = float(poi_stats.get(pid, 0.0))

            rows.append(row)

    df = pd.DataFrame(rows)
    logger.info("Built XGBoost dataset: %d rows, %d columns", len(df), len(df.columns))

    if output_path:
        from pathlib import Path
        out = Path(output_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        df.to_csv(out, index=False)
        logger.info("Saved to %s", out)

    return df
