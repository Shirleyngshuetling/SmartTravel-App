"""Unit tests for data.data_fetch.training.merge_overpass_wikidata."""

from __future__ import annotations

import pandas as pd
import pytest

pytestmark = pytest.mark.unit


def test_clean_osm_tag_splits_and_filters_suspicious_values():
    """Semicolon lists are split and suspicious tokens are removed."""
    from data.data_fetch.training.merge_overpass_wikidata import clean_osm_tag

    tags = clean_osm_tag("cafe;restaurant;yes;  ;unknown;123")

    assert tags == ["cafe", "restaurant"]


def test_haversine_distance_same_point_is_zero():
    """Distance for identical coordinates should be approximately zero."""
    from data.data_fetch.training.merge_overpass_wikidata import haversine_distance

    distance_km = haversine_distance(51.5074, -0.1278, 51.5074, -0.1278)

    assert distance_km < 0.001


def test_calculate_distance_to_city_center_unknown_city_returns_nan():
    """Unknown city keys should return NaN for center distance."""
    from data.data_fetch.training.merge_overpass_wikidata import calculate_distance_to_city_center

    row = pd.Series({"city": "NotARealCity", "latitude": 51.5, "longitude": -0.1})
    result = calculate_distance_to_city_center(row)

    assert pd.isna(result)


def test_calculate_osm_completeness_partial_fields():
    """Completeness score reflects proportion of populated important fields."""
    from data.data_fetch.training.merge_overpass_wikidata import calculate_osm_completeness

    row = pd.Series(
        {
            "name": "Museum",
            "name_en": "Museum",
            "phone": "123",
            "website": "https://example.com",
            "email": None,
            "opening_hours": None,
            "addr_street": "Main St",
            "addr_city": "London",
            "addr_postcode": "AB12",
            "description": "nice",
            "wheelchair": "yes",
            "cuisine": None,
            "stars": None,
            "rating": None,
            "image": None,
            "wikidata": "Q1",
            "wikipedia": None,
        }
    )

    score = calculate_osm_completeness(row)

    assert 0.5 < score < 0.8


def test_create_cuisine_features_marks_expected_columns():
    """Cuisine indicator columns are generated with correct binary values."""
    from data.data_fetch.training.merge_overpass_wikidata import create_cuisine_features

    df = pd.DataFrame({"cuisine": ["italian;pizza", "chinese", None]})
    out = create_cuisine_features(df)

    assert out.loc[0, "cuisine_italian"] == 1
    assert out.loc[0, "cuisine_pizza"] == 1
    assert out.loc[1, "cuisine_chinese"] == 1
    assert out.loc[2, "cuisine_italian"] == 0


def test_create_osm_category_tag_features_from_tags_and_legacy_fields():
    """Tag features are extracted from merged tags and legacy category fields."""
    from data.data_fetch.training.merge_overpass_wikidata import create_osm_category_tag_features

    df = pd.DataFrame(
        {
            "tags": ["cafe;museum", "park", ""],
            "tourism": [None, "gallery", None],
            "leisure": [None, None, "garden"],
            "amenity": ["restaurant", None, None],
            "shop": [None, None, None],
            "historic": [None, None, None],
        }
    )

    out = create_osm_category_tag_features(df)

    assert out.loc[0, "tag_cafe"] == 1
    assert out.loc[0, "tag_museum"] == 1
    assert out.loc[1, "tag_park"] == 1
    assert out.loc[0, "tag_gallery"] == 0


def test_calculate_poi_density_cluster_higher_than_outlier():
    """Dense cluster points should have higher density than far outliers."""
    from data.data_fetch.training.merge_overpass_wikidata import calculate_poi_density

    df = pd.DataFrame(
        {
            "latitude": [51.5074, 51.5075, 51.5076, 55.9533],
            "longitude": [-0.1278, -0.1277, -0.1276, -3.1883],
        }
    )

    density = calculate_poi_density(df, k_neighbors=2)

    assert density.iloc[0] > density.iloc[3]


def test_is_destination_attraction_true_for_destination_tag():
    """Destination categories in tags should be flagged as destination attractions."""
    from data.data_fetch.training.merge_overpass_wikidata import is_destination_attraction

    row = pd.Series(
        {
            "tags": "museum;attraction",
            "tourism": None,
            "historic": None,
            "building": None,
            "leisure": None,
            "name": "City Museum",
            "wikipedia_pageviews_avg": 0,
            "sitelinks_count": 0,
        }
    )

    assert is_destination_attraction(row) is True


def test_is_destination_attraction_false_for_regular_cafe():
    """Non-destination POIs without heuristic triggers should be false."""
    from data.data_fetch.training.merge_overpass_wikidata import is_destination_attraction

    row = pd.Series(
        {
            "tags": "cafe",
            "tourism": None,
            "historic": None,
            "building": None,
            "leisure": None,
            "name": "Neighborhood Cafe",
            "wikipedia_pageviews_avg": 0,
            "sitelinks_count": 0,
        }
    )

    assert is_destination_attraction(row) is False


def test_calculate_destination_quality_zero_for_non_destination():
    """Non-destination rows should always produce destination quality 0."""
    from data.data_fetch.training.merge_overpass_wikidata import calculate_destination_quality

    row = pd.Series(
        {
            "is_destination_attraction": False,
            "wikipedia_pageviews_avg": 500,
            "sitelinks_count": 50,
            "osm_completeness": 1.0,
            "tags": "museum",
        }
    )

    assert calculate_destination_quality(row) == 0.0


def test_calculate_popularity_score_clipped_to_unit_range():
    """Popularity score should be clipped to [0, 1]."""
    from data.data_fetch.training.merge_overpass_wikidata import calculate_popularity_score

    row = pd.Series(
        {
            "is_destination_attraction": True,
            "distance_to_center_km": 0.0,
            "poi_density": 999.0,
            "osm_completeness": 1.0,
            "destination_quality": 1.0,
            "wikipedia": "Some_Page",
            "wikipedia_pageviews_avg": 1_000_000,
            "sitelinks_count": 10_000,
        }
    )

    score = calculate_popularity_score(row)

    assert 0.0 <= score <= 1.0


def test_enrich_poi_with_nominatim_updates_missing_address(monkeypatch):
    """Successful reverse geocode should fill missing city/postcode/country."""
    from data.data_fetch.training import merge_overpass_wikidata as mod

    class _Response:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "address": {
                    "city": "London",
                    "postcode": "SW1A 1AA",
                    "country": "United Kingdom",
                }
            }

    calls: dict[str, int] = {"sleep": 0}

    monkeypatch.setattr(mod.requests, "get", lambda *args, **kwargs: _Response())
    monkeypatch.setattr(mod.time, "sleep", lambda *_: calls.__setitem__("sleep", calls["sleep"] + 1))

    poi = {"latitude": 51.5, "longitude": -0.1, "addr_city": None, "addr_postcode": None, "addr_country": None}
    out = mod.enrich_poi_with_nominatim(poi)

    assert out["addr_city"] == "London"
    assert out["addr_postcode"] == "SW1A 1AA"
    assert out["addr_country"] == "United Kingdom"
    assert calls["sleep"] == 1


def test_enrich_missing_addresses_applies_enrichment_function(monkeypatch):
    """Rows with missing address fields should be updated through enrichment call."""
    from data.data_fetch.training import merge_overpass_wikidata as mod

    def _filled_or_default(value, default):
        return default if pd.isna(value) or value == "" else value

    monkeypatch.setattr(
        mod,
        "enrich_poi_with_nominatim",
        lambda poi: {
            **poi,
            "addr_city": _filled_or_default(poi.get("addr_city"), "London"),
            "addr_postcode": _filled_or_default(poi.get("addr_postcode"), "AB1"),
            "addr_country": _filled_or_default(poi.get("addr_country"), "UK"),
        },
    )

    df = pd.DataFrame(
        {
            "osm_id": ["1", "2"],
            "latitude": [51.5, 51.6],
            "longitude": [-0.1, -0.2],
            "addr_city": [None, "Manchester"],
            "addr_postcode": [None, "M1"],
            "addr_country": [None, "UK"],
        }
    )

    out = mod.enrich_missing_addresses(df.copy())

    assert out.loc[0, "addr_city"] == "London"
    assert out.loc[0, "addr_postcode"] == "AB1"
    assert out.loc[0, "addr_country"] == "UK"


def test_merge_datasets_smoke_with_mocked_inputs(monkeypatch):
    """merge_datasets runs on tiny fixtures and produces expected engineered columns."""
    from data.data_fetch.training import merge_overpass_wikidata as mod

    df_wikidata = pd.DataFrame(
        {
            "osm_id": ["1", "2"],
            "name": ["Museum", ""],
            "category": ["attraction", "attraction"],
            "city": ["London", "London"],
            "latitude": [51.5074, 51.5075],
            "longitude": [-0.1278, -0.1277],
            "addr_city": ["London", "London"],
            "addr_postcode": ["SW1", "SW1"],
            "addr_country": ["UK", "UK"],
            "cuisine": ["italian", None],
            "wikipedia": ["Museum_Page", None],
            "wikidata_id": ["Q1", None],
            "wikipedia_pageviews_avg": [120.0, 0.0],
            "sitelinks_count": [8, 0],
            "tourism": ["museum", "attraction"],
            "leisure": [None, None],
            "amenity": [None, None],
            "shop": [None, None],
            "historic": [None, None],
        }
    )
    df_raw = pd.DataFrame({"osm_id": ["1", "2"], "dummy": [1, 2]})

    def _fake_read_csv(path, *args, **kwargs):
        if str(path) == str(mod.INPUT_WIKIDATA):
            return df_wikidata.copy()
        if str(path) == str(mod.INPUT_RAW):
            return df_raw.copy()
        raise AssertionError(f"Unexpected CSV path: {path}")

    monkeypatch.setattr(mod.pd, "read_csv", _fake_read_csv)
    monkeypatch.setattr(mod, "enrich_missing_addresses", lambda df: df)

    out = mod.merge_datasets()

    # unnamed POI row should be removed in step 12
    assert len(out) == 1
    assert "distance_to_center_km" in out.columns
    assert "poi_density" in out.columns
    assert "osm_completeness" in out.columns
    assert "popularity_score" in out.columns
    assert "has_wikipedia" in out.columns
    assert "has_wikidata" in out.columns
    assert "tags" in out.columns
    assert "tag_museum" in out.columns
