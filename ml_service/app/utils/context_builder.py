"""app.utils.context_builder - helpers for building runtime context.

Extracted from main.py to eliminate duplicated weather/season/time-of-day
logic across multiple endpoints.
"""

from __future__ import annotations

from datetime import datetime

from app.taxonomy import DEFAULT_CITY
from app.config import FALLBACK_TEMP_SINGLE, FALLBACK_TEMP_MULTI, FALLBACK_WEATHER
from data.data_fetch.runtime.fetch_weather_forecast import (
    get_weather_for_date,
    get_openmeteo_average,
)


def determine_season(date_obj: datetime) -> str:
    """Map a datetime to meteorological season (Northern Hemisphere)."""
    m = date_obj.month
    if m in (12, 1, 2):
        return "winter"
    if m in (3, 4, 5):
        return "spring"
    if m in (6, 7, 8):
        return "summer"
    return "autumn"


def determine_time_of_day(hour: int) -> str:
    """Map hour of day to time-of-day category."""
    if hour < 12:
        return "morning"
    if hour < 17:
        return "afternoon"
    return "evening"


def build_context(
    city: str,
    effective_travel_date: str,
    travel_end_date: str | None = None,
) -> dict:
    """Build a full context dict for DeepFM inference.

    Fetches weather (with fallback), determines season and time-of-day.

    Parameters
    ----------
    city : str
        Destination city name.
    effective_travel_date : str
        ISO date string (used for season determination and weather lookup).
    travel_end_date : str, optional
        If set and different from *effective_travel_date*, uses monthly
        average weather instead of a single-day forecast.

    Returns
    -------
    dict
        ``{season, hour, time_of_day, weather_condition, temperature}``
    """
    date_obj = datetime.fromisoformat(effective_travel_date)
    hour = datetime.now().hour
    season = determine_season(date_obj)
    time_of_day = determine_time_of_day(hour)

    is_date_range = travel_end_date and travel_end_date != effective_travel_date

    try:
        if is_date_range:
            weather, temp = get_openmeteo_average(city, date_obj.month)
            if weather is None:
                weather, temp = FALLBACK_WEATHER, FALLBACK_TEMP_MULTI
        else:
            weather, temp = get_weather_for_date(city, effective_travel_date)
    except Exception:
        weather, temp = FALLBACK_WEATHER, FALLBACK_TEMP_SINGLE

    return {
        "season": season,
        "hour": hour,
        "time_of_day": time_of_day,
        "weather_condition": weather,
        "temperature": temp,
    }


def build_context_for_tripbag(city: str, travel_date: str | None) -> dict:
    """Build context for tripbag-style endpoints (uses multi-day fallback temp).

    Similar to build_context, but uses FALLBACK_TEMP_MULTI when weather
    lookup fails. Designed for multi-day trip contexts.

    Parameters
    ----------
    city : str
        Destination city name.
    travel_date : str, optional
        ISO date string; if None or invalid, uses current datetime.

    Returns
    -------
    dict
        ``{weather_condition, season, temperature, hour, time_of_day}``
    """
    try:
        date_obj = datetime.fromisoformat(travel_date) if travel_date else datetime.now()
    except Exception:
        date_obj = datetime.now()

    season = determine_season(date_obj)
    hour = datetime.now().hour
    time_of_day = determine_time_of_day(hour)

    try:
        weather_condition, temperature = get_weather_for_date(
            city, date_obj.date().isoformat()
        )
    except Exception:
        weather_condition, temperature = FALLBACK_WEATHER, FALLBACK_TEMP_MULTI

    return {
        "weather_condition": weather_condition,
        "season": season,
        "temperature": temperature,
        "hour": hour,
        "time_of_day": time_of_day,
    }
