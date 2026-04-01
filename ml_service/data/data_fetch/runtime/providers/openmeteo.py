"""data.data_fetch.runtime.providers.openmeteo - Open-Meteo climate averages.

Fetches monthly climate averages from the Open-Meteo ERA5 archive.
Uses the shared ``TTLCache`` for in-memory caching.
"""

from __future__ import annotations

import calendar
import logging
from typing import Optional, Tuple

import requests

from ..cache import openmeteo_cache

logger = logging.getLogger(__name__)

# Open-Meteo geocoding endpoint
GEO_URL = "https://geocoding-api.open-meteo.com/v1/search"
# ERA5 archive endpoint
ERA5_URL = "https://archive-api.open-meteo.com/v1/era5"
# Fixed reference year (2020 is safe for ERA5)
_REFERENCE_YEAR = 2020


def get_openmeteo_average(
    city: str,
    month: int,
) -> Tuple[Optional[str], Optional[float]]:
    """Fetch monthly climate averages from Open-Meteo (ERA5 archive).

    Uses in-memory caching with 24-hour TTL to avoid repeated API calls
    for the same city/month combination during a session.

    Parameters
    ----------
    city : str
        City name to geocode.
    month : int
        Month index (1-12) for which to compute the average.

    Returns
    -------
    tuple[str | None, float | None]
        ``(approx_weather_label, avg_temperature_celsius)`` or
        ``(None, None)`` on failure.
    """
    cache_key = (city.lower(), month)
    cached = openmeteo_cache.get(cache_key)
    if cached is not None:
        return cached

    # Geocoding
    try:
        geo = requests.get(
            GEO_URL,
            params={"name": city},
            timeout=10,
        )
        geo.raise_for_status()
        geo_json = geo.json()
    except requests.RequestException as e:
        logger.warning("Open-Meteo geo error for %s: %s", city, e)
        return None, None
    except ValueError:
        logger.warning("Failed to decode Open-Meteo geocoding response JSON")
        return None, None

    if "results" not in geo_json or not geo_json["results"]:
        logger.debug("No geocoding results for %s", city)
        return None, None

    lat = geo_json["results"][0]["latitude"]
    lon = geo_json["results"][0]["longitude"]

    # ERA5 archive fetch
    start_date = f"{_REFERENCE_YEAR}-{month:02d}-01"
    end_date = f"{_REFERENCE_YEAR}-{month:02d}-{calendar.monthrange(_REFERENCE_YEAR, month)[1]}"

    try:
        r = requests.get(
            ERA5_URL,
            params={
                "latitude": lat,
                "longitude": lon,
                "start_date": start_date,
                "end_date": end_date,
                "daily": "temperature_2m_mean",
                "timezone": "UTC",
            },
            timeout=10,
        )
        r.raise_for_status()
        r_json = r.json()
    except requests.RequestException as e:
        logger.warning("Open-Meteo ERA5 request error for %s month %d: %s", city, month, e)
        return None, None
    except ValueError:
        logger.warning("Failed to decode Open-Meteo ERA5 JSON response")
        return None, None

    temps = r_json.get("daily", {}).get("temperature_2m_mean")
    if not temps:
        logger.debug("No temperature data for %s month %d", city, month)
        return None, None

    avg_temp = sum(temps) / len(temps)
    weather = "Clear" if avg_temp > 20 else "Clouds"

    result = (weather, avg_temp)
    openmeteo_cache.put(cache_key, result)
    return result
