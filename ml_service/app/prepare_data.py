import pandas as pd

# Load individual tables
events = pd.read_csv("data/events.csv")
items = pd.read_csv("data/items.csv")
cities = pd.read_csv("data/cities.csv")
weather = pd.read_csv("data/weather.csv")

# Add derived features
events["hour"] = pd.to_datetime(events["ts"]).dt.hour

# Join city info (via items)
merged = events.merge(items[["item_id", "city_id", "categories"]], on="item_id", how="left")

# Join weather info (by city)
merged = merged.merge(weather[["city_id", "condition_code", "temp"]], on="city_id", how="left")

# Encode numeric target
merged["y"] = merged["event_type"].map({"view": 1, "save": 2, "itinerary": 3}).fillna(1)

# Save
merged.to_csv("data/merged.csv", index=False)
print("✅ merged.csv created with contextual features!")
