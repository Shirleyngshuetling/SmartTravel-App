# Runtime Data Fetching

This module provides **live data fetching** for the ML service inference pipeline. It supplies real-time information about events and weather for a given city and travel date.

## Overview

The runtime data fetch system is designed to be called during inference to gather up-to-date context for destination ranking:
- **Events**: Activities happening on the travel date (concerts, exhibitions, sports)
- **Weather**: Current forecasts (short-term) and historical climate averages (long-term)

All functions handle API failures gracefully and return empty/None results on error, ensuring the pipeline remains resilient.

## Module Structure

### Core Modules

- **`fetch_events.py`** - Event provider router and fallback logic
  - `fetch_events_with_fallback()` - Main entry point; tries multiple event providers in priority order
  - Handles both single-day and multi-day trip queries
  - Returns events as a pandas DataFrame with a `source` column

- **`fetch_weather_forecast.py`** - Weather facade (re-exports from sub-packages)
  - Backward-compatibility layer
  - Public functions: `get_weather_for_date()`, `fetch_forecast()`, `fetch_live_weather()`, etc.

- **`weather_router.py`** - Weather API selector and batch helpers
  - Routes to OpenWeather (≤5 days ahead) or Open-Meteo (>5 days)
  - `get_weather_for_date(city, travel_date)` - Returns (weather_condition, temperature_celsius)
  - Batch fetching and FastAPI helper functions

- **`cache.py`** - TTL-based in-memory caching
  - `TTLCache` - Generic cache with configurable time-to-live
  - Used for weather and event data to reduce API calls during batch inference

### Providers

Located in `providers/` subdirectory:

- **`ticketmaster.py`** - Ticketmaster API integration
  - `fetch_live_events(city, date, event_limit)` - High-quality event data (concerts, shows)
  - Most reliable; checked first in fallback chain

- **`wikidata.py`** - Wikidata event querying
  - `fetch_live_events(city, date, event_limit)` - Broad event coverage from Wikidata
  - Fallback when Ticketmaster has no results

- **`uklocal.py`** - UK local council event feeds
  - `fetch_live_events(city, date, event_limit)` - Community events from UK local sources
  - Last resort; covers smaller cities and local activities

- **`openweather.py`** - OpenWeather API
  - `get_openweather_forecast(city, date)` - Short-term weather forecast (≤5 days)
  - Returns (weather_condition, temperature)

- **`openmeteo.py`** - Open-Meteo API
  - `get_openmeteo_average(city, date)` - Monthly climate averages (>5 days)
  - Returns (avg_weather, avg_temperature)

## API Reference

### Events

```python
from data.data_fetch.runtime.fetch_events import fetch_events_with_fallback

# Single day
df = fetch_events_with_fallback(
    city="London",
    travel_date="2024-04-15",
    event_limit=50
)

# Multi-day trip (samples random dates)
df = fetch_events_with_fallback(
    city="London",
    travel_date="2024-04-15",
    travel_end_date="2024-04-20",
    event_limit=50
)
```

Returns a DataFrame with columns:
- Standard event fields (name, date, venue, etc.)
- `source` - Provider name (ticketmaster, wikidata, uk_local)

### Weather

```python
from data.data_fetch.runtime.fetch_weather_forecast import get_weather_for_date

weather_condition, temp_celsius = get_weather_for_date(
    city="London",
    travel_date="2024-04-15"
)
# Returns: ("Sunny", 15.2) or (None, None) on failure
```

## Error Handling

All functions:
- Catch and log exceptions as warnings
- Return empty/None results instead of raising
- Allow callers to handle missing data gracefully
- Use structured logging (DEBUG, INFO, WARNING, ERROR levels)

Example:
```python
events = fetch_events_with_fallback("UnknownCity", "2024-04-15")
# Returns empty DataFrame if no provider succeeds
if events.empty:
    print("No events found")
```

## Rate Limiting

- **Ticketmaster**: No explicit rate limit; provider handles internally
- **Wikidata**: Respects standard API limits (~1 req/sec)
- **OpenWeather/Open-Meteo**: Built-in rate limiting in providers

Inference should batch requests to amortize API calls.

## Caching

The `TTLCache` in `cache.py` is used for:
- **Weather data**: 1-hour TTL (3600s) - weather changes slowly
- **Events**: Shorter TTL - events can be added/updated frequently

Usage:
```python
from data.data_fetch.runtime.cache import openmeteo_cache

cached = openmeteo_cache.get(("London", "2024-04-15"))
if cached is None:
    # Fetch and cache
    data = get_openmeteo_average("London", "2024-04-15")
    openmeteo_cache.put(("London", "2024-04-15"), data)
```

## Event Fetching Strategy

For multi-day trips, the system:
1. Samples up to 5 random days from the range (configurable)
2. Fetches events for each sampled day independently
3. Distributes the event limit proportionally across days
4. Returns combined results sorted by rank

This reduces API load while preserving event diversity.

## Dependencies

- `pandas` - DataFrames for event data
- `requests` - HTTP calls to external APIs
- Standard library: `logging`, `time`, `random`, `datetime`

## Testing

For unit tests, see [test files in ml_service/tests/](../../../tests/).

The module is designed to be testable with mock providers by patching the import statements in `fetch_events.py` and `weather_router.py`.
