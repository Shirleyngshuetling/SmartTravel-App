"""Runtime context normalizer for SmartTravel.
-----------------------------------------------

Provide helpers that normalize event and weather DataFrames produced by
different upstream sources (PredictHQ, Ticketmaster, weather). The goal
is to produce a consistent schema used by downstream pipelines and the
ML model:

Columns produced: ``city``, ``source``, ``title``, ``category``,
``start``, ``end``, ``rank``, ``temp`` (where applicable).

This module intentionally slices incoming mixed DataFrames to only the
columns each normalizer needs; that prevents failures caused by
duplicated or misaligned columns when concatenating heterogeneous
inputs.
"""

import pandas as pd
from typing import List

# ==========================================================
# 1 - Normalization Helpers
# ==========================================================
def normalize_predicthq(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize PredictHQ event data into the unified schema.

    Parameters
    ----------
    df : pandas.DataFrame
        Input DataFrame with PredictHQ-style columns. The function will
        slice to required columns and add any missing columns with
        sensible defaults.

    Returns
    -------
    pandas.DataFrame
        Normalized frame with columns ``city, source, title, category,
        start, end, rank``.
    """
    if df.empty:
        return df
    # Ensure all required columns are present before renaming
    required_cols = ["city", "title", "category", "rank", "start", "end"]
    df = df[df.columns.intersection(required_cols)].copy()
    
    # Rename and standardize
    df["source"] = "predicthq"
    
    # Ensure all final columns exist, filling missing with None/0
    for col in ["end", "rank"]:
        if col not in df.columns:
            df[col] = None 

    # Final selection (ordering matters for output)
    return df[["city", "source", "title", "category", "start", "end", "rank"]]


def normalize_ticketmaster(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize Ticketmaster event data."""
    if df.empty:
        return df
    
    # Ensure all required columns are present before renaming
    required_cols = ["city", "event_name", "category", "start_date", "end_date"]
    df = df[df.columns.intersection(required_cols)].copy()
    
    rename_map = {
        "event_name": "title",
        "start_date": "start",
        "end_date": "end",
    }
    df = df.rename(columns=rename_map)
    df["source"] = "ticketmaster"
    
    if "rank" not in df.columns:
        df["rank"] = 0
    
    # Final selection (ordering matters for output)
    return df[["city", "source", "title", "category", "start", "end", "rank"]]


def normalize_weather(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize weather forecast data."""
    if df.empty:
        return df
    
    # Ensure all required columns are present before renaming
    required_cols = ["city", "forecast_day", "weather", "temp"]
    df = df[df.columns.intersection(required_cols)].copy()

    rename_map = {
        "forecast_day": "start",
        "weather": "category",
        "temp": "temp"
    }
    df = df.rename(columns=rename_map)
    df["source"] = "weather"
    df["title"] = "Weather Forecast"
    
    # Ensure all final columns exist, filling missing with None
    for col in ["end", "rank"]:
        if col not in df.columns:
            df[col] = None
    
    return df[["city", "source", "title", "category", "start", "end", "rank", "temp"]]


# ==========================================================
# 2 - Combined Normalization Entry Point
# ==========================================================
def normalize_runtime_context(df: pd.DataFrame) -> pd.DataFrame:
    """
    Given a mixed DataFrame of multiple runtime sources (PredictHQ, Ticketmaster, Weather),
    clean and merge them into a unified context dataset.
    """
    if df.empty:
        print("[WARNING] No runtime data to normalize.")
        return df

    normalized_frames = []
    
    # --- Check for PHQ columns and pass only those columns ---
    phq_cols = ["city", "title", "category", "rank", "start", "end"]
    if any(col in df.columns for col in ["title", "rank"]):
        df_phq_slice = df[df.columns.intersection(phq_cols)].copy()
        if not df_phq_slice.empty:
            normalized_frames.append(normalize_predicthq(df_phq_slice))
            
    # --- Check for Ticketmaster columns and pass only those columns ---
    tm_cols = ["city", "event_name", "category", "start_date", "end_date"]
    if any(col in df.columns for col in ["event_name", "start_date"]):
        df_tm_slice = df[df.columns.intersection(tm_cols)].copy()
        if not df_tm_slice.empty:
            normalized_frames.append(normalize_ticketmaster(df_tm_slice))

    # --- Check for Weather columns and pass only those columns ---
    weather_cols = ["city", "forecast_day", "weather", "temp"]
    if any(col in df.columns for col in ["forecast_day", "weather"]):
        df_weather_slice = df[df.columns.intersection(weather_cols)].copy()
        if not df_weather_slice.empty:
            normalized_frames.append(normalize_weather(df_weather_slice))

    if not normalized_frames:
        print("[WARNING] No recognized runtime data sources found.")
        return pd.DataFrame()

    # The inputs to pd.concat now all share the same cleaned schema.
    combined = pd.concat(normalized_frames, ignore_index=True, sort=False).fillna("")
    print(f"[SUCCESS] Normalized runtime context — {len(combined)} rows unified.")
    return combined


# ==========================================================
# 3 - Manual Testing
# ==========================================================
if __name__ == "__main__":
    # Example: Combine dummy PredictHQ + Weather + Ticketmaster CSVs
    try:
        phq = pd.read_csv("data/processed/predicthq_events.csv")
        tm = pd.read_csv("data/processed/ticketmaster_events.csv")
        weather = pd.read_csv("data/processed/weather_forecast.csv")
    except FileNotFoundError:
        print("[WARNING] Example CSVs not found, skipping demo.")
        exit(0)

    # Note: If running this block, the original combined DataFrame will have 
    # duplicated column names (e.g., 'city' from PHQ, TM, and Weather sources 
    # will appear multiple times in the combined input). This is why the 
    # new normalization logic is crucial, as it slices out only the necessary 
    # columns for each source before normalization.
    
    # To properly simulate the pipeline's input (which uses a temporary 
    # combined file with possibly duplicate column names from the merge step):
    
    # We will assume a single input DF where all columns are mixed, just like 
    # the failure scenario suggests, and let the slice logic handle it.
    
    # Create a dummy mixed DF that simulates the problem:
    dummy_data = {
        'city': ['London', 'London', 'London'], 
        'title': ['Event A', None, None], 
        'rank': [10, None, None],
        'event_name': [None, 'Concert B', None],
        'forecast_day': [None, None, '2025-01-01'],
        'weather': [None, None, 'Sunny'],
        'temp': [None, None, 15]
    }
    
    mixed_df = pd.DataFrame(dummy_data)
    
    normalized = normalize_runtime_context(mixed_df)
    print("\n--- Normalized Output ---")
    print(normalized)
    
    # If successful, normalized should contain 3 rows with consistent columns.
    # normalized.to_csv("data/processed/runtime_context.csv", index=False)
    # print("[SUCCESS] Saved runtime_context.csv")