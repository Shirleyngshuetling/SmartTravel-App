# data/api_fetch_weather_forecast.py
import requests
from datetime import datetime, timedelta
from dotenv import load_dotenv
import os

load_dotenv()  # reads .env if present
API_KEY = os.getenv("OPENWEATHER_API_KEY")

if not API_KEY:
    raise ValueError("⚠️ OPENWEATHER_API_KEYnot set. Please add it to your .env or environment variables.")
HEADERS = {"Authorization": f"Bearer {API_KEY}"}


def get_openweather_forecast(city, target_date):
    """Use 5-day / 3-hour forecast for short-term travel."""
    url = f"https://api.openweathermap.org/data/2.5/forecast"
    params = {"q": city, "appid": OPENWEATHER_KEY, "units": "metric"}
    res = requests.get(url, params=params).json()
    if "list" not in res:
        print("⚠️", res)
        return None, None

    # Find the forecast closest to target_date
    target_str = target_date.strftime("%Y-%m-%d")
    closest = None
    for entry in res["list"]:
        if target_str in entry["dt_txt"]:
            closest = entry
            break
    if not closest:
        closest = res["list"][0]

    weather = closest["weather"][0]["main"]
    temp = closest["main"]["temp"]
    return weather, temp


def get_openmeteo_average(city, month):
    """Use long-term climate averages for dates > 5 days away."""
    # Geocode city using Open-Meteo's helper API
    geo_url = f"https://geocoding-api.open-meteo.com/v1/search?name={city}"
    g = requests.get(geo_url).json()
    if "results" not in g:
        return None, None
    lat = g["results"][0]["latitude"]
    lon = g["results"][0]["longitude"]

    # Monthly climate averages
    climate_url = f"https://climate-api.open-meteo.com/v1/climate"
    params = {
        "latitude": lat,
        "longitude": lon,
        "start_year": 1991,
        "end_year": 2020,
        "models": "ERA5",
        "month": month
    }
    r = requests.get(climate_url, params=params).json()
    temp = r["data"]["temperature_2m_mean"]["value"]
    weather = "Clear" if temp > 20 else "Clouds"  # rough categorization
    return weather, temp


def get_weather_for_date(city, travel_date):
    """Unified function: choose between OpenWeather and Open-Meteo."""
    if isinstance(travel_date, str):
        travel_date = datetime.fromisoformat(travel_date)

    today = datetime.now()
    days_ahead = (travel_date - today).days

    if days_ahead <= 5:
        print(f"🌦 Using OpenWeather forecast for {city} ({days_ahead} days ahead)")
        return get_openweather_forecast(city, travel_date)
    else:
        print(f"🌤 Using Open-Meteo average for {city} (month {travel_date.month})")
        return get_openmeteo_average(city, travel_date.month)
