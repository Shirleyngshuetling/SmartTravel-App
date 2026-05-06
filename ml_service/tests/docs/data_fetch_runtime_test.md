# ML Service - Data Fetch Runtime Test Plan

This document outlines the test plan for tests/data/test_fetch_runtime.py, covering data/data_fetch/runtime/weather_router.py and data/data_fetch/runtime/cache.py.

## Module: data/data_fetch/runtime/weather_router.py

### Overview
Routes weather requests to the appropriate provider based on look-ahead: 5 days to OpenWeather, >5 days to Open-Meteo. Also provides batch fetching. Key functions: get_weather_for_date, fetch_forecast, fetch_live_weather.

### Plan
- Provider selection tested by mocking date arithmetic
- OpenWeather and Open-Meteo fetchers mocked to avoid real API calls
- Batch fetch tested with controlled city list

## Module: data/data_fetch/runtime/cache.py

### Overview
In-memory TTL cache for weather and event data. Key class: TTLCache.

### Plan
- Cache hit/miss/expiration tested with time mocking
- Generic type parameter tested with different value types

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DFR-01 | test_get_weather_for_date_uses_openweather_within_5_days | get_weather_for_date | Verify dates 5 days ahead route to OpenWeather | _fetch_openweather called; _fetch_openmeteo not called |
| DFR-02 | test_get_weather_for_date_uses_openmeteo_beyond_5_days | get_weather_for_date | Verify dates >5 days ahead route to Open-Meteo | _fetch_openmeteo called; _fetch_openweather not called |
| DFR-03 | test_get_weather_for_date_parses_string_date | get_weather_for_date | Verify ISO string date parsed correctly | String 2025-06-15 parsed to datetime and routed correctly |
| DFR-04 | test_fetch_forecast_batch_multi_city | fetch_forecast | Verify batch fetch returns DataFrame with all city/day combos | DataFrame has len(cities) * days_ahead rows with correct columns |
| DFR-05 | test_fetch_forecast_defaults_to_uk_cities | fetch_forecast | Verify default cities loaded from taxonomy when not specified | Uses UK_CITY_NAMES from app.taxonomy |
| DFR-06 | test_fetch_live_weather_single_row | fetch_live_weather | Verify single-city fetch returns single-row DataFrame | DataFrame has 1 row with city, forecast_day, weather, temp, source |
| DFR-07 | test_ttlcache_get_put_hit | TTLCache.get/put | Verify stored value returned before expiration | cache.put(key, val) then cache.get(key) returns val |
| DFR-08 | test_ttlcache_expired_entry_evicted | TTLCache.get | Verify expired entries return None | After TTL elapsed, cache.get(key) returns None |
| DFR-09 | test_ttlcache_clear_removes_all | TTLCache.clear | Verify clear evicts all entries | cache.size = 0 after clear() |
| DFR-10 | test_ttlcache_different_key_types | TTLCache | Verify tuple keys work correctly | Different tuple keys map to independent values |
