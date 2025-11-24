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

# --------- Make local packages importable ----------
import sys
CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

# === Training Data Fetchers ===
from training.fetch_places_google import fetch_google_places_multilabel
from training.fetch_overpass import fetch_overpass_places_multilabel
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
def build_training_data(cities=None, fetch_details=True):
    """
    Fetch training data with multi-label semantic tags.
    
    Args:
        cities: List of cities to fetch (default: UK + EU major cities)
        fetch_details: Whether to fetch detailed metadata (slower but richer)
    """
    if cities is None:
        cities = ["London", "Manchester", "Birmingham", "Edinburgh", "Glasgow"]

    print("=" * 70)
    print("🧩 TRAINING DATA PIPELINE - Multi-Label Enhanced")
    print("=" * 70)
    print(f"📍 Cities: {', '.join(cities)}")
    print(f"🏷️  Mode: Multi-label semantic tags enabled")
    print()

    # ==========================================================
    # Step 1: Fetch Google Places with multi-label tags
    # ==========================================================
    print("1️⃣ Fetching Google Places (multi-label)...")
    try:
        google_df = fetch_google_places_multilabel(
            cities=cities,
            fetch_details=fetch_details
        )
        
        if not google_df.empty:
            google_path = PROCESSED_DIR / "google_places_multilabel.csv"
            google_df.to_csv(google_path, index=False)
            
            # Count multi-label features
            google_tags = [col for col in google_df.columns if col.startswith("is_")]
            print(f"   ✅ Saved → {google_path.name}")
            print(f"   📊 {len(google_df)} places, {len(google_tags)} semantic tags")
        else:
            print("   ⚠️ No Google Places data fetched")
            google_df = pd.DataFrame()
    except Exception as e:
        print(f"   ❌ Google Places fetch failed: {e}")
        google_df = pd.DataFrame()

    # ==========================================================
    # Step 2: Fetch OSM with multi-label tags
    # ==========================================================
    print("\n2️⃣ Fetching OpenStreetMap (multi-label)...")
    try:
        osm_df = fetch_overpass_places_multilabel(cities=cities)
        
        if not osm_df.empty:
            osm_path = PROCESSED_DIR / "osm_places_multilabel.csv"
            osm_df.to_csv(osm_path, index=False)
            
            # Count multi-label features
            osm_tags = [col for col in osm_df.columns if col.startswith("is_")]
            print(f"   ✅ Saved → {osm_path.name}")
            print(f"   📊 {len(osm_df)} places, {len(osm_tags)} semantic tags")
        else:
            print("   ⚠️ No OSM data fetched")
            osm_df = pd.DataFrame()
    except Exception as e:
        print(f"   ❌ OSM fetch failed: {e}")
        osm_df = pd.DataFrame()

    # ==========================================================
    # Step 3: Combine and normalize
    # ==========================================================
    print("\n3️⃣ Combining and normalizing places...")
    
    # Combine sources
    sources = [df for df in [google_df, osm_df] if not df.empty]
    
    if not sources:
        print("   ❌ ERROR: No data fetched from any source!")
        return None
    
    combined = pd.concat(sources, ignore_index=True)
    print(f"   ✓ Combined {len(combined)} places from {len(sources)} sources")
    
    # Get all unique tag columns before normalization
    all_tags = set()
    for df in sources:
        tags = [col for col in df.columns if col.startswith("is_")]
        all_tags.update(tags)
    
    # Ensure all sources have all tag columns (fill missing with 0)
    print(f"   ✓ Harmonizing {len(all_tags)} unique semantic tags across sources...")
    for tag in all_tags:
        if tag not in combined.columns:
            combined[tag] = 0
        else:
            combined[tag] = combined[tag].fillna(0).astype(int)
    
    # Normalize
    normalized = normalize_places(combined)
    
    # Save combined
    out_path = PROCESSED_DIR / "places_combined.csv"
    normalized.to_csv(out_path, index=False)
    
    # Final statistics
    final_tags = [col for col in normalized.columns if col.startswith("is_")]
    
    print(f"\n   ✅ Saved → {out_path.name}")
    print(f"   📊 Final dataset:")
    print(f"      • Places: {len(normalized)}")
    print(f"      • Cities: {normalized['city'].nunique()}")
    print(f"      • Categories: {normalized['category'].nunique()}")
    print(f"      • Semantic tags: {len(final_tags)}")
    print(f"      • Total columns: {len(normalized.columns)}")
    
    # Show top tags
    print(f"\n   🏷️  Top 10 most common tags:")
    tag_counts = normalized[final_tags].sum().sort_values(ascending=False).head(10)
    for tag, count in tag_counts.items():
        print(f"      {tag}: {count} ({count/len(normalized)*100:.1f}%)")
    
    print("\n" + "=" * 70)
    print("✅ TRAINING DATA PIPELINE COMPLETE")
    print("=" * 70)
    
    return normalized


# ==========================================================
#  RUNTIME MODE (unchanged)
# ==========================================================
def build_runtime_context(cities=None):
    """
    Fetch runtime context data (weather, events).
    """
    if cities is None:
        cities = ["London", "Manchester", "Birmingham"]

    print("=" * 70)
    print("🌦️ RUNTIME CONTEXT PIPELINE")
    print("=" * 70)
    print(f"📍 Cities: {', '.join(cities)}")
    print()

    # --- Fetch each runtime source ---
    print("1️⃣ Fetching weather forecasts...")
    try:
        forecast = fetch_forecast(cities)
        print(f"   ✅ Fetched {len(forecast)} weather records")
    except Exception as e:
        print(f"   ❌ Weather fetch failed: {e}")
        forecast = pd.DataFrame()

    print("\n2️⃣ Fetching PredictHQ events...")
    try:
        phq = fetch_predicthq_events(cities)
        print(f"   ✅ Fetched {len(phq)} PredictHQ events")
    except Exception as e:
        print(f"   ❌ PredictHQ fetch failed: {e}")
        phq = pd.DataFrame()

    print("\n3️⃣ Fetching Ticketmaster events...")
    try:
        tm = fetch_ticketmaster_events(cities)
        print(f"   ✅ Fetched {len(tm)} Ticketmaster events")
    except Exception as e:
        print(f"   ❌ Ticketmaster fetch failed: {e}")
        tm = pd.DataFrame()

    # --- Merge & normalize ---
    print("\n4️⃣ Combining and normalizing runtime context...")
    combined_sources = [df for df in [forecast, phq, tm] if not df.empty]
    
    if not combined_sources:
        print("   ⚠️ No runtime data sources available.")
        return None

    combined = pd.concat(combined_sources, ignore_index=True)
    normalized = normalize_runtime_context(combined)

    out_path = PROCESSED_DIR / "runtime_context.csv"
    normalized.to_csv(out_path, index=False)
    
    print(f"\n   ✅ Saved → {out_path.name}")
    print(f"   📊 Rows: {len(normalized)}, Columns: {len(normalized.columns)}")
    
    print("\n" + "=" * 70)
    print("✅ RUNTIME CONTEXT PIPELINE COMPLETE")
    print("=" * 70)
    
    return normalized


# ==========================================================
#  ENTRYPOINT
# ==========================================================
if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(
        description="SmartTravel - Unified Data Fetch Pipeline (Multi-Label Enhanced)"
    )
    parser.add_argument(
        "--mode", 
        choices=["training", "runtime", "both"], 
        default="training",
        help="Pipeline mode: training (POI data), runtime (context), or both"
    )
    parser.add_argument(
        "--cities",
        nargs="+",
        default=None,
        help="Cities to fetch (default: UK major cities)"
    )
    parser.add_argument(
        "--no-details",
        action="store_true",
        help="Skip detailed metadata fetch (faster but less rich)"
    )
    
    args = parser.parse_args()
    
    print("\n" + "🚀 " * 25)
    print("   SmartTravel Data Fetch Pipeline")
    print("   Multi-Label Semantic Tags Enabled")
    print("🚀 " * 25 + "\n")
    
    if args.mode in ["training", "both"]:
        build_training_data(
            cities=args.cities,
            fetch_details=not args.no_details
        )
    
    if args.mode in ["runtime", "both"]:
        if args.mode == "both":
            print("\n\n")
        build_runtime_context(cities=args.cities)
    
    print("\n✨ Pipeline execution complete!\n")