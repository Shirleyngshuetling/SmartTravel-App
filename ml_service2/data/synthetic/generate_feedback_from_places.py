# data/synthetic/generate_feedback_from_places.py
import random
import pandas as pd
from model.utils import DATA_DIR

def generate_feedback():
    users = pd.read_csv(DATA_DIR / "processed" / "users.csv")
    places = pd.read_csv(DATA_DIR / "processed" / "places_combined.csv")

    feedback_rows = []

    for _, u in users.iterrows():
        # Each user interacts with 20–40 UK places
        sampled_places = places.sample(random.randint(20, 40))

        for _, p in sampled_places.iterrows():

            # bias rating by preference-category match
            if u["preference"].lower() in str(p["category"]).lower():
                base = random.uniform(3.5, 5.0)
            else:
                base = random.uniform(2.0, 4.2)

            rating = round(min(max(base + random.uniform(-0.3, 0.3), 1), 5), 1)

            feedback_rows.append({
                "user_id": u["user_id"],
                "place_id": p["place_id"],
                "feedback_rating": rating
            })

    out = DATA_DIR / "processed" / "feedback.csv"
    pd.DataFrame(feedback_rows).to_csv(out, index=False)

    print(f"✅ Generated {len(feedback_rows)} synthetic feedback entries → feedback.csv")

if __name__ == "__main__":
    generate_feedback()