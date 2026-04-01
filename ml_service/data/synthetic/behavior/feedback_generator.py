"""data.synthetic.behavior.feedback_generator — Generate feedback rows and save CSV.

Extracted from ``generate_realistic_behavior.py``.  Generates user-POI
interaction feedback rows and saves to CSV.
"""

from __future__ import annotations

import logging
import random
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Set

import numpy as np
import pandas as pd

from app.taxonomy import UK_CITY_COORDS
from data.synthetic.shared.config import OUTPUT_FEEDBACK, PROCESSED_DIR
from data.synthetic.behavior.rating_simulator import simulate_rating

logger = logging.getLogger(__name__)


def generate_feedback(
    users_df: pd.DataFrame,
    plans_df: pd.DataFrame,
    poi_features: Dict[str, Dict[str, Any]],
    n_interactions_per_plan: tuple[int, int] = (5, 20),
    seed: int = 42,
) -> pd.DataFrame:
    """Generate synthetic user-POI interaction feedback.

    Parameters
    ----------
    users_df : pd.DataFrame
        Users DataFrame from ``user_generator.generate_users()``.
    plans_df : pd.DataFrame
        Travel plans DataFrame from ``plan_generator.generate_travel_plans()``.
    poi_features : dict
        POI features from ``poi_loader.extract_poi_features()``.
    n_interactions_per_plan : tuple[int, int]
        (min, max) interactions per plan.
    seed : int
        Random seed for reproducibility.

    Returns
    -------
    pd.DataFrame
        Feedback rows with columns: user_id, plan_id, osm_id,
        feedback_rating, season, time_of_day, weather, distance_km,
        timestamp, user_wants, negative_wants.
    """
    random.seed(seed)
    np.random.seed(seed)

    rows: List[Dict[str, Any]] = []
    seasons = ["winter", "spring", "summer", "autumn"]
    times_of_day = ["morning", "afternoon", "evening"]
    weather_conditions = ["Clear", "Clouds", "Rain", "Drizzle"]

    user_lookup = users_df.set_index("user_id").to_dict("index")
    poi_ids = list(poi_features.keys())

    for _, plan in plans_df.iterrows():
        user_id = plan["user_id"]
        plan_id = plan["plan_id"]
        is_null_plan = plan.get("is_null_plan", False)

        user = user_lookup.get(user_id, {})
        n_interactions = random.randint(*n_interactions_per_plan)

        # Parse user wants from plan
        user_wants: Set[str] = set()
        negative_wants: Set[str] = set()

        if not is_null_plan:
            wants_str = plan.get("travel_plan_onboarding_wants", "")
            if wants_str and isinstance(wants_str, str):
                user_wants = set(t.strip() for t in wants_str.split("|") if t.strip())
            neg_str = plan.get("negative_wants", "")
            if neg_str and isinstance(neg_str, str):
                negative_wants = set(t.strip() for t in neg_str.split("|") if t.strip())
        else:
            # Null plan: use latent tastes based on user persona
            persona = user.get("global_persona", "")
            if persona in GLOBAL_PERSONA_LATENT_TASTES:
                tastes = GLOBAL_PERSONA_LATENT_TASTES[persona]
                user_wants = set(
                    tag for tag, weight in tastes.items()
                    if random.random() < weight
                )

        # Select POIs for this plan's destination city
        dest_city = plan.get("destination_city", "London")
        city_poi_ids = [
            pid for pid, feat in poi_features.items()
            if feat.get("city", "").lower() == dest_city.lower()
        ]
        if not city_poi_ids:
            city_poi_ids = poi_ids  # Fallback to all POIs

        for _ in range(min(n_interactions, len(city_poi_ids))):
            poi_id = random.choice(city_poi_ids)
            poi_feat = poi_features[poi_id]

            # Generate context
            season = random.choice(seasons)
            time_of_day = random.choice(times_of_day)
            weather = random.choice(weather_conditions)

            # Generate distance
            user_city = user.get("home_city", dest_city)
            user_coords = UK_CITY_COORDS.get(user_city, (51.5074, -0.1278))
            poi_lat = poi_feat.get("latitude", user_coords[0])
            poi_lon = poi_feat.get("longitude", user_coords[1])

            # Compute distance
            from geopy.distance import geodesic
            try:
                distance_km = geodesic(user_coords, (poi_lat, poi_lon)).km
            except Exception:
                distance_km = random.uniform(0.5, 15.0)

            # Simulate rating
            rating = simulate_rating(
                user_wants=user_wants,
                negative_tags=negative_wants,
                poi_tags=poi_feat.get("poi_tags", set()),
                poi_cuisines=poi_feat.get("poi_cuisines", set()),
                poi_quality=poi_feat,
                season=season,
                time_of_day=time_of_day,
                weather=weather,
                distance_km=distance_km,
            )

            # Generate timestamp
            base_date = datetime(2024, 1, 1) + timedelta(days=random.randint(0, 365))
            timestamp = base_date + timedelta(
                hours=random.randint(8, 22),
                minutes=random.randint(0, 59),
            )

            rows.append({
                "user_id": user_id,
                "plan_id": plan_id,
                "osm_id": poi_id,
                "feedback_rating": rating,
                "season": season,
                "time_of_day": time_of_day,
                "weather": weather,
                "distance_km": round(distance_km, 2),
                "timestamp": timestamp.isoformat(),
                "user_wants": "|".join(sorted(user_wants)),
                "negative_wants": "|".join(sorted(negative_wants)),
            })

    df = pd.DataFrame(rows)
    logger.info("Generated %d feedback interactions", len(df))
    return df


def save_feedback(df: pd.DataFrame, path: str | None = None) -> str:
    """Save feedback DataFrame to CSV.

    Parameters
    ----------
    df : pd.DataFrame
        Feedback DataFrame from ``generate_feedback()``.
    path : str, optional
        Output path.  Defaults to ``OUTPUT_FEEDBACK``.

    Returns
    -------
    str
        Path where the CSV was saved.
    """
    path = path or str(OUTPUT_FEEDBACK)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
    logger.info("Saved feedback to %s (%d rows)", path, len(df))
    return path


# Latent tastes for null-plan users (from original generate_realistic_behavior.py)
GLOBAL_PERSONA_LATENT_TASTES: Dict[str, Dict[str, float]] = {
    "young_budget": {
        "bar": 0.85, "nightlife": 0.80, "cafe": 0.75, "park": 0.65,
        "social": 0.70, "entertainment": 0.60, "restaurant": 0.55,
        "museum": 0.35, "shopping": 0.50,
    },
    "family_comfort": {
        "park": 0.90, "museum": 0.80, "zoo": 0.85, "aquarium": 0.80,
        "restaurant": 0.70, "family": 0.90, "nature": 0.75,
        "attraction": 0.70, "cafe": 0.55,
    },
    "affluent_professional": {
        "restaurant": 0.90, "gallery": 0.80, "bar": 0.70, "cafe": 0.65,
        "hotel": 0.60, "wellness": 0.55, "cultural": 0.65,
        "shopping": 0.60, "dining": 0.80,
    },
    "retired_leisure": {
        "historic": 0.90, "museum": 0.85, "garden": 0.80, "cafe": 0.75,
        "church": 0.65, "nature": 0.70, "cultural": 0.75,
        "gallery": 0.60, "park": 0.65,
    },
    "local_regular": {
        "restaurant": 0.85, "cafe": 0.80, "shopping": 0.70, "park": 0.65,
        "bar": 0.60, "pub": 0.65, "bakery": 0.55,
        "food": 0.60, "social": 0.50,
    },
}
