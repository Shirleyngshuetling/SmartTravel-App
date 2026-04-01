"""data.synthetic.users.user_generator — Generate synthetic users with global personas.

Extracted from ``generate_users_with_swipes.py``.  Creates users with
demographics and behavior traits based on predefined global personas.
"""

from __future__ import annotations

import random
from typing import Any

import numpy as np
import pandas as pd

from app.taxonomy import UK_CITY_COORDS
from data.synthetic.shared.config import PROCESSED_DIR, OUTPUT_USERS
from data.synthetic.shared.personas import GLOBAL_PERSONAS


def generate_users(
    n_users: int = 200,
    seed: int = 42,
) -> pd.DataFrame:
    """Generate synthetic users with global personas.

    Parameters
    ----------
    n_users : int
        Number of users to generate.
    seed : int
        Random seed for reproducibility.

    Returns
    -------
    pd.DataFrame
        Users with columns: user_id, global_persona, age, home_city,
        price_sensitivity, trip_frequency, card_swipe_enthusiasm, booking_rate.
    """
    random.seed(seed)
    np.random.seed(seed)

    rows: list[dict[str, Any]] = []
    persona_names = list(GLOBAL_PERSONAS.keys())

    for i in range(n_users):
        persona_name = random.choice(persona_names)
        persona = GLOBAL_PERSONAS[persona_name]

        age = random.randint(*persona.age_range)
        price_sensitivity = random.randint(1, persona.price_max)
        home_city = random.choice(list(UK_CITY_COORDS.keys()))

        rows.append({
            "user_id": f"u{i+1:04d}",
            "global_persona": persona_name,
            "age": age,
            "home_city": home_city,
            "price_sensitivity": price_sensitivity,
            "trip_frequency": persona.trip_frequency,
            "card_swipe_enthusiasm": persona.card_swipe_enthusiasm,
            "booking_rate": persona.booking_rate,
        })

    df = pd.DataFrame(rows)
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
