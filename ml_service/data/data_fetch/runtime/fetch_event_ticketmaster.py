"""ml_service.data.data_fetch.runtime.fetch_event_ticketmaster
--------------------------------------------------------------
Runtime utilities to fetch events from the Ticketmaster Discovery API.

The module provides two primary entry points used by the runtime
pipeline and API layer:

- ``fetch_ticketmaster_events``: batch fetcher for a list of cities and a
    configured look-ahead window (used by pipeline jobs).
- ``fetch_live_events``: single-city/day fetch used by FastAPI endpoints.

Returned DataFrame schema (columns):
``city``, ``title``, ``category``, ``start``, ``end``, ``venue``, ``url``, ``source``

Notes
-----
- Requires a valid ``TICKETMASTER_API_KEY`` set in the environment or .env.
- Network errors are handled gracefully and result in empty lists/frames.
"""

import os
import time
import sys
import requests
import pandas as pd
from datetime import datetime, timedelta
from dotenv import load_dotenv
from pathlib import Path
from typing import Any, Dict, List, Optional

# ==========================================================
# 0 - Path setup
# ==========================================================
BASE_DIR = Path(__file__).resolve().parents[2]  # mlservice/data/
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

ML_SERVICE_DIR = Path(__file__).resolve().parents[3]
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

from app.taxonomy import UK_CITY_NAMES

# ==========================================================
# 1 - API setup
# ==========================================================
load_dotenv()
API_KEY = os.getenv("TICKETMASTER_API_KEY")
if not API_KEY:
    print("[WARNING] TICKETMASTER_API_KEY not set - Ticketmaster events will be unavailable")
    API_KEY = None  # Set to None instead of raising error

BASE_URL = "https://app.ticketmaster.com/discovery/v2/events.json"
DEFAULT_COUNTRY = "GB"

CITY_LIST = list(UK_CITY_NAMES)


# ==========================================================
# 2 - Core API Request
# ==========================================================
def query_ticketmaster(city: str, start_date: str, end_date: str, size: int = 50) -> List[Dict[str, Any]]:
    """Query Ticketmaster API for events in a city within a date range.

    Parameters
    ----------
    city : str
        City name to query.
    start_date : str
        ISO datetime string start (e.g. '2025-12-01T00:00:00Z').
    end_date : str
        ISO datetime string end.
    size : int, optional
        Maximum number of events to request (default: 50).

    Returns
    -------
    list of dict
        Parsed list of event dictionaries. Returns an empty list if the API
        key is not configured or on request failures.
    """
    if not API_KEY:
        return []  # Return empty list if no API key

    params = {
        "apikey": API_KEY,
        "city": city,
        "countryCode": DEFAULT_COUNTRY,
        "size": size,
        "sort": "relevance,desc",
        "startDateTime": start_date,
        "endDateTime": end_date,
    }

    try:
        res = requests.get(BASE_URL, params=params, timeout=20)
        res.raise_for_status()
    except requests.RequestException as e:
        print(f"[WARNING] Ticketmaster request failed for {city}: {e}")
        return []

    data = res.json()
    events = data.get("_embedded", {}).get("events", [])
    parsed: List[Dict[str, Any]] = []

    for e in events:
        embedded = e.get("_embedded", {})
        venue = embedded.get("venues", [{}])[0]
        category = e.get("classifications", [{}])[0].get("segment", {}).get("name", "Event")
        title = e.get("name")
        parsed.append({
            "city": venue.get("city", {}).get("name", city),
            "title": title,
            "category": category,
            "start": e.get("dates", {}).get("start", {}).get("localDate"),
            "end": e.get("dates", {}).get("end", {}).get("localDate"),
            "venue": venue.get("name"),
            "url": e.get("url"),
            "source": "ticketmaster"
        })

    return parsed


# ==========================================================
# 3 - Runtime Pipeline Fetcher
# ==========================================================
def fetch_ticketmaster_events(cities: Optional[List[str]] = None, days_ahead: int = 30) -> pd.DataFrame:
    """Fetch upcoming events for multiple cities (runtime mode).

    Parameters
    ----------
    cities : list of str, optional
        List of cities to query. Defaults to ``CITY_LIST``.
    days_ahead : int, optional
        Number of days ahead to fetch (default: 30).

    Returns
    -------
    pandas.DataFrame
        DataFrame containing unified event records. Empty if no events.
    """
    if cities is None:
        cities = CITY_LIST

    today = datetime.utcnow()
    start = today.isoformat(timespec="seconds") + "Z"
    end = (today + timedelta(days=days_ahead)).isoformat(timespec="seconds") + "Z"

    all_rows: List[Dict[str, Any]] = []
    print(f"[INFO] Fetching Ticketmaster events for next {days_ahead} days...")

    for city in cities:
        print(f"[INFO] Fetching events in {city} ({start} -> {end}) ...")
        events = query_ticketmaster(city, start, end)
        all_rows.extend(events)
        time.sleep(1.0)  # be polite to API rate limits

    df = pd.DataFrame(all_rows)
    print(f"[SUCCESS] Total Ticketmaster events fetched: {len(df)}")
    return df


# ==========================================================
# 4 - Live Fetcher (FastAPI endpoint)
# ==========================================================
def fetch_live_events(
    city: str,
    travel_date: str,
    event_limit: int = 50
) -> pd.DataFrame:
    """Fetch live events for a given city and travel date.

    Parameters
    ----------
    city : str
        City name to query.
    travel_date : str
        ISO date string (YYYY-MM-DD) for the target day.
    event_limit : int, optional
        Maximum number of events to return (default: 50).

    Returns
    -------
    pandas.DataFrame
        DataFrame of events for the day. Returns an empty DataFrame when no
        events are found or if the API key is not configured.
    """
    dt = datetime.fromisoformat(travel_date)

    start = dt.isoformat(timespec="seconds") + "Z"
    end = (dt + timedelta(days=1)).isoformat(timespec="seconds") + "Z"

    print(f"[INFO] Fetching live Ticketmaster events in {city} on {travel_date} (limit={event_limit})")
    events = query_ticketmaster(city, start, end, size=event_limit)

    if not events:
        print(f"[INFO] No Ticketmaster events found for {city} on {travel_date}")
        return pd.DataFrame()

    df = pd.DataFrame(events)

    df["rank"] = range(1, len(df) + 1)

    print(f"[SUCCESS] Found {len(df)} live events for {city} on {travel_date}")
    return df



# ==========================================================
# 5 - Manual CLI Test
# ==========================================================
if __name__ == "__main__":
    print("Running standalone Ticketmaster fetch test...")
    df = fetch_ticketmaster_events()
    out_path = PROCESSED_DIR / "ticketmaster_events.csv"
    df.to_csv(out_path, index=False)
    print(f"[SUCCESS] Saved Ticketmaster events → {out_path}")
