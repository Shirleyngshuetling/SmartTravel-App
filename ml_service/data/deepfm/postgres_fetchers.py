"""data.deepfm.postgres_fetchers - PostgreSQL data fetching for DeepFM training.

All PostgreSQL queries needed to build DeepFM training data:
- User demographics (age, price_sensitivity)
- POI metadata (name, category, tags, cuisines)
- Explicit ratings from user_place_interactions
- Onboarding preferences from travel_plans
- POI quality features from pre-built CSV
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Dict, Tuple

import pandas as pd

from database.db_connect import get_postgres_conn
from app.taxonomy import VALID_WANTS_FEATURES, CUISINE_KEYWORDS, SWIPE_CARD_TAGS
from data.shared.paths import PROCESSED_DIR

logger = logging.getLogger(__name__)

# Swipe card column → SWIPE_CARD_TAGS key mapping
_CARD_KEY_MAP: Dict[str, str] = {
    "wants_chill_cafe": "chill_cafe",
    "wants_dining_nightlife": "dining_nightlife",
    "wants_art_history": "art_history",
    "wants_entertainment": "entertainment",
    "wants_nature": "nature",
    "wants_shopping": "shopping",
    "wants_accommodation": "accommodation",
    "wants_attractions": "attractions",
}


def fetch_postgres_users() -> Dict[str, Dict[str, Any]]:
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


def fetch_postgres_places() -> Dict[str, Dict[str, Any]]:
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

    result: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        place_id = str(r[0])
        tags_list = r[5] if r[5] and isinstance(r[5], list) else []
        cuisine_raw = r[6]

        # Convert to VarLen format
        valid_tags = [t for t in tags_list if t in VALID_WANTS_FEATURES]
        poi_tags = "|".join(valid_tags)
        poi_tag_weights = "|".join(["1.0"] * len(valid_tags))

        cuisines: list[str] = []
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


def fetch_explicit_ratings() -> Dict[Tuple[str, str], Dict[str, Any]]:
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

    result: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for uid, pid, pre, post in rows:
        # pre_visit_interest takes priority (reflects recommendation quality)
        rating = float(pre) if pre is not None else float(post)
        result[(str(uid), str(pid))] = {
            "feedback_rating": rating,
            "label_source": "explicit_rating",
        }

    logger.info("Loaded %d explicit ratings from user_place_interactions", len(result))
    return result


def fetch_plan_onboarding_wants() -> Dict[str, str]:
    """Return ``{plan_id: 'tag1|tag2|...'}`` expanded from normalized plan preferences."""
    conn = get_postgres_conn()
    cur = conn.cursor()
    cur.execute(
        "SELECT tp.plan_id, tpp.preference_key "
        "FROM travel_plans tp "
        "LEFT JOIN travel_plan_preferences tpp ON tpp.plan_id = tp.plan_id "
        "ORDER BY tp.plan_id"
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()

    plan_tags: Dict[str, list[str]] = {}
    for plan_id_raw, preference_key_raw in rows:
        plan_id = str(plan_id_raw)
        if plan_id not in plan_tags:
            plan_tags[plan_id] = []

        if not preference_key_raw:
            continue

        normalized = str(preference_key_raw).strip().lower()
        card_key = None

        if normalized in SWIPE_CARD_TAGS:
            card_key = normalized
        elif normalized in _CARD_KEY_MAP:
            card_key = _CARD_KEY_MAP[normalized]
        elif normalized.startswith("wants_"):
            without_prefix = normalized.replace("wants_", "", 1)
            if without_prefix in SWIPE_CARD_TAGS:
                card_key = without_prefix

        if card_key:
            plan_tags[plan_id].extend(SWIPE_CARD_TAGS[card_key])

    result: Dict[str, str] = {}
    for plan_id, tags in plan_tags.items():
        seen: set[str] = set()
        deduped = [t for t in tags if not (t in seen or seen.add(t))]
        result[plan_id] = "|".join(deduped)

    logger.info("Loaded onboarding wants for %d travel plans", len(result))
    return result


def load_poi_quality_lookup() -> Dict[str, Dict[str, Any]]:
    """Load POI quality features from ``deepfm_training_dataset.csv``.

    These columns (distance_to_center, density, osm_completeness, etc.)
    are not stored in PostgreSQL; they only exist in the pre-built CSV.
    """
    csv_path = PROCESSED_DIR / "deepfm_training_dataset.csv"
    if not csv_path.exists():
        logger.warning("POI quality CSV not found at %s - quality features will default to 0", csv_path)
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
