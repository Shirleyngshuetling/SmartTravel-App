"""ml_service2.data.data_fetch.runtime.fetch_event_predictHQ
-----------------------------------------------------------
Utilities to fetch events from the PredictHQ API for SmartTravel.

This module provides a small runtime client used by the data pipeline
and FastAPI endpoints. Functions return Pandas DataFrames with the
following columns: ``city``, ``title``, ``category``, ``rank``,
``start``, ``end``, ``source``.

Notes
-----
- Auth: Requires a valid ``PREDICTHQ_API_KEY`` in environment (.env).
- Network errors are logged and result in empty results for robustness.

Examples
--------
>>> df = fetch_predicthq_events(['London'], days_ahead=7)
>>> df.columns
Index(['city', 'title', 'category', 'rank', 'start', 'end', 'source'], dtype='object')
"""

import os
import time
import requests
import pandas as pd
from datetime import datetime, timedelta
from dotenv import load_dotenv
from pathlib import Path
from typing import Any, Dict, List, Optional

# ==========================================================
# 0 - Path setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]  # mlservice2/data/
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# 1 - API setup
# ==========================================================
load_dotenv()
API_TOKEN = os.getenv("PREDICTHQ_API_KEY")
if not API_TOKEN:
    raise ValueError("[ERROR] Missing PREDICTHQ_API_KEY in .env file!")

BASE_URL = "https://api.predicthq.com/v1/events/"
HEADERS = {"Authorization": f"Bearer {API_TOKEN}"}

# Predefined SmartTravel cities
CITY_COORDS = {
    "London": "51.509865,-0.118092",
    "Manchester": "53.483959,-2.244644",
    "Birmingham": "52.4862,-1.8904",
    "Edinburgh": "55.953251,-3.188267",
    "Glasgow": "55.8642,-4.2518",
    "Paris": "48.8566,2.3522",
    "Berlin": "52.52,13.405",
    "Madrid": "40.4168,-3.7038",
}

# ==========================================================
# 2 - Core Request Function
# ==========================================================
def query_events(lat: str, lon: str, start_date: str, end_date: str,
                 country: str = "GB", limit: int = 100) -> List[Dict[str, Any]]:
    """Perform a PredictHQ event query for a lat/lon and date range.

    Parameters
    ----------
    lat : str
        Latitude as string (e.g. "51.509865").
    lon : str
        Longitude as string (e.g. "-0.118092").
    start_date : str
        Inclusive start date in YYYY-MM-DD format.
    end_date : str
        Inclusive end date in YYYY-MM-DD format.
    country : str, optional
        Country code filter (default: "GB").
    limit : int, optional
        Maximum results to request (default: 100).

    Returns
    -------
    List[Dict[str, Any]]
        List of event JSON objects returned by PredictHQ. Empty list on
        failure or when no results are found.
    """
    params = {
        "within": f"50km@{lat},{lon}",
        "start.gte": start_date,
        "start.lte": end_date,
        "country": country,
        "limit": limit,
        "state": "active",
        "sort": "start",
    }

    try:
        res = requests.get(BASE_URL, headers=HEADERS, params=params, timeout=20)
        res.raise_for_status()
    except requests.RequestException as e:
        print(f"[WARNING] PredictHQ request failed: {e}")
        return []

    return res.json().get("results", [])


# ==========================================================
# 3 - Runtime Fetcher (30-day Horizon)
# ==========================================================
def fetch_predicthq_events(cities: Optional[List[str]] = None, days_ahead: int = 30) -> pd.DataFrame:
    """Fetch upcoming events for multiple cities (used in runtime pipeline).

    Parameters
    ----------
    cities : list of str, optional
        Cities to query. If ``None``, defaults to ``CITY_COORDS`` keys.
    days_ahead : int, optional
        Number of days ahead to fetch (default: 30).

    Returns
    -------
    pandas.DataFrame
        Unified DataFrame of events. Empty frame if none found or on failures.
    """
    if cities is None:
        cities = list(CITY_COORDS.keys())

    today = datetime.utcnow()
    start = today.strftime("%Y-%m-%d")
    end = (today + timedelta(days=days_ahead)).strftime("%Y-%m-%d")

    all_rows: List[Dict[str, Any]] = []
    print(f"[INFO] Fetching PredictHQ events for next {days_ahead} days...")

    for city in cities:
        coords = CITY_COORDS.get(city)
        if not coords:
            print(f"[WARNING] Skipping {city} — no coordinates found.")
            continue

        lat, lon = coords.split(",")
        print(f"[INFO] Fetching events for {city} ({start} -> {end}) ...")
        events = query_events(lat, lon, start, end)
        for e in events:
            all_rows.append({
                "city": city,
                "title": e.get("title"),
                "category": e.get("category"),
                "rank": e.get("rank", 0),
                "start": e.get("start"),
                "end": e.get("end"),
                "source": "predicthq",
            })
        time.sleep(1.0)  # polite delay

    df = pd.DataFrame(all_rows)
    print(f"[SUCCESS] Total PredictHQ events fetched: {len(df)}")
    return df


# ==========================================================
# 4 - Live Fetcher (for FastAPI endpoint)
# ==========================================================
def fetch_live_events(city: str, travel_date: str) -> pd.DataFrame:
    """Fetch events for a given city and travel date (used by API endpoints).

    Parameters
    ----------
    city : str
        City name (must be present in ``CITY_COORDS``).
    travel_date : str
        ISO-format date string (YYYY-MM-DD).

    Returns
    -------
    pandas.DataFrame
        DataFrame of events for the specified day. Empty frame if city not
        recognized or if the API returns no events.
    """
    if city not in CITY_COORDS:
        print(f"[WARNING] City '{city}' not recognized. Add to CITY_COORDS.")
        return pd.DataFrame()

    lat, lon = CITY_COORDS[city].split(",")
    dt = datetime.fromisoformat(travel_date)
    start = dt.strftime("%Y-%m-%d")
    end = (dt + timedelta(days=1)).strftime("%Y-%m-%d")

    events = query_events(lat, lon, start, end)

    rows = [{
        "city": city,
        "title": e.get("title"),
        "category": e.get("category"),
        "rank": e.get("rank", 0),
        "start": e.get("start"),
        "end": e.get("end"),
        "source": "predicthq"
    } for e in events]

    df = pd.DataFrame(rows)
    print(f"[SUCCESS] Found {len(df)} live events for {city} on {travel_date}")
    return df

def fetch_future_events(city: str, days_ahead: int = 60) -> pd.DataFrame:
    """Fetch upcoming events for a single city N days into the future.

    Parameters
    ----------
    city : str
        City name to query.
    days_ahead : int, optional
        Look-ahead window in days (default: 60).

    Returns
    -------
    pandas.DataFrame
        Events DataFrame for the requested window. Empty DataFrame when
        the city is unknown or API returns no events.
    """
    if city not in CITY_COORDS:
        print(f"[WARNING] City '{city}' not recognized.")
        return pd.DataFrame()

    lat, lon = CITY_COORDS[city].split(",")
    today = datetime.utcnow()
    start = today.strftime("%Y-%m-%d")
    end = (today + timedelta(days=days_ahead)).strftime("%Y-%m-%d")

    print(f"[INFO] Fetching events for {city} for the next {days_ahead} days...")
    events = query_events(lat, lon, start, end)
    rows = [{
        "city": city,
        "title": e.get("title"),
        "category": e.get("category"),
        "rank": e.get("rank", 0),
        "start": e.get("start"),
        "end": e.get("end"),
        "source": "predicthq"
    } for e in events]

    return pd.DataFrame(rows)
# Usage: df_future = fetch_future_events("Paris", 90)

# ==========================================================
# Standalone Test Run
# ==========================================================
if __name__ == "__main__":
    df = fetch_predicthq_events()
    out_path = PROCESSED_DIR / "predicthq_events.csv"
    df.to_csv(out_path, index=False)
    print(f"[SUCCESS] Saved PredictHQ events → {out_path}")
