"""app.config - Centralised configuration constants for the ML service.

All magic numbers, default values, and tunable parameters live here.
Import from this module instead of hardcoding values across the codebase.
"""

# =====================================================================
# Model configuration
# =====================================================================
DEFAULT_ALPHA: float = 0.85
"""Default DeepFM/XGBoost fusion weight when tuning CSV is unavailable."""

MAX_ALPHA: float = 0.90
"""Upper bound for DeepFM weight to preserve behavioural responsiveness."""

SCORE_MIN: float = 1.0
SCORE_MAX: float = 5.0
"""Valid prediction range (1-5 star rating)."""

SCORE_RANGE: float = SCORE_MAX - SCORE_MIN
"""Span of the prediction range (4.0). Used for normalisation."""

NEUTRAL_AFFINITY: float = 0.5
"""Default Thompson-sampling affinity for POIs with no tracked tags."""

# =====================================================================
# API / response configuration
# =====================================================================
DEFAULT_LIMIT: int = 50
"""Default maximum number of ranked POIs to return."""

DEFAULT_NEARBY_COUNT: int = 10
"""Number of POIs returned by /api/feed/nearby."""

DEFAULT_RELATED_COUNT: int = 5
"""Number of POIs returned by /api/destination/related."""

DEFAULT_SEARCH_COUNT: int = 10
"""Number of POIs returned by /api/destination/search."""

RATE_LIMIT_RETRY_SECONDS: int = 60
"""Seconds to wait after a rate-limit (429) response."""

# =====================================================================
# Weather configuration
# =====================================================================
FALLBACK_WEATHER: str = "Clear"
"""Default weather condition when the weather API fails."""

FALLBACK_TEMP_SINGLE: float = 16.0
"""Default temperature for single-day context when API fails."""

FALLBACK_TEMP_MULTI: float = 18.0
"""Default temperature for multi-day / tripbag context when API fails."""

SIGNIFICANT_WEATHER: set[str] = {"Rain", "Drizzle", "Thunderstorm", "Snow"}
"""Weather conditions that trigger special weather-alert recommendations."""

EXTREME_HEAT_THRESHOLD: float = 35.0
"""Temperature (°C) above which extreme-heat alerts are generated."""

WEATHER_ALERT_LOOKAHEAD_DAYS: int = 5
"""Only generate weather alerts for days within this many days from now."""

WEATHER_LABELS: dict[str, list[str]] = {
    "Rain": [
        "Avoid the rain on {day}",
        "Stay dry on {day}",
        "Indoor plans for rainy {day}",
        "Shelter from the rain on {day}",
    ],
    "Drizzle": [
        "Light rain coming {day}",
        "Drizzly {day} ahead",
        "Keep it covered on {day}",
    ],
    "Thunderstorm": [
        "Thunderstorm warning for {day}",
        "Take cover on {day}",
        "Hunker down on stormy {day}",
        "Storm-proof your {day} plans",
    ],
    "Snow": [
        "Snow day on {day}",
        "Cozy up on snowy {day}",
        "Winter wonderland on {day}",
        "Brave the snow on {day}",
    ],
}

# Stable i18n keys mirroring WEATHER_LABELS positionally.
# The same random index is used for both, so the label and key always match.
# The frontend translates `label_key` with the localized day name; `label`
# remains the English fallback.
WEATHER_LABEL_KEYS: dict[str, list[str]] = {
    "Rain": [
        "weatherLabelRain0",
        "weatherLabelRain1",
        "weatherLabelRain2",
        "weatherLabelRain3",
    ],
    "Drizzle": [
        "weatherLabelDrizzle0",
        "weatherLabelDrizzle1",
        "weatherLabelDrizzle2",
    ],
    "Thunderstorm": [
        "weatherLabelThunderstorm0",
        "weatherLabelThunderstorm1",
        "weatherLabelThunderstorm2",
        "weatherLabelThunderstorm3",
    ],
    "Snow": [
        "weatherLabelSnow0",
        "weatherLabelSnow1",
        "weatherLabelSnow2",
        "weatherLabelSnow3",
    ],
}

# =====================================================================
# Recommendation configuration
# =====================================================================
DEFAULT_RANDOM_SAMPLE_COUNT: int = 8
"""Extra randomly-sampled POIs appended to the recommended feed."""

THOMPSON_EPSILON: float = 0.5
"""Thompson Sampling exploration weight (0.0 = pure exploitation, 1.0 = pure exploration)."""

BOOST_PER_CATEGORY: float = 0.05
"""Per-category base score boost when a matched event is active."""

MAX_EVENT_BOOST: float = 0.20
"""Maximum total event-based boost per POI."""

EVENT_FETCH_LIMIT: int = 50
"""Total events to fetch across all days for a trip."""

THOMPSON_POOL_MULTIPLIER: int = 3
"""Multiplier on limit for Thompson-sampling candidate pool size."""

# =====================================================================
# Tripbag recommendation configuration
# =====================================================================
DEFAULT_MAX_RADIUS_KM: float = 5.0
"""Default search radius (km) around saved tripbag places."""

EARTH_RADIUS_KM: float = 6371.0
"""Mean Earth radius in kilometres (for haversine distance)."""

TRIPBAG_CONTENT_TOP_K: int = 10
"""Number of content-based candidates to pass to DeepFM re-ranking."""

TRIPBAG_FINAL_TOP_K: int = 5
"""Final number of tripbag recommendations to return."""

TRIPBAG_TAG_WEIGHT: float = 0.7
"""Weight for tag similarity in content-based scoring."""

TRIPBAG_PROXIMITY_WEIGHT: float = 0.3
"""Weight for proximity in content-based scoring (1 − TAG_WEIGHT)."""

PROXIMITY_SCALE_FACTOR: float = 1.5
"""Multiplier on saved-place spread for adaptive proximity scale."""

PROXIMITY_SCALE_MIN: float = 2.0
"""Minimum proximity scale (km) when only one saved place exists."""

# =====================================================================
# Weather alert recommendation configuration
# =====================================================================
WEATHER_ALERT_TOP_K: int = 6
"""Number of POIs to recommend per weather-alert day."""

# =====================================================================
# Scheduler configuration
# =====================================================================
DEFAULT_AGGREGATION_INTERVAL_MINUTES: int = 20
"""Default interval (minutes) between feature aggregation runs."""

DEFAULT_TRAINING_INTERVAL_MINUTES: int = 60
"""Default interval (minutes) between full retraining runs."""

# =====================================================================
# User defaults
# =====================================================================
DEFAULT_AGE: int = 30
"""Default age when user lookup returns None."""

DEFAULT_PRICE_SENSITIVITY: int = 3
"""Default price-sensitivity (1=budget, 5=luxury)."""
