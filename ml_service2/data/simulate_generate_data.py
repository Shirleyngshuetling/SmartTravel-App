"""
SmartTravel - Synthetic Industrial Data Generator
-------------------------------------------------
Generates realistic synthetic data for:
  - Users
  - Places (attractions, hotels, restaurants)
  - Feedback (user-place ratings)
  - Context (weather + events)
and merges them into `user_place_context.csv`
so you can train and test the entire DeepFM pipeline
before receiving real industrial data.

Usage:
  python -m data.simulate_generate_data
"""

import random
import pandas as pd
import os
from datetime import datetime
from model.utils import DATA_DIR

random.seed(42)
os.makedirs(DATA_DIR / "processed", exist_ok=True)


# ====================================================
# 1️⃣ Generate synthetic users
# ====================================================
def generate_users(n=100):
    users = []
    for i in range(n):
        users.append({
            "user_id": f"u{i:03}",
            "age": random.randint(18, 60),
            "home_city": random.choice(["London", "Manchester", "Leeds", "Birmingham"]),
            "preference": random.choice(["food", "culture", "nature", "shopping"]),
        })
    df = pd.DataFrame(users)
    df.to_csv(DATA_DIR / "processed" / "users.csv", index=False)
    print(f"✅ Generated {len(df)} users.")
    return df


# ====================================================
# 2️⃣ Generate synthetic places
# ====================================================
def generate_places():
    places = []
    cities = ["London", "Manchester", "Leeds", "Birmingham"]
    categories = ["restaurant", "hotel", "attraction"]

    for c in cities:
        for i in range(25):
            places.append({
                "place_id": f"p_{c[:2].lower()}{i:03}",
                "place_name": f"{random.choice(['Royal','Green','Sunset','Urban','Heritage','Central'])} "
                              f"{random.choice(['Cafe','Inn','Gallery','Park','Bistro','Museum'])}",
                "category": random.choice(categories),
                "city": c,
                "place_rating": round(random.uniform(3.5, 5.0), 1),
                "price_level": random.randint(1, 4),
            })
    df = pd.DataFrame(places)
    df.to_csv(DATA_DIR / "processed" / "places.csv", index=False)
    print(f"✅ Generated {len(df)} places.")
    return df


# ====================================================
# 3️⃣ Generate synthetic feedback (user → place)
# ====================================================
def generate_feedback(users_df, places_df):
    feedback = []
    for _, u in users_df.iterrows():
        # Each user rates 5–10 random places
        for _, p in places_df.sample(random.randint(5, 10)).iterrows():
            # Bias: user prefers certain category
            base = random.uniform(3.0, 5.0) if u["preference"] in p["category"] else random.uniform(2.0, 4.0)
            feedback.append({
                "feedback_id": f"f{random.randint(100000,999999)}",
                "user_id": u["user_id"],
                "place_id": p["place_id"],
                "place_name": p["place_name"],
                "rating": round(min(max(base + random.uniform(-0.3, 0.3), 1), 5), 1),
                "comment": "",
                "timestamp": datetime.now().strftime("%Y-%m-%d"),
            })
    df = pd.DataFrame(feedback)
    df.to_csv(DATA_DIR / "processed" / "feedback.csv", index=False)
    print(f"✅ Generated {len(df)} feedback entries.")
    return df


# ====================================================
# 4️⃣ Generate synthetic contextual data
# ====================================================
def generate_context():
    context = []
    for city in ["London", "Manchester", "Leeds", "Birmingham"]:
        context.append({
            "city": city,
            "weather": random.choice(["Clear", "Clouds", "Rain", "Snow"]),
            "temp": round(random.uniform(10, 20), 1),
            "event_count": random.randint(0, 60),
            "avg_event_rank": round(random.uniform(20, 80), 2),
        })
    df = pd.DataFrame(context)
    df.to_csv(DATA_DIR / "processed" / "context.csv", index=False)
    print(f"✅ Generated context data for {len(df)} cities.")
    return df


# ====================================================
# 5️⃣ Merge all into user_place_context.csv
# ====================================================
def merge_all(users_df, places_df, feedback_df, context_df):
    merged = (feedback_df
              .merge(users_df, on="user_id", how="left")
              .merge(places_df, on="place_id", how="left")
              .merge(context_df, on="city", how="left"))

    merged.rename(columns={"rating": "feedback_rating"}, inplace=True)

    # Fill missing values for robustness
    merged["price_level"] = merged["price_level"].fillna(merged["price_level"].median())
    merged["weather"] = merged["weather"].fillna("Clear")
    merged["temp"] = merged["temp"].fillna(merged["temp"].mean())
    merged["event_count"] = merged["event_count"].fillna(0)
    merged["avg_event_rank"] = merged["avg_event_rank"].fillna(0)

    merged.to_csv(DATA_DIR / "processed" / "user_place_context.csv", index=False)
    print(f"✅ Merged final dataset with {len(merged)} rows -> user_place_context.csv")


# ====================================================
# 6️⃣ Run all
# ====================================================
if __name__ == "__main__":
    print("🚀 Generating synthetic SmartTravel dataset...")
    users_df = generate_users()
    places_df = generate_places()
    feedback_df = generate_feedback(users_df, places_df)
    context_df = generate_context()
    merge_all(users_df, places_df, feedback_df, context_df)
    print("🎉 Synthetic data generation complete.")
