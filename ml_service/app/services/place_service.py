"""app.services.place_service - simple place lookup endpoints.

Extracted from main.py: nearby, details, related, search.
"""

from __future__ import annotations

import pandas as pd

from app.config import DEFAULT_NEARBY_COUNT, DEFAULT_RELATED_COUNT, DEFAULT_SEARCH_COUNT


def get_nearby(places: pd.DataFrame, city: str) -> list[dict]:
    """Return a random sample of places in the given city.

    Filters places by city (case-insensitive) and returns a random sample
    of up to DEFAULT_NEARBY_COUNT locations.

    Parameters
    ----------
    places : pd.DataFrame
        Full places DataFrame with city column.
    city : str
        Destination city name (case-insensitive match).

    Returns
    -------
    list[dict]
        Random sample of up to DEFAULT_NEARBY_COUNT POIs as list of dicts.
    """
    subset = places[places["city"].str.lower() == city.lower()].sample(
        n=min(DEFAULT_NEARBY_COUNT, len(places))
    )
    return subset.to_dict(orient="records")


def get_destination_details(places: pd.DataFrame, place_id: str) -> dict | None:
    """Return details for a single place by osm_id.

    Looks up a single place by osm_id and returns its attributes as a dict.

    Parameters
    ----------
    places : pd.DataFrame
        Full places DataFrame with osm_id column.
    place_id : str
        OSM ID of the place to look up.

    Returns
    -------
    dict or None
        Place attributes as dict if found; None if no match.
    """
    place = places[places["osm_id"].astype(str) == str(place_id)]
    if place.empty:
        return None
    return place.iloc[0].to_dict()


def get_related_destinations(
    places: pd.DataFrame,
    category: str,
    city: str,
    limit: int = DEFAULT_RELATED_COUNT,
) -> list[dict]:
    """Return related places by category & city using VarLen tags.

    Filters places by city, then matches by category against poi_tags,
    poi_cuisines, and category columns. Returns random sample up to limit.

    Parameters
    ----------
    places : pd.DataFrame
        Full places DataFrame with city, category, poi_tags, poi_cuisines.
    category : str
        Category/cuisine keyword to match (case-insensitive).
    city : str
        Destination city name (case-insensitive match).
    limit : int
        Maximum number of related places to return.

    Returns
    -------
    list[dict]
        Random sample of up to limit matching POIs as list of dicts,
        or empty list if no city or matches found.
    """
    city_places = places[places["city"].str.lower() == city.lower()].copy()
    if city_places.empty:
        return []

    category_lower = category.lower()

    def matches_category(row: pd.Series) -> bool:
        tags_str = str(row.get("poi_tags", "")).lower()
        if category_lower in tags_str:
            return True
        cuisines_str = str(row.get("poi_cuisines", "")).lower()
        if category_lower in cuisines_str:
            return True
        if category_lower in str(row.get("category", "")).lower():
            return True
        return False

    filtered = city_places[city_places.apply(matches_category, axis=1)]
    if filtered.empty:
        return []

    subset = filtered.sample(n=min(limit, len(filtered)))
    return subset.to_dict(orient="records")


def search_destination(
    places: pd.DataFrame,
    city: str,
    keyword: str,
    limit: int = DEFAULT_SEARCH_COUNT,
) -> list[dict]:
    """Simple keyword search for POIs.

    Filters by city and searches place names for the given keyword
    (case-insensitive substring match).

    Parameters
    ----------
    places : pd.DataFrame
        Full places DataFrame with city and name columns.
    city : str
        Destination city name (case-insensitive match).
    keyword : str
        Search keyword to match in place names (case-insensitive).
    limit : int
        Maximum number of search results to return.

    Returns
    -------
    list[dict]
        Up to limit matching POIs as list of dicts, or empty list if no matches.
    """
    matches = places[
        (places["city"].str.lower() == city.lower())
        & (places["name"].str.lower().str.contains(keyword.lower()))
    ]
    if matches.empty:
        return []
    return matches.head(limit).to_dict(orient="records")
