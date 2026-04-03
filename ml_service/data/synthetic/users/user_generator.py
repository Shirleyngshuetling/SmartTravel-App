"""data.synthetic.users.user_generator — Generate synthetic users with global personas.

Extracted from ``generate_users_with_swipes.py``.  Creates users with
demographics and behavior traits based on predefined global personas.
"""

from __future__ import annotations

import random
from typing import Any, Dict, Tuple

import numpy as np
import pandas as pd

from app.taxonomy import UK_CITY_COORDS
from data.synthetic.shared.config import PROCESSED_DIR, OUTPUT_USERS
from data.synthetic.shared.personas import GLOBAL_PERSONAS

UK_CITIES = dict(UK_CITY_COORDS)


def generate_users(n_users: int = 1500, seed: int | None = None) -> pd.DataFrame:
    """Generate users with global persona attributes.

    Learned preferences (learned_general_wants, learned_plan_wants) are
    computed later by generate_realistic_behavior.py from interaction data.

    Parameters
    ----------
    n_users : int
        Number of users to generate.
    seed : int, optional
        Random seed for reproducibility.

    Returns
    -------
    pd.DataFrame
        Users with columns: user_id, global_persona, age, home_city,
        price_sensitivity, trip_frequency, card_swipe_enthusiasm,
        booking_rate, interactions_per_trip_min, interactions_per_trip_max
    """
    if seed is not None:
        random.seed(seed)
        np.random.seed(seed)

    users = []

    print(f"[INFO] Generating {n_users} users with global personas...")

    for i in range(n_users):
        global_persona_name = random.choice(list(GLOBAL_PERSONAS.keys()))
        persona_config = GLOBAL_PERSONAS[global_persona_name]

        age = random.randint(*persona_config.age_range)
        home_city = random.choice(list(UK_CITIES.keys()))

        user = {
            "user_id": f"u{i:04d}",
            "global_persona": global_persona_name,
            "age": age,
            "home_city": home_city,
            "price_sensitivity": persona_config.price_max,
            "trip_frequency": persona_config.trip_frequency,
            "card_swipe_enthusiasm": persona_config.card_swipe_enthusiasm,
            "booking_rate": persona_config.booking_rate,
            "interactions_per_trip_min": persona_config.interactions_per_trip[0],
            "interactions_per_trip_max": persona_config.interactions_per_trip[1],
        }
        users.append(user)

        if (i + 1) % 500 == 0:
            print(f"  Generated {i + 1}/{n_users} users...")

    df = pd.DataFrame(users)
    print(f"[SUCCESS] Generated {len(df)} users")
    return df


def save_users(df: pd.DataFrame, path: str | None = None) -> str:
    """Save users DataFrame to CSV.

    Parameters
    ----------
    df : pd.DataFrame
        Users DataFrame from ``generate_users()``.
    path : str, optional
        Output path.  Defaults to ``OUTPUT_USERS``.

    Returns
    -------
    str
        Path where the CSV was saved.
    """
    path = path or str(OUTPUT_USERS)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
    return path
