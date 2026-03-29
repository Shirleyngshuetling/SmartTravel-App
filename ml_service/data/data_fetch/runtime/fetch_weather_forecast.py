"""ml_service.data.data_fetch.runtime.fetch_weather_forecast
-----------------------------------------------------------------
Utilities to fetch short-term (OpenWeather) and long-term (Open-Meteo)
weather data for SmartTravel cities.

Primary functions
- ``get_openweather_forecast``: 5-day / 3-hour OpenWeather lookup.
- ``get_openmeteo_average``: monthly climate averages via Open-Meteo ERA5.
- ``get_weather_for_date``: selector that picks the appropriate API.
- ``fetch_forecast``: batch fetcher used by the runtime pipeline.

All functions return simple Python types (weather string, temperature float)
or Pandas DataFrames compatible with the rest of the pipeline.
"""

import os
import time
import sys
import requests
import pandas as pd
from datetime import datetime, timedelta
from dotenv import load_dotenv
from pathlib import Path
from typing import Optional, Tuple, Union

# ==========================================================
# Path setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]  # mlservice/data/
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

ML_SERVICE_DIR = Path(__file__).resolve().parents[3]
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

from app.taxonomy import UK_CITY_NAMES

# ==========================================================
# API setup
# ==========================================================
load_dotenv()
OPENWEATHER_KEY = os.getenv("OPENWEATHER_API_KEY")
if not OPENWEATHER_KEY:
    raise ValueError("[ERROR] OPENWEATHER_API_KEY not set. Please add it to your .env file!")

# Common city list (aligned with taxonomy single source of truth)
CITIES = list(UK_CITY_NAMES)

# ==========================================================
# Cache for Open-Meteo monthly averages
# Key: (city_lower, month) -> (weather, temp)
# ==========================================================
_openmeteo_cache: dict[tuple[str, int], tuple[Optional[str], Optional[float]]] = {}


# ==========================================================
# Short-term Forecast: OpenWeather 5-day / 3-hour API
# ==========================================================
def get_openweather_forecast(city: str, travel_date: datetime) -> Tuple[Optional[str], Optional[float]]:
    """Fetch a short-term forecast (OpenWeather 5-day / 3-hour API).

    Parameters
    ----------
    city : str
        City name as accepted by OpenWeather (e.g., 'London').
    travel_date : datetime
        Target date/time for which to extract a forecast.

    Returns
    -------
    tuple(str or None, float or None)
        ``(weather_main, temperature_celsius)`` or ``(None, None)`` on
        failure.
    """
    url = "https://api.openweathermap.org/data/2.5/forecast"
    params = {"q": city, "appid": OPENWEATHER_KEY, "units": "metric"}

    try:
        res = requests.get(url, params=params, timeout=15)
        res.raise_for_status()
    except requests.RequestException as e:
        print(f"[WARNING] OpenWeather request failed for {city}: {e}")
        return None, None

    data = res.json()
    if "list" not in data:
        print(f"[WARNING] No forecast list for {city}: {data}")
        return None, None

    target_str = travel_date.strftime("%Y-%m-%d")
    forecast = None
    for entry in data["list"]:
        if target_str in entry.get("dt_txt", ""):
            forecast = entry
            break

    if not forecast and data["list"]:
        forecast = data["list"][0]  # fallback earliest

    if not forecast:
        return None, None

    weather = forecast["weather"][0].get("main")
    temp = forecast["main"].get("temp")
    return weather, temp


# ==========================================================
# Long-term Averages: Open-Meteo Climate API
# ==========================================================
def get_openmeteo_average(city: str, month: int) -> Tuple[Optional[str], Optional[float]]:
    """Fetch monthly climate averages from Open-Meteo (ERA5 archive).

    Uses in-memory caching to avoid repeated API calls for the same
    city/month combination during a session.

    Parameters
    ----------
    city : str
        City name to geocode.
    month : int
        Month index (1-12) for which to compute the average.

    Returns
    -------
    tuple(str or None, float or None)
        ``(approx_weather_label, avg_temperature_celsius)`` or
        ``(None, None)`` on failure.
    """
    import calendar

    # Check cache first
    cache_key = (city.lower(), month)
    if cache_key in _openmeteo_cache:
        return _openmeteo_cache[cache_key]

    geo_url = f"https://geocoding-api.open-meteo.com/v1/search?name={city}"
    try:
        geo = requests.get(geo_url, timeout=10)
        geo.raise_for_status()
        geo_json = geo.json()
        if "results" not in geo_json or not geo_json["results"]:
            return None, None
        lat = geo_json["results"][0]["latitude"]
        lon = geo_json["results"][0]["longitude"]
    except requests.RequestException as e:
        print(f"[WARNING] Geo error: {e}")
        return None, None
    except ValueError:
        print("[WARNING] Failed to decode geocoding response JSON")
        return None, None

    # Use ERA5 archive with a fixed reference year (2020 is safe)
    year = 2020
    start_date = f"{year}-{month:02d}-01"
    end_date = f"{year}-{month:02d}-{calendar.monthrange(year, month)[1]}"

    url = "https://archive-api.open-meteo.com/v1/era5"
    params = {
        "latitude": lat,
        "longitude": lon,
        "start_date": start_date,
        "end_date": end_date,
        "daily": "temperature_2m_mean",
        "timezone": "UTC",
    }

    try:
        r = requests.get(url, params=params, timeout=10)
        r.raise_for_status()
        r_json = r.json()
        temps = r_json.get("daily", {}).get("temperature_2m_mean")

        if not temps:
            return None, None

        avg_temp = sum(temps) / len(temps)
        weather = "Clear" if avg_temp > 20 else "Clouds"

        # Cache the result
        _openmeteo_cache[cache_key] = (weather, avg_temp)

        return weather, avg_temp

    except requests.RequestException as e:
        print(f"[WARNING] ERA5 request error: {e}")
        return None, None
    except ValueError:
        print("[WARNING] Failed to decode ERA5 JSON response")
        return None, None

# ==========================================================
# Unified Selector: Automatic API Choice
# ==========================================================
def get_weather_for_date(city: str, travel_date: Union[str, datetime]) -> Tuple[Optional[str], Optional[float]]:
    """Select the appropriate weather provider based on look-ahead.

    If the travel date is within 5 days, OpenWeather (short-term) is used;
    otherwise Open-Meteo monthly averages are used.
    """
    if isinstance(travel_date, str):
        travel_date = datetime.fromisoformat(travel_date)

    today = datetime.now()
    days_ahead = (travel_date - today).days

    if days_ahead <= 5:
        print(f"[INFO] Using OpenWeather for {city} ({days_ahead} days ahead)")
        return get_openweather_forecast(city, travel_date)
    else:
        print(f"[INFO] Using Open-Meteo for {city} (month={travel_date.month})")
        return get_openmeteo_average(city, travel_date.month)


# ==========================================================
# Runtime Pipeline Fetcher
# ==========================================================
def fetch_forecast(cities: Optional[list] = None, days_ahead: int = 5) -> pd.DataFrame:
    """Fetch weather forecasts for configured cities over a look-ahead window.

    Parameters
    ----------
    cities : list of str, optional
        Cities to fetch. Defaults to module ``CITIES``.
    days_ahead : int, optional
        Number of days to fetch starting at UTC today (default: 5).

    Returns
    -------
    pandas.DataFrame
        DataFrame with columns: ``city``, ``forecast_day``, ``weather``,
        ``temp``, ``source``.
    """
    if cities is None:
        cities = CITIES

    today = datetime.utcnow()
    all_rows = []
    print(f"[INFO] Fetching weather forecast for next {days_ahead} days...")

    for city in cities:
        for d in range(days_ahead):
            target_date = today + timedelta(days=d)
            weather, temp = get_openweather_forecast(city, target_date)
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
    print(f"[SUCCESS] Total weather entries fetched: {len(df)}")
    return df


# ==========================================================
# Live Fetcher (for FastAPI endpoint)
# ==========================================================
def fetch_live_weather(city: str, travel_date: str) -> pd.DataFrame:
    """Fetch single-city weather for a given date and return as DataFrame.

    Parameters
    ----------
    city : str
        City to fetch.
    travel_date : str
        ISO date string (YYYY-MM-DD).

    Returns
    -------
    pandas.DataFrame
        Single-row DataFrame with weather information for the date.
    """
    weather, temp = get_weather_for_date(city, travel_date)
    df = pd.DataFrame([
        {
            "city": city,
            "forecast_day": travel_date,
            "weather": weather,
            "temp": temp,
            "source": "openweather" if isinstance(weather, str) else "openmeteo",
        }
    ])
    print(f"[SUCCESS] {city}: {weather} ({temp}°C) on {travel_date}")
    return df


# ==========================================================
# Manual CLI Test
# ==========================================================
if __name__ == "__main__":
    df = fetch_forecast()
    out_path = PROCESSED_DIR / "weather_forecast.csv"
    df.to_csv(out_path, index=False)
    print(f"[SUCCESS] Saved weather forecast → {out_path}")

# Feature	            Description
# Short-term (<5 days)	Uses api.openweathermap.org/data/2.5/forecast (3-hour intervals)
# Long-term (>5 days)	Uses api.open-meteo.com monthly averages
# DataFrame schema	    city, forecast_day, weather, temp, source
# Pipeline ready	    Returns DataFrame for fetch_data_pipeline.py --mode runtime
# Runtime ready	        fetch_live_weather(city, travel_date) for FastAPI
# API rate control	    Adds polite time.sleep(0.5) delay

# Combine with backend API 
# combine this automatically with user trip dates in FastAPI:

# @app.get("/weather/{city}/{date}")
# def get_weather(city: str, date: str):
#     df = fetch_live_weather(city, date)
#     return df.to_dict(orient="records")