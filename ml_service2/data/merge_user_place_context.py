# data/merge_user_place_context.py
import pandas as pd
from model.utils import DATA_DIR

def merge_all():

    PROC = DATA_DIR / "processed"

    users = pd.read_csv(PROC / "users.csv")
    feedback = pd.read_csv(PROC / "feedback.csv")
    places = pd.read_csv(PROC / "places_combined.csv")
    
    # optional context
    context_path = PROC / "context.csv"
    context = pd.read_csv(context_path) if context_path.exists() else None

    print("Loaded:")
    print(" users:", len(users))
    print(" feedback:", len(feedback))
    print(" places:", len(places))

    # Merge feedback with place details
    merged = feedback.merge(places, on="place_id", how="left")

    # Merge with user profiles
    merged = merged.merge(users, on="user_id", how="left")

    # Add context if exists
    if context is not None:
        merged = merged.merge(context, on="city", how="left")

    # Select DeepFM features
    final = merged[[
        "user_id", "age", "home_city", "preference",
        "place_id", "place_name", "category", "city",
        "place_rating", "price_level",
        "feedback_rating"
    ]]

    out = PROC / "deepfm_training.csv"
    final.to_csv(out, index=False)

    print(f"🎉 Saved DeepFM dataset → {out}")
    print(f"📊 Rows: {len(final)}  Columns: {len(final.columns)}")

if __name__ == "__main__":
    merge_all()
