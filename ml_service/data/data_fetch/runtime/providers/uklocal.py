"""data.data_fetch.runtime.providers.uklocal - UK Local council events.

Fetches events from UK local council feeds as an optional fallback.
"""

from __future__ import annotations

import logging
from typing import Optional

import pandas as pd
import requests

logger = logging.getLogger(__name__)


def fetch_live_events(
    city: str,
    travel_date: str,
) -> pd.DataFrame:
    """Fetch events from UK local council feeds.

    Parameters
    ----------
    city : str
        City name to query.
    travel_date : str
        Date string in ``YYYY-MM-DD`` format.

    Returns
    -------
    pd.DataFrame
        Event records or empty DataFrame on failure.
    """
    # UK local council feeds are optional and may not cover all cities.
    # This is a placeholder - actual implementation would query specific
    # council APIs or RSS feeds.
    logger.debug("UK Local council feed not implemented for %s", city)
    return pd.DataFrame()
