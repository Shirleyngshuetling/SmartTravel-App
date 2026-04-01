"""data.deepfm.row_assembly - assemble CSV-ready rows for DeepFM training.

Extracted from ``build_deepfm_data.py``.  Contains:
- ``_build_row()`` - assembles a single CSV-ready row dict
- ``CSV_COLUMNS`` - ordered column list for output CSV
- ``_POI_QUALITY_DEFAULTS`` - fallback values for missing quality features
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional

from data.shared.label_derivation import normalize_plan_id
from data.shared.tag_matching import compute_tag_match_features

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

_POI_QUALITY_DEFAULTS: Dict[str, Any] = {
    "distance_to_center_km": 0.0,
    "poi_density": 0.0,
    "osm_completeness": 0.0,
    "is_destination_attraction": 0,
    "destination_quality": 0.0,
    "has_wikipedia": 0,
    "wikipedia_pageviews_log": 0.0,
}


def build_row(
    user_id: str,
    place_id: str,
    plan_id: Optional[str],
    user_prof: Dict[str, Any],
    poi_data: Dict[str, Any],
    poi_quality: Dict[str, Any],
    plan_onboarding: Dict[str, str],
    feature_store: Dict,
    label_info: Dict[str, Any],
    context: Dict[str, Any],
    event_ts: Optional[datetime] = None,
    rec_id: str = "",
) -> Optional[Dict[str, Any]]:
    """Assemble a single CSV-ready row dict.

    Parameters
    ----------
    user_id : str
    place_id : str
    plan_id : str or None
    user_prof : dict
        User demographics (age, price_sensitivity).
    poi_data : dict
        POI metadata from PostgreSQL or event entity.
    poi_quality : dict
        POI quality features from CSV lookup.
    plan_onboarding : dict
        ``{plan_id: 'tag1|tag2|...'}`` from travel_plans.
    feature_store : dict
        Feature store snapshots keyed by ``(user_id, plan_id|None)``.
    label_info : dict
        ``{feedback_rating, label_source}``.
    context : dict
        Weather, season, time-of-day, etc.
    event_ts : datetime, optional
        Timestamp of the most recent event.
    rec_id : str, optional
        Recommendation log ID (for implicit negatives).

    Returns
    -------
    dict or None
        CSV-ready row dict, or None if assembly failed.
    """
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
    plan_id_str = normalize_plan_id(plan_id)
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
