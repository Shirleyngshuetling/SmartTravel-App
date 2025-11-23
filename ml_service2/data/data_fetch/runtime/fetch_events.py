import pandas as pd

from .fetch_event_ticketmaster import fetch_live_events as fetch_ticketmaster
from .fetch_event_wikidata import fetch_live_events as fetch_wikidata
from .fetch_event_uklocal import fetch_live_events as fetch_uklocal


def fetch_events_with_fallback(city: str, travel_date: str) -> pd.DataFrame:
    """
    Try Ticketmaster → Wikidata → UK Local.
    Returns the first non-empty DataFrame.
    """
    # 1. Ticketmaster (best quality)
    try:
        df = fetch_ticketmaster(city, travel_date)
        if not df.empty:
            df["source"] = "ticketmaster"
            return df
    except Exception as e:
        print("⚠️ Ticketmaster error:", e)

    # 2. Wikidata (infinite free fallback)
    try:
        df = fetch_wikidata(city, travel_date)
        if not df.empty:
            df["source"] = "wikidata"
            return df
    except Exception as e:
        print("⚠️ Wikidata error:", e)

    # 3. UK Local Council data (optional)
    try:
        df = fetch_uklocal(city, travel_date)
        if not df.empty:
            df["source"] = "uk_local"
            return df
    except Exception as e:
        print("⚠️ UK Local data error:", e)

    # Nothing found
    print("⚠️ No event sources available.")
    return pd.DataFrame()
