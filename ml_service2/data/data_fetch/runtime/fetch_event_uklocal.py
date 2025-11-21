import pandas as pd
import requests
from datetime import datetime

LONDON_EVENTS_URL = "https://api.london.gov.uk/events"  # example placeholder


def fetch_live_events(city: str, travel_date: str) -> pd.DataFrame:
    """
    Simple UK local fallback (London example).
    Extend with more cities if needed.
    """
    if city.lower() != "london":
        return pd.DataFrame()

    try:
        resp = requests.get(LONDON_EVENTS_URL, timeout=10)
        events = resp.json()
    except Exception:
        return pd.DataFrame()

    rows = []
    for idx, e in enumerate(events):
        if not e.get("startDate"):
            continue

        if e["startDate"].startswith(travel_date):
            rows.append({
                "id": e.get("id"),
                "name": e.get("title"),
                "start_time": e.get("startDate"),
                "venue": e.get("location"),
                "venue_city": city,
                "venue_country": "United Kingdom",
                "url": e.get("url"),
                "rank": idx + 1,
            })

    return pd.DataFrame(rows)
