import pandas as pd
import requests
from datetime import datetime

WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"


def _format_date(date):
    """Convert YYYY-MM-DD → YYYY-MM-DDT00:00:00Z."""
    return datetime.fromisoformat(date).strftime("%Y-%m-%dT00:00:00Z")


def fetch_live_events(city: str, travel_date: str) -> pd.DataFrame:
    """
    Fetch events from Wikidata for a given city + travel date.
    Always free and unlimited.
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
        data = resp.json()
        results = data["results"]["bindings"]
    except Exception:
        return pd.DataFrame()

    if not results:
        return pd.DataFrame()

    rows = []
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
