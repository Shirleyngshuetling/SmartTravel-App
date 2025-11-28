"""
SmartTravel - Dataset Merger
----------------------------
Combines:
  - Geoapify places
  - OSM places
  - PredictHQ event summaries
  - Ticketmaster events
  - OpenWeather data
into a single training dataset for DeepFM.
"""

import csv
import logging
from pathlib import Path
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

DATA_DIR = Path(__file__).resolve().parent
PROCESSED = DATA_DIR / "processed"
OUTPUT_DIR = DATA_DIR
OUTPUT_ITEMS = PROCESSED / "items_combined.csv"
OUTPUT_SAMPLE = OUTPUT_DIR / "smarttravel_sample.csv"

# Files expected in processed/
PLACE_FILES = [
    "attractions.csv",
    "hotels.csv",
    "restaurants.csv",
    "geoapify_places.csv",
    "osm_places.csv",
]
EVENT_FILES = [
    "predicthq_events.csv",
    "predicthq_event_summary.csv",
    "ticketmaster_events.csv",
    "ticketmaster_event_count.csv",
]
OTHER_FILES = [
    "users.csv",
    "feedback.csv",
    "weather_uk.csv",
]

def safe_read_csv(path: Path) -> pd.DataFrame | None:
    if not path.exists():
        logging.warning("Missing file: %s", path.name)
        return None
    try:
        return pd.read_csv(path)
    except Exception as e:
        logging.error("Failed to read %s: %s", path.name, e)
        return None

def pick_first_column(df: pd.DataFrame, candidates):
    for c in candidates:
        if c in df.columns:
            return c
    return None

def normalize_places(df: pd.DataFrame, source_name: str) -> pd.DataFrame:
    # Create standardized columns: item_id, name, city_id, city, lat, lon, categories, source
    df = df.copy()
    # Name
    name_col = pick_first_column(df, ["name", "title", "place_name", "display_name"])
    if name_col:
        df["name_std"] = df[name_col].astype(str)
    else:
        df["name_std"] = df.index.astype(str)

    # ID: try common id columns, otherwise create a synthetic id
    id_col = pick_first_column(df, ["item_id", "id", "osm_id", "place_id", "poi_id"])
    if id_col:
        df["item_id_std"] = df[id_col].astype(str)
    else:
        df["item_id_std"] = (source_name + "-" + df.index.astype(str))

    # City or city_id
    city_col = pick_first_column(df, ["city_id", "city", "town", "municipality", "locality"])
    if city_col:
        df["city_std"] = df[city_col]
    else:
        # try extracting from address / display_name
        address_col = pick_first_column(df, ["address", "display_name"])
        if address_col:
            df["city_std"] = df[address_col].astype(str).apply(lambda s: s.split(",")[-2].strip() if "," in s else "")
        else:
            df["city_std"] = ""

    # Latitude / longitude
    lat_col = pick_first_column(df, ["lat", "latitude", "y"])
    lon_col = pick_first_column(df, ["lon", "longitude", "x", "lng"])
    df["lat"] = df[lat_col] if lat_col in df.columns else pd.NA
    df["lon"] = df[lon_col] if lon_col in df.columns else pd.NA

    # Categories: try several possible columns
    cat_col = pick_first_column(df, ["categories", "type", "class", "subclass", "types"])
    if cat_col:
        df["categories"] = df[cat_col].astype(str)
    else:
        df["categories"] = ""

    df_out = df[["item_id_std", "name_std", "city_std", "lat", "lon", "categories"]].copy()
    df_out.columns = ["item_id", "name", "city", "lat", "lon", "categories"]
    df_out["source"] = source_name
    # Deduplicate by item_id keeping first
    df_out = df_out.drop_duplicates(subset=["item_id"])
    return df_out

def combine_place_files(processed_dir: Path):
    parts = []
    for fname in PLACE_FILES:
        p = processed_dir / fname
        df = safe_read_csv(p)
        if df is None:
            continue
        parts.append(normalize_places(df, source_name=fname.replace(".csv","")))
        logging.info("Loaded places from %s (%d rows)", fname, len(parts[-1]))
    if not parts:
        logging.error("No place files found/loaded.")
        return pd.DataFrame(columns=["item_id","name","city","lat","lon","categories","source"])
    combined = pd.concat(parts, ignore_index=True)
    # Remove exact duplicates by name+city if multiple sources contain same POIs
    combined = combined.drop_duplicates(subset=["name","city"])
    logging.info("Combined place items: %d rows", len(combined))
    return combined

def build_interactions(processed_dir: Path, items_df: pd.DataFrame):
    fb = safe_read_csv(processed_dir / "feedback.csv")
    users = safe_read_csv(processed_dir / "users.csv")
    if fb is None:
        logging.warning("No feedback.csv available — will create empty sample file.")
        return pd.DataFrame(columns=["user_id","item_id","timestamp","rating","hour","city","condition_code"])

    # Standardize columns in feedback
    fb = fb.copy()
    # find user_id / item_id / rating / timestamp candidates
    user_col = pick_first_column(fb, ["user_id", "uid", "user"])
    item_col = pick_first_column(fb, ["item_id", "poi_id", "place_id", "id", "item"])
    rating_col = pick_first_column(fb, ["rating", "score", "rate"])
    ts_col = pick_first_column(fb, ["timestamp", "time", "ts", "datetime", "created_at", "date"])

    if user_col:
        fb["user_id_std"] = fb[user_col].astype(str)
    else:
        fb["user_id_std"] = "u_unknown"

    if item_col:
        fb["item_id_std"] = fb[item_col].astype(str)
    else:
        # attempt by name if present
        name_col = pick_first_column(fb, ["name", "place_name", "title"])
        if name_col:
            # map names to items_df
            name_to_id = dict(zip(items_df["name"].astype(str), items_df["item_id"]))
            fb["item_id_std"] = fb[name_col].map(name_to_id).fillna("unknown")
        else:
            fb["item_id_std"] = "unknown"

    fb["rating"] = fb[rating_col] if rating_col in fb.columns else pd.NA
    # timestamp -> datetime
    if ts_col in fb.columns:
        fb["ts"] = pd.to_datetime(fb[ts_col], errors="coerce")
    else:
        fb["ts"] = pd.NaT

    # hour
    fb["hour"] = fb["ts"].dt.hour.fillna(0).astype(int)

    # city: try to get from feedback or from items join
    city_col = pick_first_column(fb, ["city_id", "city", "place_city"])
    if city_col in fb.columns:
        fb["city"] = fb[city_col]
    else:
        # join with items_df to pull city
        items_map = items_df.set_index("item_id")["city"].to_dict()
        fb["city"] = fb["item_id_std"].map(items_map).fillna("")

    # condition_code default; will try to map via weather later if available
    fb["condition_code"] = pd.NA

    out = fb[["user_id_std","item_id_std","ts","rating","hour","city","condition_code"]].copy()
    out.columns = ["user_id","item_id","timestamp","rating","hour","city","condition_code"]
    # filter unknown items
    valid_items = set(items_df["item_id"].astype(str))
    out = out[out["item_id"].astype(str).isin(valid_items) | (out["item_id"]=="unknown")==False]
    logging.info("Built interactions: %d rows", len(out))
    return out

def enrich_with_weather(interactions: pd.DataFrame, processed_dir: Path):
    weather = safe_read_csv(processed_dir / "weather_uk.csv")
    if weather is None:
        logging.warning("No weather file found; skipping weather enrichment.")
        return interactions
    w = weather.copy()
    # Normalize weather columns: try to find city, date/time and code/temp
    city_col = pick_first_column(w, ["city", "city_name", "name"])
    date_col = pick_first_column(w, ["date", "dt", "timestamp", "time"])
    code_col = pick_first_column(w, ["weather_code", "code", "condition_code", "weatherid", "weather_id"])
    temp_col = pick_first_column(w, ["temp", "temperature", "temp_c", "t"])

    if date_col:
        w["dt"] = pd.to_datetime(w[date_col], errors="coerce")
        w["hour"] = w["dt"].dt.hour.fillna(0).astype(int)
    else:
        w["hour"] = 0

    if city_col:
        w["city"] = w[city_col].astype(str)
    else:
        w["city"] = ""

    if code_col:
        w["condition_code"] = w[code_col]
    else:
        w["condition_code"] = 800

    if temp_col:
        w["temp_c"] = w[temp_col]
    else:
        w["temp_c"] = pd.NA

    # Build quick lookup by (city, hour) -> condition_code, temp
    lookup = {}
    for _, r in w.iterrows():
        key = (str(r.get("city","")).strip(), int(r.get("hour",0)))
        if key not in lookup:
            lookup[key] = {"condition_code": r.get("condition_code",800), "temp_c": r.get("temp_c", None)}

    # Apply to interactions
    def find_weather(row):
        key = (str(row.get("city","")).strip(), int(row.get("hour",0)))
        return lookup.get(key, {"condition_code":800, "temp_c": None})

    if interactions.empty:
        return interactions
    weather_cols = interactions.apply(find_weather, axis=1).tolist()
    interactions["condition_code"] = [w["condition_code"] for w in weather_cols]
    interactions["temp_c"] = [w["temp_c"] for w in weather_cols]
    logging.info("Enriched interactions with weather where available.")
    return interactions

def main():
    logging.info("Reading processed place files from %s", PROCESSED)
    items_df = combine_place_files(PROCESSED)
    # Ensure item_id is string
    items_df["item_id"] = items_df["item_id"].astype(str)
    # Save combined items
    OUTPUT_ITEMS.parent.mkdir(parents=True, exist_ok=True)
    items_df.to_csv(OUTPUT_ITEMS, index=False, quoting=csv.QUOTE_NONNUMERIC)
    logging.info("Wrote combined items to %s", OUTPUT_ITEMS)

    # Build interactions (feedback + users)
    interactions = build_interactions(PROCESSED, items_df)

    # Enrich interactions with weather if possible
    interactions = enrich_with_weather(interactions, PROCESSED)

    # Merge some item fields (name, categories, lat, lon) into interactions for sample file
    items_small = items_df.set_index("item_id")[["name","categories","lat","lon","city"]].copy()
    interactions["item_id"] = interactions["item_id"].astype(str)
    merged = interactions.join(items_small, on="item_id", how="left", rsuffix="_item")
    # Final sample columns
    final_cols = ["user_id","item_id","name","categories","city","lat","lon","timestamp","hour","rating","condition_code","temp_c"]
    for c in final_cols:
        if c not in merged.columns:
            merged[c] = pd.NA
    sample = merged[final_cols].copy()
    # Save smarttravel_sample.csv
    OUTPUT_SAMPLE.parent.mkdir(parents=True, exist_ok=True)
    sample.to_csv(OUTPUT_SAMPLE, index=False, quoting=csv.QUOTE_NONNUMERIC)
    logging.info("Wrote sample file to %s (%d rows)", OUTPUT_SAMPLE, len(sample))

if __name__ == "__main__":
    main()