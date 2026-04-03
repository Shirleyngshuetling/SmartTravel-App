"""data.synthetic.behavior.rating_simulator — Simulate realistic user ratings.

Extracted from ``generate_realistic_behavior.py``.  Computes realistic
feedback ratings by combining tag matching, POI quality, context, and
survey-calibrated weights.  All algorithms match the working script 1:1.
"""

from __future__ import annotations

import random
from datetime import datetime
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from app.taxonomy import (
    SEMANTIC_MAP,
    CUISINE_KEYWORDS,
    OUTDOOR_POI_TAGS,
    INDOOR_POI_TAGS,
    EVENING_POI_TAGS,
    MORNING_POI_TAGS,
    HIGH_EVENT_DENSITY_CITIES,
)
from data.synthetic.behavior.poi_loader import compute_tag_match_score, compute_poi_quality_score
from data.synthetic.shared.config import (
    SEASONAL_PREFERENCES,
    WEATHER_CONDITIONS,
    WEATHER_TEMPS,
    WEATHER_OUTDOOR_PENALTY,
    WEATHER_INDOOR_BOOST,
    CONTEXT_SCORE_NOISE_STD,
    CONTEXT_HOUR_JITTER_STD,
    CONTEXT_TEMP_NOISE_STD,
    RATING_NOISE_STD,
)


def compute_context_score(
    poi_tags: set,
    poi_cuisines: set,
    season: str,
    time_of_day: str,
    weather: str,
) -> float:
    """Compute a context multiplier for a POI given situational factors.

    Returns a multiplier around 1.0:  >1.0 means the context boosts the POI,
    <1.0 means it penalises it.

    Parameters
    ----------
    poi_tags : set
        Tags present on the POI.
    poi_cuisines : set
        Cuisine tags present on the POI.
    season : str
        One of ``"winter", "spring", "summer", "autumn"``.
    time_of_day : str
        One of ``"morning", "afternoon", "evening"``.
    weather : str
        Weather condition string (e.g. ``"Clear"``, ``"Rain"``, ``"Snow"``).

    Returns
    -------
    float
        Context score multiplier.
    """
    score = 1.0
    all_tags = poi_tags | poi_cuisines

    # Seasonal boost/penalty — apply the first matching tag's multiplier
    seasonal_prefs = SEASONAL_PREFERENCES.get(season, {})
    for tag in poi_tags:
        if tag in seasonal_prefs:
            score *= seasonal_prefs[tag]
            break

    # Weather effect
    is_outdoor = bool(all_tags & OUTDOOR_POI_TAGS)
    is_indoor = bool(all_tags & INDOOR_POI_TAGS)
    if weather in ["Rain", "Snow"]:
        if is_outdoor:
            score *= 0.5  # Strong penalty — overrides seasonal boosts
        elif is_indoor:
            score *= 1.1

    # Time-of-day minor effects
    if time_of_day == "morning" and bool(all_tags & MORNING_POI_TAGS):
        score *= 1.1
    elif time_of_day == "evening" and bool(all_tags & EVENING_POI_TAGS):
        score *= 1.1

    return score


def simulate_rating(
    user_wants: set,
    negative_tags: set,
    poi_tags: set,
    poi_cuisines: set,
    poi_quality: dict,
    season: str,
    time_of_day: str,
    weather: str,
    distance_km: float,
    noise_std: float = 0.5,
) -> float:
    """Simulate a user rating for a POI in [1.0, 5.0].

    Parameters
    ----------
    user_wants : set
        Tags the user is interested in.
    negative_tags : set
        Tags the user dislikes.
    poi_tags : set
        Tags present on the POI.
    poi_cuisines : set
        Cuisine tags present on the POI.
    poi_quality : dict
        POI quality dict (see :func:`compute_poi_quality_score`).
    season : str
        Season name.
    time_of_day : str
        Time of day.
    weather : str
        Weather condition.
    distance_km : float
        Distance from user to POI in kilometres.
    noise_std : float
        Standard deviation of Gaussian noise added to the raw rating.

    Returns
    -------
    float
        Rating clamped to [1.0, 5.0].
    """
    base = 3.0

    # Quality contribution: centred around 0.5, scaled to ±0.5
    quality_score = compute_poi_quality_score(poi_quality)
    quality_contribution = (quality_score - 0.5) * 1.0

    # Tag match contribution: ratio of matched wants, scaled to ±1.0
    tag_score = compute_tag_match_score(user_wants, poi_tags, poi_cuisines, negative_tags)
    max_possible = len(user_wants) if user_wants else 1
    tag_ratio = float(np.clip(tag_score / max(max_possible, 1), -1.0, 1.0))
    tag_contribution = tag_ratio * 1.0

    # Context contribution: small multiplier effect
    context_mult = compute_context_score(poi_tags, poi_cuisines, season, time_of_day, weather)
    context_contribution = (context_mult - 1.0) * 0.3

    # Distance penalty: up to -1.0 at 50 km
    max_distance = 50.0
    distance_penalty = -(distance_km / max_distance) * 1.0

    raw = base + quality_contribution + tag_contribution + context_contribution + distance_penalty
    if noise_std > 0:
        raw += random.gauss(0, noise_std)

    return float(np.clip(raw, 1.0, 5.0))


def _cat_matches(category_str: str, tag_set: set) -> bool:
    """Check if a POI category string matches any tag in a taxonomy set."""
    return any(tag in category_str for tag in tag_set)


def get_season(date: datetime) -> str:
    """Return season name for a datetime."""
    month = date.month
    if month in [12, 1, 2]:
        return "winter"
    if month in [3, 4, 5]:
        return "spring"
    if month in [6, 7, 8]:
        return "summer"
    return "autumn"


# =========================================================================
# Context Generation
# =========================================================================
def generate_context(
    trip_date: datetime,
    season: str,
    city: str,
    survey: Optional[Dict] = None,
) -> Dict[str, Any]:
    """Generate a lightweight runtime context for a trip date and city.

    Parameters
    ----------
    trip_date : datetime
        Date/time of the trip.
    season : str
        Season name.
    city : str
        City name.
    survey : dict, optional
        Survey calibration data.

    Returns
    -------
    dict
        Context dictionary with time_of_day, hour, temperature,
        weather_condition, event_count, event_rank.
    """
    # Sample hour based on survey active hours if available
    if survey and "active_hours" in survey:
        time_periods = list(survey["active_hours"].keys())
        probs = list(survey["active_hours"].values())

        prob_sum = sum(probs)
        if prob_sum > 0:
            probs = [p / prob_sum for p in probs]
        else:
            probs = [1.0 / len(probs)] * len(probs)

        time_period = np.random.choice(time_periods, p=probs)

        hour_map = {
            "6am–9am": random.randint(6, 9),
            "9am–12pm": random.randint(9, 12),
            "12pm–3pm": random.randint(12, 15),
            "3pm–6pm": random.randint(15, 18),
            "6pm–9pm": random.randint(18, 21),
            "9pm–12am": random.randint(21, 24),
            "After 12am": random.randint(0, 3),
        }
        hour = hour_map.get(time_period, random.randint(9, 18))
    else:
        hour = random.randint(6, 22)

    if hour < 12:
        time_of_day = "morning"
    elif hour < 17:
        time_of_day = "afternoon"
    else:
        time_of_day = "evening"

    temp_range = WEATHER_TEMPS[season]
    temperature = random.uniform(*temp_range)

    if season == "winter":
        weather_condition = random.choice(["Clear", "Clouds", "Snow", "Fog"])
    elif season == "summer":
        weather_condition = random.choice(["Clear", "Clouds", "Rain"])
    else:
        weather_condition = random.choice(WEATHER_CONDITIONS)

    if city in HIGH_EVENT_DENSITY_CITIES:
        event_count = random.randint(30, 80)
    else:
        event_count = random.randint(10, 40)

    event_rank = random.uniform(20, 50)

    return {
        "time_of_day": time_of_day,
        "hour": hour,
        "temperature": round(temperature, 1),
        "weather_condition": weather_condition,
        "event_count": event_count,
        "event_rank": round(event_rank, 2),
    }


def apply_context_noise(context: Dict[str, Any]) -> Dict[str, Any]:
    """Add light measurement noise to contextual features."""
    if CONTEXT_HOUR_JITTER_STD > 0 and "hour" in context:
        jitter = int(np.round(np.random.normal(0, CONTEXT_HOUR_JITTER_STD)))
        if jitter != 0:
            hour = int(np.clip(context["hour"] + jitter, 0, 23))
            context["hour"] = hour
            if hour < 12:
                context["time_of_day"] = "morning"
            elif hour < 17:
                context["time_of_day"] = "afternoon"
            else:
                context["time_of_day"] = "evening"

    if CONTEXT_TEMP_NOISE_STD > 0 and "temperature" in context:
        context["temperature"] = round(
            float(context["temperature"] + np.random.normal(0, CONTEXT_TEMP_NOISE_STD)), 1
        )

    return context


# =========================================================================
# Preference Matching: wants → tag_* / cuisine_*
# =========================================================================
def calculate_preference_boost(
    trip_prefs: Dict[str, float],
    place: pd.Series,
    tag_fields: List[str],
    cuisine_fields: List[str],
) -> float:
    """Calculate preference boost using continuous preference strengths.

    Uses the magnitude of each preference (0.0-1.0) to weight matches.

    Parameters
    ----------
    trip_prefs : dict
        Mapping of tag_name -> continuous strength (0.0-1.0).
    place : pd.Series
        POI row with tag_* and cuisine_* columns.
    tag_fields : list
        All tag_* column names.
    cuisine_fields : list
        All cuisine_* column names.

    Returns
    -------
    float
        Numeric boost; positive = favour, negative = penalize.
    """
    weighted_matches = 0.0
    total_weight = sum(trip_prefs.values())

    if total_weight < 0.01:
        return 0.0

    for tag_name, strength in trip_prefs.items():
        if strength < 0.05:
            continue

        has_match = False

        # 1. Direct tag match
        tag_col = f"tag_{tag_name}"
        if tag_col in tag_fields and place.get(tag_col, 0) == 1:
            has_match = True

        # 2. Cuisine match
        elif tag_name in CUISINE_KEYWORDS:
            cuisine_col = f"cuisine_{tag_name}"
            if cuisine_col in cuisine_fields and place.get(cuisine_col, 0) == 1:
                has_match = True

        # 3. Semantic mapping
        elif tag_name in SEMANTIC_MAP:
            for category in SEMANTIC_MAP[tag_name]:
                category_col = f"tag_{category}"
                if category_col in tag_fields and place.get(category_col, 0) == 1:
                    has_match = True
                    break

        # 4. Category groups
        elif tag_name in [
            "outdoor", "indoor", "cultural", "historic", "social",
            "entertainment", "recreation", "nature", "food", "dining",
            "nightlife", "shopping", "accommodation", "lodging",
            "attraction", "sports",
        ]:
            category_col = f"tag_{tag_name}"
            if category_col in tag_fields and place.get(category_col, 0) == 1:
                has_match = True

        if has_match:
            weighted_matches += strength

    match_ratio = weighted_matches / total_weight if total_weight > 0 else 0.0

    if match_ratio >= 0.7:
        boost = 1.5
    elif match_ratio >= 0.3:
        boost = 0.3 + (match_ratio * 1.2)
    elif match_ratio > 0:
        boost = match_ratio * 0.3
    else:
        boost = -0.3

    return float(boost)


def place_matches_negative_tags(
    place: pd.Series,
    negative_tags: List[str],
    tag_fields: List[str],
    cuisine_fields: List[str],
) -> bool:
    """Check if POI contains any tags/cuisines the user dislikes."""
    if not negative_tags:
        return False

    for neg in negative_tags:
        neg = neg.strip()
        if not neg:
            continue

        tag_col = f"tag_{neg}"
        if tag_col in tag_fields and place.get(tag_col, 0) == 1:
            return True

        cuisine_col = f"cuisine_{neg}"
        if cuisine_col in cuisine_fields and place.get(cuisine_col, 0) == 1:
            return True

    return False


# =========================================================================
# Realistic Rating Calculation (fuzzy logic with survey calibration)
# =========================================================================
def calculate_realistic_rating(
    user: pd.Series,
    place: pd.Series,
    season: str,
    is_weekend: bool,
    tag_fields: List[str],
    cuisine_fields: List[str],
    trip_prefs: Optional[Dict[str, float]] = None,
    context: Optional[Dict[str, Any]] = None,
    negative_tags: Optional[List[str]] = None,
    user_taste_bias: float = 0.0,
    survey: Optional[Dict] = None,
    survey_category_weights: Optional[Dict[str, float]] = None,
) -> float:
    """Calculate realistic user rating using fuzzy logic with survey-calibrated uncertainty.

    Uses POI quality signals from deepfm_training_dataset:
    - popularity_score (base quality)
    - destination_quality (for attractions)
    - osm_completeness (data quality)
    - has_wikipedia, wikipedia_pageviews_log (credibility)

    Parameters
    ----------
    user : pd.Series
        User/plan row (merged).
    place : pd.Series
        POI row.
    season : str
        Season name.
    is_weekend : bool
        Whether the trip is on a weekend.
    tag_fields : list
        All tag_* column names.
    cuisine_fields : list
        All cuisine_* column names.
    trip_prefs : dict, optional
        Tag -> strength preference mapping.
    context : dict, optional
        Context dictionary from generate_context.
    negative_tags : list, optional
        Tags the user dislikes.
    user_taste_bias : float
        Hidden per-user taste bias.
    survey : dict, optional
        Survey calibration data.
    survey_category_weights : dict, optional
        Pre-computed survey category weights.
    """
    # Import survey helpers lazily to avoid circular imports at module level
    from data.synthetic.calibration.load_survey import (
        get_tag_match_weight,
        get_negative_tag_penalty,
        get_weather_sensitivity,
        get_event_boost,
    )

    category_str = str(place.get("category", "")).lower()

    # ============================================
    # 1. Calculate POI Quality Score (0-1)
    # ============================================
    popularity = place.get("popularity_score", 0.5)
    poi_quality_score = 0.4 + (popularity * 0.6)

    # Apply popularity preference from survey
    if survey and "destination_preference" in survey:
        pop_pref = survey["destination_preference"].get("popularity_preference", 0.5)
        if pop_pref > 0.5:
            poi_quality_score += (popularity - 0.5) * (pop_pref - 0.5) * 0.2
        else:
            poi_quality_score += (0.5 - popularity) * (0.5 - pop_pref) * 0.2

    # Boost for destination attractions
    if place.get("is_destination_attraction", 0) == 1:
        dest_qual = place.get("destination_quality", 0)
        poi_quality_score += dest_qual * 0.15

    # Data completeness adjustment
    osm_complete = place.get("osm_completeness", 0.5)
    if osm_complete > 0.7:
        poi_quality_score += 0.1
    elif osm_complete < 0.3:
        poi_quality_score -= 0.1

    # Wikipedia credibility boost
    has_wiki = place.get("has_wikipedia", 0) == 1
    wiki_pageviews = place.get("wikipedia_pageviews_avg", 0)
    if has_wiki and wiki_pageviews > 200:
        poi_quality_score += 0.15
    elif has_wiki and wiki_pageviews > 50:
        poi_quality_score += 0.08

    poi_quality_score = float(np.clip(poi_quality_score, 0, 1))

    # ============================================
    # 2. Calculate Tag Match Ratio (0-1)
    # ============================================
    tag_match_ratio = 0.5
    has_trip_prefs = bool(trip_prefs and sum(trip_prefs.values()) > 0)
    pref_boost = 0.0

    if has_trip_prefs:
        pref_boost = calculate_preference_boost(
            trip_prefs, place, tag_fields, cuisine_fields
        )

        tag_weight = get_tag_match_weight(survey, default=0.5)

        trip_style_boost = 1.0
        if survey and "trip_style_weights" in survey:
            for category, weight in survey["trip_style_weights"].items():
                if category in category_str:
                    trip_style_boost = max(trip_style_boost, weight)

        poi_ranking_boost = 1.0
        if survey and "poi_category_rankings" in survey:
            for category, weight in survey["poi_category_rankings"].items():
                if category in category_str:
                    poi_ranking_boost = max(poi_ranking_boost, weight)
    else:
        tag_weight = trip_style_boost = poi_ranking_boost = 1.0

    negative_penalty_boost = 0.0
    if negative_tags and place_matches_negative_tags(
        place, negative_tags, tag_fields, cuisine_fields
    ):
        negative_penalty_boost = get_negative_tag_penalty(survey, default=-0.5)

    total_boost = pref_boost + negative_penalty_boost

    if has_trip_prefs:
        weighted_boost = total_boost * tag_weight * trip_style_boost * poi_ranking_boost
        tag_match_ratio = 0.5 + (weighted_boost + 0.3) / 3.6
    else:
        tag_match_ratio = 0.5 + (total_boost * 0.2)

    tag_match_ratio = float(np.clip(tag_match_ratio, 0, 1))

    # ============================================
    # 3. Calculate Context Score (-1 to 1)
    # ============================================
    context_score = 0.0
    category_str = str(place.get("category", "")).lower()

    if context:
        if context["weather_condition"] in ["Rain", "Snow"]:
            if _cat_matches(category_str, OUTDOOR_POI_TAGS):
                weather_sens = get_weather_sensitivity(survey, default=0.5)
                context_score -= weather_sens * WEATHER_OUTDOOR_PENALTY
            elif _cat_matches(category_str, INDOOR_POI_TAGS):
                context_score += WEATHER_INDOOR_BOOST

        # Temperature comfort effect
        temp = context.get("temperature", 15.0)
        is_outdoor = _cat_matches(category_str, OUTDOOR_POI_TAGS)
        is_indoor = _cat_matches(category_str, INDOOR_POI_TAGS)
        comfort = 1.0 - min(abs(temp - 18.0) / 18.0, 1.0)
        if is_outdoor:
            context_score += comfort * 0.4 - 0.15
        elif is_indoor and comfort < 0.4:
            context_score += 0.15

        # Time of day effects
        if context["time_of_day"] == "morning":
            if _cat_matches(category_str, MORNING_POI_TAGS):
                context_score += 0.3
        elif context["time_of_day"] == "evening":
            if _cat_matches(category_str, EVENING_POI_TAGS):
                context_score += 0.3

        # Event boost (survey-calibrated)
        if context["event_count"] > 50:
            if _cat_matches(category_str, OUTDOOR_POI_TAGS | MORNING_POI_TAGS):
                event_interest = get_event_boost(survey, default=0.5)
                context_score += event_interest * 0.4

    # Seasonal effects
    seasonal_boost = 0.0
    for cat_type, mul in SEASONAL_PREFERENCES[season].items():
        if cat_type in category_str:
            seasonal_boost += (mul - 1.0) * 0.3
            break
    context_score += seasonal_boost

    # Weekend boost for nightlife
    if is_weekend and _cat_matches(category_str, EVENING_POI_TAGS):
        context_score += 0.2

    # Add stochasticity to context influence
    if CONTEXT_SCORE_NOISE_STD > 0:
        context_score += np.random.normal(0, CONTEXT_SCORE_NOISE_STD)

    context_score = float(np.clip(context_score, -1, 1))

    # ============================================
    # 4. Calculate Rating
    # ============================================
    base_rating = 3.0

    # POI quality shifts the baseline (+/-1.5 stars)
    quality_impact = (poi_quality_score - 0.5) * 2.0

    # Tag match is the STRONGEST signal (+/-2.0 stars)
    match_impact = (tag_match_ratio - 0.5) * 4.0

    # Context contributes moderately (+/-0.5 stars)
    context_impact = context_score * 1.0

    raw_rating = base_rating + quality_impact + match_impact + context_impact

    # Apply hidden user taste bias
    raw_rating += float(user_taste_bias)
    if RATING_NOISE_STD > 0:
        raw_rating += np.random.normal(0, RATING_NOISE_STD)

    # Round to nearest 0.5 and clamp
    rating = np.round(np.clip(raw_rating, 1.0, 5.0) * 2) / 2

    return float(rating)
