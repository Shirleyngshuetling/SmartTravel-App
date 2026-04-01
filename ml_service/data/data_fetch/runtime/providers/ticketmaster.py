"""data.data_fetch.runtime.providers.ticketmaster - Ticketmaster event API.

Fetches live events from the Ticketmaster Discovery API.
"""

from __future__ import annotations

import logging
import os
from datetime import datetime
from typing import Optional

import pandas as pd
import requests
from dotenv import load_dotenv

logger = logging.getLogger(__name__)

load_dotenv()
TICKETMASTER_KEY = os.getenv("TICKETMASTER_API_KEY")


def fetch_live_events(
    city: str,
    travel_date: str,
    event_limit: int = 50,
) -> pd.DataFrame:
    """Fetch events from Ticketmaster for a city and date.

    Parameters
    ----------
    city : str
        City name to query.
    travel_date : str
        Date string in ``YYYY-MM-DD`` format.
    event_limit : int, optional
        Maximum events to return (default: 50).

    Returns
    -------
    pd.DataFrame
        Event records or empty DataFrame on failure.
    """
    if not TICKETMASTER_KEY:
        logger.debug("TICKETMASTER_API_KEY not set - skipping Ticketmaster")
        return pd.DataFrame()

    url = "https://app.ticketmaster.com/discovery/v2/events.json"
    params = {
        "apikey": TICKETMASTER_KEY,
        "city": city,
        "startDateTime": f"{travel_date}T00:00:00Z",
        "endDateTime": f"{travel_date}T23:59:59Z",
        "size": event_limit,
        "sort": "date,asc",
    }

    try:
        res = requests.get(url, params=params, timeout=15)
        res.raise_for_status()
        data = res.json()
    except requests.RequestException as e:
        logger.warning("Ticketmaster error for %s on %s: %s", city, travel_date, e)
        return pd.DataFrame()

    events = data.get("_embedded", {}).get("events", [])
    if not events:
        return pd.DataFrame()

    rows = []
    for ev in events:
        rows.append({
            "name": ev.get("name", ""),
            "date": ev.get("dates", {}).get("start", {}).get("localDate", ""),
            "venue": ev.get("_embedded", {}).get("venues", [{}])[0].get("name", ""),
            "url": ev.get("url", ""),
            "category": ev.get("classifications", [{}])[0].get("segment", {}).get("name", ""),
            "rank": ev.get("rank", 0),
        })

    return pd.DataFrame(rows)
