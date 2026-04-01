"""data.synthetic.behavior.rating_simulator — Simulate realistic user ratings.

Extracted from ``generate_realistic_behavior.py``.  Computes realistic
feedback ratings by combining tag matching, POI quality, context, and
calibration weights.
"""

from __future__ import annotations

import math
import random
from datetime import datetime
from typing import Any, Dict, Optional, Set

import numpy as np

from app.taxonomy import (
    SEMANTIC_MAP,
    OUTDOOR_POI_TAGS,
    INDOOR_POI_TAGS,
    EVENING_POI_TAGS,
    MORNING_POI_TAGS,
)
from data.synthetic.behavior.poi_loader import compute_tag_match_score, compute_poi_quality_score


def compute_context_score(
    poi_tags: Set[str],
    poi_cuisines: Set[str],
    season: str,
    time_of_day: str,
    weather: str,
) -> float:
    """Compute context-aware score based on season, time, and weather.

    Parameters
    ----------
    poi_tags : set[str]
        POI's semantic tags.
    poi_cuisines : set[str]
        POI's cuisine types.
    season : str
        Current season (winter, spring, summer, autumn).
    time_of_day : str
        Current time period (morning, afternoon, evening).
    weather : str
        Weather condition (Clear, Clouds, Rain, etc.).

    Returns
    -------
    float
        Context score multiplier (0.5-1.5).
    """
    all_poi = poi_tags | poi_cuisines
    score = 1.0

    # Seasonal preferences
    seasonal_boost = {
        "winter": {"museum", "theater", "restaurant", "cafe"},
        "spring": {"park", "garden", "cafe", "outdoor"},
        "summer": {"park", "beach", "outdoor", "garden", "cafe"},
        "autumn": {"museum", "cafe", "restaurant", "gallery"},
    }
    season_tags = seasonal_boost.get(season, set())
    if all_poi & season_tags:
        score *= 1.15

    # Time-of-day preferences
    if time_of_day == "morning" and all_poi & MORNING_POI_TAGS:
        score *= 1.1
    elif time_of_day == "evening" and all_poi & EVENING_POI_TAGS:
        score *= 1.15

    # Weather preferences
    if weather in ("Rain", "Drizzle", "Thunderstorm"):
        if all_poi & INDOOR_POI_TAGS:
            score *= 1.1
        elif all_poi & OUTDOOR_POI_TAGS:
            score *= 0.8
    elif weather == "Clear":
        if all_poi & OUTDOOR_POI_TAGS:
            score *= 1.1

    return max(0.5, min(1.5, score))


def simulate_rating(
    user_wants: Set[str],
    negative_tags: Set[str],
    poi_tags: Set[str],
    poi_cuisines: Set[str],
    poi_quality: Dict[str, Any],
    season: str,
    time_of_day: str,
    weather: str,
    distance_km: float,
    max_distance_km: float = 10.0,
    noise_std: float = 0.3,
) -> float:
    """Simulate a realistic user rating for a POI.

    Combines tag matching, POI quality, context, and distance into a
    realistic 1-5 star rating with appropriate noise.

    Parameters
    ----------
    user_wants : set[str]
        Tags the user wants.
    negative_tags : set[str]
        Tags the user explicitly rejected.
    poi_tags : set[str]
        POI's semantic tags.
    poi_cuisines : set[str]
        POI's cuisine types.
    poi_quality : dict
        POI quality features from ``poi_loader.extract_poi_features()``.
    season : str
        Current season.
    time_of_day : str
        Current time period.
    weather : str
        Weather condition.
    distance_km : float
        Distance from user's location in km.
    max_distance_km : float
        Maximum acceptable distance (default: 10.0 km).
    noise_std : float
        Standard deviation of rating noise (default: 0.3).

    Returns
    -------
    float
        Simulated rating in [1.0, 5.0].
    """
    # 1. Tag matching score (-1.0 to 1.0)
    tag_match = compute_tag_match_score(user_wants, poi_tags, poi_cuisines, negative_tags)

    # 2. POI quality score (0.0 to 1.0)
    quality = compute_poi_quality_score(poi_quality)

    # 3. Context score (0.5 to 1.5)
    context = compute_context_score(poi_tags, poi_cuisines, season, time_of_day, weather)

    # 4. Distance penalty (0.0 to 1.0)
    distance_factor = max(0.0, 1.0 - (distance_km / max_distance_km))

    # Combine scores with weights
    # Tag matching is most important, then quality, then context, then distance
    raw_score = (
        0.40 * ((tag_match + 1.0) / 2.0)  # Normalize to [0, 1]
        + 0.25 * quality
        + 0.20 * ((context - 0.5) / 1.0)  # Normalize to [0, 1]
        + 0.15 * distance_factor
    )

    # Map to 1-5 scale
    rating = 1.0 + 4.0 * raw_score

    # Add noise
    rating += random.gauss(0, noise_std)

    # Clip to valid range
    return max(1.0, min(5.0, round(rating, 1)))
