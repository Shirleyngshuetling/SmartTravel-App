# data/api_fetch.py
import requests, pandas as pd, time
from model.utils import DATA_DIR

from dotenv import load_dotenv
import os

load_dotenv()  # reads .env if present
API_KEY = os.getenv("OPENWEATHER_API_KEY")

if not API_KEY:
    raise ValueError("⚠️ OPENWEATHER_API_KEYnot set. Please add it to your .env or environment variables.")
HEADERS = {"Authorization": f"Bearer {API_KEY}"}


def fetch_weather(city):
    url = f"https://api.openweathermap.org/data/2.5/weather"
    params = {"q": city, "appid": API_KEY, "units": "metric"}
    res = requests.get(url, params=params).json()
    if res.get("cod") != 200:
        print(f"⚠️  Weather fetch failed for {city}: {res.get('message')}")
        return None
    return {
        "city": city,
        "weather": res["weather"][0]["main"],
        "temp": res["main"]["temp"]
    }

def build_weather_dataset(cities):
    rows = []
    for city in cities:
        data = fetch_weather(city)
        if data: rows.append(data)
        time.sleep(1)  # respect rate limit
    df = pd.DataFrame(rows)
    out = DATA_DIR / "processed" / "weather_uk.csv"
    df.to_csv(out, index=False)
    print(f"✅ Saved weather data to {out}")

if __name__ == "__main__":
    build_weather_dataset(["London","Manchester","Edinburgh","Birmingham","Glasgow"])
