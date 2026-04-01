"""data.data_fetch.runtime.providers.wikidata - Wikidata event API.

Fetches events from Wikidata's SPARQL endpoint as a free fallback.
"""

from __future__ import annotations

import logging
from datetime import datetime
from typing import Optional

import pandas as pd
import requests

logger = logging.getLogger(__name__)

# SPARQL endpoint
WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"


def fetch_live_events(
    city: str,
    travel_date: str,
) -> pd.DataFrame:
    """Fetch events from Wikidata for a city and date.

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
    query = f"""
    SELECT DISTINCT ?event ?eventLabel ?date ?locationLabel
    WHERE {{
      ?event wdt:P31/wdt:P279* wd:Q17642548;  # instance of event
             wdt:P276 ?location.
      ?location rdfs:label ?locationLabel.
      FILTER(LANG(?locationLabel) = "en").
      FILTER(CONTAINS(LCASE(?locationLabel), "{city.lower()}")).
      OPTIONAL {{ ?event wdt:P580 ?date. }}
      SERVICE wikibase:label {{ bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en". }}
    }}
    LIMIT 50
    """

    try:
        res = requests.get(
            WIKIDATA_SPARQL,
            params={"query": query, "format": "json"},
            headers={"User-Agent": "SmartTravel/1.0"},
            timeout=15,
        )
        res.raise_for_status()
        data = res.json()
    except requests.RequestException as e:
        logger.warning("Wikidata error for %s: %s", city, e)
        return pd.DataFrame()

    bindings = data.get("results", {}).get("bindings", [])
    if not bindings:
        return pd.DataFrame()

    rows = []
    for b in bindings:
        rows.append({
            "name": b.get("eventLabel", {}).get("value", ""),
            "date": b.get("date", {}).get("value", "")[:10],
            "venue": b.get("locationLabel", {}).get("value", ""),
            "url": b.get("event", {}).get("value", ""),
            "category": "event",
            "rank": 0,
        })

    return pd.DataFrame(rows)
