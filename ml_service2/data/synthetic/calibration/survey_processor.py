"""
SmartTravel - Survey Response Processor
----------------------------------------
Processes survey responses and converts them to calibration parameters
for realistic behavior generation.

Input: survey_responses.csv (from Google Forms/Typeform)
Output: survey_calibration.pkl (used by generate_realistic_behavior.py)
"""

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
        "3–5 km": 4,
        "5–10 km": 7.5,
        "10+ km (distance not a concern)": 15
    }
    
    values = responses.map(radius_map).dropna()
    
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
        "6am–9am",
        "9am–12pm",
        "12pm–3pm",
        "3pm–6pm",
        "6pm–9pm",
        "9pm–12am",
        "After 12am"
    ]
    
    time_probs = {}
    
    # Assuming multi-select column q3_2_active_hours with pipe-separated values
    if "q3_2_active_hours" in responses_df.columns:
        all_selections = []
        for response in responses_df["q3_2_active_hours"].dropna():
            if isinstance(response, str):
                all_selections.extend(response.split("|"))
        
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
            ranks = responses_df[col_name].dropna()
            if len(ranks) > 0:
                # Convert rank to weight: rank 1 = 1.0, rank 5 = 0.2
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
            "Usually": 0.75,
            "Sometimes": 0.5,
            "Rarely": 0.25,
            "Never": 0.0
        }
        values = responses_df["q6_2_review_frequency"].map(freq_map).dropna()
        if len(values) > 0:
            result["review_check_probability"] = float(values.mean())
    
    # Q6.3: Minimum acceptable rating
    if "q6_3_min_rating" in responses_df.columns:
        rating_map = {
            "Any rating": 0.0,
            "3.0+": 3.0,
            "3.5+": 3.5,
            "4.0+": 4.0,
            "4.5+": 4.5
        }
        values = responses_df["q6_3_min_rating"].map(rating_map).dropna()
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
        "Balanced mix": 0.5,
        "Prefer lesser-known places": 0.3,
        "Avoid tourist hotspots": 0.0
    }
    
    values = responses.map(pref_map).dropna()
    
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
        
        # Somewhat interested
        "Medium browse (30-60 seconds)": (30, 60),
        "Detailed review (1-2 minutes)": (60, 120),
        
        # Not interested
        "Instant skip (< 5 seconds)": (1, 5),
        "Quick glance (5-10 seconds)": (5, 10),
        "Brief look (10-20 seconds)": (10, 20),
    }
    
    # Process each interest level separately
    result = {}
    
    if "q6_1_very_interested" in responses_df.columns:
        very_interested = responses_df["q6_1_very_interested"].value_counts(normalize=True)
        result["very_interested"] = {
            "ranges": time_map,
            "probabilities": very_interested.to_dict()
        }
    
    if "q6_1_somewhat_interested" in responses_df.columns:
        somewhat = responses_df["q6_1_somewhat_interested"].value_counts(normalize=True)
        result["somewhat_interested"] = {
            "ranges": time_map,
            "probabilities": somewhat.to_dict()
        }
    
    if "q6_1_not_interested" in responses_df.columns:
        not_interested = responses_df["q6_1_not_interested"].value_counts(normalize=True)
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
    
    # Good experience rating distribution
    if "q7_1_good_experience" in responses_df.columns:
        good_exp = responses_df["q7_1_good_experience"].value_counts(normalize=True)
        rating_behavior["good_experience"] = {
            "3 stars": good_exp.get("3 stars (it was okay)", 0.15),
            "4 stars": good_exp.get("4 stars (it was good)", 0.60),
            "5 stars": good_exp.get("5 stars (it met my expectations)", 0.25)
        }
    
    # Great experience rating
    if "q7_1_great_experience" in responses_df.columns:
        great_exp = responses_df["q7_1_great_experience"].value_counts(normalize=True)
        rating_behavior["great_experience"] = {
            "4 stars": great_exp.get("4 stars (very good)", 0.20),
            "5 stars": great_exp.get("5 stars (excellent)", 0.80)
        }
    
    # Poor experience rating
    if "q7_1_poor_experience" in responses_df.columns:
        poor_exp = responses_df["q7_1_poor_experience"].value_counts(normalize=True)
        rating_behavior["poor_experience"] = {
            "1 star": poor_exp.get("1 star (terrible)", 0.30),
            "2 stars": poor_exp.get("2 stars (disappointing)", 0.50),
            "3 stars": poor_exp.get("3 stars (mediocre)", 0.20)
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
    
    values = responses.map(influence_map).dropna()
    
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
    
    values = responses.map(penalty_map).dropna()
    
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
        "Slightly (I might adjust but still go out)": 0.25,
        "Moderately (I choose indoor vs outdoor based on weather)": 0.5,
        "Significantly (Bad weather keeps me indoors)": 0.75,
        "Completely (Weather dictates my entire day)": 1.0
    }
    
    values = responses.map(weather_map).dropna()
    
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
        "Neutral (Might check it out)": 0.5,
        "Likely (I enjoy spontaneous events)": 0.75,
        "Very likely (Events are highlights of my trips)": 1.0
    }
    
    values = responses.map(event_map).dropna()
    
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
    
    # Load responses
    df = pd.read_csv(csv_path)
    print(f"\n[SUCCESS] Loaded {len(df)} survey responses")
    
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
    if SURVEY_RESPONSES_CSV.exists():
        # Process real survey data
        calibration = process_survey_responses(SURVEY_RESPONSES_CSV)
    else:
        # Generate defaults
        print("[WARNING] No survey responses found. Generating default calibration...")
        calibration = generate_default_calibration()
    
    # Save
    save_calibration(calibration, SURVEY_CALIBRATION_PKL)
    
    print("\n" + "=" * 70)
    print("[SUCCESS] SURVEY CALIBRATION COMPLETE")
    print("=" * 70)
    print(f"\nCalibration parameters saved to:")
    print(f"  {SURVEY_CALIBRATION_PKL}")
    print(f"\nThis file will be used by generate_realistic_behavior.py")
    print("=" * 70)
