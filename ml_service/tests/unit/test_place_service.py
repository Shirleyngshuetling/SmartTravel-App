"""Unit tests for app.services.place_service."""

import pandas as pd
import pytest

from app.services import place_service as ps


pytestmark = pytest.mark.unit


def _places_df() -> pd.DataFrame:
    """Return a small in-memory places dataset for service tests."""
    return pd.DataFrame(
        {
            "osm_id": ["1", "2", "3", "4"],
            "name": ["Tower Bridge", "Bridge Cafe", "Art Museum", "Paris Place"],
            "category": ["attraction", "cafe", "museum", "museum"],
            "city": ["London", "London", "London", "Paris"],
            "poi_tags": ["bridge|attraction", "cafe|food", "museum|art", "museum"],
            "poi_cuisines": ["", "coffee", "", ""],
        }
    )


def test_get_destination_details_returns_match_and_none_for_unknown():
    """Return a matching place for a known ID and None for an unknown ID."""
    places = _places_df()

    found = ps.get_destination_details(places, "1")
    missing = ps.get_destination_details(places, "999")

    assert found is not None
    assert found["name"] == "Tower Bridge"
    assert missing is None


def test_get_nearby_returns_records_for_city():
    """Return nearby place records for the requested city."""
    places = pd.DataFrame(
        {
            "osm_id": ["1", "2", "3"],
            "name": ["A", "B", "C"],
            "category": ["museum", "park", "cafe"],
            "city": ["London", "London", "London"],
            "latitude": [1.0, 2.0, 3.0],
            "longitude": [1.0, 2.0, 3.0],
        }
    )

    out = ps.get_nearby(places, city="London")

    assert len(out) == 3
    assert all(row["city"] == "London" for row in out)


def test_search_destination_filters_city_and_keyword_with_limit():
    """Filter destination search results by city, keyword, and limit."""
    places = pd.DataFrame(
        {
            "osm_id": [str(i) for i in range(12)],
            "name": [f"Bridge Spot {i}" for i in range(12)],
            "category": ["attraction"] * 12,
            "city": ["London"] * 12,
        }
    )

    results = ps.search_destination(places, city="London", keyword="bridge", limit=5)

    assert len(results) == 5
    assert all("bridge" in row["name"].lower() for row in results)


def test_get_related_destinations_matches_tag_cuisine_or_category():
    """Return related destinations that match by tag, cuisine, or category."""
    places = _places_df()

    results = ps.get_related_destinations(places, category="museum", city="London", limit=10)

    assert len(results) >= 1
    assert all(row["city"] == "London" for row in results)


def test_get_related_destinations_returns_empty_when_city_not_found():
    """Return an empty list when the requested city has no matching places."""
    places = _places_df()

    results = ps.get_related_destinations(places, category="museum", city="Berlin")

    assert results == []
