"""data.data_fetch.runtime.providers.openweather - OpenWeather short-term forecast.

Fetches 5-day / 3-hour forecasts from the OpenWeather API.
"""

from __future__ import annotations

import logging
import os
from datetime import datetime
from typing import Optional, Tuple

import requests
from dotenv import load_dotenv

logger = logging.getLogger(__name__)

load_dotenv()
_OPENWEATHER_KEY: Optional[str] = os.getenv("OPENWEATHER_API_KEY")


def get_openweather_forecast(
    city: str,
    travel_date: datetime,
) -> Tuple[Optional[str], Optional[float]]:
    """Fetch a short-term forecast from OpenWeather.

    Parameters
    ----------
    city : str
        City name as accepted by OpenWeather (e.g., 'London').
    travel_date : datetime
        Target date/time for which to extract a forecast.

    Returns
    -------
    tuple[str | None, float | None]
        ``(weather_main, temperature_celsius)`` or ``(None, None)`` on failure.
    """
    if not _OPENWEATHER_KEY:
        logger.debug("OPENWEATHER_API_KEY not set - skipping OpenWeather")
        return None, None

    url = "https://api.openweathermap.org/data/2.5/forecast"
    params = {"q": city, "appid": _OPENWEATHER_KEY, "units": "metric"}

    try:
        res = requests.get(url, params=params, timeout=15)
        res.raise_for_status()
    except requests.RequestException as e:
        logger.warning("OpenWeather request failed for %s: %s", city, e)
        return None, None

    data = res.json()
    if "list" not in data:
        logger.warning("No forecast list for %s: %s", city, data)
        return None, None

    target_str = travel_date.strftime("%Y-%m-%d")
    forecast = None
    for entry in data["list"]:
        if target_str in entry.get("dt_txt", ""):
            forecast = entry
            break

    if not forecast and data["list"]:
        forecast = data["list"][0]  # fallback: earliest

    if not forecast:
        return None, None

    weather = forecast["weather"][0].get("main")
    temp = forecast["main"].get("temp")
    return weather, temp
