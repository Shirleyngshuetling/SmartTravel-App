"""Event source fallback router.

This module tries multiple event providers in priority order and returns
the first non-empty result. The priority order is:

- Ticketmaster
- Wikidata
- UK Local council feed

Each provider function is expected to return a Pandas DataFrame; this
router attaches a ``source`` column describing which provider supplied
the results.
"""

import pandas as pd
from typing import Optional

from .fetch_event_ticketmaster import fetch_live_events as fetch_ticketmaster
from .fetch_event_wikidata import fetch_live_events as fetch_wikidata
from .fetch_event_uklocal import fetch_live_events as fetch_uklocal


def fetch_events_with_fallback(city: str, travel_date: str) -> pd.DataFrame:
    """Return events for a city/date using provider fallback.

    The function calls upstream providers in order and returns the first
    non-empty DataFrame. All exceptions from providers are caught and
    logged to stderr as warnings; the function aims to be resilient so
    callers can rely on an empty DataFrame when no provider succeeds.

    Parameters
    ----------
    city : str
        City name (case-sensitive as expected by providers).
    travel_date : str
        Date string in ``YYYY-MM-DD`` format.

    Returns
    -------
    pandas.DataFrame
        DataFrame of event records from the first successful provider,
        or an empty DataFrame if none succeed.
    """

    # 1. Ticketmaster (best quality)
    try:
        df = fetch_ticketmaster(city, travel_date)
        if df is not None and not df.empty:
            df["source"] = "ticketmaster"
            return df
    except Exception as e:
        print(f"[WARNING] Ticketmaster error: {e}")

    # 2. Wikidata (free fallback)
    try:
        df = fetch_wikidata(city, travel_date)
        if df is not None and not df.empty:
            df["source"] = "wikidata"
            return df
    except Exception as e:
        print(f"[WARNING] Wikidata error: {e}")

    # 3. UK Local Council data (optional)
    try:
        df = fetch_uklocal(city, travel_date)
        if df is not None and not df.empty:
            df["source"] = "uk_local"
            return df
    except Exception as e:
        print(f"[WARNING] UK Local data error: {e}")

    # Nothing found
    print("[INFO] No event sources available.")
    return pd.DataFrame()
