"""Wikidata event fetcher (lightweight).

Provides a small helper to query Wikidata SPARQL for events in a given
city on a specific date. Results are returned as a Pandas DataFrame
compatible with other event fetchers in the pipeline.
"""

import pandas as pd
import requests
from datetime import datetime
from typing import Any, Dict, List

WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"


def _format_date(date: str) -> str:
    """Convert an ISO date YYYY-MM-DD into SPARQL datetime format.

    Parameters
    ----------
    date : str
        Date in ``YYYY-MM-DD`` format.

    Returns
    -------
    str
        Date formatted as ``YYYY-MM-DDT00:00:00Z`` suitable for SPARQL
        string comparisons.
    """
    return datetime.fromisoformat(date).strftime("%Y-%m-%dT00:00:00Z")


def fetch_live_events(city: str, travel_date: str) -> pd.DataFrame:
    """Fetch events from Wikidata for a given city and travel date.

    Parameters
    ----------
    city : str
        City name to search for (English label match).
    travel_date : str
        Date string in ``YYYY-MM-DD`` format. Events whose start time
        begins with this string are returned.

    Returns
    -------
    pandas.DataFrame
        DataFrame of events with columns ``id``, ``name``, ``start_time``,
        ``venue``, ``venue_city``, ``venue_country``, ``url``, ``rank``.

    Notes
    -----
    - Uses the public Wikidata SPARQL endpoint which has rate limits.
    - On network or parsing failures an empty DataFrame is returned.
    """
    date_iso = _format_date(travel_date)

    query = f"""
    SELECT ?item ?itemLabel ?start ?locationLabel ?url WHERE {{
      ?item wdt:P31/wdt:P279* wd:Q1656682;      # event
            wdt:P276 ?location;                 # location
            wdt:P580 ?start.                    # start time

      ?location wdt:P131*/rdfs:label "{city}"@en.

      FILTER (STRSTARTS(STR(?start), "{travel_date}"))

      OPTIONAL {{ ?item wdt:P856 ?url. }}
      SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
    }}
    LIMIT 50
    """

    try:
        resp = requests.get(
            WIKIDATA_SPARQL,
            params={"query": query, "format": "json"},
            timeout=10,
        )
        resp.raise_for_status()
        data = resp.json()
        results = data.get("results", {}).get("bindings", [])
    except requests.RequestException as exc:
        print(f"[WARNING] Wikidata request failed: {exc}")
        return pd.DataFrame()
    except ValueError:
        # JSON decoding failed
        print("[WARNING] Failed to decode JSON from Wikidata response")
        return pd.DataFrame()

    if not results:
        return pd.DataFrame()

    rows: List[Dict[str, Any]] = []
    for idx, r in enumerate(results):
        rows.append({
            "id": r["item"]["value"],
            "name": r["itemLabel"]["value"],
            "start_time": r["start"]["value"],
            "venue": r["locationLabel"]["value"],
            "venue_city": city,
            "venue_country": "United Kingdom",
            "url": r.get("url", {}).get("value"),
            "rank": idx + 1,
        })

    return pd.DataFrame(rows)
