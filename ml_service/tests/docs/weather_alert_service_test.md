# ML Service - Weather Alert Service Test Plan

This document outlines the test plan for `tests/unit/test_weather_alert_service.py`, covering `app/services/weather_alert_service.py`.

## Module: `app/services/weather_alert_service.py`

### Overview
Fetches weather forecasts for a given city and date, evaluates whether conditions are significant enough to generate alerts, and returns a list of labelled alert objects using `get_weather_alert_label`.

### Plan
- `get_weather_for_date` is patched to return mock forecast dicts or simulate absence of significant conditions
- Date validation is tested by passing malformed date strings directly
- No real weather API calls are made

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| WA-01 | `test_get_weather_alerts_raises_on_invalid_date` | `get_weather_alerts` | Verify a malformed date string causes a validation error | Raises `ValueError` (or equivalent) before any API call is made |
| WA-02 | `test_get_weather_alerts_returns_alerts_with_predictor` | `get_weather_alerts` | Verify alert list is returned when weather conditions are significant | Returns non-empty list of alert dicts with expected fields |
| WA-03 | `test_get_weather_alerts_returns_empty_for_non_significant_weather` | `get_weather_alerts` | Verify empty list returned when conditions are mild | Returns empty list without raising |
