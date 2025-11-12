"""
SmartTravel - Runtime Context Normalizer
----------------------------------------
Used in the runtime data pipeline to clean and standardize live context data.

Merges and normalizes multiple runtime sources (e.g. PredictHQ events,
Ticketmaster concerts, Weather forecasts) into a single unified schema.

Expected unified columns:
    city, source, title, category, start, end, rank, weather, temp
"""

import pandas as pd

# ==========================================================
# 1️⃣ Normalization Helpers
# ==========================================================
def normalize_predicthq(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize PredictHQ event data."""
    if df.empty:
        return df
    df = df.rename(columns={
        "title": "title",
        "category": "category",
        "rank": "rank",
        "start": "start",
        "end": "end"
    })
    df["source"] = "predicthq"
    return df[["city", "source", "title", "category", "start", "end", "rank"]]


def normalize_ticketmaster(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize Ticketmaster event data."""
    if df.empty:
        return df
    rename_map = {
        "event_name": "title",
        "category": "category",
        "start_date": "start",
        "end_date": "end",
        "rank": "rank"
    }
    df = df.rename(columns=rename_map)
    df["source"] = "ticketmaster"
    if "rank" not in df.columns:
        df["rank"] = 0
    return df[["city", "source", "title", "category", "start", "end", "rank"]]


def normalize_weather(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize weather forecast data."""
    if df.empty:
        return df
    rename_map = {
        "forecast_day": "start",
        "weather": "category",
        "temp": "temp"
    }
    df = df.rename(columns=rename_map)
    df["source"] = "weather"
    df["title"] = "Weather Forecast"
    df["rank"] = None
    df["end"] = None
    return df[["city", "source", "title", "category", "start", "end", "rank", "temp"]]


# ==========================================================
# 2️⃣ Combined Normalization Entry Point
# ==========================================================
def normalize_runtime_context(df: pd.DataFrame) -> pd.DataFrame:
    """
    Given a mixed DataFrame of multiple runtime sources (PredictHQ, Ticketmaster, Weather),
    clean and merge them into a unified context dataset.
    """
    if df.empty:
        print("⚠️ No runtime data to normalize.")
        return df

    # Identify sub-sources by column presence
    df_phq = df[df.columns.intersection(["title", "category", "rank", "start", "end"])].copy()
    df_tm = df[df.columns.intersection(["event_name", "start_date"])].copy()
    df_weather = df[df.columns.intersection(["forecast_day", "weather"])].copy()

    normalized_frames = []

    if not df_phq.empty:
        normalized_frames.append(normalize_predicthq(df))
    if not df_tm.empty:
        normalized_frames.append(normalize_ticketmaster(df))
    if not df_weather.empty:
        normalized_frames.append(normalize_weather(df))

    if not normalized_frames:
        print("⚠️ No recognized runtime data sources found.")
        return pd.DataFrame()

    combined = pd.concat(normalized_frames, ignore_index=True, sort=False).fillna("")
    print(f"✅ Normalized runtime context — {len(combined)} rows unified.")
    return combined


# ==========================================================
# 3️⃣ Manual Testing
# ==========================================================
if __name__ == "__main__":
    # Example: Combine dummy PredictHQ + Weather + Ticketmaster CSVs
    try:
        phq = pd.read_csv("data/processed/predicthq_events.csv")
        tm = pd.read_csv("data/processed/ticketmaster_events.csv")
        weather = pd.read_csv("data/processed/weather_forecast.csv")
    except FileNotFoundError:
        print("⚠️ Example CSVs not found, skipping demo.")
        exit(0)

    combined = pd.concat([phq, tm, weather], ignore_index=True, sort=False)
    normalized = normalize_runtime_context(combined)
    normalized.to_csv("data/processed/runtime_context.csv", index=False)
    print("💾 Saved runtime_context.csv")
