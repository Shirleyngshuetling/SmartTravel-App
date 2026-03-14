"""
SmartTravel - Survey Response Processor
----------------------------------------
Processes survey responses and converts them to calibration parameters
for realistic behavior generation.

Input: survey_responses.csv (from Google Forms/Typeform)
Output: survey_calibration.pkl (used by generate_realistic_behavior.py)
"""

import argparse
import pandas as pd
import numpy as np
import pickle
from pathlib import Path
from typing import Dict, Any

# ==========================================================
# Configuration
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[3]
DATA_DIR = BASE_DIR / "data"
CALIBRATION_DIR = DATA_DIR / "synthetic" / "calibration"

# Input/Output
SURVEY_RESPONSES_CSV = CALIBRATION_DIR / "survey_responses.csv"
SURVEY_CALIBRATION_PKL = CALIBRATION_DIR / "survey_calibration.pkl"


RAW_TO_CANONICAL_COLUMNS = {
    "select your number 1 preference when travelling:": "q2_1_trip_style",
    "when exploring a city, how far from your accommodation are you typically willing to travel for an activity?": "q3_1_exploration_radius",
    "what are your time preferences (please select all the times you're typically active during a trip)?": "q3_2_active_hours",
    "how much does the weather affect your travel plans?": "q5_1_weather",
    "if there is a local event (e.g. festival, concert, market, etc...), how likely are you to attend": "q5_2_events",
    "when browsing places in a travel app, how long do you typically spend viewing each place's details page - for places you're very interested in:": "q6_1_very_interested",
    "when browsing places in a travel app, how long do you typically spend viewing each place's details page - for places you're somewhat interested in:": "q6_1_somewhat_interested",
    "when browsing places in a travel app, how long do you typically spend viewing each place's details page - for places you're not interested in:": "q6_1_not_interested",
    "how often do you check reviews before visiting a place?": "q6_2_review_frequency",
    "what's the minimum average rating you'd accept?": "q6_3_min_rating",
    "when you visit a place that meets your expectations, how do you typically rate it... after a good experience (met expectations):": "q7_1_good_experience",
    "when you visit a place that meets your expectations, how do you typically rate it... after a great experience (exceeded expectations):": "q7_1_great_experience",
    "when you visit a place that meets your expectations, how do you typically rate it... after a poor experience (below expectations):": "q7_1_poor_experience",
    "when a place has features you're specifically looking for, how much does it influence your satisfaction? example: if you love \"outdoor activities\" and a park has tags like \"hiking\", \"scenic views\", \"n": "q8_1_tag_matching",
    "if a place has features you actively dislike/avoid, how much does it hurt your rating? example: you avoid \"crowded\" places, but a popular tourist spot is tagged as \"very crowded\"": "q8_2_negative_tags",
    "how important is it that a place is considered a \"must-see\" destination vs. off-the-beaten-path?": "q9_2_destination_preference",
}

RAW_RANK_COLUMNS = {
    "what are your points of interest categories (rank top 5)? .museums and galleries": "q4_2_rank_museum",
    "what are your points of interest categories (rank top 5)? .historical sites and monuments": "q4_2_rank_historic",
    "what are your points of interest categories (rank top 5)? .parks and gardens": "q4_2_rank_park",
    "what are your points of interest categories (rank top 5)? .beaches and waterfronts": "q4_2_rank_beach",
    "what are your points of interest categories (rank top 5)? .viewpoints and landmarks": "q4_2_rank_viewpoint",
    "what are your points of interest categories (rank top 5)? .markets and shopping districts": "q4_2_rank_shopping",
    "what are your points of interest categories (rank top 5)? .restaurants and cafes": "q4_2_rank_restaurant",
    "what are your points of interest categories (rank top 5)? .bars and nightlife venues": "q4_2_rank_bar",
    "what are your points of interest categories (rank top 5)? .religious/spirtiual sites": "q4_2_rank_church",
    "what are your points of interest categories (rank top 5)? .theatres and entertainment venues": "q4_2_rank_theatre",
    "what are your points of interest categories (rank top 5)? .sport facilities": "q4_2_rank_sports",
    "what are your points of interest categories (rank top 5)? .adventure/outdoor activities": "q4_2_rank_outdoor",
    "what are your points of interest categories (rank top 5)? .spas and wellness centers": "q4_2_rank_wellness",
    "what are your points of interest categories (rank top 5)? .zoos and aquariums": "q4_2_rank_zoo",
    "what are your points of interest categories (rank top 5)? .theme parks and attractions": "q4_2_rank_attraction",
}


def _clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and pd.isna(value):
        return ""
    return str(value).replace("\xa0", " ").replace("\n", " ").strip()


def _canonicalize_text(value: Any) -> str:
    return " ".join(_clean_text(value).lower().split())


def _map_series(responses: pd.Series, mapping: Dict[str, Any]) -> pd.Series:
    normalized_map = {_canonicalize_text(k): v for k, v in mapping.items()}
    return responses.apply(lambda v: normalized_map.get(_canonicalize_text(v), np.nan))


def normalize_survey_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """
    Normalize raw Google Form exports into the internal q* column format.

    This keeps backward compatibility with already-normalized CSVs while also
    allowing raw survey exports to be processed directly.
    """
    df = df.dropna(how="all").copy()

    if "Id" in df.columns:
        df = df[df["Id"].notna()].copy()

    rename_map = {}
    for column in df.columns:
        canon = _canonicalize_text(column)
        if canon in RAW_TO_CANONICAL_COLUMNS:
            rename_map[column] = RAW_TO_CANONICAL_COLUMNS[canon]
        elif canon in RAW_RANK_COLUMNS:
            rename_map[column] = RAW_RANK_COLUMNS[canon]

    if rename_map:
        df = df.rename(columns=rename_map)

    if "q2_1_trip_style" in df.columns:
        trip_style_map = {
            "Culture and History": "Culture & History",
            "Nature and Outdoors": "Nature & Outdoors",
            "Nightlife and Entertainment": "Nightlife & Entertainment",
            "Relaxation and Wellness": "Relaxation & Wellness",
            "Adventure and Sports": "Adventure & Sports",
            "Food and Dining": "Food & Dining",
            "Family-friendly Activities": "Family-friendly Activities",
            "Shopping": "Shopping",
        }
        df["q2_1_trip_style"] = df["q2_1_trip_style"].apply(
            lambda v: trip_style_map.get(_clean_text(v), _clean_text(v)) or np.nan
        )

    rank_value_map = {
        "1st Interest": 1,
        "2nd Interest": 2,
        "3rd Interest": 3,
        "4th interest": 4,
        "5th Interest": 5,
    }
    for column in df.columns:
        if column.startswith("q4_2_rank_"):
            df[column] = _map_series(df[column], rank_value_map)

    return df


# ==========================================================
# Response Mapping Functions
# ==========================================================

def process_trip_style(responses: pd.Series) -> Dict[str, float]:
    """
    Q2.1 Map primary trip style responses to POI category weights.

    Parameters
    ----------
    responses : pandas.Series
        Series of user-selected trip style strings (Q2.1).

    Returns
    -------
    dict
        Mapping of POI category -> average weight (0-1) computed from
        all respondents who selected that trip style.
    """
    # Map trip styles to category weights (0-1)
    style_weights = {
        "Culture & History": {"museum": 1.0, "historic": 1.0, "cultural": 0.9, "gallery": 0.9},
        "Food & Dining": {"restaurant": 1.0, "cafe": 0.9, "food": 1.0, "dining": 0.9},
        "Nature & Outdoors": {"park": 1.0, "nature": 1.0, "outdoor": 0.9, "scenic": 0.8},
        "Shopping": {"shopping": 1.0, "mall": 0.9, "market": 0.8},
        "Nightlife & Entertainment": {"nightlife": 1.0, "bar": 0.9, "entertainment": 0.9, "pub": 0.8},
        "Relaxation & Wellness": {"wellness": 1.0, "accommodation": 0.7, "park": 0.6},
        "Adventure & Sports": {"sports": 1.0, "recreation": 0.9, "outdoor": 0.8},
        "Family-friendly Activities": {"family": 1.0, "park": 0.9, "zoo": 1.0, "attraction": 0.8}
    }
    
    # Aggregate weights across all responses
    category_weights = {}
    
    for style in responses.dropna():
        if style in style_weights:
            for category, weight in style_weights[style].items():
                if category not in category_weights:
                    category_weights[category] = []
                category_weights[category].append(weight)
    
    # Calculate average weight for each category
    result = {}
    for category, weights in category_weights.items():
        result[category] = float(np.mean(weights))
    
    return result


def process_exploration_radius(responses: pd.Series) -> Dict[str, float]:
    """
    Q3.1 Convert exploration radius survey responses to numeric km statistics.

    Parameters
    ----------
    responses : pandas.Series
        Series of textual responses describing exploration radius ranges.

    Returns
    -------
    dict
        Dictionary with `mean`, `std`, and `distribution` (list of km values).
    """
    radius_map = {
        "< 1 km (walking only)": 1,
        "1–3 km (short transit/bike ride)": 2,
        "1-3 km (short public transit/bike ride)": 2,
        "3–5 km": 4,
        "3-5 km (moderate travel acceptable)": 4,
        "5–10 km": 7.5,
        "5-10 km (willing to travel across the city)": 7.5,
        "10+ km (distance not a concern)": 15,
    }
    
    values = _map_series(responses, radius_map).dropna()
    
    return {
        "mean": float(values.mean()),
        "std": float(values.std()),
        "distribution": values.values.tolist()
    }


def process_active_hours(responses_df: pd.DataFrame) -> Dict[str, float]:
    """
    Q3.2 Extract preferred activity time-period probabilities from multi-select answers.

    Parameters
    ----------
    responses_df : pandas.DataFrame
        Full responses DataFrame containing the `q3_2_active_hours` multi-select
        column (pipe-separated values).

    Returns
    -------
    dict
        Mapping of time-period label -> empirical probability.
    """
    time_periods = [
        "6am-9am",
        "9am-12pm",
        "12pm-3pm",
        "3pm-6pm",
        "6pm-9pm",
        "9pm-12am",
        "After 12am"
    ]
    selection_map = {
        "6am–9am": "6am–9am",
        "Early morning (6-9am)": "6am–9am",
        "9am–12pm": "9am–12pm",
        "Late morning (9am-12pm)": "9am–12pm",
        "12pm–3pm": "12pm–3pm",
        "Afternoon (12-3pm)": "12pm–3pm",
        "3pm–6pm": "3pm–6pm",
        "Late Afternoon (3-6pm)": "3pm–6pm",
        "6pm–9pm": "6pm–9pm",
        "Evening (6-9pm)": "6pm–9pm",
        "9pm–12am": "9pm–12am",
        "Night (9pm-12am)": "9pm–12am",
        "After 12am": "After 12am",
        "Late night (after 12am)": "After 12am",
    }
    
    time_probs = {}
    
    # Assuming multi-select column q3_2_active_hours with pipe-separated values
    if "q3_2_active_hours" in responses_df.columns:
        all_selections = []
        for response in responses_df["q3_2_active_hours"].dropna():
            if isinstance(response, str):
                for selection in response.replace("|", ";").split(";"):
                    normalized = selection_map.get(_clean_text(selection))
                    if normalized:
                        all_selections.append(normalized)
        
        total = len(all_selections)
        for period in time_periods:
            count = all_selections.count(period)
            time_probs[period] = count / total if total > 0 else 0.0
    
    return time_probs


def process_poi_category_ranking(responses_df: pd.DataFrame) -> Dict[str, float]:
    """
    Q4.2 Convert ranking questions into category importance weights.

    Parameters
    ----------
    responses_df : pandas.DataFrame
        Responses containing ranking columns like `q4_2_rank_museum`.

    Returns
    -------
    dict
        Mapping category -> normalized weight (0-1), where higher means
        more important based on average rank.
    """
    categories = [
        "museum", "historic", "park", "beach", "viewpoint",
        "shopping", "restaurant", "bar", "church", "theatre",
        "sports", "outdoor", "wellness", "zoo", "attraction"
    ]
    
    category_scores = {}
    
    # Process ranking columns (q4_2_rank_museums, q4_2_rank_parks, etc.)
    for category in categories:
        col_name = f"q4_2_rank_{category}"
        if col_name in responses_df.columns:
            ranks = pd.to_numeric(responses_df[col_name], errors="coerce").dropna()
            if len(ranks) > 0:
                # Convert rank to weight: rank 1 = 1.0, rank 5 = 0.0
                avg_rank = ranks.mean()
                weight = max(0, 1.0 - (avg_rank - 1) / 4)  # Maps 1→1.0, 5→0.0
                category_scores[category] = float(weight)
    
    return category_scores


def process_review_checking(responses_df: pd.DataFrame) -> Dict[str, Any]:
    """
    Q6.2 Extract review-checking behavior and minimum acceptable rating.

    Parameters
    ----------
    responses_df : pandas.DataFrame
        Responses that may contain `q6_2_review_frequency` and
        `q6_3_min_rating` columns.

    Returns
    -------
    dict
        Keys may include `review_check_probability` and
        `min_acceptable_rating` where present.
    """
    result = {}
    
    # Q6.2: Review checking frequency
    if "q6_2_review_frequency" in responses_df.columns:
        freq_map = {
            "Always": 1.0,
            "Always (won't go without checking)": 1.0,
            "Usually": 0.75,
            "Usually (for important decisions)": 0.75,
            "Sometimes": 0.5,
            "Sometimes (for unfamiliar places)": 0.5,
            "Occasionally (For special places)": 0.35,
            "Rarely": 0.25,
            "Rarely (Quick glance at best)": 0.25,
            "Never": 0.0
            ,
            "Never (I don't use reviews)": 0.0,
        }
        values = _map_series(responses_df["q6_2_review_frequency"], freq_map).dropna()
        if len(values) > 0:
            result["review_check_probability"] = float(values.mean())
    
    # Q6.3: Minimum acceptable rating
    if "q6_3_min_rating" in responses_df.columns:
        rating_map = {
            "Any rating": 0.0,
            "Any rating (I'm adventurous)": 0.0,
            "3.0+": 3.0,
            "3.0+ stars": 3.0,
            "3.5+": 3.5,
            "3.5+ stars": 3.5,
            "4.0+": 4.0,
            "4.0+ stars": 4.0,
            "4.5+": 4.5
            ,
            "4.5+ stars": 4.5,
        }
        values = _map_series(responses_df["q6_3_min_rating"], rating_map).dropna()
        if len(values) > 0:
            result["min_acceptable_rating"] = float(values.mean())
    
    return result


def process_destination_preference(responses: pd.Series) -> Dict[str, float]:
    """
    Q9.2: Popular vs hidden destinations preference.
    Returns weight for POI popularity_score influence.
    """
    pref_map = {
        "Only famous destinations": 1.0,
        "Prefer popular places but open to hidden gems": 0.7,
        "I prefer well-known destinations but open to hidden gems": 0.7,
        "Balanced mix": 0.5,
        "Balanced mix of both": 0.5,
        "Prefer lesser-known places": 0.3,
        "I prefer lesser-known places": 0.3,
        "Avoid tourist hotspots": 0.0,
        "I actively avoid tourist hotspots": 0.0,
    }
    
    values = _map_series(responses, pref_map).dropna()
    
    return {
        "popularity_preference": float(values.mean()),
        "std": float(values.std()) if len(values) > 1 else 0.0
    }


def process_dwell_time(responses_df: pd.DataFrame) -> Dict[str, Any]:
    """
    Q6.1 Convert browsing time/interest-level survey responses into dwell-time
    distributions suitable for sampling.

    Parameters
    ----------
    responses_df : pandas.DataFrame
        Responses containing `q6_1_*` columns for different interest levels.

    Returns
    -------
    dict
        Mapping interest-level -> {"ranges":..., "probabilities":...}
    """
    time_map = {
        # Very interested
        "Quick glance (< 10 seconds)": (5, 10),
        "Brief look (10-30 seconds)": (10, 30),
        "Thorough review (30-60 seconds)": (30, 60),
        "Detailed research (1-2 minutes)": (60, 120),
        "Deep dive (2+ minutes - reading all reviews, checking photos, maps)": (120, 240),
        "Deep dive (2+ minutes - read lots of reviews, check photos and maps)": (120, 240),
        
        # Somewhat interested
        "Medium browse (30-60 seconds)": (30, 60),
        "Detailed review (1-2 minutes)": (60, 120),
        
        # Not interested
        "Instant skip (< 5 seconds)": (1, 5),
        "Quick glance (5-10 seconds)": (5, 10),
        "Brief look (10-20 seconds)": (10, 20),
    }
    canonical_response_map = {
        "Quick glance (< 10 seconds)": "Quick glance (< 10 seconds)",
        "Brief look (10-30 seconds)": "Brief look (10-30 seconds)",
        "Thorough review (30-60 seconds)": "Thorough review (30-60 seconds)",
        "Detailed research (1-2 minutes)": "Detailed research (1-2 minutes)",
        "Deep dive (2+ minutes - reading all reviews, checking photos, maps)": "Deep dive (2+ minutes - reading all reviews, checking photos, maps)",
        "Deep dive (2+ minutes - read lots of reviews, check photos and maps)": "Deep dive (2+ minutes - reading all reviews, checking photos, maps)",
        "Medium browse (30-60 seconds)": "Medium browse (30-60 seconds)",
        "Detailed review (1-2 minutes)": "Detailed review (1-2 minutes)",
        "Instant skip (< 5 seconds)": "Instant skip (< 5 seconds)",
        "Quick glance (5-10 seconds)": "Quick glance (5-10 seconds)",
        "Brief look (10-20 seconds)": "Brief look (10-20 seconds)",
    }
    
    # Process each interest level separately
    result = {}
    
    if "q6_1_very_interested" in responses_df.columns:
        very_interested = (
            responses_df["q6_1_very_interested"]
            .apply(lambda v: canonical_response_map.get(_clean_text(v), _clean_text(v)))
            .value_counts(normalize=True)
        )
        result["very_interested"] = {
            "ranges": time_map,
            "probabilities": very_interested.to_dict()
        }
    
    if "q6_1_somewhat_interested" in responses_df.columns:
        somewhat = (
            responses_df["q6_1_somewhat_interested"]
            .apply(lambda v: canonical_response_map.get(_clean_text(v), _clean_text(v)))
            .value_counts(normalize=True)
        )
        result["somewhat_interested"] = {
            "ranges": time_map,
            "probabilities": somewhat.to_dict()
        }
    
    if "q6_1_not_interested" in responses_df.columns:
        not_interested = (
            responses_df["q6_1_not_interested"]
            .apply(lambda v: canonical_response_map.get(_clean_text(v), _clean_text(v)))
            .value_counts(normalize=True)
        )
        result["not_interested"] = {
            "ranges": time_map,
            "probabilities": not_interested.to_dict()
        }
    
    return result


def process_rating_behavior(responses_df: pd.DataFrame) -> Dict[str, Any]:
    """
    Q7.1 Extract rating distribution patterns for different experience descriptors.

    Parameters
    ----------
    responses_df : pandas.DataFrame
        Survey responses with rating behavior questions.

    Returns
    -------
    dict
        Mapping experience type (good/great/poor) to rating probability
        distributions used by the simulator.
    """
    rating_behavior = {}

    def observed_or_default(
        counts: pd.Series,
        options: list[str],
        default: float,
    ) -> float:
        observed = sum(counts.get(option, 0.0) for option in options)
        return float(observed if observed > 0 else default)
    
    # Good experience rating distribution
    if "q7_1_good_experience" in responses_df.columns:
        good_exp = responses_df["q7_1_good_experience"].apply(_clean_text).value_counts(normalize=True)
        rating_behavior["good_experience"] = {
            "3 stars": observed_or_default(
                good_exp,
                ["3 stars", "3 stars (it was okay)"],
                0.15,
            ),
            "4 stars": observed_or_default(
                good_exp,
                ["4 stars", "4 stars (it was good)"],
                0.60,
            ),
            "5 stars": observed_or_default(
                good_exp,
                ["5 stars", "5 stars (it met my expectations)"],
                0.25,
            ),
        }
    
    # Great experience rating
    if "q7_1_great_experience" in responses_df.columns:
        great_exp = responses_df["q7_1_great_experience"].apply(_clean_text).value_counts(normalize=True)
        rating_behavior["great_experience"] = {
            "4 stars": observed_or_default(
                great_exp,
                ["4 stars", "4 stars (very good)", "4 stars (it was very good)"],
                0.20,
            ),
            "5 stars": observed_or_default(
                great_exp,
                ["5 stars", "5 stars (excellent)"],
                0.80,
            ),
        }
    
    # Poor experience rating
    if "q7_1_poor_experience" in responses_df.columns:
        poor_exp = responses_df["q7_1_poor_experience"].apply(_clean_text).value_counts(normalize=True)
        rating_behavior["poor_experience"] = {
            "1 star": observed_or_default(
                poor_exp,
                ["1 star", "1 star (terrible)"],
                0.30,
            ),
            "2 stars": observed_or_default(
                poor_exp,
                ["2 stars", "2 stars (disappointing)"],
                0.50,
            ),
            "3 stars": observed_or_default(
                poor_exp,
                ["3 stars", "3 stars (mediocre)"],
                0.20,
            ),
        }
    
    return rating_behavior


def process_tag_matching_influence(responses: pd.Series) -> Dict[str, float]:
    """
    Q8.1 Convert qualitative tag-matching influence responses into numeric weights.

    Parameters
    ----------
    responses : pandas.Series
        Series of responses mapping to pre-defined influence scores.

    Returns
    -------
    dict
        Contains `mean`, `std`, and `distribution` list of numeric values.
    """
    influence_map = {
        "Minimal influence (I rate based on overall experience)": 0.1,
        "Some influence (I appreciate matching features)": 0.3,
        "Moderate influence (Important factor in my rating)": 0.5,
        "Strong influence (Major factor in satisfaction)": 0.7,
        "Critical influence (I mainly care about matching features)": 1.0
    }
    
    values = _map_series(responses, influence_map).dropna()
    
    return {
        "mean": float(values.mean()),
        "std": float(values.std()),
        "distribution": values.values.tolist()
    }


def process_negative_tag_penalty(responses: pd.Series) -> Dict[str, float]:
    """
    Q8.2 Convert negative tag sensitivity responses into numeric penalty values.

    Parameters
    ----------
    responses : pandas.Series
        Series of responses mapping to penalty scores.

    Returns
    -------
    dict
        Contains `mean`, `std`, and `distribution`.
    """
    penalty_map = {
        "Doesn't matter (I can overlook it)": 0.0,
        "Slight penalty (Minor annoyance)": -0.2,
        "Moderate penalty (Reduces enjoyment)": -0.5,
        "Significant penalty (Major drawback)": -0.8,
        "Deal breaker (Would rate very poorly)": -1.5
    }
    
    values = _map_series(responses, penalty_map).dropna()
    
    return {
        "mean": float(values.mean()),
        "std": float(values.std()),
        "distribution": values.values.tolist()
    }


def process_weather_sensitivity(responses: pd.Series) -> Dict[str, float]:
    """
    Q5.1 Convert survey responses about weather influence into numeric sensitivity.

    Parameters
    ----------
    responses : pandas.Series
        Responses mapping to predefined numeric sensitivity values.

    Returns
    -------
    dict
        Contains `mean` and `std` of sensitivity across respondents.
    """
    weather_map = {
        "Not at all (I go regardless of weather)": 0.0,
        "Not at all (I go regardless of the weather)": 0.0,
        "Slightly (I might adjust but still go out)": 0.25,
        "Moderately (I choose indoor vs outdoor based on weather)": 0.5,
        "Moderately (I choose indoor vs outdoor activities based on weather)": 0.5,
        "Significantly (Bad weather keeps me indoors)": 0.75,
        "Significantly (Bad weather keeps me indoors only)": 0.75,
        "Completely (Weather dictates my entire day)": 1.0,
        "Very significantly (Weather dictates my entire day, including not going at all)": 1.0,
    }
    
    values = _map_series(responses, weather_map).dropna()
    
    return {
        "mean": float(values.mean()),
        "std": float(values.std())
    }


def process_event_interest(responses: pd.Series) -> Dict[str, float]:
    """
    Q5.2 Convert event-interest responses into a numeric boost multiplier.

    Parameters
    ----------
    responses : pandas.Series
        Series of event-interest responses.

    Returns
    -------
    dict
        Contains `mean` and `std` for event interest.
    """
    event_map = {
        "Very unlikely (I prefer my planned itinerary)": 0.0,
        "Unlikely (Only if it's highly relevant)": 0.25,
        "Somewhat unlikely (Only if it's highly relevant)": 0.25,
        "Neutral (Might check it out)": 0.5,
        "Neither likely nor unlikely (Might check it out)": 0.5,
        "Likely (I enjoy spontaneous events)": 0.75,
        "Somewhat likely (I enjoy spontaneous events)": 0.75,
        "Very likely (Events are highlights of my trips)": 1.0
    }
    
    values = _map_series(responses, event_map).dropna()
    
    return {
        "mean": float(values.mean()),
        "std": float(values.std())
    }


# ==========================================================
# Main Processing Function
# ==========================================================
def process_survey_responses(csv_path: Path) -> Dict[str, Any]:
    """
    Process survey responses CSV and generate calibration parameters used
    by the synthetic behavior generator.

    Parameters
    ----------
    csv_path : pathlib.Path
        Path to the CSV file exported from the survey platform.

    Returns
    -------
    dict
        Calibration dictionary containing derived distributions, weights,
        and metadata (response_count, timestamp).
    """
    print("=" * 70)
    print("[INFO] PROCESSING SURVEY RESPONSES")
    print("=" * 70)
    
    # Load responses. Google Form exports sometimes include BOM and extra
    # whitespace/newlines in headers, so normalize before feature extraction.
    df = pd.read_csv(csv_path, encoding="utf-8-sig")
    df = normalize_survey_dataframe(df)
    print(f"\n[SUCCESS] Loaded {len(df)} valid survey responses")
    
    calibration = {
        "response_count": len(df),
        "timestamp": pd.Timestamp.now().isoformat(),
    }
    
    # Process each survey section
    print("\n[INFO] Processing responses...")
    
    # Q2.1: Trip style → category weights
    if "q2_1_trip_style" in df.columns:
        calibration["trip_style_weights"] = process_trip_style(df["q2_1_trip_style"])
        print(f"   [SUCCESS] Trip style weights: {len(calibration['trip_style_weights'])} categories")
    
    # Q3.1: Exploration radius
    if "q3_1_exploration_radius" in df.columns:
        calibration["exploration_radius"] = process_exploration_radius(df["q3_1_exploration_radius"])
        print(f"   [SUCCESS] Exploration radius: {calibration['exploration_radius']['mean']:.1f} km (avg)")
    
    # Q3.2: Active hours
    active_hours = process_active_hours(df)
    if active_hours:
        calibration["active_hours"] = active_hours
        print(f"   [SUCCESS] Active hours distribution extracted")
    
    # Q4.2: POI category ranking
    poi_rankings = process_poi_category_ranking(df)
    if poi_rankings:
        calibration["poi_category_rankings"] = poi_rankings
        print(f"   [SUCCESS] POI category rankings: {len(poi_rankings)} categories ranked")
    
    # Q5.1: Weather sensitivity
    if "q5_1_weather" in df.columns:
        calibration["weather_sensitivity"] = process_weather_sensitivity(df["q5_1_weather"])
        print(f"   [SUCCESS] Weather sensitivity: {calibration['weather_sensitivity']['mean']:.2f}")
    
    # Q5.2: Event interest
    if "q5_2_events" in df.columns:
        calibration["event_interest"] = process_event_interest(df["q5_2_events"])
        print(f"   [SUCCESS] Event interest: {calibration['event_interest']['mean']:.2f}")
    
    # Q6.1: Dwell time (app browsing)
    dwell_time = process_dwell_time(df)
    if dwell_time:
        calibration["dwell_time"] = dwell_time
        print(f"   [SUCCESS] Dwell time distributions calibrated")
    
    # Q6.2 & Q6.3: Review checking behavior
    review_behavior = process_review_checking(df)
    if review_behavior:
        calibration["review_behavior"] = review_behavior
        print(f"   [SUCCESS] Review checking behavior extracted")
    
    # Q7.1: Rating behavior (CRITICAL for fuzzy logic)
    rating_behavior = process_rating_behavior(df)
    if rating_behavior:
        calibration["rating_behavior"] = rating_behavior
        print(f"   [SUCCESS] Rating behavior patterns extracted")
    
    # Q8.1: Tag matching influence
    if "q8_1_tag_matching" in df.columns:
        calibration["tag_match_influence"] = process_tag_matching_influence(df["q8_1_tag_matching"])
        print(f"   [SUCCESS] Tag matching weight: {calibration['tag_match_influence']['mean']:.2f}")
    
    # Q8.2: Negative tag penalty
    if "q8_2_negative_tags" in df.columns:
        calibration["negative_tag_penalty"] = process_negative_tag_penalty(df["q8_2_negative_tags"])
        print(f"   [SUCCESS] Negative tag penalty: {calibration['negative_tag_penalty']['mean']:.2f}")
    
    # Q9.2: Popular vs hidden destinations
    if "q9_2_destination_preference" in df.columns:
        calibration["destination_preference"] = process_destination_preference(df["q9_2_destination_preference"])
        print(f"   [SUCCESS] Destination preference: {calibration['destination_preference']['popularity_preference']:.2f}")
    
    return calibration


def save_calibration(calibration: Dict[str, Any], output_path: Path):
    """Save calibration parameters to pickle file."""
    with open(output_path, "wb") as f:
        pickle.dump(calibration, f)
    print(f"\n[SUCCESS] Saved calibration → {output_path}")


# ==========================================================
# Example: Generate Default Calibration (if no survey data)
# ==========================================================
def generate_default_calibration() -> Dict[str, Any]:
    """
    Generate sensible defaults when survey data is not available.
    Based on typical user behavior patterns.
    """
    return {
        "response_count": 0,
        "timestamp": pd.Timestamp.now().isoformat(),
        "is_default": True,
        
        "exploration_radius": {
            "mean": 5.0,
            "std": 3.0,
            "distribution": [1, 2, 4, 7.5, 15]
        },
        
        "dwell_time": {
            "very_interested": {
                "ranges": {
                    "Thorough review (30-60 seconds)": (30, 60),
                    "Detailed research (1-2 minutes)": (60, 120),
                },
                "probabilities": {
                    "Thorough review (30-60 seconds)": 0.6,
                    "Detailed research (1-2 minutes)": 0.4
                }
            },
            "somewhat_interested": {
                "ranges": {
                    "Brief look (10-30 seconds)": (10, 30),
                    "Medium browse (30-60 seconds)": (30, 60),
                },
                "probabilities": {
                    "Brief look (10-30 seconds)": 0.7,
                    "Medium browse (30-60 seconds)": 0.3
                }
            },
            "not_interested": {
                "ranges": {
                    "Quick glance (5-10 seconds)": (5, 10),
                },
                "probabilities": {
                    "Quick glance (5-10 seconds)": 1.0
                }
            }
        },
        
        "rating_behavior": {
            "good_experience": {
                "3 stars": 0.15,
                "4 stars": 0.60,
                "5 stars": 0.25
            },
            "great_experience": {
                "4 stars": 0.20,
                "5 stars": 0.80
            },
            "poor_experience": {
                "1 star": 0.30,
                "2 stars": 0.50,
                "3 stars": 0.20
            }
        },
        
        "tag_match_influence": {
            "mean": 0.5,
            "std": 0.2,
            "distribution": [0.3, 0.5, 0.5, 0.7, 0.5]
        },
        
        "negative_tag_penalty": {
            "mean": -0.5,
            "std": 0.3,
            "distribution": [-0.2, -0.5, -0.5, -0.8, -0.5]
        },
        
        "weather_sensitivity": {
            "mean": 0.5,
            "std": 0.25
        },
        
        "event_interest": {
            "mean": 0.5,
            "std": 0.25
        }
    }


# ==========================================================
# Main Execution
# ==========================================================
if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Process survey responses into survey calibration data."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=SURVEY_RESPONSES_CSV,
        help="Path to the survey CSV export.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=SURVEY_CALIBRATION_PKL,
        help="Path to write the calibration pickle.",
    )
    args = parser.parse_args()

    if args.input.exists():
        # Process real survey data
        calibration = process_survey_responses(args.input)
    else:
        # Generate defaults
        print(
            f"[WARNING] Survey responses not found at {args.input}. "
            "Generating default calibration..."
        )
        calibration = generate_default_calibration()
    
    # Save
    save_calibration(calibration, args.output)
    
    print("\n" + "=" * 70)
    print("[SUCCESS] SURVEY CALIBRATION COMPLETE")
    print("=" * 70)
    print(f"\nCalibration parameters saved to:")
    print(f"  {args.output}")
    print(f"\nThis file will be used by generate_realistic_behavior.py")
    print("=" * 70)
