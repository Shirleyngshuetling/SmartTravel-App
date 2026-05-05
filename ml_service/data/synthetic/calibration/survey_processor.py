"""
SmartTravel - Survey Response Processor
----------------------------------------
Processes Microsoft Forms survey exports and converts them into
calibration parameters for realistic behaviour generation.

Input: Microsoft Forms export (.csv or .xlsx)
Output: survey_calibration.pkl (used by generate_realistic_behavior.py)

@author Zizhen LIU

Notes
-----
- The current survey is maintained in Microsoft Forms, but this loader also
  accepts legacy normalised exports for backward compatibility.
- Legacy ``q*`` column names from earlier preprocessing are mapped to the
  semantic field names used in this module. This keeps the current code aligned
  with the real survey questions instead of historical numbering.
"""

import argparse
import pickle
from pathlib import Path
from typing import Any, Dict

import numpy as np
import pandas as pd

# ==========================================================
# Configuration
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[3]
DATA_DIR = BASE_DIR / "data"
CALIBRATION_DIR = DATA_DIR / "synthetic" / "calibration"

SURVEY_RESPONSES_PATH = CALIBRATION_DIR / "survey_responses.csv"
SURVEY_CALIBRATION_PKL = CALIBRATION_DIR / "survey_calibration.pkl"
CONSOLE_DIVIDER = "=" * 70  # Fixed-width banner for readable CLI logs.

# ==========================================================
# Survey Schema
# ==========================================================
# Microsoft Forms export headers → semantic internal names.
RAW_TO_CANONICAL_COLUMNS = {
    "what is your age range?": "age_range",
    "what is your home city (main location)? (write in the format: city, country)": "home_city",
    "do you prefer to travel in your home country or elsewhere?": "travel_scope",
    "select your number 1 preference when travelling:": "trip_style",
    "what do you typically want from a trip? (select all that apply)": "trip_goals",
    "when exploring a city, how far from your accommodation are you typically willing to travel for an activity?": "exploration_radius",
    "what are your time preferences (please select all the times you're typically active during a trip)?": "active_hours",
    "what are your usual cuisine preferences (select all you actively seek out)?": "cuisine_preferences",
    "how much does the weather affect your travel plans?": "weather_response",
    "if there is a local event (e.g. festival, concert, market, etc...), how likely are you to attend": "event_interest_response",
    "when browsing places in a travel app, how long do you typically spend viewing each place's details page - for places you're very interested in:": "dwell_time_very_interested",
    "when browsing places in a travel app, how long do you typically spend viewing each place's details page - for places you're somewhat interested in:": "dwell_time_somewhat_interested",
    "when browsing places in a travel app, how long do you typically spend viewing each place's details page - for places you're not interested in:": "dwell_time_not_interested",
    "how often do you check reviews before visiting a place?": "review_frequency",
    "what's the minimum average rating you'd accept?": "min_acceptable_rating",
    "when you visit a place that meets your expectations, how do you typically rate it... after a good experience (met expectations):": "rating_good_experience",
    "when you visit a place that meets your expectations, how do you typically rate it... after a great experience (exceeded expectations):": "rating_great_experience",
    "when you visit a place that meets your expectations, how do you typically rate it... after a poor experience (below expectations):": "rating_poor_experience",
    "when a place has features you're specifically looking for, how much does it influence your satisfaction? example: if you love \"outdoor activities\" and a park has tags like \"hiking\", \"scenic views\", \"n": "tag_matching_influence_response",
    "if a place has features you actively dislike/avoid, how much does it hurt your rating? example: you avoid \"crowded\" places, but a popular tourist spot is tagged as \"very crowded\"": "negative_tag_penalty_response",
    "do you have a season of preference (select all seasons you typically travel)": "season_preferences",
    "how important is it that a place is considered a \"must-see\" destination vs. off-the-beaten-path?": "destination_preference_response",
    "do you research places (read wikipedia, blogs, guides) before visiting?": "research_behavior_response",
}

POI_RANK_COLUMNS = {
    "what are your points of interest categories (rank top 5)? .museums and galleries": "poi_rank_museum",
    "what are your points of interest categories (rank top 5)? .historical sites and monuments": "poi_rank_historic",
    "what are your points of interest categories (rank top 5)? .parks and gardens": "poi_rank_park",
    "what are your points of interest categories (rank top 5)? .beaches and waterfronts": "poi_rank_beach",
    "what are your points of interest categories (rank top 5)? .viewpoints and landmarks": "poi_rank_viewpoint",
    "what are your points of interest categories (rank top 5)? .markets and shopping districts": "poi_rank_shopping",
    "what are your points of interest categories (rank top 5)? .restaurants and cafes": "poi_rank_restaurant",
    "what are your points of interest categories (rank top 5)? .bars and nightlife venues": "poi_rank_bar",
    "what are your points of interest categories (rank top 5)? .religious/spirtiual sites": "poi_rank_church",
    "what are your points of interest categories (rank top 5)? .theatres and entertainment venues": "poi_rank_theatre",
    "what are your points of interest categories (rank top 5)? .sport facilities": "poi_rank_sports",
    "what are your points of interest categories (rank top 5)? .adventure/outdoor activities": "poi_rank_outdoor",
    "what are your points of interest categories (rank top 5)? .spas and wellness centers": "poi_rank_wellness",
    "what are your points of interest categories (rank top 5)? .zoos and aquariums": "poi_rank_zoo",
    "what are your points of interest categories (rank top 5)? .theme parks and attractions": "poi_rank_attraction",
}

# Earlier preprocessing wrote q* field names. We still accept them, but rename
# them immediately so the rest of the code uses real semantic names.
LEGACY_TO_CANONICAL_COLUMNS = {
    "q2_1_trip_style": "trip_style",
    "q3_1_exploration_radius": "exploration_radius",
    "q3_2_active_hours": "active_hours",
    "q4_2_rank_museum": "poi_rank_museum",
    "q4_2_rank_historic": "poi_rank_historic",
    "q4_2_rank_park": "poi_rank_park",
    "q4_2_rank_beach": "poi_rank_beach",
    "q4_2_rank_viewpoint": "poi_rank_viewpoint",
    "q4_2_rank_shopping": "poi_rank_shopping",
    "q4_2_rank_restaurant": "poi_rank_restaurant",
    "q4_2_rank_bar": "poi_rank_bar",
    "q4_2_rank_church": "poi_rank_church",
    "q4_2_rank_theatre": "poi_rank_theatre",
    "q4_2_rank_sports": "poi_rank_sports",
    "q4_2_rank_outdoor": "poi_rank_outdoor",
    "q4_2_rank_wellness": "poi_rank_wellness",
    "q4_2_rank_zoo": "poi_rank_zoo",
    "q4_2_rank_attraction": "poi_rank_attraction",
    "q5_1_weather": "weather_response",
    "q5_2_events": "event_interest_response",
    "q6_1_very_interested": "dwell_time_very_interested",
    "q6_1_somewhat_interested": "dwell_time_somewhat_interested",
    "q6_1_not_interested": "dwell_time_not_interested",
    "q6_2_review_frequency": "review_frequency",
    "q6_3_min_rating": "min_acceptable_rating",
    "q7_1_good_experience": "rating_good_experience",
    "q7_1_great_experience": "rating_great_experience",
    "q7_1_poor_experience": "rating_poor_experience",
    "q8_1_tag_matching": "tag_matching_influence_response",
    "q8_2_negative_tags": "negative_tag_penalty_response",
    "q9_2_destination_preference": "destination_preference_response",
}

POI_CATEGORY_COLUMNS = {
    "museum": "poi_rank_museum",
    "historic": "poi_rank_historic",
    "park": "poi_rank_park",
    "beach": "poi_rank_beach",
    "viewpoint": "poi_rank_viewpoint",
    "shopping": "poi_rank_shopping",
    "restaurant": "poi_rank_restaurant",
    "bar": "poi_rank_bar",
    "church": "poi_rank_church",
    "theatre": "poi_rank_theatre",
    "sports": "poi_rank_sports",
    "outdoor": "poi_rank_outdoor",
    "wellness": "poi_rank_wellness",
    "zoo": "poi_rank_zoo",
    "attraction": "poi_rank_attraction",
}

# ==========================================================
# Canonical Options and Aliases
# ==========================================================
# Mapping design notes:
# - Positive preference scales use the [0.0, 1.0] range because downstream
#   synthetic scoring treats them as normalized boosts.
# - Negative tag penalties use [0.0, -1.5] so a survey "deal breaker" can
#   materially outweigh a moderate positive tag match in the simulator.
# - Travel-scope and destination-preference scales use 0.0 for the
#   home-country / hidden-gem extreme and 1.0 for the elsewhere / popular
#   destination extreme.
TRIP_STYLE_TO_CATEGORY_WEIGHTS = {
    "Culture and History": {"museum": 1.0, "historic": 1.0, "cultural": 0.9, "gallery": 0.9},
    "Food and Dining": {"restaurant": 1.0, "cafe": 0.9, "food": 1.0, "dining": 0.9},
    "Nature and Outdoors": {"park": 1.0, "nature": 1.0, "outdoor": 0.9, "scenic": 0.8},
    "Shopping": {"shopping": 1.0, "mall": 0.9, "market": 0.8},
    "Nightlife and Entertainment": {"nightlife": 1.0, "bar": 0.9, "entertainment": 0.9, "pub": 0.8},
    "Relaxation and Wellness": {"wellness": 1.0, "accommodation": 0.7, "park": 0.6},
    "Adventure and Sports": {"sports": 1.0, "recreation": 0.9, "outdoor": 0.8},
    "Family-friendly Activities": {"family": 1.0, "park": 0.9, "zoo": 1.0, "attraction": 0.8},
}
TRIP_STYLE_ALIASES = {
    "culture & history": "Culture and History",
    "food & dining": "Food and Dining",
    "nature & outdoors": "Nature and Outdoors",
    "nightlife & entertainment": "Nightlife and Entertainment",
    "relaxation & wellness": "Relaxation and Wellness",
    "adventure & sports": "Adventure and Sports",
}

EXPLORATION_RADIUS_SCORES = {
    "1-3 km (short public transit/bike ride)": 2.0,
    "3-5 km (moderate travel acceptable)": 4.0,
    "5-10 km (willing to travel across the city)": 7.5,
    "10+ km (distance not a concern)": 15.0,
}
EXPLORATION_RADIUS_ALIASES = {
    "< 1 km (walking only)": "1-3 km (short public transit/bike ride)",
    "1–3 km (short transit/bike ride)": "1-3 km (short public transit/bike ride)",
    "3–5 km": "3-5 km (moderate travel acceptable)",
    "5–10 km": "5-10 km (willing to travel across the city)",
}

ACTIVE_HOUR_LABELS = [
    "6am–9am",
    "9am–12pm",
    "12pm–3pm",
    "3pm–6pm",
    "6pm–9pm",
    "9pm–12am",
    "After 12am",
]
ACTIVE_HOUR_ALIASES = {
    "early morning (6-9am)": "6am–9am",
    "6am-9am": "6am–9am",
    "late morning (9am-12pm)": "9am–12pm",
    "9am-12pm": "9am–12pm",
    "afternoon (12-3pm)": "12pm–3pm",
    "12pm-3pm": "12pm–3pm",
    "late afternoon (3-6pm)": "3pm–6pm",
    "3pm-6pm": "3pm–6pm",
    "evening (6-9pm)": "6pm–9pm",
    "6pm-9pm": "6pm–9pm",
    "night (9pm-12am)": "9pm–12am",
    "9pm-12am": "9pm–12am",
    "late night (after 12am)": "After 12am",
    "after 12am": "After 12am",
}

TRIP_GOAL_TO_TAGS = {
    "Adventure sports": ["sports", "recreation", "outdoor"],
    "Cultural experiences (museums, historical sites)": ["museum", "historic", "cultural", "gallery"],
    "Try local restaurants and cuisine": ["restaurant", "food", "dining", "cafe"],
    "Visit natural attractions (parks, beaches, mountains)": ["park", "nature", "outdoor", "scenic", "beach"],
    "Shopping opportunities": ["shopping", "market", "mall"],
    "Photography opportunities": ["scenic", "viewpoint", "gallery"],
    "Nightlife and bars": ["nightlife", "bar", "social", "entertainment"],
    "Wellness Activities (spas, yogas)": ["wellness", "accommodation", "park"],
    "Educational experiences": ["museum", "cultural", "historic"],
    "Social/networking or educational events": ["social", "entertainment", "bar"],
}
TRIP_GOAL_ALIASES = {
    "shopping opportunities": "Shopping opportunities",
    "shopping opportunities ;": "Shopping opportunities",
}

CUISINE_OPTION_TO_KEYWORD = {
    "American": "american",
    "Asian (e.g. Chinese, Japanese, Thai, etc...)": "asian",
    "European (e.g. French, Italian, Spanish, etc...)": "european",
    "Latin American (e.g. Mexican)": "latin_american",
    "Mediterranean": "mediterranean",
    "Middle Eastern": "middle_eastern",
    "Seafood": "seafood",
    "Vegetarian/Vegan": "vegetarian_vegan",
    "Street Food": "street_food",
    "Fine Dining": "fine_dining",
    "Local/Regional specialities": "local_specialities",
}
CUISINE_ALIASES = {
    "middle eastern": "Middle Eastern",
    "fine dining": "Fine Dining",
    "fine dining;": "Fine Dining",
    "local/regional specialities": "Local/Regional specialities",
}

WEATHER_SENSITIVITY_SCORES = {
    "Not at all (I go regardless of the weather)": 0.0,
    "Slightly (I might adjust but still go out)": 0.25,
    "Moderately (I choose indoor vs outdoor activities based on weather)": 0.5,
    "Significantly (Bad weather keeps me indoors only)": 0.75,
    "Very significantly (Weather dictates my entire day, including not going at all)": 1.0,
}
WEATHER_ALIASES = {
    "not at all (i go regardless of weather)": "Not at all (I go regardless of the weather)",
    "moderately (i choose indoor vs outdoor based on weather)": "Moderately (I choose indoor vs outdoor activities based on weather)",
    "significantly (bad weather keeps me indoors)": "Significantly (Bad weather keeps me indoors only)",
    "completely (weather dictates my entire day)": "Very significantly (Weather dictates my entire day, including not going at all)",
}

EVENT_INTEREST_SCORES = {
    "Somewhat unlikely (Only if it's highly relevant)": 0.25,
    "Neither likely nor unlikely (Might check it out)": 0.5,
    "Somewhat likely (I enjoy spontaneous events)": 0.75,
    "Very likely (Events are highlights of my trips)": 1.0,
}
EVENT_INTEREST_ALIASES = {
    "unlikely (only if it's highly relevant)": "Somewhat unlikely (Only if it's highly relevant)",
    "neutral (might check it out)": "Neither likely nor unlikely (Might check it out)",
    "likely (i enjoy spontaneous events)": "Somewhat likely (I enjoy spontaneous events)",
    "very unlikely (i prefer my planned itinerary)": "Somewhat unlikely (Only if it's highly relevant)",
}

DWELL_TIME_RANGES = {
    "Quick glance (< 10 seconds)": (5, 10),
    "Brief look (10-30 seconds)": (10, 30),
    "Thorough review (30-60 seconds)": (30, 60),
    "Detailed research (1-2 minutes)": (60, 120),
    "Deep dive (2+ minutes - read lots of reviews, check photos and maps)": (120, 240),
}
DWELL_TIME_ALIASES = {
    "deep dive (2+ minutes - reading all reviews, checking photos, maps)": "Deep dive (2+ minutes - read lots of reviews, check photos and maps)",
    "medium browse (30-60 seconds)": "Thorough review (30-60 seconds)",
    "detailed review (1-2 minutes)": "Detailed research (1-2 minutes)",
    "instant skip (< 5 seconds)": "Quick glance (< 10 seconds)",
    "quick glance (5-10 seconds)": "Quick glance (< 10 seconds)",
    "brief look (10-20 seconds)": "Brief look (10-30 seconds)",
}

REVIEW_FREQUENCY_SCORES = {
    "Always (won't go without checking)": 1.0,
    "Usually (for important decisions)": 0.75,
    "Sometimes (for unfamiliar places)": 0.5,
    "Occasionally (For special places)": 0.35,
    "Rarely (Quick glance at best)": 0.25,
    "Never (I don't use reviews)": 0.0,
}
REVIEW_FREQUENCY_ALIASES = {
    "always": "Always (won't go without checking)",
    "usually": "Usually (for important decisions)",
    "sometimes": "Sometimes (for unfamiliar places)",
    "rarely": "Rarely (Quick glance at best)",
    "never": "Never (I don't use reviews)",
}

MIN_ACCEPTABLE_RATING_SCORES = {
    "Any rating (I'm adventurous)": 0.0,
    "3.0+ stars": 3.0,
    "3.5+ stars": 3.5,
    "4.0+ stars": 4.0,
    "4.5+ stars": 4.5,
}
MIN_ACCEPTABLE_RATING_ALIASES = {
    "any rating": "Any rating (I'm adventurous)",
    "3.0+": "3.0+ stars",
    "3.5+": "3.5+ stars",
    "4.0+": "4.0+ stars",
    "4.5+": "4.5+ stars",
}

GOOD_EXPERIENCE_OPTIONS = ["3 stars", "4 stars", "5 stars"]
GOOD_EXPERIENCE_ALIASES = {
    "3 stars (it was okay)": "3 stars",
    "4 stars (it was good)": "4 stars",
    "5 stars (it met my expectations)": "5 stars",
}
GREAT_EXPERIENCE_OPTIONS = ["4 stars (it was very good)", "5 stars (excellent)"]
GREAT_EXPERIENCE_ALIASES = {
    "4 stars": "4 stars (it was very good)",
    "4 stars (very good)": "4 stars (it was very good)",
    "5 stars": "5 stars (excellent)",
}
POOR_EXPERIENCE_OPTIONS = ["1 star (terrible)", "2 stars (disappointing)", "3 stars (mediocre)"]
POOR_EXPERIENCE_ALIASES = {
    "1 star": "1 star (terrible)",
    "2 stars": "2 stars (disappointing)",
    "3 stars": "3 stars (mediocre)",
}

TAG_MATCHING_INFLUENCE_SCORES = {
    "Minimal influence (I rate based on overall experience)": 0.1,
    "Some influence (I appreciate matching features)": 0.3,
    "Moderate influence (Important factor in my rating)": 0.5,
    "Strong influence (Major factor in satisfaction)": 0.7,
    "Critical influence (I mainly care about matching features)": 1.0,
}

NEGATIVE_TAG_PENALTY_SCORES = {
    "Doesn't matter (I can overlook it)": 0.0,
    "Slight penalty (Minor annoyance)": -0.2,
    "Moderate penalty (Reduces enjoyment)": -0.5,
    "Significant penalty (Major drawback)": -0.8,
    "Deal breaker (Would rate very poorly)": -1.5,
}

SEASON_LABELS = {
    "Spring (March-May)": "spring",
    "Summer (June-August)": "summer",
    "Autumn/Fall (September-November)": "autumn",
    "Winter (December-February)": "winter",
}

DESTINATION_PREFERENCE_SCORES = {
    "I prefer well-known destinations but open to hidden gems": 0.7,
    "Balanced mix of both": 0.5,
    "I prefer lesser-known places": 0.3,
    "I actively avoid tourist hotspots": 0.0,
}
DESTINATION_PREFERENCE_ALIASES = {
    "only famous destinations": "I prefer well-known destinations but open to hidden gems",
    "prefer popular places but open to hidden gems": "I prefer well-known destinations but open to hidden gems",
    "balanced mix": "Balanced mix of both",
    "prefer lesser-known places": "I prefer lesser-known places",
    "avoid tourist hotspots": "I actively avoid tourist hotspots",
}

RESEARCH_BEHAVIOUR_SCORES = {
    "Rarely (Quick glance at best)": 0.25,
    "Occasionally (For special places)": 0.5,
    "Moderately (I check major sites)": 0.75,
    "Extensively (I read everything available)": 1.0,
}

TRAVEL_SCOPE_SCORES = {
    "Home Country": 0.0,
    "No opinion": 0.5,
    "Elsewhere": 1.0,
}

AGE_RANGE_MIDPOINTS = {
    "18-24": 21.0,
    "25-34": 29.5,
    "35-44": 39.5,
    "45-54": 49.5,
    "55-64": 59.5,
    "65+": 70.0,
}

COUNTRY_ALIASES = {
    "uk": "United Kingdom",
    "united kingdom": "United Kingdom",
    "england": "United Kingdom",
    "scotland": "United Kingdom",
    "wales": "United Kingdom",
    "northern ireland": "United Kingdom",
    "malaysia": "Malaysia",
    "oman": "Oman",
    "italy": "Italy",
}

RANK_VALUE_MAP = {
    "1st interest": 1,
    "2nd interest": 2,
    "3rd interest": 3,
    "4th interest": 4,
    "5th interest": 5,
}

# ==========================================================
# Helpers
# ==========================================================
def _clean_text(value: Any) -> str:
    """
    Convert a raw survey cell value into a stable comparison string.

    Parameters
    ----------
    value : Any
        Raw value read from the survey export.

    Returns
    -------
    str
        Trimmed text with whitespace, newlines, and common unicode dash
        variants normalised for reliable matching.
    """
    if value is None:
        return ""
    if isinstance(value, float) and pd.isna(value):
        return ""
    # Normalise non-breaking space, newlines, and unicode dashes (en/em) so
    # alias and score lookups match regardless of which dash a respondent typed.
    return (
        str(value)
        .replace("\xa0", " ")
        .replace("\n", " ")
        .replace("–", "-")
        .replace("—", "-")
        .strip()
    )


def _canonicalize_text(value: Any) -> str:
    """
    Produce a lowercase canonical key for survey option matching.

    Parameters
    ----------
    value : Any
        Raw text or survey cell value.

    Returns
    -------
    str
        Lowercase text with repeated whitespace collapsed.
    """
    return " ".join(_clean_text(value).lower().split())


def _normalise_alias_map(alias_map: Dict[str, str] | None) -> Dict[str, str]:
    """
    Canonicalise alias mappings before lookup.

    Parameters
    ----------
    alias_map : dict or None
        Mapping from accepted alternate spellings to canonical option labels.

    Returns
    -------
    dict
        Alias mapping with both keys and values converted to canonical text.
    """
    if not alias_map:
        return {}
    return {
        _canonicalize_text(alias): _canonicalize_text(target)
        for alias, target in alias_map.items()
    }


def _resolve_choice(value: Any, valid_options: list[str], alias_map: Dict[str, str] | None = None) -> str | None:
    """
    Resolve one survey answer to one of the allowed option labels.

    Parameters
    ----------
    value : Any
        Raw answer value from a survey cell.
    valid_options : list[str]
        Supported canonical option labels for the question.
    alias_map : dict or None
        Optional aliases for older wording or minor formatting variants.

    Returns
    -------
    str or None
        The matching canonical option label, or ``None`` if the answer cannot
        be matched.
    """
    option_lookup = {_canonicalize_text(option): option for option in valid_options}
    aliases = _normalise_alias_map(alias_map)
    canonical_value = aliases.get(_canonicalize_text(value), _canonicalize_text(value))
    return option_lookup.get(canonical_value)


def _map_series(
    responses: pd.Series,
    mapping: Dict[str, Any],
    alias_map: Dict[str, str] | None = None,
) -> pd.Series:
    """
    Map a response series from textual answers to numeric or structured values.

    Parameters
    ----------
    responses : pandas.Series
        Survey responses for a single question.
    mapping : dict
        Canonical answer labels mapped to their output values.
    alias_map : dict or None
        Optional answer aliases used before looking up ``mapping``.

    Returns
    -------
    pandas.Series
        Series containing mapped values, with ``NaN`` for unrecognised answers.
    """
    normalized_map = {_canonicalize_text(key): value for key, value in mapping.items()}
    aliases = _normalise_alias_map(alias_map)

    def _map_value(value: Any) -> Any:
        canonical_value = aliases.get(_canonicalize_text(value), _canonicalize_text(value))
        return normalized_map.get(canonical_value, np.nan)

    return responses.apply(_map_value)


def _split_multi_select(value: Any) -> list[str]:
    """
    Split a multi-select survey cell into individual selected answers.

    Parameters
    ----------
    value : Any
        Raw Microsoft Forms cell value, usually separated by semicolons.

    Returns
    -------
    list[str]
        Cleaned selected option strings. Empty or missing values return an
        empty list.
    """
    cleaned = _clean_text(value)
    if not cleaned:
        return []

    normalised = cleaned.replace("|", ";")
    return [part.strip() for part in normalised.split(";") if part.strip()]


def _selection_rates(
    responses: pd.Series,
    valid_options: list[str],
    alias_map: Dict[str, str] | None = None,
) -> Dict[str, float]:
    """
    Calculate per-option selection rates for a multi-select question.

    Parameters
    ----------
    responses : pandas.Series
        Raw response values for a multi-select survey question.
    valid_options : list[str]
        Canonical options that should be counted.
    alias_map : dict or None
        Optional aliases for accepted wording variants.

    Returns
    -------
    dict[str, float]
        Mapping of selected option labels to the proportion of respondents who
        selected them. Options with zero selections are omitted.
    """
    counts = {option: 0 for option in valid_options}
    respondent_count = 0

    for response in responses.dropna():
        selected = {
            choice
            for raw_choice in _split_multi_select(response)
            for choice in [_resolve_choice(raw_choice, valid_options, alias_map)]
            if choice
        }
        if not selected:
            continue
        respondent_count += 1
        for choice in selected:
            counts[choice] += 1

    if respondent_count == 0:
        return {}

    return {
        option: counts[option] / respondent_count
        for option in valid_options
        if counts[option] > 0
    }


def _single_choice_distribution(
    responses: pd.Series,
    valid_options: list[str],
    alias_map: Dict[str, str] | None = None,
) -> Dict[str, float]:
    """
    Calculate a probability distribution for a single-choice question.

    Parameters
    ----------
    responses : pandas.Series
        Raw response values for a single-choice survey question.
    valid_options : list[str]
        Canonical options that define the distribution order.
    alias_map : dict or None
        Optional aliases for accepted wording variants.

    Returns
    -------
    dict[str, float]
        Mapping of every valid option to its observed probability. Returns an
        empty dictionary if no responses can be resolved.
    """
    resolved = [
        choice
        for value in responses.dropna()
        for choice in [_resolve_choice(value, valid_options, alias_map)]
        if choice
    ]
    if not resolved:
        return {}

    counts = pd.Series(resolved).value_counts(normalize=True)
    return {option: float(counts.get(option, 0.0)) for option in valid_options}


def _mean_std_distribution(values: pd.Series) -> Dict[str, Any]:
    """
    Summarise numeric survey values for calibration.

    Parameters
    ----------
    values : pandas.Series
        Numeric values after answer-to-score mapping.

    Returns
    -------
    dict
        Dictionary containing ``mean``, ``std``, and the raw ``distribution``.
        Returns an empty dictionary when no numeric values are available.
    """
    clean_values = values.dropna()
    if clean_values.empty:
        return {}
    return {
        "mean": float(clean_values.mean()),
        "std": float(clean_values.std()) if len(clean_values) > 1 else 0.0,
        "distribution": clean_values.tolist(),
    }


def _extract_country(value: Any) -> str | None:
    """
    Extract a recognised country from a free-text home location answer.

    Parameters
    ----------
    value : Any
        Raw location text, expected in a format such as ``"City, Country"``.

    Returns
    -------
    str or None
        Canonical country name if recognised, otherwise ``None``.
    """
    parts = [part.strip() for part in _clean_text(value).split(",") if part.strip()]
    if not parts:
        return None

    # Prefer any recognised country token, regardless of order in the free-text field.
    for token in reversed(parts):
        canonical = _canonicalize_text(token)
        if canonical in COUNTRY_ALIASES:
            return COUNTRY_ALIASES[canonical]
    for token in parts:
        canonical = _canonicalize_text(token)
        if canonical in COUNTRY_ALIASES:
            return COUNTRY_ALIASES[canonical]
    return None


def _normalise_probability_dict(raw_counts: Dict[str, float]) -> Dict[str, float]:
    """
    Convert raw counts into probabilities.

    Parameters
    ----------
    raw_counts : dict[str, float]
        Count or weight values keyed by option label.

    Returns
    -------
    dict[str, float]
        Normalised probability values. Empty or non-positive totals return an
        empty dictionary.
    """
    total = sum(raw_counts.values())
    if total <= 0:
        return {}
    return {key: value / total for key, value in raw_counts.items() if value > 0}


def load_responses_frame(input_path: Path) -> pd.DataFrame:
    """Load a Microsoft Forms export from CSV or Excel."""
    suffix = input_path.suffix.lower()
    if suffix == ".csv":
        # Forms' "Open in Excel" -> CSV export defaults to cp1252 on Windows;
        # the "CSV UTF-8" export and most other tools use utf-8. Try both.
        for encoding in ("utf-8-sig", "cp1252"):
            try:
                return pd.read_csv(input_path, encoding=encoding)
            except UnicodeDecodeError:
                continue
        raise RuntimeError(
            f"Could not decode {input_path} as UTF-8 or cp1252."
        )
    if suffix in {".xlsx", ".xls"}:
        try:
            return pd.read_excel(input_path)
        except ImportError as exc:
            raise RuntimeError(
                "Reading Microsoft Forms Excel exports requires the 'openpyxl' dependency."
            ) from exc
    raise ValueError(f"Unsupported survey format: {input_path.suffix}")


def normalize_survey_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """
    Normalize raw Microsoft Forms exports and legacy preprocessed files.

    The output uses semantic column names so the processing code matches the
    current survey questions rather than historical q-numbering.
    """
    df = df.dropna(how="all").copy()

    if "Id" in df.columns:
        df = df[df["Id"].notna()].copy()

    rename_map: Dict[str, str] = {}
    for column in df.columns:
        canonical = _canonicalize_text(column)
        if canonical in RAW_TO_CANONICAL_COLUMNS:
            rename_map[column] = RAW_TO_CANONICAL_COLUMNS[canonical]
        elif canonical in POI_RANK_COLUMNS:
            rename_map[column] = POI_RANK_COLUMNS[canonical]
        elif column in LEGACY_TO_CANONICAL_COLUMNS:
            rename_map[column] = LEGACY_TO_CANONICAL_COLUMNS[column]

    if rename_map:
        df = df.rename(columns=rename_map)

    if "trip_style" in df.columns:
        df["trip_style"] = df["trip_style"].apply(
            lambda value: _resolve_choice(
                value,
                list(TRIP_STYLE_TO_CATEGORY_WEIGHTS.keys()),
                TRIP_STYLE_ALIASES,
            )
        )

    for column in POI_CATEGORY_COLUMNS.values():
        if column in df.columns:
            df[column] = _map_series(df[column], RANK_VALUE_MAP)

    return df


# ==========================================================
# Processing Functions
# ==========================================================
def process_age_distribution(responses: pd.Series) -> Dict[str, Any]:
    """Convert age-range responses into summary statistics and proportions."""
    age_values = _map_series(responses, AGE_RANGE_MIDPOINTS)
    summary = _mean_std_distribution(age_values)
    if not summary:
        return {}

    selection_rates = _selection_rates(responses, list(AGE_RANGE_MIDPOINTS.keys()))
    summary["selection_rates"] = selection_rates
    return summary


def process_home_country_distribution(responses: pd.Series) -> Dict[str, Any]:
    """Aggregate free-text home locations to country-level counts for privacy and consistency."""
    country_counts: Dict[str, int] = {}
    unknown_count = 0

    for response in responses.dropna():
        country = _extract_country(response)
        if country:
            country_counts[country] = country_counts.get(country, 0) + 1
        elif _clean_text(response):
            unknown_count += 1

    if not country_counts and unknown_count == 0:
        return {}

    distribution = _normalise_probability_dict({key: float(value) for key, value in country_counts.items()})
    return {
        "distribution": distribution,
        "unknown_count": unknown_count,
        "recognised_count": int(sum(country_counts.values())),
    }


def process_travel_scope_preference(responses: pd.Series) -> Dict[str, Any]:
    """Map home-country vs elsewhere responses onto a 0-1 travel scope preference."""
    values = _map_series(responses, TRAVEL_SCOPE_SCORES)
    summary = _mean_std_distribution(values)
    if not summary:
        return {}

    summary["selection_rates"] = _selection_rates(responses, list(TRAVEL_SCOPE_SCORES.keys()))
    return summary


def process_trip_style(responses: pd.Series) -> Dict[str, float]:
    """Map primary trip style responses to category weights."""
    category_weights: Dict[str, list[float]] = {}

    for style in responses.dropna():
        resolved_style = _resolve_choice(style, list(TRIP_STYLE_TO_CATEGORY_WEIGHTS.keys()), TRIP_STYLE_ALIASES)
        if not resolved_style:
            continue
        for category, weight in TRIP_STYLE_TO_CATEGORY_WEIGHTS[resolved_style].items():
            category_weights.setdefault(category, []).append(weight)

    return {
        category: float(np.mean(weights))
        for category, weights in category_weights.items()
        if weights
    }


def process_trip_goals(responses: pd.Series) -> Dict[str, Any]:
    """Convert multi-select trip goals into selection rates and cold-start tag priors."""
    valid_options = list(TRIP_GOAL_TO_TAGS.keys())
    selection_rates = _selection_rates(responses, valid_options, TRIP_GOAL_ALIASES)
    if not selection_rates:
        return {}

    tag_scores: Dict[str, float] = {}
    for goal, rate in selection_rates.items():
        tags = TRIP_GOAL_TO_TAGS[goal]
        for tag in tags:
            tag_scores[tag] = tag_scores.get(tag, 0.0) + (rate / len(tags))

    return {
        "selection_rates": selection_rates,
        "tag_weights": tag_scores,
    }


def process_exploration_radius(responses: pd.Series) -> Dict[str, Any]:
    """Convert exploration-radius responses to numeric km statistics."""
    values = _map_series(responses, EXPLORATION_RADIUS_SCORES, EXPLORATION_RADIUS_ALIASES)
    return _mean_std_distribution(values)


def process_active_hours(responses: pd.Series) -> Dict[str, float]:
    """Extract preferred time-period probabilities from multi-select active-hour answers."""
    counts = {period: 0 for period in ACTIVE_HOUR_LABELS}
    total = 0

    for response in responses.dropna():
        for selection in _split_multi_select(response):
            resolved = ACTIVE_HOUR_ALIASES.get(_canonicalize_text(selection))
            if resolved:
                counts[resolved] += 1
                total += 1

    if total == 0:
        return {}

    return {period: counts[period] / total for period in ACTIVE_HOUR_LABELS}


def process_cuisine_preferences(responses: pd.Series) -> Dict[str, Any]:
    """Convert multi-select cuisine answers into cuisine preference weights."""
    valid_options = list(CUISINE_OPTION_TO_KEYWORD.keys())
    selection_rates = _selection_rates(responses, valid_options, CUISINE_ALIASES)
    if not selection_rates:
        return {}

    keyword_weights = {
        CUISINE_OPTION_TO_KEYWORD[option]: rate
        for option, rate in selection_rates.items()
    }
    return {
        "selection_rates": selection_rates,
        "keyword_weights": keyword_weights,
    }


def process_poi_category_ranking(responses_df: pd.DataFrame) -> Dict[str, float]:
    """Convert POI ranking columns into category importance weights."""
    category_scores = {}
    for category, column in POI_CATEGORY_COLUMNS.items():
        if column not in responses_df.columns:
            continue
        ranks = pd.to_numeric(responses_df[column], errors="coerce").dropna()
        if ranks.empty:
            continue
        avg_rank = ranks.mean()
        category_scores[category] = float(max(0, 1.0 - (avg_rank - 1) / 4))
    return category_scores


def process_weather_sensitivity(responses: pd.Series) -> Dict[str, Any]:
    """Map weather impact responses onto a normalized 0-1 sensitivity scale."""
    values = _map_series(responses, WEATHER_SENSITIVITY_SCORES, WEATHER_ALIASES)
    return _mean_std_distribution(values)


def process_event_interest(responses: pd.Series) -> Dict[str, Any]:
    """Map event-attendance interest responses onto a normalized 0-1 scale."""
    values = _map_series(responses, EVENT_INTEREST_SCORES, EVENT_INTEREST_ALIASES)
    return _mean_std_distribution(values)


def process_dwell_time(responses_df: pd.DataFrame) -> Dict[str, Any]:
    """Convert app-browsing dwell-time responses into per-interest distributions."""
    dwell_columns = {
        "very_interested": "dwell_time_very_interested",
        "somewhat_interested": "dwell_time_somewhat_interested",
        "not_interested": "dwell_time_not_interested",
    }
    valid_options = list(DWELL_TIME_RANGES.keys())
    result = {}

    for interest_level, column in dwell_columns.items():
        if column not in responses_df.columns:
            continue
        probabilities = _single_choice_distribution(
            responses_df[column],
            valid_options,
            DWELL_TIME_ALIASES,
        )
        if probabilities:
            result[interest_level] = {
                "ranges": DWELL_TIME_RANGES,
                "probabilities": probabilities,
            }

    return result


def process_review_behavior(responses_df: pd.DataFrame) -> Dict[str, Any]:
    """Extract review-checking frequency and minimum acceptable rating."""
    result = {}

    if "review_frequency" in responses_df.columns:
        review_values = _map_series(
            responses_df["review_frequency"],
            REVIEW_FREQUENCY_SCORES,
            REVIEW_FREQUENCY_ALIASES,
        )
        review_summary = _mean_std_distribution(review_values)
        if review_summary:
            result["review_check_probability"] = review_summary["mean"]
            result["review_check_distribution"] = review_summary["distribution"]

    if "min_acceptable_rating" in responses_df.columns:
        rating_values = _map_series(
            responses_df["min_acceptable_rating"],
            MIN_ACCEPTABLE_RATING_SCORES,
            MIN_ACCEPTABLE_RATING_ALIASES,
        )
        rating_summary = _mean_std_distribution(rating_values)
        if rating_summary:
            result["min_acceptable_rating"] = rating_summary["mean"]
            result["min_acceptable_rating_distribution"] = rating_summary["distribution"]

    return result


def process_rating_behavior(responses_df: pd.DataFrame) -> Dict[str, Dict[str, float]]:
    """Extract rating distributions for good, great, and poor experiences."""
    rating_behavior = {}

    if "rating_good_experience" in responses_df.columns:
        distribution = _single_choice_distribution(
            responses_df["rating_good_experience"],
            GOOD_EXPERIENCE_OPTIONS,
            GOOD_EXPERIENCE_ALIASES,
        )
        if distribution:
            rating_behavior["good_experience"] = distribution

    if "rating_great_experience" in responses_df.columns:
        distribution = _single_choice_distribution(
            responses_df["rating_great_experience"],
            GREAT_EXPERIENCE_OPTIONS,
            GREAT_EXPERIENCE_ALIASES,
        )
        if distribution:
            rating_behavior["great_experience"] = distribution

    if "rating_poor_experience" in responses_df.columns:
        distribution = _single_choice_distribution(
            responses_df["rating_poor_experience"],
            POOR_EXPERIENCE_OPTIONS,
            POOR_EXPERIENCE_ALIASES,
        )
        if distribution:
            rating_behavior["poor_experience"] = distribution

    return rating_behavior


def process_tag_matching_influence(responses: pd.Series) -> Dict[str, Any]:
    """Convert tag-matching importance responses into normalized weights."""
    values = _map_series(responses, TAG_MATCHING_INFLUENCE_SCORES)
    return _mean_std_distribution(values)


def process_negative_tag_penalty(responses: pd.Series) -> Dict[str, Any]:
    """Convert disliked-tag responses into additive negative penalties."""
    values = _map_series(responses, NEGATIVE_TAG_PENALTY_SCORES)
    return _mean_std_distribution(values)


def process_season_preferences(responses: pd.Series) -> Dict[str, float]:
    """Extract seasonal travel preferences from the multi-select season question."""
    counts = {season: 0 for season in SEASON_LABELS.values()}
    total = 0

    for response in responses.dropna():
        selected = set()
        for season in _split_multi_select(response):
            canonical = SEASON_LABELS.get(_clean_text(season))
            if canonical:
                selected.add(canonical)
        for season in selected:
            counts[season] += 1
            total += 1

    if total == 0:
        return {}

    return {season: counts[season] / total for season in counts}


def process_destination_preference(responses: pd.Series) -> Dict[str, Any]:
    """Map must-see vs hidden-gem preference to a popularity-preference score."""
    values = _map_series(responses, DESTINATION_PREFERENCE_SCORES, DESTINATION_PREFERENCE_ALIASES)
    summary = _mean_std_distribution(values)
    if not summary:
        return {}
    return {
        "popularity_preference": summary["mean"],
        "std": summary["std"],
        "distribution": summary["distribution"],
    }


def process_research_behavior(responses: pd.Series) -> Dict[str, Any]:
    """Map pre-visit research responses to a normalized research-intensity score."""
    values = _map_series(responses, RESEARCH_BEHAVIOUR_SCORES)
    summary = _mean_std_distribution(values)
    if not summary:
        return {}
    summary["selection_rates"] = _selection_rates(responses, list(RESEARCH_BEHAVIOUR_SCORES.keys()))
    return summary


def process_age_group_profiles(responses_df: pd.DataFrame) -> Dict[str, Any]:
    """
    Build age-group preference profiles for future cold-start initialization.

    Each profile stores the aggregated preferences observed for respondents in
    that age band so downstream services can bootstrap priors from age alone.
    """
    if "age_range" not in responses_df.columns:
        return {}

    profiles = {}
    for age_range in AGE_RANGE_MIDPOINTS:
        subset = responses_df[responses_df["age_range"].apply(_clean_text) == age_range]
        if subset.empty:
            continue

        profile: Dict[str, Any] = {"response_count": int(len(subset))}

        if "trip_style" in subset.columns:
            style_weights = process_trip_style(subset["trip_style"])
            if style_weights:
                profile["trip_style_weights"] = style_weights

        if "trip_goals" in subset.columns:
            trip_goals = process_trip_goals(subset["trip_goals"])
            if trip_goals:
                profile["trip_goal_preferences"] = trip_goals

        if "cuisine_preferences" in subset.columns:
            cuisines = process_cuisine_preferences(subset["cuisine_preferences"])
            if cuisines:
                profile["cuisine_preferences"] = cuisines

        poi_rankings = process_poi_category_ranking(subset)
        if poi_rankings:
            profile["poi_category_rankings"] = poi_rankings

        if "destination_preference_response" in subset.columns:
            destination_pref = process_destination_preference(subset["destination_preference_response"])
            if destination_pref:
                profile["destination_preference"] = destination_pref

        if "travel_scope" in subset.columns:
            travel_scope = process_travel_scope_preference(subset["travel_scope"])
            if travel_scope:
                profile["travel_scope_preference"] = travel_scope

        profiles[age_range] = profile

    return profiles


# ==========================================================
# Main Processing Function
# ==========================================================
def process_survey_responses(input_path: Path) -> Dict[str, Any]:
    """Process a survey export and generate calibration parameters."""
    print(CONSOLE_DIVIDER)
    print("[INFO] PROCESSING SURVEY RESPONSES")
    print(CONSOLE_DIVIDER)

    df = load_responses_frame(input_path)
    df = normalize_survey_dataframe(df)
    print(f"\n[SUCCESS] Loaded {len(df)} valid survey responses from {input_path.name}")

    calibration: Dict[str, Any] = {
        "response_count": len(df),
        "timestamp": pd.Timestamp.now().isoformat(),
        "source_file_type": input_path.suffix.lower().lstrip("."),
    }

    print("\n[INFO] Processing responses in survey order...")

    if "age_range" in df.columns:
        calibration["age_distribution"] = process_age_distribution(df["age_range"])
        if calibration["age_distribution"]:
            print("   [SUCCESS] Age distribution extracted")

    if "home_city" in df.columns:
        calibration["home_country_distribution"] = process_home_country_distribution(df["home_city"])
        if calibration["home_country_distribution"]:
            print("   [SUCCESS] Home-country distribution extracted")

    if "travel_scope" in df.columns:
        calibration["travel_scope_preference"] = process_travel_scope_preference(df["travel_scope"])
        if calibration["travel_scope_preference"]:
            print("   [SUCCESS] Home-country vs elsewhere preference extracted")

    if "trip_style" in df.columns:
        calibration["trip_style_weights"] = process_trip_style(df["trip_style"])
        if calibration["trip_style_weights"]:
            print(f"   [SUCCESS] Trip style weights: {len(calibration['trip_style_weights'])} categories")

    if "trip_goals" in df.columns:
        calibration["trip_goal_preferences"] = process_trip_goals(df["trip_goals"])
        if calibration["trip_goal_preferences"]:
            print("   [SUCCESS] Trip-goal preferences extracted")

    if "exploration_radius" in df.columns:
        calibration["exploration_radius"] = process_exploration_radius(df["exploration_radius"])
        if calibration["exploration_radius"]:
            print(
                f"   [SUCCESS] Exploration radius: {calibration['exploration_radius']['mean']:.1f} km (avg)"
            )

    if "active_hours" in df.columns:
        calibration["active_hours"] = process_active_hours(df["active_hours"])
        if calibration["active_hours"]:
            print("   [SUCCESS] Active hours distribution extracted")

    if "cuisine_preferences" in df.columns:
        calibration["cuisine_preferences"] = process_cuisine_preferences(df["cuisine_preferences"])
        if calibration["cuisine_preferences"]:
            print("   [SUCCESS] Cuisine preferences extracted")

    poi_rankings = process_poi_category_ranking(df)
    if poi_rankings:
        calibration["poi_category_rankings"] = poi_rankings
        print(f"   [SUCCESS] POI category rankings: {len(poi_rankings)} categories ranked")

    if "weather_response" in df.columns:
        calibration["weather_sensitivity"] = process_weather_sensitivity(df["weather_response"])
        if calibration["weather_sensitivity"]:
            print(f"   [SUCCESS] Weather sensitivity: {calibration['weather_sensitivity']['mean']:.2f}")

    if "event_interest_response" in df.columns:
        calibration["event_interest"] = process_event_interest(df["event_interest_response"])
        if calibration["event_interest"]:
            print(f"   [SUCCESS] Event interest: {calibration['event_interest']['mean']:.2f}")

    dwell_time = process_dwell_time(df)
    if dwell_time:
        calibration["dwell_time"] = dwell_time
        print("   [SUCCESS] Dwell time distributions calibrated")

    review_behavior = process_review_behavior(df)
    if review_behavior:
        calibration["review_behavior"] = review_behavior
        print("   [SUCCESS] Review checking behaviour extracted")

    rating_behavior = process_rating_behavior(df)
    if rating_behavior:
        calibration["rating_behavior"] = rating_behavior
        print("   [SUCCESS] Rating behaviour patterns extracted")

    if "tag_matching_influence_response" in df.columns:
        calibration["tag_match_influence"] = process_tag_matching_influence(df["tag_matching_influence_response"])
        if calibration["tag_match_influence"]:
            print(f"   [SUCCESS] Tag matching weight: {calibration['tag_match_influence']['mean']:.2f}")

    if "negative_tag_penalty_response" in df.columns:
        calibration["negative_tag_penalty"] = process_negative_tag_penalty(df["negative_tag_penalty_response"])
        if calibration["negative_tag_penalty"]:
            print(
                f"   [SUCCESS] Negative tag penalty: {calibration['negative_tag_penalty']['mean']:.2f}"
            )

    if "season_preferences" in df.columns:
        calibration["season_preferences"] = process_season_preferences(df["season_preferences"])
        if calibration["season_preferences"]:
            print("   [SUCCESS] Seasonal preferences extracted")

    if "destination_preference_response" in df.columns:
        calibration["destination_preference"] = process_destination_preference(df["destination_preference_response"])
        if calibration["destination_preference"]:
            print(
                "   [SUCCESS] Destination preference: "
                f"{calibration['destination_preference']['popularity_preference']:.2f}"
            )

    if "research_behavior_response" in df.columns:
        calibration["research_behavior"] = process_research_behavior(df["research_behavior_response"])
        if calibration["research_behavior"]:
            print(f"   [SUCCESS] Pre-visit research intensity: {calibration['research_behavior']['mean']:.2f}")

    age_profiles = process_age_group_profiles(df)
    if age_profiles:
        calibration["age_group_profiles"] = age_profiles
        print(f"   [SUCCESS] Age-group cold-start profiles: {len(age_profiles)} groups")

    return calibration


def save_calibration(calibration: Dict[str, Any], output_path: Path) -> None:
    """Save calibration parameters to a pickle file."""
    with open(output_path, "wb") as output_file:
        pickle.dump(calibration, output_file)
    print(f"\n[SUCCESS] Saved calibration -> {output_path}")


# ==========================================================
# Default Calibration
# ==========================================================
def generate_default_calibration() -> Dict[str, Any]:
    """Generate sensible defaults when survey data is not available."""
    return {
        "response_count": 0,
        "timestamp": pd.Timestamp.now().isoformat(),
        "is_default": True,
        "source_file_type": "default",
        "age_distribution": {
            "mean": 34.0,
            "std": 12.0,
            "distribution": [21.0, 29.5, 39.5, 49.5, 59.5],
            "selection_rates": {
                "18-24": 0.25,
                "25-34": 0.30,
                "35-44": 0.20,
                "45-54": 0.15,
                "55-64": 0.10,
            },
        },
        "home_country_distribution": {
            "distribution": {},
            "unknown_count": 0,
            "recognised_count": 0,
        },
        "travel_scope_preference": {
            "mean": 0.5,
            "std": 0.25,
            "distribution": [0.0, 0.5, 1.0],
            "selection_rates": {
                "Home Country": 0.25,
                "No opinion": 0.25,
                "Elsewhere": 0.50,
            },
        },
        "trip_goal_preferences": {
            "selection_rates": {
                "Cultural experiences (museums, historical sites)": 0.45,
                "Try local restaurants and cuisine": 0.50,
                "Visit natural attractions (parks, beaches, mountains)": 0.40,
            },
            "tag_weights": {
                "museum": 0.15,
                "historic": 0.15,
                "restaurant": 0.17,
                "food": 0.17,
                "park": 0.13,
                "nature": 0.13,
            },
        },
        "exploration_radius": {
            "mean": 5.0,
            "std": 3.0,
            "distribution": [2.0, 4.0, 7.5, 15.0],
        },
        "active_hours": {
            "6am–9am": 0.1,
            "9am–12pm": 0.2,
            "12pm–3pm": 0.2,
            "3pm–6pm": 0.2,
            "6pm–9pm": 0.2,
            "9pm–12am": 0.1,
            "After 12am": 0.0,
        },
        "cuisine_preferences": {
            "selection_rates": {
                "Asian (e.g. Chinese, Japanese, Thai, etc...)": 0.35,
                "Local/Regional specialities": 0.35,
                "Street Food": 0.30,
            },
            "keyword_weights": {
                "asian": 0.35,
                "local_specialities": 0.35,
                "street_food": 0.30,
            },
        },
        "dwell_time": {
            "very_interested": {
                "ranges": DWELL_TIME_RANGES,
                "probabilities": {
                    "Thorough review (30-60 seconds)": 0.4,
                    "Detailed research (1-2 minutes)": 0.3,
                    "Deep dive (2+ minutes - read lots of reviews, check photos and maps)": 0.3,
                },
            },
            "somewhat_interested": {
                "ranges": DWELL_TIME_RANGES,
                "probabilities": {
                    "Quick glance (< 10 seconds)": 0.2,
                    "Brief look (10-30 seconds)": 0.4,
                    "Thorough review (30-60 seconds)": 0.4,
                },
            },
            "not_interested": {
                "ranges": DWELL_TIME_RANGES,
                "probabilities": {
                    "Quick glance (< 10 seconds)": 0.7,
                    "Brief look (10-30 seconds)": 0.3,
                },
            },
        },
        "review_behavior": {
            "review_check_probability": 0.75,
            "review_check_distribution": [1.0, 0.75, 0.5, 0.25],
            "min_acceptable_rating": 3.5,
            "min_acceptable_rating_distribution": [3.0, 3.5, 4.0, 4.5],
        },
        "rating_behavior": {
            "good_experience": {"3 stars": 0.15, "4 stars": 0.60, "5 stars": 0.25},
            "great_experience": {"4 stars (it was very good)": 0.20, "5 stars (excellent)": 0.80},
            "poor_experience": {"1 star (terrible)": 0.30, "2 stars (disappointing)": 0.50, "3 stars (mediocre)": 0.20},
        },
        "tag_match_influence": {
            "mean": 0.5,
            "std": 0.2,
            "distribution": [0.3, 0.5, 0.7],
        },
        "negative_tag_penalty": {
            "mean": -0.5,
            "std": 0.3,
            "distribution": [-0.2, -0.5, -0.8],
        },
        "weather_sensitivity": {"mean": 0.5, "std": 0.25, "distribution": [0.25, 0.5, 0.75]},
        "event_interest": {"mean": 0.5, "std": 0.25, "distribution": [0.25, 0.5, 0.75]},
        "season_preferences": {"spring": 0.25, "summer": 0.25, "autumn": 0.25, "winter": 0.25},
        "destination_preference": {
            "popularity_preference": 0.5,
            "std": 0.2,
            "distribution": [0.0, 0.5, 0.7],
        },
        "research_behavior": {
            "mean": 0.5,
            "std": 0.25,
            "distribution": [0.25, 0.5, 0.75],
            "selection_rates": {
                "Rarely (Quick glance at best)": 0.2,
                "Occasionally (For special places)": 0.3,
                "Moderately (I check major sites)": 0.3,
                "Extensively (I read everything available)": 0.2,
            },
        },
        "age_group_profiles": {},
    }


# ==========================================================
# Main Execution
# ==========================================================
if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Process a Microsoft Forms survey export into survey calibration data."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=SURVEY_RESPONSES_PATH,
        help="Path to the Microsoft Forms export (.csv or .xlsx).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=SURVEY_CALIBRATION_PKL,
        help="Path to write the calibration pickle.",
    )
    args = parser.parse_args()

    if args.input.exists():
        calibration = process_survey_responses(args.input)
    else:
        print(
            f"[WARNING] Survey responses not found at {args.input}. "
            "Generating default calibration..."
        )
        calibration = generate_default_calibration()

    save_calibration(calibration, args.output)

    print("\n" + CONSOLE_DIVIDER)
    print("[SUCCESS] SURVEY CALIBRATION COMPLETE")
    print(CONSOLE_DIVIDER)
    print(f"\nCalibration parameters saved to:\n  {args.output}")
    print("\nThis file will be used by generate_realistic_behavior.py")
    print(CONSOLE_DIVIDER)
