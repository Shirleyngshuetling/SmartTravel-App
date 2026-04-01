# ML Service - Context Builder Test Plan

This document outlines the test plan for `tests/unit/test_context_builder.py`, covering `app/utils/context_builder.py`.

## Module: `app/utils/context_builder.py`

### Overview
Builds context dictionaries (season, weather, time-of-day) used by the ranking pipeline. Supports single-day and date-range lookups, falling back to monthly averages when live weather data is unavailable.

### Plan
- `get_weather_for_date()` is patched to return mock forecasts or raise exceptions
- Monthly average fallback is exercised by returning `None` from the weather mock
- No Postgres or Mongo connections are required

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour | 
|---------|-----------|----------|---------|-------------------|
| CB-01 | `test_build_context_single_day_uses_weather_forecast` | `build_context` | Verify single-day context uses live weather data | Returns context dict populated from the mocked forecast |
| CB-02 | `test_build_context_range_uses_monthly_average_and_fallback_when_weather_missing` | `build_context` | Verify date-range context falls back to monthly averages when weather missing | Returns context dict using monthly average values |
| CB-03 | `test_build_context_for_tripbag_uses_fallback_on_weather_error` | `build_context` | Verify graceful fallback when weather API throws | Returns a valid context dict without raising |
