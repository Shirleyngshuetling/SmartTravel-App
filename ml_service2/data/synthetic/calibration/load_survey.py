"""
SmartTravel – Survey Calibration Loader
---------------------------------------
Converts questionnaire responses into numerical calibration weights used by:
    - realistic behaviour simulator
    - rating model (distance, price, category bias)
    - season/weather/context modules
"""

import pandas as pd
import numpy as np
from pathlib import Path

DATA_DIR = Path("data/external")
SURVEY_FILE = DATA_DIR / "survey.csv"

# -----------------------------
# Helper mappings
# -----------------------------
TRAVEL_SCOPE_WEIGHTS = {
    "Local": 0.5,
    "Mostly local": 0.7,
    "Mixed": 1.0,
    "Mostly distant": 1.3,
    "Anywhere": 1.5,
}

BOOKING_MAP = {
    "Mostly visit": 0.1,
    "Occasionally": 0.25,
    "Often book": 0.45,
}

CROWD_MAP = {
    "Prefer quiet places": -0.4,
    "Neutral": 0.0,
    "Prefer popular places": 0.4,
}

TIME_MAP = {
    "Morning": 0.8,
    "Afternoon": 1.0,
    "Evening": 1.2,
    "Anytime": 1.0
}

PERSONA_MAP = {
    "foodie": ["restaurant", "cafe", "bar", "pub"],
    "budget": ["museum", "park", "attraction"],
    "local_explorer": ["restaurant", "cafe", "park"],
    "culture_enthusiast": ["museum", "historical", "gallery"],
    "family": ["zoo", "aquarium", "park"],
    "business": ["restaurant", "hotel", "cafe"],
    "nightlife": ["bar", "club", "pub"],
    "nature": ["park", "nature"]
}

# -----------------------------
# Main Loader
# -----------------------------
def load_survey_weights(survey_path=SURVEY_FILE):
    # 1. Check if file exists
    if not survey_path.exists():
        print("⚠️ No survey file found → running simulator WITHOUT calibration.")
        return False
    
    try:
        df = pd.read_csv(survey_path)

        if df.empty:
            print("⚠️ Survey file is empty → skipping calibration.")
            return False

        # -----------------------------
        # CATEGORY PREFERENCES (normalised 0–1)
        # -----------------------------
        category_cols = [
            "pref_restaurant","pref_cafe","pref_park","pref_museum",
            "pref_historical","pref_shopping","pref_nightlife",
            "pref_attractions","pref_nature","pref_family"
        ]

        category_weights = df[category_cols].mean() / 5.0
        category_weights = category_weights.to_dict()

        # -----------------------------
        # DISTANCE SENSITIVITY
        # -----------------------------
        avg_daytrip_distance = df["daytrip_distance_km"].mean()

        # Travel scope multiplier (Local → Distant)
        avg_scope_mult = df["travel_scope"].map(TRAVEL_SCOPE_WEIGHTS).mean()

        effective_radius = avg_daytrip_distance * avg_scope_mult

        # -----------------------------
        # PRICE SENSITIVITY
        # -----------------------------
        avg_price_sensitivity = df["price_sensitivity"].mean()

        # -----------------------------
        # BOOKING RATE
        # -----------------------------
        booking_rate = df["booking_frequency"].map(BOOKING_MAP).mean()

        # -----------------------------
        # CROWD PREFERENCE (popularity bias)
        # -----------------------------
        crowd_bias = df["crowd_preference"].map(CROWD_MAP).mean()

        # -----------------------------
        # WEATHER / SEASONALITY
        # -----------------------------
        weather_sensitivity = df["weather_sensitivity"].mean()
        season_pref = df["preferred_season"].value_counts(normalize=True).to_dict()

        # -----------------------------
        # TIME-OF-DAY WEIGHTS
        # -----------------------------
        time_weights = df["preferred_time"].map(TIME_MAP).value_counts(normalize=True).to_dict()

        # -----------------------------
        # PERSONA DISTRIBUTION
        # -----------------------------
        persona_distribution = df["persona"].value_counts(normalize=True).to_dict()

        # -----------------------------
        # RETURN CALIBRATION OBJECT
        # -----------------------------
        return {
            "category_weights": category_weights,
            "explore_radius_km": float(effective_radius),
            "avg_price_sensitivity": float(avg_price_sensitivity),
            "booking_rate": float(booking_rate),
            "crowd_bias": float(crowd_bias),
            "weather_sensitivity": float(weather_sensitivity),
            "season_preference": season_pref,
            "time_weights": time_weights,
            "persona_distribution": persona_distribution
        }
    except Exception as e:
        print(f"❌ Error loading survey: {e}")
        print("⚠️ Running WITHOUT survey calibration.")
        return False


if __name__ == "__main__":
    calib = load_survey_weights()
    print("Survey Calibration Loaded:")
    for k, v in calib.items():
        print(k, "=", v)
