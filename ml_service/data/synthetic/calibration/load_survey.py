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
        print("[WARNING] No survey calibration found → running simulator WITHOUT calibration.")
        return None
    
    try:
        with open(SURVEY_CALIBRATION_PKL, "rb") as f:
            calibration = pickle.load(f)
        
        if calibration.get("is_default", False):
            print("[INFO] Using DEFAULT survey calibration (no real responses yet)")
        else:
            print(f"[INFO] Using survey calibration from {calibration['response_count']} responses")
        
        return calibration
    except Exception as e:
        print(f"[WARNING] Failed to load survey calibration: {e}")
        return None


def get_exploration_radius(survey: Optional[Dict], user_persona: str, default: float = 5.0) -> float:
    """
    Get exploration radius for a user persona.

    The survey can either provide a pre-computed mean radius or a
    distribution to sample from. If a distribution is present a value
    is sampled using NumPy's random choice; otherwise the mean is used.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary (may contain `exploration_radius`).
    user_persona : str
        Identifier for the user persona (kept for future persona-specific
        sampling; not used in current implementation).
    default : float
        Default radius (km) to return when survey data is not available.

    Returns
    -------
    float
        Exploration radius in kilometers.
    """
    import numpy as np

    if survey and "exploration_radius" in survey:
        # If the survey contains an explicit distribution, sample from it
        dist = survey["exploration_radius"]
        if isinstance(dist, dict) and "distribution" in dist:
            return float(np.random.choice(dist["distribution"]))
        # Otherwise, return the reported mean if present
        return float(dist.get("mean", default))

    return default


def get_tag_match_weight(survey: Optional[Dict], default: float = 0.5) -> float:
    """
    Tag matching importance weight.

    This controls how much a user's tag/preferences influence the scoring
    of POIs (higher = stronger preference matching). Survey responses may
    include either a distribution to sample from or a mean value.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary.
    default : float
        Default weight to use when survey data is missing.

    Returns
    -------
    float
        Tag match weight (typically in range 0-1).
    """
    import numpy as np

    if survey and "tag_match_influence" in survey:
        cfg = survey["tag_match_influence"]
        if isinstance(cfg, dict) and "distribution" in cfg:
            return float(np.random.choice(cfg["distribution"]))
        return float(cfg.get("mean", default))

    return default


def get_negative_tag_penalty(survey: Optional[Dict], default: float = -0.5) -> float:
    """
    Negative tag penalty used to penalize POIs with conflicting tags.

    Survey may provide either a mean penalty or a distribution. Returns
    a negative float (e.g., -0.5) representing the penalty applied to
    score when negative tags are present.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary.
    default : float
        Fallback penalty when no survey data is available.

    Returns
    -------
    float
        Negative penalty value.
    """
    import numpy as np

    if survey and "negative_tag_penalty" in survey:
        cfg = survey["negative_tag_penalty"]
        if isinstance(cfg, dict) and "distribution" in cfg:
            return float(np.random.choice(cfg["distribution"]))
        return float(cfg.get("mean", default))

    return default


def get_weather_sensitivity(survey: Optional[Dict], default: float = 0.5) -> float:
    """
    Weather sensitivity value from survey.

    Indicates how strongly weather affects a user's willingness to visit
    POIs (0 = insensitive, 1 = highly sensitive). If not provided in
    survey, the default value is returned.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary.
    default : float
        Fallback sensitivity value.

    Returns
    -------
    float
        Weather sensitivity.
    """
    if survey and "weather_sensitivity" in survey:
        return float(survey["weather_sensitivity"].get("mean", default))
    return default


def get_event_boost(survey: Optional[Dict], default: float = 0.5) -> float:
    """
    Event interest boost from survey.

    Used to increase scores for POIs that are events when a user has
    indicated interest in events.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary.
    default : float
        Fallback boost when survey data is missing.

    Returns
    -------
    float
        Multiplicative or additive boost value (implementation uses mean).
    """
    if survey and "event_interest" in survey:
        return float(survey["event_interest"].get("mean", default))
    return default


def get_trip_style_weight(survey: Optional[Dict], category: str, default: float = 0.5) -> float:
    """
    Weight for a POI category derived from the user's trip style.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary (may contain `trip_style_weights`).
    category : str
        Category name to lookup (e.g., 'museum', 'restaurant').
    default : float
        Fallback weight when category is not present.

    Returns
    -------
    float
        Weight for the category (0-1).
    """
    if survey and "trip_style_weights" in survey:
        return float(survey["trip_style_weights"].get(category, default))
    return default


def get_poi_ranking_weight(survey: Optional[Dict], category: str, default: float = 0.5) -> float:
    """
    POI category importance derived from ranking questions.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary (may contain `poi_category_rankings`).
    category : str
        Category to query.
    default : float
        Fallback value if category absent.

    Returns
    -------
    float
        Importance weight for the category.
    """
    if survey and "poi_category_rankings" in survey:
        return float(survey["poi_category_rankings"].get(category, default))
    return default


def get_review_check_probability(survey: Optional[Dict], default: float = 0.75) -> float:
    """
    Probability that the user checks reviews before visiting a POI.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary (may contain `review_behavior`).
    default : float
        Fallback probability.

    Returns
    -------
    float
        Probability in range 0-1.
    """
    if survey and "review_behavior" in survey:
        return float(survey["review_behavior"].get("review_check_probability", default))
    return default


def get_min_acceptable_rating(survey: Optional[Dict], default: float = 3.5) -> float:
    """
    Minimum acceptable POI rating as reported in the survey.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary (may contain `review_behavior`).
    default : float
        Fallback minimum rating.

    Returns
    -------
    float
        Minimum acceptable rating (e.g., 3.5).
    """
    if survey and "review_behavior" in survey:
        return float(survey["review_behavior"].get("min_acceptable_rating", default))
    return default


def get_popularity_preference(survey: Optional[Dict], default: float = 0.5) -> float:
    """
    Preference for popular versus hidden destinations.

    Higher values indicate a preference for popular, well-known places.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary.
    default : float
        Fallback preference value.

    Returns
    -------
    float
        Popularity preference (0-1).
    """
    if survey and "destination_preference" in survey:
        return float(survey["destination_preference"].get("popularity_preference", default))
    return default


def get_preferred_time_periods(survey: Optional[Dict]) -> Dict[str, float]:
    """
    Active hour probability distribution.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary (may contain `active_hours`).

    Returns
    -------
    dict
        Mapping of human-readable time-period keys to probabilities.
    """
    if survey and "active_hours" in survey:
        return survey["active_hours"]

    # Default distribution (balanced across day)
    return {
        "6am-9am": 0.1,
        "9am-12pm": 0.2,
        "12pm-3pm": 0.2,
        "3pm-6pm": 0.2,
        "6pm-9pm": 0.2,
        "9pm-12am": 0.1,
        "After 12am": 0.0
    }


def sample_dwell_time(survey: Optional[Dict], interest_level: str = "somewhat_interested") -> int:
    """
    Sample dwell time (seconds) based on interest level.

    The survey may specify time `ranges` and associated `probabilities` for
    each interest level. We first normalize the provided probabilities and
    sample a time range, then sample uniformly within that range. If no
    survey data is present, sensible default ranges are used.

    Parameters
    ----------
    survey : dict or None
        Survey calibration dictionary containing `dwell_time` optionally.
    interest_level : {'very_interested', 'somewhat_interested', 'not_interested'}
        Interest level determining which dwell-time distribution to sample.

    Returns
    -------
    int
        Dwell time in seconds sampled according to the survey or defaults.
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
        print("\n[INFO] Survey Calibration Loaded:")
        for k, v in calib.items():
            if isinstance(v, dict) and len(str(v)) < 100:
                print(f"   {k} = {v}")
            elif isinstance(v, (int, float, str)):
                print(f"   {k} = {v}")
            else:
                print(f"   {k} = <complex object>")
    else:
        print("\n[WARNING] No survey calibration available")
