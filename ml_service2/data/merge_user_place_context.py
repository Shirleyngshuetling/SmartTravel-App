"""
SmartTravel - Merge User + Place + Context Data
-----------------------------------------------
Builds a training-ready dataset for DeepFM.
Combines user profiles, feedback, places, and contextual data (weather, events).
"""

import sys, os
import pandas as pd
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from model.utils import DATA_DIR

# === 1️⃣ Load base datasets ===
users = pd.read_csv(DATA_DIR / "processed" / "users.csv")
feedback = pd.read_csv(DATA_DIR / "processed" / "feedback.csv")

# Place categories
attr = pd.read_csv(DATA_DIR / "processed" / "attractions.csv")
hotels = pd.read_csv(DATA_DIR / "processed" / "hotels.csv")
rests = pd.read_csv(DATA_DIR / "processed" / "restaurants.csv")

# Context
weather = pd.read_csv(DATA_DIR / "processed" / "weather_uk.csv")
events_phq = pd.read_csv(DATA_DIR / "processed" / "predicthq_event_summary.csv")
events_tm = pd.read_csv(DATA_DIR / "processed" / "ticketmaster_event_count.csv")

# === 2️⃣ Combine all place tables ===
places = pd.concat([attr, hotels, rests], ignore_index=True)
places.rename(columns={
    "name": "name",
    "city_searched": "city",
    "lat": "lat",
    "lng": "lon"
}, inplace=True)
places.drop_duplicates(subset=["place_id"], inplace=True)

# === 3️⃣ Merge user feedback with place metadata ===
merged = feedback.merge(places, on="place_id", how="left")

# === 4️⃣ Merge with user profile ===
merged = merged.merge(users, on="user_id", how="left")

# === 5️⃣ Add contextual features ===
merged = merged.merge(weather, on="city", how="left")
merged = merged.merge(events_phq, on="city", how="left", suffixes=("", "_phq"))
merged = merged.merge(events_tm, on="city", how="left", suffixes=("", "_tm"))

# === 6️⃣ Clean up ===
merged["event_count"] = merged[["event_count", "event_count_tm"]].sum(axis=1)
merged["avg_rank"] = merged["avg_rank"].fillna(0)
merged["rating_x"] = merged["rating_x"].fillna(merged["rating_y"])
merged["weather"] = merged["weather"].fillna("Clear")
merged["temp"] = merged["temp"].fillna(merged["temp"].mean())

# Rename clearly
merged.rename(columns={
    "rating_x": "feedback_rating",
    "rating_y": "place_rating",
}, inplace=True)

# === 7️⃣ Final feature cleanup ===
final_cols = [
    "user_id", "age", "home_city", "preference",
    "place_id", "place_name", "category", "city",
    "place_rating", "price_level", "weather", "temp",
    "event_count", "avg_rank", "feedback_rating"
]
merged = merged[final_cols]

# === 8️⃣ Save ===
out_path = DATA_DIR / "processed" / "user_place_context.csv"
merged.to_csv(out_path, index=False)
print(f"✅ Saved merged dataset: {out_path}")
print(f"Rows: {len(merged)}, Columns: {len(merged.columns)}")
