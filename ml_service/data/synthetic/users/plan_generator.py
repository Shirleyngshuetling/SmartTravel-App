"""data.synthetic.users.plan_generator — Generate travel plans with swipe cards.

Extracted from ``generate_users_with_swipes.py``.  Creates per-plan travel
preferences by simulating swipe card interactions based on plan personas.
"""

from __future__ import annotations

import random
from typing import Any

import pandas as pd

from app.taxonomy import SWIPE_CARDS, UK_CITY_COORDS, ALL_WANTS_TAGS
from data.synthetic.shared.config import PROCESSED_DIR, OUTPUT_TRAVEL_PLANS
from data.synthetic.shared.personas import PLAN_PERSONAS, GlobalPersona


def generate_travel_plans(
    users_df: pd.DataFrame,
    plans_per_user: tuple[int, int] = (1, 3),
    null_plan_ratio: float = 0.2,
    seed: int = 42,
) -> pd.DataFrame:
    """Generate travel plans for users with swipe card preferences.

    Parameters
    ----------
    users_df : pd.DataFrame
        Users DataFrame from ``user_generator.generate_users()``.
    plans_per_user : tuple[int, int]
        (min, max) number of plans per user.
    null_plan_ratio : float
        Fraction of plans that are null (planless browsing).
    seed : int
        Random seed for reproducibility.

    Returns
    -------
    pd.DataFrame
        Travel plans with columns: plan_id, user_id, plan_persona,
        destination_city, travel_plan_onboarding_wants, negative_wants,
        explore_radius_km, is_null_plan.
    """
    random.seed(seed)

    rows: list[dict[str, Any]] = []
    plan_counter = 0
    persona_names = list(PLAN_PERSONAS.keys())
    all_tags = sorted(ALL_WANTS_TAGS)

    for _, user in users_df.iterrows():
        n_plans = random.randint(*plans_per_user)

        for _ in range(n_plans):
            plan_counter += 1
            is_null = random.random() < null_plan_ratio

            if is_null:
                # Null plan: planless browsing, no swipe cards
                rows.append({
                    "plan_id": f"p{plan_counter:04d}",
                    "user_id": user["user_id"],
                    "plan_persona": "null",
                    "destination_city": random.choice(list(UK_CITY_COORDS.keys())),
                    "travel_plan_onboarding_wants": "",
                    "negative_wants": "",
                    "explore_radius_km": 5.0,
                    "is_null_plan": True,
                })
            else:
                # Active plan: simulate swipe cards
                persona_name = random.choice(persona_names)
                persona = PLAN_PERSONAS[persona_name]

                # Simulate swipe card interactions
                wanted_tags: list[str] = []
                rejected_tags: list[str] = []

                for card_name, card_info in SWIPE_CARDS.items():
                    card_tags = card_info.get("tags", [])
                    # Check if any card tags match persona interests
                    card_interest = max(
                        persona.tag_weights.get(tag, 0.0) for tag in card_tags
                    ) if card_tags else 0.0

                    # Swipe right with probability based on persona interest
                    if random.random() < card_interest:
                        wanted_tags.extend(card_tags)
                    else:
                        rejected_tags.extend(card_tags)

                # Deduplicate preserving order
                seen: set[str] = set()
                wanted_tags = [t for t in wanted_tags if not (t in seen or seen.add(t))]
                seen = set()
                rejected_tags = [t for t in rejected_tags if not (t in seen or seen.add(t))]

                rows.append({
                    "plan_id": f"p{plan_counter:04d}",
                    "user_id": user["user_id"],
                    "plan_persona": persona_name,
                    "destination_city": random.choice(list(UK_CITY_COORDS.keys())),
                    "travel_plan_onboarding_wants": "|".join(wanted_tags),
                    "negative_wants": "|".join(rejected_tags),
                    "explore_radius_km": persona.explore_radius_km,
                    "is_null_plan": False,
                })

    return pd.DataFrame(rows)


def save_travel_plans(df: pd.DataFrame, path: str | None = None) -> str:
    """Save travel plans DataFrame to CSV.

    Parameters
    ----------
    df : pd.DataFrame
        Travel plans DataFrame from ``generate_travel_plans()``.
    path : str, optional
        Output path.  Defaults to ``OUTPUT_TRAVEL_PLANS``.

    Returns
    -------
    str
        Path where the CSV was saved.
    """
    path = path or str(OUTPUT_TRAVEL_PLANS)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
    return path
