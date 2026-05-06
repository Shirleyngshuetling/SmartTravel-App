"""Local UK events fetcher (lightweight fallback).

This module contains a minimal fetcher used as a fallback source for
local UK events (example: London). It is purposely small and intended
for runtime use by API endpoints when larger upstream event providers
are unavailable.

The returned DataFrame has columns similar to other event fetchers:
``id``, ``name``, ``start_time``, ``venue``, ``venue_city``, ``venue_country``, ``url``, ``rank``.
"""

import pandas as pd
import requests
from datetime import datetime
from typing import Any, Dict, List

LONDON_EVENTS_URL = "https://api.london.gov.uk/events"  # example placeholder


def fetch_live_events(city: str, travel_date: str) -> pd.DataFrame:
    """Fetch simple local events for a city on a given date.

    This is a small, best-effort fetcher intended as a fallback when
    primary sources are unavailable. The implementation currently only
    supports London; extend ``LONDON_EVENTS_URL`` or add more
    providers for other cities.

    Parameters
    ----------
    city : str
        City name (case-insensitive). Only "London" is supported by
        the default implementation.
    travel_date : str
        Date string in ISO format (YYYY-MM-DD). Events whose
        ``startDate`` begins with this string will be returned.

    Returns
    -------
    pandas.DataFrame
        DataFrame of event records. Returns an empty DataFrame when the
        city is unsupported or on any request/parsing failure.
    """
    if city.lower() != "london":
        return pd.DataFrame()

    try:
        resp = requests.get(LONDON_EVENTS_URL, timeout=10)
        resp.raise_for_status()
        events = resp.json()
    except requests.RequestException as exc:
        print(f"[WARNING] London events request failed: {exc}")
        return pd.DataFrame()
    except ValueError:
        # JSON decoding error
        print("[WARNING] Failed to decode JSON from London events API")
        return pd.DataFrame()

    rows: List[Dict[str, Any]] = []
    for idx, e in enumerate(events):
        start = e.get("startDate")
        if not start:
            continue

        if start.startswith(travel_date):
            rows.append({
                "id": e.get("id"),
                "name": e.get("title"),
                "start_time": start,
                "venue": e.get("location"),
                "venue_city": city,
                "venue_country": "United Kingdom",
                "url": e.get("url"),
                "rank": idx + 1,
            })

    return pd.DataFrame(rows)
