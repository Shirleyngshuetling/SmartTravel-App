"""Unit tests for app.utils.context_builder."""

import pytest

from app.utils import context_builder as cb


pytestmark = pytest.mark.unit


def test_build_context_single_day_uses_weather_forecast():
    """Use single-day weather forecast data when no end date is provided."""
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(cb, "get_weather_for_date", lambda city, date: ("Rain", 9.0))
        context = cb.build_context("London", "2026-01-15")

    assert context["season"] == "winter"
    assert context["weather_condition"] == "Rain"
    assert context["temperature"] == 9.0


def test_build_context_range_uses_monthly_average_and_fallback_when_weather_missing():
    """Use range weather fallback values when monthly averages are unavailable."""
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(cb, "get_openmeteo_average", lambda city, month: (None, None))
        context = cb.build_context("London", "2026-06-12", travel_end_date="2026-06-20")

    assert context["season"] == "summer"
    assert context["weather_condition"] == cb.FALLBACK_WEATHER
    assert context["temperature"] == cb.FALLBACK_TEMP_MULTI


def test_build_context_for_tripbag_uses_fallback_on_weather_error():
    """Use fallback weather values when tripbag weather lookup fails."""
    def _raise(*_args, **_kwargs):
        raise RuntimeError("weather down")

    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(cb, "get_weather_for_date", _raise)
        context = cb.build_context_for_tripbag("London", "2026-07-01")

    assert context["weather_condition"] == cb.FALLBACK_WEATHER
    assert context["temperature"] == cb.FALLBACK_TEMP_MULTI
    assert context["season"] == "summer"
