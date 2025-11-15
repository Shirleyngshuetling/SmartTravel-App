# data/synthetic/generate_users.py
import random
import pandas as pd
from model.utils import DATA_DIR

def generate_users(n=300):
    cities = ["London", "Manchester", "Birmingham", "Leeds", "Liverpool", "Edinburgh"]
    prefs = ["food", "culture", "nightlife", "parks", "shopping", "museums"]

    users = []
    for i in range(n):
        users.append({
            "user_id": f"u{i:04}",
            "age": random.randint(18, 75),
            "home_city": random.choice(cities),
            "preference": random.choice(prefs)
        })

    out = DATA_DIR / "processed" / "users.csv"
    pd.DataFrame(users).to_csv(out, index=False)
    print(f"✅ Generated {len(users)} users → users.csv")
    return users

if __name__ == "__main__":
    generate_users()
