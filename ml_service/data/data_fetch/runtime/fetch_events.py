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
from datetime import datetime
from typing import Optional

from .fetch_event_ticketmaster import fetch_live_events as fetch_ticketmaster
from .fetch_event_wikidata import fetch_live_events as fetch_wikidata
from .fetch_event_uklocal import fetch_live_events as fetch_uklocal


def fetch_events_with_fallback(
    city: str,
    travel_date: str,
    travel_end_date: Optional[str] = None,
    event_limit: int = 50
) -> pd.DataFrame:
    """Return events for a city/date using provider fallback.

    The function calls upstream providers in order and returns the first
    non-empty DataFrame. All exceptions from providers are caught and
    logged to stderr as warnings; the function aims to be resilient so
    callers can rely on an empty DataFrame when no provider succeeds.

    For multi-day trips, events are fetched across the entire date range
    and limited proportionally (e.g., 5 events per day for a 10-day trip = 50 events).

    Parameters
    ----------
    city : str
        City name (case-sensitive as expected by providers).
    travel_date : str
        Start date string in ``YYYY-MM-DD`` format.
    travel_end_date : str, optional
        End date string in ``YYYY-MM-DD`` format. If provided, fetches events
        across the entire date range.
    event_limit : int, optional
        Maximum total events to return (default: 50). For multi-day trips,
        this limit is applied across all days.

    Returns
    -------
    pandas.DataFrame
        DataFrame of event records from the first successful provider,
        or an empty DataFrame if none succeed.
    """
    # Determine if this is a date range query
    is_date_range = (
        travel_end_date
        and travel_end_date != travel_date
    )

    if is_date_range:
        return fetch_events_for_date_range(
            city=city,
            start_date=travel_date,
            end_date=travel_end_date,
            event_limit=event_limit
        )

    # Single day query - use original logic
    # 1. Ticketmaster (best quality)
    try:
        df = fetch_ticketmaster(city, travel_date, event_limit=event_limit)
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


def fetch_events_for_date_range(
    city: str,
    start_date: str,
    end_date: str,
    event_limit: int = 50,
    max_sample_days: int = 5
) -> pd.DataFrame:
    """Fetch events across a date range with proportional daily limits.

    For multi-day trips, this function samples up to ``max_sample_days`` random
    days from the range and fetches events for those days only. This avoids
    excessive API calls for long trips while still capturing event diversity.

    Events are distributed proportionally: if sampling 5 days from a 20-day trip,
    each sampled day gets (event_limit / 5) event quota.

    Parameters
    ----------
    city : str
        City name to query.
    start_date : str
        Start date in ``YYYY-MM-DD`` format.
    end_date : str
        End date in ``YYYY-MM-DD`` format.
    event_limit : int, optional
        Total maximum events to return across all days (default: 50).
        Events per sampled day = event_limit / num_sampled_days.
    max_sample_days : int, optional
        Maximum number of days to sample from the range (default: 5).
        If the trip is shorter than this, all days are fetched.

    Returns
    -------
    pandas.DataFrame
        Combined DataFrame of events across sampled days, limited to event_limit.
        Includes ``event_date`` column for each event's date.
    """
    try:
        start_dt = datetime.strptime(start_date, "%Y-%m-%d")
        end_dt = datetime.strptime(end_date, "%Y-%m-%d")
        num_days = max(1, (end_dt - start_dt).days + 1)
    except ValueError as e:
        print(f"[WARNING] Invalid date range: {e}")
        return pd.DataFrame()

    # Sample random days if the trip is longer than max_sample_days
    # This avoids excessive API calls for long trips (e.g., 30-day trips)
    if num_days > max_sample_days:
        import random
        # Generate all day offsets and sample randomly
        all_offsets = list(range(num_days))
        sampled_offsets = sorted(random.sample(all_offsets, max_sample_days))
        sampled_dates = [start_dt + pd.Timedelta(days=offset) for offset in sampled_offsets]
        print(f"[INFO] Trip is {num_days} days; sampling {max_sample_days} random days for event fetching")
    else:
        sampled_dates = [start_dt + pd.Timedelta(days=i) for i in range(num_days)]
        print(f"[INFO] Trip is {num_days} days; fetching all days for events")

    num_sampled = len(sampled_dates)

    # Distribute event limit proportionally across sampled days
    # e.g., 50 events / 5 sampled days = 10 events per sampled day
    events_per_day = max(1, event_limit // num_sampled)
    remaining_events = event_limit - (events_per_day * num_sampled)

    print(f"[INFO] Fetching events for {city} on {num_sampled} sampled days: {events_per_day} events/day, limit={event_limit}")

    all_events = []

    for day_index, current_date in enumerate(sampled_dates):
        date_str = current_date.strftime("%Y-%m-%d")

        # Add remaining events to first few days to handle rounding
        day_limit = events_per_day + (1 if day_index < remaining_events else 0)

        try:
            df = fetch_ticketmaster(city, date_str, event_limit=day_limit)
            if df is not None and not df.empty:
                df["event_date"] = date_str
                df["source"] = "ticketmaster"
                all_events.append(df)
                print(f"  Sampled day {day_index + 1}/{num_sampled} ({date_str}): {len(df)} events")
        except Exception as e:
            print(f"[WARNING] Ticketmaster error for {date_str}: {e}")

    if not all_events:
        print(f"[INFO] No events found for {city} in date range {start_date} to {end_date}")
        return pd.DataFrame()

    # Combine all daily events
    combined_df = pd.concat(all_events, ignore_index=True)

    # Sort by rank (relevance) and limit to total event_limit
    if "rank" in combined_df.columns:
        combined_df = combined_df.sort_values("rank").head(event_limit)
    else:
        combined_df = combined_df.head(event_limit)

    print(f"[SUCCESS] Total events fetched: {len(combined_df)} across {num_sampled} sampled days")
    return combined_df
