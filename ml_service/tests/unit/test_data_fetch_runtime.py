"""Unit tests for data.data_fetch.runtime.weather_router and cache."""

import time
from datetime import datetime, timedelta
from unittest.mock import patch

import pandas as pd
import pytest

pytestmark = pytest.mark.unit


# ---------------------------------------------------------------------------
# DFR-01 to DFR-03: get_weather_for_date
# ---------------------------------------------------------------------------

def test_get_weather_for_date_uses_openweather_within_5_days():
    """Dates ≤5 days ahead route to OpenWeather; Open-Meteo not called."""
    from data.data_fetch.runtime import weather_router

    target = datetime.now() + timedelta(days=3)

    with patch.object(weather_router, "_fetch_openweather", return_value=("Clear", 15.0)) as mock_ow, \
         patch.object(weather_router, "_fetch_openmeteo", return_value=(None, None)) as mock_om:

        weather, temp = weather_router.get_weather_for_date("London", target)

    mock_ow.assert_called_once()
    mock_om.assert_not_called()
    assert weather == "Clear"
    assert temp == 15.0


def test_get_weather_for_date_uses_openmeteo_beyond_5_days():
    """Dates >5 days ahead route to Open-Meteo; OpenWeather not called."""
    from data.data_fetch.runtime import weather_router

    target = datetime.now() + timedelta(days=10)

    with patch.object(weather_router, "_fetch_openweather", return_value=(None, None)) as mock_ow, \
         patch.object(weather_router, "_fetch_openmeteo", return_value=("Clouds", 12.0)) as mock_om:

        weather, temp = weather_router.get_weather_for_date("London", target)

    mock_om.assert_called_once()
    mock_ow.assert_not_called()
    assert weather == "Clouds"
    assert temp == 12.0


def test_get_weather_for_date_parses_string_date():
    """ISO string date is parsed correctly and routed based on look-ahead."""
    from data.data_fetch.runtime import weather_router

    # Use a far-future date string so Open-Meteo is selected
    future = (datetime.now() + timedelta(days=30)).strftime("%Y-%m-%d")

    with patch.object(weather_router, "_fetch_openmeteo", return_value=("Rain", 8.0)) as mock_om, \
         patch.object(weather_router, "_fetch_openweather", return_value=(None, None)):

        weather, temp = weather_router.get_weather_for_date("Manchester", future)

    mock_om.assert_called_once()
    assert weather == "Rain"


# ---------------------------------------------------------------------------
# DFR-04 to DFR-06: fetch_forecast / fetch_live_weather
# ---------------------------------------------------------------------------

def test_fetch_forecast_batch_multi_city():
    """Batch fetch returns DataFrame with city/day combos and correct columns."""
    from data.data_fetch.runtime import weather_router

    cities = ["London", "Manchester"]
    days = 2

    with patch.object(weather_router, "_fetch_openweather", return_value=("Clear", 14.0)), \
         patch("data.data_fetch.runtime.weather_router.time") as mock_time:
        mock_time.sleep = lambda *_: None
        df = weather_router.fetch_forecast(cities=cities, days_ahead=days)

    assert isinstance(df, pd.DataFrame)
    assert len(df) == len(cities) * days
    for col in ("city", "forecast_day", "weather", "temp", "source"):
        assert col in df.columns


def test_fetch_forecast_defaults_to_uk_cities():
    """Default cities loaded from taxonomy when not specified."""
    from data.data_fetch.runtime import weather_router
    from app.taxonomy import UK_CITY_NAMES

    with patch.object(weather_router, "_fetch_openweather", return_value=("Clear", 14.0)), \
         patch("data.data_fetch.runtime.weather_router.time") as mock_time:
        mock_time.sleep = lambda *_: None
        df = weather_router.fetch_forecast(days_ahead=1)

    assert len(df) == len(UK_CITY_NAMES)
    assert set(df["city"].unique()) == set(UK_CITY_NAMES)


def test_fetch_live_weather_single_row():
    """Single-city fetch returns single-row DataFrame with required columns."""
    from data.data_fetch.runtime import weather_router

    target_date = (datetime.now() + timedelta(days=2)).strftime("%Y-%m-%d")

    with patch.object(weather_router, "_fetch_openweather", return_value=("Drizzle", 11.0)):
        df = weather_router.fetch_live_weather("Bristol", target_date)

    assert isinstance(df, pd.DataFrame)
    assert len(df) == 1
    row = df.iloc[0]
    assert row["city"] == "Bristol"
    assert row["forecast_day"] == target_date
    for col in ("city", "forecast_day", "weather", "temp", "source"):
        assert col in df.columns


# ---------------------------------------------------------------------------
# DFR-07 to DFR-10: TTLCache
# ---------------------------------------------------------------------------

def test_ttlcache_get_put_hit():
    """Stored value returned before TTL expiration."""
    from data.data_fetch.runtime.cache import TTLCache

    cache: TTLCache[str] = TTLCache(ttl_seconds=60)
    cache.put(("key", "a"), "hello")

    assert cache.get(("key", "a")) == "hello"


def test_ttlcache_expired_entry_evicted():
    """Expired entries return None after TTL elapsed."""
    from data.data_fetch.runtime.cache import TTLCache

    cache: TTLCache[int] = TTLCache(ttl_seconds=1)
    cache.put(("k",), 42)

    # Fake the stored timestamp to be in the past
    cache._cache[("k",)] = (42, time.time() - 2)

    assert cache.get(("k",)) is None


def test_ttlcache_clear_removes_all():
    """clear() evicts all entries; size becomes 0."""
    from data.data_fetch.runtime.cache import TTLCache

    cache: TTLCache[float] = TTLCache(ttl_seconds=3600)
    cache.put(("a",), 1.0)
    cache.put(("b",), 2.0)
    cache.put(("c",), 3.0)

    assert cache.size == 3
    cache.clear()
    assert cache.size == 0


def test_ttlcache_different_key_types():
    """Different tuple keys map to independent values."""
    from data.data_fetch.runtime.cache import TTLCache

    cache: TTLCache[str] = TTLCache(ttl_seconds=3600)
    cache.put(("london", 6), "summer")
    cache.put(("edinburgh", 12), "winter")

    assert cache.get(("london", 6)) == "summer"
    assert cache.get(("edinburgh", 12)) == "winter"
    assert cache.get(("london", 12)) is None
