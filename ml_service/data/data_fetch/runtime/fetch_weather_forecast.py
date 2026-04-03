"""fetch_weather_forecast - Thin facade for weather fetching.

Re-exports all public functions from the refactored sub-packages for
backward compatibility.  The actual implementations live in:
- ``providers.openweather`` - OpenWeather short-term forecast
- ``providers.openmeteo`` - Open-Meteo monthly climate averages
- ``weather_router`` - API selector and pipeline helpers

Usage::

    from data.data_fetch.runtime.fetch_weather_forecast import (
        get_weather_for_date,
        get_openweather_forecast,
        get_openmeteo_average,
        fetch_forecast,
        fetch_live_weather,
    )
"""

from __future__ import annotations

try:
    from .providers.openweather import get_openweather_forecast
    from .providers.openmeteo import get_openmeteo_average
    from .weather_router import get_weather_for_date, fetch_forecast, fetch_live_weather
except ImportError:
    # Support direct script execution (no package context).
    import sys
    from pathlib import Path

    project_root = Path(__file__).resolve().parents[3]
    if str(project_root) not in sys.path:
        sys.path.insert(0, str(project_root))

    from data.data_fetch.runtime.providers.openweather import get_openweather_forecast
    from data.data_fetch.runtime.providers.openmeteo import get_openmeteo_average
    from data.data_fetch.runtime.weather_router import get_weather_for_date, fetch_forecast, fetch_live_weather

__all__ = [
    "get_openweather_forecast",
    "get_openmeteo_average",
    "get_weather_for_date",
    "fetch_forecast",
    "fetch_live_weather",
]
