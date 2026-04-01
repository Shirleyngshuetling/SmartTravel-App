"""build_deepfm_data
===================

Extracts real user interaction data from production databases (MongoDB +
PostgreSQL), derives training labels from behavior, and outputs a CSV
compatible with ``deepfm_train.py``.

Data sources
------------
- MongoDB ``user_events``          - behavioural clickstream
- MongoDB ``recommendation_logs``  - model predictions (for implicit negatives)
- MongoDB ``feature_store``        - learned preference VarLen features
- PostgreSQL ``users``             - user demographics
- PostgreSQL ``places_of_interest``- POI metadata
- PostgreSQL ``user_place_interactions`` - explicit pre/post visit ratings
- PostgreSQL ``travel_plans``      - onboarding swipe card preferences

Output
------
- ``data/processed/retrain_data.csv`` (default, configurable via ``--output``)

Usage::

    python -m data.build_deepfm_data
    python -m data.build_deepfm_data --synthetic_ratio 0.5
    python -m data.build_deepfm_data --output data/processed/custom.csv
"""

import argparse
import logging
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from database.db_connect import get_mongo_db, get_postgres_conn
from model.utils import DATA_DIR
from app.taxonomy import (
    ALL_WANTS_TAGS,
    CUISINE_KEYWORDS,
    SEMANTIC_MAP,
    SWIPE_CARD_TAGS,
    VALID_WANTS_FEATURES,
    CATEGORY_TO_WANTS,
    normalise_category,
)

logging.basicConfig(
    level=logging.INFO,
    format="[%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
PROCESSED_DIR = DATA_DIR / "processed"
DEFAULT_OUTPUT = PROCESSED_DIR / "retrain_data.csv"
SYNTHETIC_PATH = PROCESSED_DIR / "user_feedback_place.csv"

# Label thresholds
HIGH_DWELL_THRESHOLD_MS = 10_000  # 10 seconds
LOW_DWELL_THRESHOLD_MS = 2_000    # 2 seconds

LABEL_SCORES = {
    "explicit_rating": None,         # use actual submitted rating value
    "poi_completed_pin": 5.0,        # poi_completed + media_pin_drop
    "poi_completed_navigate": 5.0,   # poi_completed + visit_navigate_click
    "poi_completed": 4.8,            # poi_completed only
    "itinerary_navigate": 4.3,       # itinerary_add + schedule_navigate_click
    "itinerary_add": 4.0,            # itinerary_add only
    "tripbag_add": 3.8,              # tripbag_add only
    "click_high_dwell": 3.5,         # card_click + modal_dwell
    "click_only": 3.0,               # card_click only
    "impression_low_dwell": 2.5,     # card_impression + low dwell
    "visit_skipped": 1.8,            # skipped in visit_day_end_early
    "itinerary_remove": 1.6,         # itinerary_remove as final state
    "tripbag_remove": 1.5,           # tripbag_remove only
    "no_interaction": 2.0,           # shown/no strong interaction
}

# Signal-bearing event types (excludes filter_click, scroll_depth, etc.)
SIGNAL_EVENTS = {
    "card_impression", "card_dwell", "card_click", "modal_dwell",
    "marker_click", "tripbag_add", "tripbag_remove", "schedule_navigate_click",
    "itinerary_add", "itinerary_remove", "feedback_submitted",
    # Visit execution signals
    "poi_completed", "visit_navigate_click", "media_pin_drop", "media_pin_share",
    "visit_day_complete", "visit_day_end_early", "calendar_export",
}

# Swipe card column → SWIPE_CARD_TAGS key mapping
_CARD_KEY_MAP = {
    "wants_chill_cafe": "chill_cafe",
    "wants_dining_nightlife": "dining_nightlife",
    "wants_art_history": "art_history",
    "wants_entertainment": "entertainment",
    "wants_nature": "nature",
    "wants_shopping": "shopping",
    "wants_accommodation": "accommodation",
    "wants_attractions": "attractions",
}

# CSV column order - must match what deepfm_train.py expects
CSV_COLUMNS = [
    "user_id", "plan_id", "poi_id", "osm_id",
    "age", "price_sensitivity",
    "poi_name", "poi_category", "poi_city",
    "poi_popularity_score", "poi_distance_to_center", "poi_density",
    "poi_osm_completeness", "poi_is_destination", "poi_destination_quality",
    "poi_has_wikipedia", "poi_wikipedia_pageviews_log",
    "season", "is_weekend", "time_of_day", "hour", "temperature",
    "weather_condition", "timestamp",
    "tag_overlap_count", "tag_match_ratio", "weighted_match_score",
    "preference_alignment", "category_group_match",
    "is_preferred_category_group",
    "feedback_rating",
    "travel_plan_onboarding_wants",
    "learned_general_wants", "learned_general_weights",
    "learned_plan_wants", "learned_plan_weights",
    "poi_tags", "poi_tag_weights",
    "poi_cuisines", "poi_cuisine_weights",
]


def _normalize_plan_id(raw_plan_id) -> str:
    """Normalize nullable plan IDs to a stable string key."""
    if raw_plan_id in (None, ""):
        return ""
    return str(raw_plan_id)


# ===================================================================
#  PostgreSQL fetch helpers
# ===================================================================

def fetch_postgres_users() -> dict:
    """Return ``{user_id: {age, price_sensitivity}}``."""
    conn = get_postgres_conn()
    cur = conn.cursor()
    cur.execute("SELECT user_id, age, price_sensitivity FROM users")
    rows = cur.fetchall()
    cur.close()
    conn.close()
    result = {
        str(r[0]): {
            "age": r[1] if r[1] is not None else 30,
            "price_sensitivity": r[2] if r[2] is not None else 3,
        }
        for r in rows
    }
    logger.info("Loaded %d users from PostgreSQL", len(result))
    return result


def fetch_postgres_places() -> dict:
    """Return ``{place_id: {poi_name, poi_category, poi_city, poi_tags, ...}}``."""
    conn = get_postgres_conn()
    cur = conn.cursor()
    cur.execute("""
        SELECT
            p.place_id, p.place_name, p.category,
            c.city_name,
            p.popularity_score,
            COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
            COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine
        FROM places_of_interest p
        JOIN cities c ON p.city_id = c.city_id
        LEFT JOIN LATERAL (
            SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
            FROM poi_tags pt
            WHERE pt.place_id = p.place_id
        ) tags_agg ON TRUE
        LEFT JOIN LATERAL (
            SELECT array_agg(pc.cuisine_name ORDER BY pc.cuisine_name) AS cuisine
            FROM poi_cuisines pc
            WHERE pc.place_id = p.place_id
        ) cuisines_agg ON TRUE
    """)
    rows = cur.fetchall()
    cur.close()
    conn.close()

    result = {}
    for r in rows:
        place_id = str(r[0])
        tags_list = r[5] if r[5] and isinstance(r[5], list) else []
        cuisine_raw = r[6]

        # Convert to VarLen format
        valid_tags = [t for t in tags_list if t in VALID_WANTS_FEATURES]
        poi_tags = "|".join(valid_tags)
        poi_tag_weights = "|".join(["1.0"] * len(valid_tags))

        cuisines = []
        if isinstance(cuisine_raw, list):
            for c in cuisine_raw:
                normalized = str(c).strip().lower()
                if normalized in CUISINE_KEYWORDS:
                    cuisines.append(normalized)
        elif cuisine_raw:
            for c in str(cuisine_raw).lower().replace(';', ',').replace('|', ',').split(","):
                normalized = c.strip()
                if normalized in CUISINE_KEYWORDS:
                    cuisines.append(normalized)
        poi_cuisines = "|".join(cuisines)
        poi_cuisine_weights = "|".join(["1.0"] * len(cuisines))

        result[place_id] = {
            "poi_name": r[1] or "Unknown",
            "poi_category": r[2] or "unknown",
            "poi_city": r[3] or "unknown",
            "poi_popularity_score": float(r[4]) if r[4] is not None else 0.5,
            "poi_tags": poi_tags,
            "poi_tag_weights": poi_tag_weights,
            "poi_cuisines": poi_cuisines,
            "poi_cuisine_weights": poi_cuisine_weights,
        }

    logger.info("Loaded %d places from PostgreSQL", len(result))
    return result


def fetch_explicit_ratings() -> dict:
    """Return ``{(user_id, place_id): {feedback_rating, label_source}}``
    from ``user_place_interactions``. Priority: pre_visit_interest > post_visit_rating."""
    conn = get_postgres_conn()
    cur = conn.cursor()
    cur.execute("""
        SELECT user_id, place_id, pre_visit_interest, post_visit_rating
        FROM user_place_interactions
        WHERE pre_visit_interest IS NOT NULL
           OR post_visit_rating IS NOT NULL
    """)
    rows = cur.fetchall()
    cur.close()
    conn.close()

    result = {}
    for uid, pid, pre, post in rows:
        # pre_visit_interest takes priority (reflects recommendation quality)
        rating = float(pre) if pre is not None else float(post)
        result[(str(uid), str(pid))] = {
            "feedback_rating": rating,
            "label_source": "explicit_rating",
        }

    logger.info("Loaded %d explicit ratings from user_place_interactions", len(result))
    return result


def fetch_plan_onboarding_wants() -> dict:
    """Return ``{plan_id: 'tag1|tag2|...'}`` expanded from travel_plans boolean columns."""
    conn = get_postgres_conn()
    cur = conn.cursor()
    wants_cols = list(_CARD_KEY_MAP.keys())
    cur.execute(
        f"SELECT plan_id, {', '.join(wants_cols)} FROM travel_plans"
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()

    result = {}
    for row in rows:
        plan_id = str(row[0])
        tags = []
        for i, col in enumerate(wants_cols):
            if row[i + 1]:
                card_key = _CARD_KEY_MAP[col]
                tags.extend(SWIPE_CARD_TAGS[card_key])
        # Deduplicate preserving order
        seen = set()
        deduped = [t for t in tags if not (t in seen or seen.add(t))]
        result[plan_id] = "|".join(deduped)

    logger.info("Loaded onboarding wants for %d travel plans", len(result))
    return result


def load_poi_quality_lookup() -> dict:
    """Load POI quality features from ``deepfm_training_dataset.csv``.

    These columns (distance_to_center, density, osm_completeness, etc.)
    are not stored in PostgreSQL; they only exist in the pre-built CSV.
    """
    csv_path = PROCESSED_DIR / "deepfm_training_dataset.csv"
    if not csv_path.exists():
        logger.warning("POI quality CSV not found at %s — quality features will default to 0", csv_path)
        return {}

    usecols = [
        "osm_id", "distance_to_center_km", "poi_density",
        "osm_completeness", "is_destination_attraction",
        "destination_quality", "has_wikipedia", "wikipedia_pageviews_log",
    ]
    # Only load columns that actually exist
    header = pd.read_csv(csv_path, nrows=0).columns.tolist()
    usecols = [c for c in usecols if c in header]
    if "osm_id" not in usecols:
        logger.warning("deepfm_training_dataset.csv missing osm_id column")
        return {}

    df = pd.read_csv(csv_path, usecols=usecols)
    df["osm_id"] = df["osm_id"].astype(str)
    result = df.set_index("osm_id").to_dict("index")
    logger.info("Loaded quality features for %d POIs from CSV", len(result))
    return result


# ===================================================================
#  MongoDB fetch helpers
# ===================================================================

def fetch_feature_store_snapshot(db) -> dict:
    """Return feature_store snapshots keyed by ``(user_id, plan_id|None)``."""
    fs = db["feature_store"]
    result = {}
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


def fetch_all_user_events_by_place(db) -> dict:
    """Fetch all signal-bearing ``user_events`` grouped by (user_id, place_id, plan_id).

    Returns ``{(user_id, place_id, plan_id): {events: [...], plan_id, poi_meta}}``.
    """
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

    groups = {}
    count = 0
    for ev in cursor:
        uid = ev.get("user_id", "")
        entity = ev.get("entity") or {}
        pid = entity.get("id", "")
        if not uid or not pid:
            continue

        ev_plan_id = _normalize_plan_id(ev.get("plan_id"))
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
        {"user_id": 1, "plan_id": 1, "event": 1, "ts": 1, "entity": 1, "metrics": 1, "context": 1},
    ):
        uid = ev.get("user_id", "")
        if not uid:
            continue

        ev_plan_id = _normalize_plan_id(ev.get("plan_id", ""))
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


def fetch_shown_not_interacted(db, interacted_pairs: set) -> list:
    """Mine ``recommendation_logs`` for implicit negatives.

    For each recommended item that the user never interacted with in that plan,
    emit a row with ``feedback_rating=2.0``.
    """
    col = db["recommendation_logs"]
    if col.estimated_document_count() == 0:
        logger.info("recommendation_logs is empty — skipping negatives")
        return []

    negatives = []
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
        rec_plan_id = _normalize_plan_id(rec.get("plan_id"))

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
                "feedback_rating": LABEL_SCORES["no_interaction"],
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


# ===================================================================
#  Label derivation
# ===================================================================

def _best_context(events: list) -> dict:
    """Extract the best available context dict from a list of events.

    Prefers the most recent event with a non-empty ``context.weather_condition``.
    Falls back to deriving season from timestamp and using safe defaults.
    """
    best = None
    best_ts = None
    for ev in reversed(events):  # reversed = most recent first
        ctx = ev.get("context") or {}
        if ctx.get("weather_condition"):
            if best_ts is None or (ev.get("ts") and ev["ts"] > best_ts):
                best = ctx
                best_ts = ev.get("ts")

    if best:
        return {
            "weather_condition": best.get("weather_condition", "Clear"),
            "temperature": best.get("temperature", 15.0),
            "season": best.get("season", ""),
            "time_of_day": best.get("time_of_day", "afternoon"),
            "hour": best.get("hour", 14),
            "event_count": best.get("event_count", 0),
            "event_rank": best.get("event_rank", 0.0),
        }

    # Fallback: derive season from most recent event timestamp
    ts = None
    for ev in reversed(events):
        if ev.get("ts"):
            ts = ev["ts"]
            break

    season = _determine_season(ts) if ts else "summer"
    hour = ts.hour if ts else 14

    return {
        "weather_condition": "Clear",
        "temperature": 15.0,
        "season": season,
        "time_of_day": _determine_time_of_day(hour),
        "hour": hour,
        "event_count": 0,
        "event_rank": 0.0,
    }


def _determine_season(dt) -> str:
    m = dt.month
    if m in (12, 1, 2):
        return "winter"
    if m in (3, 4, 5):
        return "spring"
    if m in (6, 7, 8):
        return "summer"
    return "autumn"


def _determine_time_of_day(hour: int) -> str:
    if hour < 12:
        return "morning"
    if hour < 17:
        return "afternoon"
    return "evening"


def derive_label_from_events(events: list, place_id: str | None = None) -> tuple:
    """Derive a training label from a group of events for one (user, place) pair.

    Returns ``(feedback_rating, label_source, interaction_details, context)``.
    """
    by_type = defaultdict(list)
    for ev in events:
        by_type[ev.get("event", "")].append(ev)

    def _latest_ts(ev_list: list):
        """Return latest timestamp among events or None."""
        ts_values = [e.get("ts") for e in ev_list if e.get("ts") is not None]
        if not ts_values:
            return None
        return max(ts_values)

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

    details = {
        "clicked": bool(by_type.get("card_click")),
        "dwell_ms": max_card_dwell,
        "modal_dwell_ms": max_modal_dwell,
        "added_to_tripbag": bool(by_type.get("tripbag_add")),
        "removed_from_tripbag": bool(by_type.get("tripbag_remove")),
        "navigated": bool(by_type.get("schedule_navigate_click")),
        "poi_completed": bool(by_type.get("poi_completed")),
        "visit_navigate_clickd": bool(by_type.get("visit_navigate_click")),
        "media_pin_dropped": bool(by_type.get("media_pin_drop")),
        "explicit_rating": None,
    }

    context = _best_context(events)

    # Priority 1: explicit feedback_submitted with rating
    for ev in by_type.get("feedback_submitted", []):
        rating = (ev.get("metrics") or {}).get("rating")
        if rating is not None:
            details["explicit_rating"] = float(rating)
            return float(rating), "explicit_rating", details, context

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
            return LABEL_SCORES["poi_completed_pin"], "poi_completed_pin", details, context
        if by_type.get("visit_navigate_click"):
            return LABEL_SCORES["poi_completed_navigate"], "poi_completed_navigate", details, context
        return LABEL_SCORES["poi_completed"], "poi_completed", details, context

    if has_skipped and (not has_completion or latest_skipped_ts > latest_poi_completed_ts):
        return LABEL_SCORES["visit_skipped"], "visit_skipped", details, context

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

    # Final-state removals should override older intent signals.
    if itinerary_removed_final:
        return LABEL_SCORES["itinerary_remove"], "itinerary_remove", details, context

    if tripbag_removed_final:
        return LABEL_SCORES["tripbag_remove"], "tripbag_remove", details, context

    # Positive intent and engagement, only when not cancelled later.
    if itinerary_active and by_type.get("schedule_navigate_click"):
        return LABEL_SCORES["itinerary_navigate"], "itinerary_navigate", details, context

    if itinerary_active:
        return LABEL_SCORES["itinerary_add"], "itinerary_add", details, context

    if tripbag_active:
        return LABEL_SCORES["tripbag_add"], "tripbag_add", details, context

    if by_type.get("card_click") and max_modal_dwell > HIGH_DWELL_THRESHOLD_MS:
        return LABEL_SCORES["click_high_dwell"], "click_high_dwell", details, context

    if by_type.get("card_click"):
        return LABEL_SCORES["click_only"], "click_only", details, context

    if by_type.get("card_impression") and max_card_dwell < LOW_DWELL_THRESHOLD_MS:
        return LABEL_SCORES["impression_low_dwell"], "impression_low_dwell", details, context
    # Default: some impression/dwell but no strong interaction
    return LABEL_SCORES["no_interaction"], "no_interaction", details, context


# ===================================================================
#  Tag match feature computation
# ===================================================================

def compute_tag_match_features(row: dict) -> dict:
    """Compute tag matching features replicating ``merge_user_place_context.py`` logic."""
    wants_str = row.get("travel_plan_onboarding_wants", "")
    if not wants_str or wants_str == "nan":
        wants_str = row.get("learned_general_wants", "")

    if not wants_str or wants_str == "nan":
        return {
            "tag_overlap_count": 0,
            "tag_match_ratio": 0.0,
            "weighted_match_score": 0.0,
            "preference_alignment": 0.0,
            "category_group_match": 0,
            "is_preferred_category_group": 0,
        }

    wants_tags = [t.strip() for t in wants_str.split("|") if t.strip()]
    poi_tags = set(
        t.strip()
        for t in row.get("poi_tags", "").split("|")
        if t.strip()
    )
    poi_cuisines = set(
        t.strip()
        for t in row.get("poi_cuisines", "").split("|")
        if t.strip()
    )
    all_poi = poi_tags | poi_cuisines

    weighted_match = 0.0
    total_weight = 0.0
    match_count = 0

    for tag in wants_tags:
        w = 1.0
        total_weight += w
        matched = tag in all_poi
        if not matched and tag in SEMANTIC_MAP:
            matched = any(s in all_poi for s in SEMANTIC_MAP[tag])
        if matched:
            weighted_match += w
            match_count += 1

    ratio = weighted_match / total_weight if total_weight > 0 else 0.0
    return {
        "tag_overlap_count": match_count,
        "tag_match_ratio": ratio,
        "weighted_match_score": weighted_match * ratio,
        "preference_alignment": ratio,
        "category_group_match": match_count,
        "is_preferred_category_group": int(ratio > 0.3),
    }


# ===================================================================
#  Row assembly
# ===================================================================

_POI_QUALITY_DEFAULTS = {
    "distance_to_center_km": 0.0,
    "poi_density": 0.0,
    "osm_completeness": 0.0,
    "is_destination_attraction": 0,
    "destination_quality": 0.0,
    "has_wikipedia": 0,
    "wikipedia_pageviews_log": 0.0,
}


def _build_row(
    user_id: str,
    place_id: str,
    plan_id,
    user_prof: dict,
    poi_data: dict,
    poi_quality: dict,
    plan_onboarding: dict,
    feature_store: dict,
    label_info: dict,
    context: dict,
    interaction_details: dict,
    event_ts=None,
    rec_id: str = "",
) -> dict | None:
    """Assemble a single CSV-ready row dict."""

    # --- User features ---
    age = user_prof.get("age", 30)
    price_sensitivity = user_prof.get("price_sensitivity", 3)

    # --- POI features ---
    poi_name = poi_data.get("poi_name", "Unknown")
    poi_category = poi_data.get("poi_category", "unknown")
    poi_city = poi_data.get("poi_city", "unknown")
    poi_popularity = poi_data.get("poi_popularity_score", 0.5)
    poi_tags = poi_data.get("poi_tags", "")
    poi_tag_weights = poi_data.get("poi_tag_weights", "")
    poi_cuisines = poi_data.get("poi_cuisines", "")
    poi_cuisine_weights = poi_data.get("poi_cuisine_weights", "")

    # --- POI quality features (from CSV lookup) ---
    quality = poi_quality.get(place_id, _POI_QUALITY_DEFAULTS)

    # --- Learned preferences from feature_store ---
    plan_id_str = _normalize_plan_id(plan_id)
    general_fs = feature_store.get((user_id, None), {})
    plan_fs = feature_store.get((user_id, plan_id_str), {}) if plan_id_str else {}

    # --- Onboarding wants ---
    # Prefer canonical travel_plans expansion, then fall back to plan_features snapshot.
    onboarding_wants = ""
    if plan_id_str and plan_id_str in plan_onboarding and plan_onboarding[plan_id_str]:
        onboarding_wants = plan_onboarding[plan_id_str]
    elif plan_fs.get("travel_plan_onboarding_wants"):
        onboarding_wants = plan_fs.get("travel_plan_onboarding_wants", "")

    learned_general_wants = general_fs.get("learned_general_wants", "")
    learned_general_weights = general_fs.get("learned_general_weights", "")
    learned_plan_wants = plan_fs.get("learned_plan_wants", "")
    learned_plan_weights = plan_fs.get("learned_plan_weights", "")

    # --- Context ---
    season = context.get("season", "summer")
    hour = context.get("hour", 14)
    time_of_day = context.get("time_of_day", "afternoon")
    weather = context.get("weather_condition", "Clear")
    temperature = context.get("temperature", 15.0)
    event_count = context.get("event_count", 0)
    event_rank = context.get("event_rank", 0.0)

    # Derive is_weekend from event timestamp
    is_weekend = 0
    if event_ts and hasattr(event_ts, "weekday"):
        is_weekend = 1 if event_ts.weekday() >= 5 else 0

    timestamp_str = event_ts.isoformat() if event_ts else datetime.utcnow().isoformat()

    # --- Build partial row for tag match computation ---
    partial = {
        "travel_plan_onboarding_wants": onboarding_wants,
        "learned_general_wants": learned_general_wants,
        "poi_tags": poi_tags,
        "poi_cuisines": poi_cuisines,
    }
    tag_match = compute_tag_match_features(partial)

    row = {
        "user_id": user_id,
        "plan_id": plan_id_str,
        "poi_id": place_id,
        "osm_id": place_id,
        "age": age,
        "price_sensitivity": price_sensitivity,
        "poi_name": poi_name,
        "poi_category": poi_category,
        "poi_city": poi_city,
        "poi_popularity_score": poi_popularity,
        "poi_distance_to_center": quality.get("distance_to_center_km", 0.0),
        "poi_density": quality.get("poi_density", 0.0),
        "poi_osm_completeness": quality.get("osm_completeness", 0.0),
        "poi_is_destination": quality.get("is_destination_attraction", 0),
        "poi_destination_quality": quality.get("destination_quality", 0.0),
        "poi_has_wikipedia": quality.get("has_wikipedia", 0),
        "poi_wikipedia_pageviews_log": quality.get("wikipedia_pageviews_log", 0.0),
        "season": season,
        "is_weekend": is_weekend,
        "time_of_day": time_of_day,
        "hour": hour,
        "temperature": temperature,
        "weather_condition": weather,
        "timestamp": timestamp_str,
        **tag_match,
        "feedback_rating": label_info["feedback_rating"],
        "travel_plan_onboarding_wants": onboarding_wants,
        "learned_general_wants": learned_general_wants,
        "learned_general_weights": learned_general_weights,
        "learned_plan_wants": learned_plan_wants,
        "learned_plan_weights": learned_plan_weights,
        "poi_tags": poi_tags,
        "poi_tag_weights": poi_tag_weights,
        "poi_cuisines": poi_cuisines,
        "poi_cuisine_weights": poi_cuisine_weights,
    }
    return row


# ===================================================================
#  Merge with synthetic data
# ===================================================================

# ===================================================================
#  Main orchestrator
# ===================================================================

def main(args=None):
    parser = argparse.ArgumentParser(
        description="Build DeepFM training data from production databases."
    )
    parser.add_argument(
        "--output", type=str, default=str(DEFAULT_OUTPUT),
        help="Output CSV path (default: data/processed/retrain_data.csv)",
    )
    parser.add_argument(
        "--synthetic_ratio", type=float, default=0.0,
        help="Ratio of synthetic rows to mix in (0=none, 1.0=equal amount)",
    )
    parser.add_argument(
        "--limit_users", type=int, default=None,
        help="Process only first N users (for testing)",
    )
    args = parser.parse_args(args)

    logger.info("=" * 70)
    logger.info("BUILD TRAINING DATA FROM PRODUCTION DATABASES")
    logger.info("=" * 70)

    db = get_mongo_db()

    # ------------------------------------------------------------------
    # Step 1: Load PostgreSQL lookup tables
    # ------------------------------------------------------------------
    logger.info("\n--- Step 1: Loading PostgreSQL lookup tables ---")
    postgres_users = fetch_postgres_users()
    postgres_places = fetch_postgres_places()
    explicit_ratings = fetch_explicit_ratings()
    plan_onboarding = fetch_plan_onboarding_wants()
    poi_quality = load_poi_quality_lookup()

    # ------------------------------------------------------------------
    # Step 2: Load MongoDB lookup tables
    # ------------------------------------------------------------------
    logger.info("\n--- Step 2: Loading MongoDB lookup tables ---")
    feature_store = fetch_feature_store_snapshot(db)

    # ------------------------------------------------------------------
    # Step 3: Fetch and group all user_events by (user_id, place_id, plan_id)
    # ------------------------------------------------------------------
    logger.info("\n--- Step 3: Fetching user_events ---")
    event_groups = fetch_all_user_events_by_place(db)

    if not event_groups and not explicit_ratings:
        logger.warning(
            "No user events or explicit ratings found. "
            "Cannot build training data from production databases yet."
        )
        return

    # Optionally limit users for testing
    user_whitelist = None
    if args.limit_users:
        all_user_ids = list(postgres_users.keys())
        user_whitelist = set(all_user_ids[: args.limit_users])
        logger.info("Limiting to %d users for testing", len(user_whitelist))

    # ------------------------------------------------------------------
    # Step 4: Derive labels and build rows
    # ------------------------------------------------------------------
    logger.info("\n--- Step 4: Deriving labels and assembling rows ---")
    rows = []
    interacted_pairs = set()
    label_counts = defaultdict(int)

    plan_contexts = defaultdict(set)
    for uid, pid, plan_id in event_groups.keys():
        plan_contexts[(uid, pid)].add(plan_id)

    for (uid, pid, plan_id), group in event_groups.items():
        if user_whitelist and uid not in user_whitelist:
            continue

        user_prof = postgres_users.get(uid)
        if user_prof is None:
            continue  # unknown user

        # Resolve POI data: PostgreSQL first, fall back to event entity
        poi_data = postgres_places.get(pid)
        if poi_data is None:
            meta = group.get("poi_meta", {})
            poi_data = {
                "poi_name": meta.get("name", "Unknown"),
                "poi_category": meta.get("category", "unknown"),
                "poi_city": meta.get("poi_city", "unknown"),
                "poi_popularity_score": meta.get("poi_popularity", 0.5),
                "poi_tags": meta.get("poi_tags", ""),
                "poi_tag_weights": "",
                "poi_cuisines": meta.get("poi_cuisines", ""),
                "poi_cuisine_weights": "",
            }

        plan_id = _normalize_plan_id(group.get("plan_id"))

        # Explicit ratings without plan_id should not overwrite conflicting
        # multi-plan behaviours for the same user+POI.
        if (uid, pid) in explicit_ratings and len(plan_contexts[(uid, pid)]) == 1:
            label_info = explicit_ratings[(uid, pid)]
            context = _best_context(group["events"])
            interaction_details = {}
        else:
            rating, source, interaction_details, context = derive_label_from_events(
                group["events"],
                place_id=pid,
            )
            label_info = {"feedback_rating": rating, "label_source": source}

        interacted_pairs.add((uid, pid, plan_id))
        label_counts[label_info["label_source"]] += 1

        # Get event timestamp from most recent event
        event_ts = None
        for ev in reversed(group["events"]):
            if ev.get("ts"):
                event_ts = ev["ts"]
                break

        row = _build_row(
            user_id=uid,
            place_id=pid,
            plan_id=plan_id,
            user_prof=user_prof,
            poi_data=poi_data,
            poi_quality=poi_quality,
            plan_onboarding=plan_onboarding,
            feature_store=feature_store,
            label_info=label_info,
            context=context,
            interaction_details=interaction_details,
            event_ts=event_ts,
        )
        if row:
            rows.append(row)

    # Also process explicit ratings not covered by events
    for (uid, pid), rating_info in explicit_ratings.items():
        if (uid, pid, "") in interacted_pairs:
            continue  # already handled by null-plan events
        if user_whitelist and uid not in user_whitelist:
            continue

        user_prof = postgres_users.get(uid)
        if user_prof is None:
            continue

        poi_data = postgres_places.get(pid)
        if poi_data is None:
            continue  # can't build row without POI data for ratings-only

        interacted_pairs.add((uid, pid, ""))
        label_counts[rating_info["label_source"]] += 1

        row = _build_row(
            user_id=uid,
            place_id=pid,
            plan_id="",
            user_prof=user_prof,
            poi_data=poi_data,
            poi_quality=poi_quality,
            plan_onboarding=plan_onboarding,
            feature_store=feature_store,
            label_info=rating_info,
            context={},  # no event context for ratings-only
            interaction_details={},
        )
        if row:
            rows.append(row)

    # ------------------------------------------------------------------
    # Step 5: Mine implicit negatives from recommendation_logs
    # ------------------------------------------------------------------
    logger.info("\n--- Step 5: Mining implicit negatives ---")
    negatives = fetch_shown_not_interacted(db, interacted_pairs)

    for neg in negatives:
        uid = neg["user_id"]
        pid = neg["place_id"]
        plan_id = _normalize_plan_id(neg.get("plan_id"))

        if user_whitelist and uid not in user_whitelist:
            continue

        user_prof = postgres_users.get(uid)
        if user_prof is None:
            continue

        # POI data: PostgreSQL first, fall back to rec_log snapshot
        poi_data = postgres_places.get(pid)
        if poi_data is None:
            meta = neg.get("poi_meta", {})
            poi_data = {
                "poi_name": meta.get("poi_name", "Unknown"),
                "poi_category": meta.get("poi_category", "unknown"),
                "poi_city": meta.get("poi_city", "unknown"),
                "poi_popularity_score": meta.get("poi_popularity", 0.5),
                "poi_tags": meta.get("poi_tags", ""),
                "poi_tag_weights": "",
                "poi_cuisines": meta.get("poi_cuisines", ""),
                "poi_cuisine_weights": "",
            }

        label_info = {
            "feedback_rating": neg["feedback_rating"],
            "label_source": neg["label_source"],
        }
        label_counts["no_interaction"] += 1

        row = _build_row(
            user_id=uid,
            place_id=pid,
            plan_id=plan_id,
            user_prof=user_prof,
            poi_data=poi_data,
            poi_quality=poi_quality,
            plan_onboarding=plan_onboarding,
            feature_store=feature_store,
            label_info=label_info,
            context=neg.get("context", {}),
            interaction_details={},
            event_ts=neg.get("event_ts"),
            rec_id=neg.get("rec_id", ""),
        )
        if row:
            rows.append(row)

    # ------------------------------------------------------------------
    # Summary
    # ------------------------------------------------------------------
    logger.info("\n--- Label distribution ---")
    for source, count in sorted(label_counts.items(), key=lambda x: -x[1]):
        logger.info("  %-25s %d rows", source, count)
    logger.info("  %-25s %d rows", "TOTAL", len(rows))

    if not rows:
        logger.warning("No training rows produced. Exiting.")
        return

    # ------------------------------------------------------------------
    # Step 6: Build DataFrame and save CSV
    # ------------------------------------------------------------------
    logger.info("\n--- Step 6: Building CSV ---")

    real_df = pd.DataFrame(rows)

    # Ensure all required columns exist
    for col in CSV_COLUMNS:
        if col not in real_df.columns:
            real_df[col] = ""

    # Fill NaN for string columns
    str_cols = [
        "plan_id",
        "poi_name", "poi_category", "poi_city",
        "season", "time_of_day", "weather_condition", "timestamp",
        "travel_plan_onboarding_wants",
        "learned_general_wants", "learned_general_weights",
        "learned_plan_wants", "learned_plan_weights",
        "poi_tags", "poi_tag_weights", "poi_cuisines", "poi_cuisine_weights",
    ]
    for col in str_cols:
        if col in real_df.columns:
            real_df[col] = real_df[col].fillna("")

    # Reorder to match expected column order
    real_df = real_df[CSV_COLUMNS]

    # ------------------------------------------------------------------
    # Step 7: Optionally merge with synthetic data
    # ------------------------------------------------------------------
    real_df["is_synthetic"] = 0

    if args.synthetic_ratio > 0:
        logger.info("--- Step 7: Merging with synthetic data ---")

        if not SYNTHETIC_PATH.exists():
            logger.warning(
                "No existing synthetic data at %s — skipping merge", SYNTHETIC_PATH
            )
        else:
            # Deduplicate real data first so the ratio is based on unique rows
            real_before = len(real_df)
            real_df = real_df.drop_duplicates(subset=["user_id", "osm_id", "plan_id"], keep="first")
            real_after = len(real_df)
            if real_before != real_after:
                logger.info(
                    "Deduplicated real data: %d → %d rows (%d duplicates removed)",
                    real_before, real_after, real_before - real_after,
                )

            synth_df = pd.read_csv(SYNTHETIC_PATH)
            if "plan_id" not in synth_df.columns:
                synth_df["plan_id"] = ""
            n_synth = min(len(synth_df), int(len(real_df) * args.synthetic_ratio))

            if n_synth > 0:
                sampled = synth_df.sample(n=n_synth, random_state=42)
                sampled["is_synthetic"] = 1

                real_df = pd.concat([real_df, sampled], ignore_index=True)

                # Deduplicate after merge: keep first occurrence (real data placed first)
                combined_before = len(real_df)
                real_df = real_df.drop_duplicates(subset=["user_id", "osm_id", "plan_id"], keep="first")
                logger.info(
                    "Merged %d real + %d synthetic → %d total (after dedup, %d duplicates removed)",
                    real_after, n_synth, len(real_df), combined_before - len(real_df),
                )

    real_df = real_df.drop_duplicates(subset=["user_id", "osm_id", "plan_id"], keep="first")

    # ------------------------------------------------------------------
    # Step 8: Save
    # ------------------------------------------------------------------
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    real_df.to_csv(output_path, index=False)

    logger.info("\n" + "=" * 70)
    logger.info("TRAINING DATA BUILD COMPLETE")
    logger.info("=" * 70)
    logger.info("Output: %s", output_path)
    logger.info("Total rows: %d", len(real_df))
    logger.info("Columns: %d", len(real_df.columns))
    logger.info(
        "Rating distribution: mean=%.2f, std=%.2f",
        real_df["feedback_rating"].mean(),
        real_df["feedback_rating"].std(),
    )
    logger.info("=" * 70)


if __name__ == "__main__":
    main()
