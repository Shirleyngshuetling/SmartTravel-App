"""app.services.place_service — simple place lookup endpoints.

Extracted from main.py: nearby, details, related, search.
"""

import pandas as pd

from app.config import DEFAULT_NEARBY_COUNT, DEFAULT_RELATED_COUNT, DEFAULT_SEARCH_COUNT


def get_nearby(places: pd.DataFrame, city: str) -> list[dict]:
    """Return a random sample of places in the given city."""
    subset = places[places["city"].str.lower() == city.lower()].sample(
        n=min(DEFAULT_NEARBY_COUNT, len(places))
    )
    return subset.to_dict(orient="records")


def get_destination_details(places: pd.DataFrame, place_id: str) -> dict | None:
    """Return details for a single place by osm_id."""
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
    """Return related places by category & city using VarLen tags."""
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
    """Simple keyword search for POIs."""
    matches = places[
        (places["city"].str.lower() == city.lower())
        & (places["name"].str.lower().str.contains(keyword.lower()))
    ]
    if matches.empty:
        return []
    return matches.head(limit).to_dict(orient="records")
