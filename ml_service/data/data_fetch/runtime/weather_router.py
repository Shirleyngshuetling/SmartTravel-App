"""data.data_fetch.runtime.weather_router - Weather API selector and helpers.

Routes weather requests to the appropriate provider based on look-ahead:
- ≤5 days ahead → OpenWeather (short-term forecast)
- >5 days ahead → Open-Meteo (monthly climate averages)

Also provides batch fetching and FastAPI helper functions.
"""

from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta
from typing import Optional, Tuple

import pandas as pd

from .providers.openweather import get_openweather_forecast as _fetch_openweather
from .providers.openmeteo import get_openmeteo_average as _fetch_openmeteo

logger = logging.getLogger(__name__)


def get_weather_for_date(
    city: str,
    travel_date: str | datetime,
) -> Tuple[Optional[str], Optional[float]]:
    """Select the appropriate weather provider based on look-ahead.

    If the travel date is within 5 days, OpenWeather (short-term) is used;
    otherwise Open-Meteo monthly averages are used.

    Parameters
    ----------
    city : str
        City name.
    travel_date : str | datetime
        Target date (ISO string or datetime).

    Returns
    -------
    tuple[str | None, float | None]
        ``(weather_condition, temperature_celsius)`` or ``(None, None)``.
    """
    if isinstance(travel_date, str):
        travel_date = datetime.fromisoformat(travel_date)

    days_ahead = (travel_date - datetime.now()).days

    if days_ahead <= 5:
        logger.info("Using OpenWeather for %s (%d days ahead)", city, days_ahead)
        return _fetch_openweather(city, travel_date)
    else:
        logger.info("Using Open-Meteo for %s (month=%d)", city, travel_date.month)
        return _fetch_openmeteo(city, travel_date.month)


def fetch_forecast(
    cities: Optional[list[str]] = None,
    days_ahead: int = 5,
) -> pd.DataFrame:
    """Fetch weather forecasts for configured cities over a look-ahead window.

    Parameters
    ----------
    cities : list of str, optional
        Cities to fetch.  Defaults to ``UK_CITY_NAMES`` from taxonomy.
    days_ahead : int, optional
        Number of days to fetch starting at UTC today (default: 5).

    Returns
    -------
    pd.DataFrame
        DataFrame with columns: ``city``, ``forecast_day``, ``weather``,
        ``temp``, ``source``.
    """
    if cities is None:
        from app.taxonomy import UK_CITY_NAMES
        cities = list(UK_CITY_NAMES)

    today = datetime.utcnow()
    all_rows: list[dict] = []
    logger.info("Fetching weather forecast for next %d days...", days_ahead)

    for city in cities:
        for d in range(days_ahead):
            target_date = today + timedelta(days=d)
            weather, temp = _fetch_openweather(city, target_date)
            if weather and temp is not None:
                all_rows.append({
                    "city": city,
                    "forecast_day": target_date.strftime("%Y-%m-%d"),
                    "weather": weather,
                    "temp": temp,
                    "source": "openweather",
                })
            time.sleep(0.5)

    df = pd.DataFrame(all_rows)
    logger.info("Total weather entries fetched: %d", len(df))
    return df


def fetch_live_weather(
    city: str,
    travel_date: str,
) -> pd.DataFrame:
    """Fetch single-city weather for a given date and return as DataFrame.

    Parameters
    ----------
    city : str
        City to fetch.
    travel_date : str
        ISO date string (YYYY-MM-DD).

    Returns
    -------
    pd.DataFrame
        Single-row DataFrame with weather information for the date.
    """
    weather, temp = get_weather_for_date(city, travel_date)
    source = "openweather" if isinstance(weather, str) else "openmeteo"
    df = pd.DataFrame([{
        "city": city,
        "forecast_day": travel_date,
        "weather": weather,
        "temp": temp,
        "source": source,
    }])
    logger.info("%s: %s (%s°C) on %s", city, weather, temp, travel_date)
    return df
