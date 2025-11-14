"""
SmartTravel - Unified Data Fetch Orchestrator
---------------------------------------------
Handles:
  • Training data (Google, Geopify, OSM)
  • Runtime data (Weather, PredictHQ, Ticketmaster)
All outputs saved to /data/processed/ as individual CSVs.
"""

import pandas as pd
from pathlib import Path

# --------- make local 'training' and 'runtime' packages importable when run as a script ----------
import sys
CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

# === Training Data Fetchers ===
from training.fetch_places_google import fetch_google_places
from training.fetch_geopify import fetch_geopify_places
from training.fetch_overpass import fetch_overpass_places
from training.normalize_places import normalize_places

# === Runtime Data Fetchers ===
from runtime.fetch_weather_forecast import fetch_forecast
from runtime.fetch_event_predictHQ import fetch_predicthq_events
from runtime.fetch_event_ticketmaster import fetch_ticketmaster_events
from runtime.normalize_runtime_context import normalize_runtime_context


# === Path Setup ===
BASE_DIR = Path(__file__).resolve().parents[1]  # → mlservice2/data/
PROCESSED_DIR = BASE_DIR / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)


# ==========================================================
#  TRAINING MODE
# ==========================================================
def build_training_data(cities=None):
    if cities is None:
        cities = ["London", "Paris", "Berlin"]

    print("🧩 Fetching training datasets...")

    # Fetch from APIs
    google_df = fetch_google_places(cities)
    geopify_df = fetch_geopify_places(cities)
    osm_df = fetch_overpass_places(cities)

    # Save raw fetches
    google_path = PROCESSED_DIR / "google_places.csv"
    geopify_path = PROCESSED_DIR / "geopify_places.csv"
    osm_path = PROCESSED_DIR / "osm_places.csv"

    google_df.to_csv(google_path, index=False)
    geopify_df.to_csv(geopify_path, index=False)
    osm_df.to_csv(osm_path, index=False)
    print(f"✅ Saved raw sources → {google_path.name}, {geopify_path.name}, {osm_path.name}")

    # Combine and normalize
    combined = pd.concat([google_df, geopify_df, osm_df], ignore_index=True)
    normalized = normalize_places(combined)

    out_path = PROCESSED_DIR / "places_combined.csv"
    normalized.to_csv(out_path, index=False)
    print(f"✅ Saved combined & normalized places → {out_path}")
    print(f"📊 Rows: {len(normalized)}, Columns: {len(normalized.columns)}")


# ==========================================================
#  RUNTIME MODE
# ==========================================================
def build_runtime_context(cities=None):
    if cities is None:
        cities = ["London", "Paris", "Berlin"]

    print("🌦️ Fetching runtime (live) context data...")

    # --- Fetch each runtime source ---
    try:
        forecast = fetch_forecast(cities)
    except Exception as e:
        print(f"⚠️ Weather fetch failed: {e}")
        forecast = pd.DataFrame()

    try:
        phq = fetch_predicthq_events(cities)
    except Exception as e:
        print(f"⚠️ PredictHQ fetch failed: {e}")
        phq = pd.DataFrame()

    try:
        tm = fetch_ticketmaster_events(cities)
    except Exception as e:
        print(f"⚠️ Ticketmaster fetch failed: {e}")
        tm = pd.DataFrame()

    # --- Merge & normalize ---
    combined_sources = [df for df in [forecast, phq, tm] if not df.empty]
    if not combined_sources:
        print("⚠️ No runtime data sources available.")
        return

    combined = pd.concat(combined_sources, ignore_index=True)
    normalized = normalize_runtime_context(combined)

    out_path = PROCESSED_DIR / "runtime_context.csv"
    normalized.to_csv(out_path, index=False)
    print(f"✅ Saved runtime context → {out_path}")
    print(f"📊 Rows: {len(normalized)}, Columns: {len(normalized.columns)}")


# ==========================================================
#  ENTRYPOINT
# ==========================================================
if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="SmartTravel - Unified Data Fetch Pipeline")
    parser.add_argument("--mode", choices=["training", "runtime"], required=True)
    args = parser.parse_args()

    if args.mode == "training":
        build_training_data()
    elif args.mode == "runtime":
        build_runtime_context()
