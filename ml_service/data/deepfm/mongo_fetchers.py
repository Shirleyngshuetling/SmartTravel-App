"""data.deepfm.mongo_fetchers - MongoDB data fetching for DeepFM training.

All MongoDB queries needed to build DeepFM training data:
- Feature store snapshots (learned preferences)
- User events grouped by (user, place, plan)
- Implicit negatives from recommendation_logs
"""

from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any, Dict, List, Optional, Set, Tuple

from database.db_connect import get_mongo_db
from data.shared.label_derivation import SIGNAL_EVENTS, normalize_plan_id

logger = logging.getLogger(__name__)


def fetch_feature_store_snapshot(db=None) -> Dict[Tuple[str, Optional[str]], Dict[str, str]]:
    """Return feature_store snapshots keyed by ``(user_id, plan_id|None)``."""
    if db is None:
        db = get_mongo_db()
    fs = db["feature_store"]
    result: Dict[Tuple[str, Optional[str]], Dict[str, str]] = {}
    for doc in fs.find({}):
        uid = str(doc.get("user_id", ""))
        if not uid:
            continue

        raw_pid = doc.get("plan_id")
        pid = str(raw_pid) if raw_pid not in (None, "") else None
        key = (uid, pid)

        if doc["type"] == "user_features":
            result[key] = {
                "learned_general_wants": doc.get("learned_general_wants", ""),
                "learned_general_weights": doc.get("learned_general_weights", ""),
                "learned_plan_wants": "",
                "learned_plan_weights": "",
                "travel_plan_onboarding_wants": "",
            }
        elif doc["type"] == "plan_features":
            result[key] = {
                "learned_general_wants": "",
                "learned_general_weights": "",
                "learned_plan_wants": doc.get("learned_plan_wants", ""),
                "learned_plan_weights": doc.get("learned_plan_weights", ""),
                "travel_plan_onboarding_wants": doc.get("travel_plan_onboarding_wants", ""),
            }
    logger.info("Loaded %d feature_store documents", len(result))
    return result


def fetch_all_user_events_by_place(db=None) -> Dict[Tuple[str, str, str], Dict[str, Any]]:
    """Fetch all signal-bearing ``user_events`` grouped by (user_id, place_id, plan_id).

    Returns ``{(user_id, place_id, plan_id): {events: [...], plan_id, poi_meta}}``.
    """
    if db is None:
        db = get_mongo_db()
    col = db["user_events"]
    cursor = col.find(
        {
            "event": {"$in": list(SIGNAL_EVENTS)},
            "entity.id": {"$exists": True, "$ne": ""},
        },
        {
            "user_id": 1, "plan_id": 1, "event": 1, "ts": 1,
            "entity": 1, "metrics": 1, "context": 1, "ui": 1,
        },
    ).sort("ts", 1)

    groups: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    count = 0
    for ev in cursor:
        uid = ev.get("user_id", "")
        entity = ev.get("entity") or {}
        pid = entity.get("id", "")
        if not uid or not pid:
            continue

        ev_plan_id = normalize_plan_id(ev.get("plan_id"))
        key = (uid, str(pid), ev_plan_id)
        if key not in groups:
            groups[key] = {
                "events": [],
                "plan_id": ev_plan_id,
                "poi_meta": {},
            }

        groups[key]["events"].append(ev)
        count += 1

        # Enrich poi_meta from event entity fields
        for field in ("poi_tags", "poi_cuisines", "poi_popularity", "poi_city", "category", "name"):
            if entity.get(field):
                groups[key]["poi_meta"][field] = entity[field]

    logger.info("Grouped %d events into %d (user, place, plan) triples", count, len(groups))

    # -- Second pass: inject visit_day_end_early into each skipped POI's group --
    # The event has entity.id='visit', so it only lands in the (uid, 'visit') group.
    # We need each skipped POI to see it for label derivation (1.8 = skipped).
    # Also filter by plan_reopened boundaries so pre-reopen skips don't persist.
    reopen_boundaries: Dict[str, Any] = {}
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
        {"user_id": 1, "plan_id": 1, "event": 1, "ts": 1, "entity": 1, "metrics": 1, "context": 1},
    ):
        uid = ev.get("user_id", "")
        if not uid:
            continue

        ev_plan_id = normalize_plan_id(ev.get("plan_id", ""))
        ev_ts = ev.get("ts")

        # Skip events predating a plan reopen
        reopen_ts = reopen_boundaries.get(ev_plan_id) if ev_plan_id else None
        if reopen_ts and ev_ts and ev_ts < reopen_ts:
            continue

        skipped_ids = (ev.get("metrics") or {}).get("skipped_place_ids", [])
        if not isinstance(skipped_ids, (list, tuple, set)):
            skipped_ids = [skipped_ids]

        for spid in skipped_ids:
            spid_str = str(spid) if spid is not None else ""
            if not spid_str:
                continue

            key = (uid, spid_str, ev_plan_id)
            if key not in groups:
                groups[key] = {"events": [], "plan_id": ev_plan_id, "poi_meta": {}}

            # Stamp entity.id with the skipped POI id so downstream label derivation
            # can reliably map this event to the target POI group.
            injected_ev = dict(ev)
            injected_entity = dict(ev.get("entity") or {})
            injected_entity["id"] = spid_str
            injected_ev["entity"] = injected_entity
            groups[key]["events"].append(injected_ev)
            skipped_inject_count += 1

    if skipped_inject_count:
        logger.info("Injected visit_day_end_early into %d skipped-POI groups", skipped_inject_count)

    return groups


def fetch_shown_not_interacted(
    db=None,
    interacted_pairs: Optional[Set[Tuple[str, str, str]]] = None,
) -> List[Dict[str, Any]]:
    """Mine ``recommendation_logs`` for implicit negatives.

    For each recommended item that the user never interacted with in that plan,
    emit a row with ``feedback_rating=2.0``.
    """
    if db is None:
        db = get_mongo_db()
    if interacted_pairs is None:
        interacted_pairs = set()

    col = db["recommendation_logs"]
    if col.estimated_document_count() == 0:
        logger.info("recommendation_logs is empty - skipping negatives")
        return []

    negatives: List[Dict[str, Any]] = []
    for rec in col.find(
        {},
        {
            "user_id": 1, "plan_id": 1, "context": 1,
            "user_features": 1, "items": 1, "ts": 1, "rec_id": 1,
        },
    ):
        uid = rec.get("user_id", "")
        if not uid:
            continue
        rec_plan_id = normalize_plan_id(rec.get("plan_id"))

        for item in rec.get("items") or []:
            pid = str(item.get("place_id", ""))
            if not pid:
                continue
            if (uid, pid, rec_plan_id) in interacted_pairs:
                continue  # already has a behavioural label

            negatives.append({
                "user_id": uid,
                "place_id": pid,
                "plan_id": rec_plan_id,
                "feedback_rating": 2.0,
                "label_source": "no_interaction",
                "context": rec.get("context") or {},
                "user_features_snapshot": rec.get("user_features") or {},
                "poi_meta": {
                    "poi_tags": item.get("poi_tags", ""),
                    "poi_cuisines": item.get("poi_cuisines", ""),
                    "poi_popularity": item.get("poi_popularity_score", 0.0),
                    "poi_category": item.get("poi_category", "unknown"),
                    "poi_name": item.get("poi_name", "unknown"),
                    "poi_city": item.get("poi_city", "unknown"),
                },
                "rec_id": rec.get("rec_id", ""),
                "event_ts": rec.get("ts"),
            })

    logger.info("Found %d implicit negative examples from recommendation_logs", len(negatives))
    return negatives
