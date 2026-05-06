"""app.services.weather_alert_service - weather-alert recommendation logic.

Extracted from main.py ``get_weather_alert_recommendations``.
"""

import random
from datetime import datetime, timedelta

import pandas as pd

from app.config import (
    SIGNIFICANT_WEATHER,
    EXTREME_HEAT_THRESHOLD,
    WEATHER_LABELS,
    WEATHER_LABEL_KEYS,
    WEATHER_ALERT_LOOKAHEAD_DAYS,
    WEATHER_ALERT_TOP_K,
    FALLBACK_WEATHER,
)
from data.data_fetch.runtime.fetch_weather_forecast import get_weather_for_date


def get_weather_alert_label(weather: str, day_name: str, temp: float = None) -> tuple[str, str]:
    """Generate a contextual label and matching i18n key for a weather alert."""
    if weather in WEATHER_LABELS:
        templates = WEATHER_LABELS[weather]
        keys = WEATHER_LABEL_KEYS[weather]
        idx = random.randrange(len(templates))
        return templates[idx].format(day=day_name), keys[idx]
    elif temp is not None and temp >= EXTREME_HEAT_THRESHOLD:
        if temp >= 40:
            return f"Beat the extreme heat on {day_name}", "weatherLabelExtremeHeat"
        return f"Beat the scorching heat on {day_name}", "weatherLabelScorchingHeat"
    return f"Weather alert for {day_name}", "weatherLabelGeneric"


def get_weather_alerts(
    predictor,
    deepfm_only,
    user_info: dict,
    candidates: pd.DataFrame,
    city: str,
    start_date: str,
    end_date: str,
) -> list[dict]:
    """Return recommendations for days with significant weather events."""
    try:
        start = datetime.fromisoformat(start_date)
        end = datetime.fromisoformat(end_date)
    except ValueError:
        raise ValueError("Invalid date format")

    now = datetime.now()
    alerts = []
    used_place_ids: set[str] = set()

    place_lookup = {
        str(row["osm_id"]): row
        for _, row in candidates.iterrows()
    }

    current = start
    while current <= end:
        date_str = current.date().isoformat()
        days_ahead = (current - now).days

        weather, temp = None, None
        try:
            weather, temp = get_weather_for_date(city, date_str)
        except Exception:
            pass

        is_significant = (
            (weather in SIGNIFICANT_WEATHER)
            or (temp is not None and temp >= EXTREME_HEAT_THRESHOLD)
        )

        if is_significant and days_ahead <= WEATHER_ALERT_LOOKAHEAD_DAYS:
            season_month = current.month
            if season_month in (12, 1, 2):
                season = "winter"
            elif season_month in (3, 4, 5):
                season = "spring"
            elif season_month in (6, 7, 8):
                season = "summer"
            else:
                season = "autumn"

            hour = datetime.now().hour
            time_of_day = "morning" if hour < 12 else ("afternoon" if hour < 17 else "evening")

            context = {
                "season": season,
                "hour": hour,
                "time_of_day": time_of_day,
                "weather_condition": weather,
                "temperature": temp,
            }

            day_name = current.strftime("%A")
            label, label_key = get_weather_alert_label(weather, day_name, temp)

            day_candidates = candidates[~candidates["osm_id"].astype(str).isin(used_place_ids)]
            if day_candidates.empty:
                day_candidates = candidates

            try:
                if predictor is not None:
                    results = predictor.rank_candidates(
                        user_info=user_info,
                        candidates_df=day_candidates,
                        behavioral={},
                        context=context,
                        poi_ctr_lookup={},
                        top_k=WEATHER_ALERT_TOP_K,
                        compute_tag_matching=False,
                    )
                elif deepfm_only is not None:
                    results = deepfm_only.rank_candidates(
                        user_info=user_info,
                        candidates_df=day_candidates,
                        context=context,
                        top_k=WEATHER_ALERT_TOP_K,
                        compute_tag_matching=False,
                    )
                else:
                    results = []
            except Exception as e:
                print(f"[WARN] Weather alert ranking failed for {date_str}: {e}")
                results = []

            if results:
                chosen = results[:WEATHER_ALERT_TOP_K]
                for r in chosen:
                    used_place_ids.add(str(r["place_id"]))
                alerts.append({
                    "date": date_str,
                    "day_name": day_name,
                    "weather": weather,
                    "temperature": temp,
                    "label": label,
                    "label_key": label_key,
                    "recommendations": [
                        {
                            "place_id": r["place_id"],
                            "name": place_lookup.get(str(r["place_id"]), {}).get("name", r.get("name", "")),
                            "category": place_lookup.get(str(r["place_id"]), {}).get("category", r.get("category", "")),
                            "prediction": r["prediction"],
                        }
                        for r in chosen
                    ],
                })

        current = current + timedelta(days=1)

    return alerts
