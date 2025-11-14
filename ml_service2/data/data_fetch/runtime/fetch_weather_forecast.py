"""
SmartTravel – Weather Forecast Fetcher (Runtime)
------------------------------------------------
Fetches short-term (OpenWeather 5-day) and long-term (Open-Meteo climate averages)
weather data for SmartTravel cities.

Use cases:
  • Runtime pipeline integration → fetch_forecast()
  • FastAPI live endpoint → fetch_live_weather(city, travel_date)

Output Schema:
  city, source, forecast_day, weather, temp
"""

import os
import time
import requests
import pandas as pd
from datetime import datetime, timedelta
from dotenv import load_dotenv
from pathlib import Path

# ==========================================================
# 0️⃣ Path setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]  # mlservice2/data/
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# 1️⃣ API setup
# ==========================================================
load_dotenv()
OPENWEATHER_KEY = os.getenv("OPENWEATHER_API_KEY")
if not OPENWEATHER_KEY:
    raise ValueError("⚠️ OPENWEATHER_API_KEY not set. Please add it to your .env file!")

# Common city list
CITIES = ["London", "Manchester", "Birmingham", "Edinburgh", "Glasgow", "Paris", "Berlin", "Madrid"]


# ==========================================================
# 2️⃣ Short-term Forecast: OpenWeather 5-day / 3-hour API
# ==========================================================
def get_openweather_forecast(city: str, travel_date: datetime):
    """Fetch 5-day / 3-hour forecast from OpenWeather."""
    url = "https://api.openweathermap.org/data/2.5/forecast"
    params = {"q": city, "appid": OPENWEATHER_KEY, "units": "metric"}

    try:
        res = requests.get(url, params=params, timeout=15)
        res.raise_for_status()
    except requests.RequestException as e:
        print(f"⚠️ OpenWeather request failed for {city}: {e}")
        return None, None

    data = res.json()
    if "list" not in data:
        print(f"⚠️ No forecast list for {city}: {data}")
        return None, None

    target_str = travel_date.strftime("%Y-%m-%d")
    forecast = None
    for entry in data["list"]:
        if target_str in entry["dt_txt"]:
            forecast = entry
            break

    if not forecast:
        forecast = data["list"][0]  # fallback earliest

    weather = forecast["weather"][0]["main"]
    temp = forecast["main"]["temp"]
    return weather, temp


# ==========================================================
# 3️⃣ Long-term Averages: Open-Meteo Climate API
# ==========================================================
def get_openmeteo_average(city: str, month: int):
    """Fetch monthly climate averages from Open-Meteo."""
    import calendar

    geo_url = f"https://geocoding-api.open-meteo.com/v1/search?name={city}"
    try:
        geo = requests.get(geo_url, timeout=10).json()
        if "results" not in geo:
            return None, None
        lat = geo["results"][0]["latitude"]
        lon = geo["results"][0]["longitude"]
    except Exception as e:
        print(f"Geo error: {e}")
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
        "timezone": "UTC"
    }

    try:
        r = requests.get(url, params=params, timeout=10).json()
        temps = r.get("daily", {}).get("temperature_2m_mean")

        if not temps:
            return None, None

        avg_temp = sum(temps) / len(temps)
        weather = "Clear" if avg_temp > 20 else "Clouds"

        return weather, avg_temp

    except Exception as e:
        print(f"ERA5 error: {e}")
        return None, None

# ==========================================================
# 4️⃣ Unified Selector: Automatic API Choice
# ==========================================================
def get_weather_for_date(city: str, travel_date):
    """Select OpenWeather (<=5 days) or Open-Meteo (>5 days)."""
    if isinstance(travel_date, str):
        travel_date = datetime.fromisoformat(travel_date)

    today = datetime.now()
    days_ahead = (travel_date - today).days

    if days_ahead <= 5:
        print(f"🌦 Using OpenWeather for {city} ({days_ahead} days ahead)")
        return get_openweather_forecast(city, travel_date)
    else:
        print(f"🌤 Using Open-Meteo for {city} (month={travel_date.month})")
        return get_openmeteo_average(city, travel_date.month)


# ==========================================================
# 5️⃣ Runtime Pipeline Fetcher
# ==========================================================
def fetch_forecast(cities=None, days_ahead=5) -> pd.DataFrame:
    """
    Fetch weather forecasts for all SmartTravel cities.
    Returns DataFrame with city, forecast_day, weather, temp.
    """
    if cities is None:
        cities = CITIES

    today = datetime.utcnow()
    all_rows = []
    print(f"🌦 Fetching weather forecast for next {days_ahead} days...")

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
                    "source": "openweather"
                })
            time.sleep(0.5)

    df = pd.DataFrame(all_rows)
    print(f"✅ Total weather entries fetched: {len(df)}")
    return df


# ==========================================================
# 6️⃣ Live Fetcher (for FastAPI endpoint)
# ==========================================================
def fetch_live_weather(city: str, travel_date: str) -> pd.DataFrame:
    """Fetch single city weather for given date (short- or long-term)."""
    weather, temp = get_weather_for_date(city, travel_date)
    df = pd.DataFrame([{
        "city": city,
        "forecast_day": travel_date,
        "weather": weather,
        "temp": temp,
        "source": "openweather" if isinstance(weather, str) else "openmeteo"
    }])
    print(f"✅ {city}: {weather} ({temp}°C) on {travel_date}")
    return df


# ==========================================================
# 7️⃣ Manual CLI Test
# ==========================================================
if __name__ == "__main__":
    df = fetch_forecast()
    out_path = PROCESSED_DIR / "weather_forecast.csv"
    df.to_csv(out_path, index=False)
    print(f"💾 Saved weather forecast → {out_path}")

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