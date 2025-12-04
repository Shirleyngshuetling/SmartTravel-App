"""
SmartTravel - Survey Calibration Loader
----------------------------------------
Loads survey calibration parameters for behavior generation.
Compatible with new survey questionnaire structure.
"""

import pickle
from pathlib import Path
from typing import Dict, Any, Optional
import random

BASE_DIR = Path(__file__).resolve().parents[3]
DATA_DIR = BASE_DIR / "data"
CALIBRATION_DIR = DATA_DIR / "synthetic" / "calibration"

SURVEY_CALIBRATION_PKL = CALIBRATION_DIR / "survey_calibration.pkl"


def load_survey_weights() -> Optional[Dict[str, Any]]:
    """
    Load survey calibration parameters.
    
    Returns:
        Dictionary with calibration parameters, or None if not available
    """
    if not SURVEY_CALIBRATION_PKL.exists():
        print("⚠️ No survey calibration found → running simulator WITHOUT calibration.")
        return None
    
    try:
        with open(SURVEY_CALIBRATION_PKL, "rb") as f:
            calibration = pickle.load(f)
        
        if calibration.get("is_default", False):
            print("📊 Using DEFAULT survey calibration (no real responses yet)")
        else:
            print(f"📊 Using survey calibration from {calibration['response_count']} responses")
        
        return calibration
    except Exception as e:
        print(f"⚠️ Failed to load survey calibration: {e}")
        return None


def get_exploration_radius(survey: Optional[Dict], user_persona: str, default: float = 5.0) -> float:
    """Get exploration radius from survey or use default."""
    import numpy as np
    
    if survey and "exploration_radius" in survey:
        # Sample from survey distribution
        if "distribution" in survey["exploration_radius"]:
            return float(np.random.choice(survey["exploration_radius"]["distribution"]))
        return survey["exploration_radius"]["mean"]
    return default


def get_tag_match_weight(survey: Optional[Dict], default: float = 0.5) -> float:
    """Get tag matching importance weight from survey (Q8.1)."""
    import numpy as np
    
    if survey and "tag_match_influence" in survey:
        if "distribution" in survey["tag_match_influence"]:
            return float(np.random.choice(survey["tag_match_influence"]["distribution"]))
        return survey["tag_match_influence"]["mean"]
    return default


def get_negative_tag_penalty(survey: Optional[Dict], default: float = -0.5) -> float:
    """Get negative tag penalty from survey (Q8.2)."""
    import numpy as np
    
    if survey and "negative_tag_penalty" in survey:
        if "distribution" in survey["negative_tag_penalty"]:
            return float(np.random.choice(survey["negative_tag_penalty"]["distribution"]))
        return survey["negative_tag_penalty"]["mean"]
    return default


def get_weather_sensitivity(survey: Optional[Dict], default: float = 0.5) -> float:
    """Get weather sensitivity from survey (Q5.1)."""
    if survey and "weather_sensitivity" in survey:
        return survey["weather_sensitivity"]["mean"]
    return default


def get_event_boost(survey: Optional[Dict], default: float = 0.5) -> float:
    """Get event interest boost from survey (Q5.2)."""
    if survey and "event_interest" in survey:
        return survey["event_interest"]["mean"]
    return default


def get_trip_style_weight(survey: Optional[Dict], category: str, default: float = 0.5) -> float:
    """Get category weight from trip style preferences (Q2.1)."""
    if survey and "trip_style_weights" in survey:
        return survey["trip_style_weights"].get(category, default)
    return default


def get_poi_ranking_weight(survey: Optional[Dict], category: str, default: float = 0.5) -> float:
    """Get POI category importance from rankings (Q4.2)."""
    if survey and "poi_category_rankings" in survey:
        return survey["poi_category_rankings"].get(category, default)
    return default


def get_review_check_probability(survey: Optional[Dict], default: float = 0.75) -> float:
    """Get probability that user checks reviews (Q6.2)."""
    if survey and "review_behavior" in survey:
        return survey["review_behavior"].get("review_check_probability", default)
    return default


def get_min_acceptable_rating(survey: Optional[Dict], default: float = 3.5) -> float:
    """Get minimum acceptable POI rating from survey (Q6.3)."""
    if survey and "review_behavior" in survey:
        return survey["review_behavior"].get("min_acceptable_rating", default)
    return default


def get_popularity_preference(survey: Optional[Dict], default: float = 0.5) -> float:
    """Get preference for popular vs hidden destinations (Q9.2)."""
    if survey and "destination_preference" in survey:
        return survey["destination_preference"].get("popularity_preference", default)
    return default


def get_preferred_time_periods(survey: Optional[Dict]) -> Dict[str, float]:
    """Get active hour probabilities from survey (Q3.2)."""
    if survey and "active_hours" in survey:
        return survey["active_hours"]
    # Default distribution (balanced across day)
    return {
        "6am–9am": 0.1,
        "9am–12pm": 0.2,
        "12pm–3pm": 0.2,
        "3pm–6pm": 0.2,
        "6pm–9pm": 0.2,
        "9pm–12am": 0.1,
        "After 12am": 0.0
    }


def sample_dwell_time(survey: Optional[Dict], interest_level: str = "somewhat_interested") -> int:
    """
    Sample dwell time (seconds) based on interest level (Q6.1).
    
    Args:
        survey: Survey calibration dict
        interest_level: 'very_interested', 'somewhat_interested', or 'not_interested'
        
    Returns:
        Dwell time in seconds
    """
    import numpy as np
    
    if survey and "dwell_time" in survey and interest_level in survey["dwell_time"]:
        dwell_config = survey["dwell_time"][interest_level]
        
        # Sample a time range based on probabilities
        if "probabilities" in dwell_config and "ranges" in dwell_config:
            time_ranges = list(dwell_config["ranges"].keys())
            probs = [dwell_config["probabilities"].get(r, 0) for r in time_ranges]
            
            # Normalize probabilities
            prob_sum = sum(probs)
            if prob_sum > 0:
                probs = [p / prob_sum for p in probs]
            else:
                probs = [1.0 / len(probs)] * len(probs)
            
            # Choose time range
            chosen_range = np.random.choice(time_ranges, p=probs)
            min_time, max_time = dwell_config["ranges"][chosen_range]
            
            # Sample within range
            return int(random.uniform(min_time, max_time))
    
    # Fallback defaults
    defaults = {
        "very_interested": (60, 120),
        "somewhat_interested": (20, 60),
        "not_interested": (5, 15)
    }
    
    min_time, max_time = defaults.get(interest_level, (20, 60))
    return int(random.uniform(min_time, max_time))


# Backwards compatibility
if __name__ == "__main__":
    calib = load_survey_weights()
    if calib:
        print("\n📊 Survey Calibration Loaded:")
        for k, v in calib.items():
            if isinstance(v, dict) and len(str(v)) < 100:
                print(f"   {k} = {v}")
            elif isinstance(v, (int, float, str)):
                print(f"   {k} = {v}")
            else:
                print(f"   {k} = <complex object>")
    else:
        print("\n⚠️ No survey calibration available")
