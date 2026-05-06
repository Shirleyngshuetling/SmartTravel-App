"""data.data_fetch.runtime.event_router - Event source fallback router.

Tries multiple event providers in priority order and returns the first
non-empty result.  The priority order is:

1. Ticketmaster
2. Wikidata
3. UK Local council feed

Each provider function returns a Pandas DataFrame; this router attaches a
``source`` column describing which provider supplied the results.
"""

from __future__ import annotations

import logging
import random
from datetime import datetime
from typing import Optional

import pandas as pd

try:
    from .providers.ticketmaster import fetch_live_events as fetch_ticketmaster
    from .providers.wikidata import fetch_live_events as fetch_wikidata
    from .providers.uklocal import fetch_live_events as fetch_uklocal
except ImportError:
    # Support direct script execution (no package context).
    import sys
    from pathlib import Path

    project_root = Path(__file__).resolve().parents[3]
    if str(project_root) not in sys.path:
        sys.path.insert(0, str(project_root))

    from data.data_fetch.runtime.providers.ticketmaster import fetch_live_events as fetch_ticketmaster
    from data.data_fetch.runtime.providers.wikidata import fetch_live_events as fetch_wikidata
    from data.data_fetch.runtime.providers.uklocal import fetch_live_events as fetch_uklocal

logger = logging.getLogger(__name__)


def fetch_events_with_fallback(
    city: str,
    travel_date: str,
    travel_end_date: Optional[str] = None,
    event_limit: int = 50,
) -> pd.DataFrame:
    """Return events for a city/date using provider fallback.

    The function calls upstream providers in order and returns the first
    non-empty DataFrame.  All exceptions from providers are caught and
    logged as warnings; the function aims to be resilient so callers can
    rely on an empty DataFrame when no provider succeeds.

    For multi-day trips, events are fetched across the entire date range
    and limited proportionally.

    Parameters
    ----------
    city : str
        City name (case-sensitive as expected by providers).
    travel_date : str
        Start date string in ``YYYY-MM-DD`` format.
    travel_end_date : str, optional
        End date string in ``YYYY-MM-DD`` format.
    event_limit : int, optional
        Maximum total events to return (default: 50).

    Returns
    -------
    pd.DataFrame
        DataFrame of event records from the first successful provider,
        or an empty DataFrame if none succeed.
    """
    is_date_range = travel_end_date and travel_end_date != travel_date
    if is_date_range:
        return _fetch_events_for_date_range(
            city=city,
            start_date=travel_date,
            end_date=travel_end_date,
            event_limit=event_limit,
        )

    # Single day query - try providers in priority order
    for provider_name, fetch_fn in [
        ("ticketmaster", fetch_ticketmaster),
        ("wikidata", fetch_wikidata),
        ("uk_local", fetch_uklocal),
    ]:
        try:
            df = fetch_fn(city, travel_date, event_limit=event_limit)
            if df is not None and not df.empty:
                df["source"] = provider_name
                return df
        except Exception as e:
            logger.warning("%s error for %s on %s: %s", provider_name, city, travel_date, e)

    logger.info("No event sources available for %s on %s", city, travel_date)
    return pd.DataFrame()


def _fetch_events_for_date_range(
    city: str,
    start_date: str,
    end_date: str,
    event_limit: int = 50,
    max_sample_days: int = 5,
) -> pd.DataFrame:
    """Fetch events across a date range with proportional daily limits.

    For multi-day trips, samples up to ``max_sample_days`` random days
    from the range and fetches events for those days only.
    """
    try:
        start_dt = datetime.strptime(start_date, "%Y-%m-%d")
        end_dt = datetime.strptime(end_date, "%Y-%m-%d")
        num_days = max(1, (end_dt - start_dt).days + 1)
    except ValueError as e:
        logger.warning("Invalid date range: %s", e)
        return pd.DataFrame()

    # Sample random days if the trip is longer than max_sample_days
    if num_days > max_sample_days:
        all_offsets = list(range(num_days))
        sampled_offsets = sorted(random.sample(all_offsets, max_sample_days))
        sampled_dates = [start_dt + pd.Timedelta(days=offset) for offset in sampled_offsets]
        logger.info("Trip is %d days; sampling %d random days for event fetching", num_days, max_sample_days)
    else:
        sampled_dates = [start_dt + pd.Timedelta(days=i) for i in range(num_days)]
        logger.info("Trip is %d days; fetching all days for events", num_days)

    num_sampled = len(sampled_dates)
    events_per_day = max(1, event_limit // num_sampled)
    remaining_events = event_limit - (events_per_day * num_sampled)

    logger.info("Fetching events for %s on %d sampled days: %d events/day, limit=%d",
                city, num_sampled, events_per_day, event_limit)

    all_events = []
    for day_index, current_date in enumerate(sampled_dates):
        date_str = current_date.strftime("%Y-%m-%d")
        day_limit = events_per_day + (1 if day_index < remaining_events else 0)

        try:
            df = fetch_ticketmaster(city, date_str, event_limit=day_limit)
            if df is not None and not df.empty:
                df["event_date"] = date_str
                df["source"] = "ticketmaster"
                all_events.append(df)
                logger.info("  Sampled day %d/%d (%s): %d events", day_index + 1, num_sampled, date_str, len(df))
        except Exception as e:
            logger.warning("Ticketmaster error for %s: %s", date_str, e)

    if not all_events:
        logger.info("No events found for %s in date range %s to %s", city, start_date, end_date)
        return pd.DataFrame()

    combined_df = pd.concat(all_events, ignore_index=True)
    if "rank" in combined_df.columns:
        combined_df = combined_df.sort_values("rank").head(event_limit)
    else:
        combined_df = combined_df.head(event_limit)

    logger.info("Total events fetched: %d across %d sampled days", len(combined_df), num_sampled)
    return combined_df
