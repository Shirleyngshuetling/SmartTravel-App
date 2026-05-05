"""data.synthetic.users.plan_generator — Generate travel plans with swipe cards.

Extracted from ``generate_users_with_swipes.py``.  Creates per-plan travel
preferences by simulating swipe card interactions based on plan personas
and persona-plan affinity weights.
"""

from __future__ import annotations

import json
import random
from collections import Counter
from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd

from app.taxonomy import SWIPE_CARDS, UK_CITY_COORDS
from data.synthetic.shared.config import PROCESSED_DIR, OUTPUT_TRAVEL_PLANS
from data.synthetic.shared.personas import (
    PLAN_PERSONAS,
    PERSONA_PLAN_AFFINITY,
    NULL_PLAN_PROBABILITY,
)

UK_CITIES = dict(UK_CITY_COORDS)


# ==========================================================
# Swipe Session Simulator (per Travel Plan)
# ==========================================================
def simulate_plan_swipe_session(
    plan_persona_name: str,
    plan_config: Dict,
    enthusiasm: float,
) -> Dict:
    """Simulate a swipe session for a specific travel plan.

    Parameters
    ----------
    plan_persona_name : str
        Key of the plan persona from :data:`PLAN_PERSONAS`.
    plan_config : dict
        Plan persona configuration (expects ``preferred_cards``).
    enthusiasm : float
        User's card_swipe_enthusiasm from their global persona.

    Returns
    -------
    dict
        Dictionary containing:
        - ``swiped_cards``: list of card ids swiped right
        - ``swiped_tags``: list of tags from swiped cards
        - ``negative_tags``: list of tags disliked
        - ``preference_strength``: mapping tag -> aggregated weight
        - ``total_swipes``: total number of cards processed
    """
    swiped_cards = []
    negative_cards = []
    preference_strength = Counter()

    preferred_cards = plan_config.preferred_cards

    for card_id, card_info in SWIPE_CARDS.items():
        if card_id in preferred_cards:
            # High probability of swiping right on preferred cards
            swipe_prob = 0.75 + (enthusiasm * 0.20)
        else:
            # Lower probability for non-preferred
            swipe_prob = 0.15 + (enthusiasm * 0.25)

        # Add noise for realism
        swipe_prob = np.clip(swipe_prob + random.uniform(-0.1, 0.1), 0, 1)

        if random.random() < swipe_prob:
            swiped_cards.append(card_id)
            for tag in card_info["tags"]:
                weight = 2 if card_id in preferred_cards else 1
                preference_strength[tag] += weight
        else:
            negative_cards.append(card_id)

    swiped_tags = list(preference_strength.keys())

    # Negative tags: only from cards NOT swiped (and tags not in swiped)
    negative_tags = set()
    for card_id in negative_cards:
        for tag in SWIPE_CARDS[card_id]["tags"]:
            if tag not in swiped_tags:
                negative_tags.add(tag)
    negative_tags = list(negative_tags)

    return {
        "swiped_cards": swiped_cards,
        "swiped_tags": swiped_tags,
        "negative_tags": negative_tags,
        "preference_strength": dict(preference_strength),
        "total_swipes": len(swiped_cards) + len(negative_cards),
    }


def select_plan_persona(global_persona_name: str) -> str:
    """Select a plan persona weighted by affinity to the global persona."""
    affinities = PERSONA_PLAN_AFFINITY.get(global_persona_name, {})
    if not affinities:
        return random.choice(list(PLAN_PERSONAS.keys()))

    plan_names = list(affinities.keys())
    weights = [affinities[p] for p in plan_names]
    total = sum(weights)
    probs = [w / total for w in weights]

    return np.random.choice(plan_names, p=probs)


# ==========================================================
# Travel Plan Generation (Per-Plan Preferences)
# ==========================================================
def generate_travel_plans(
    users_df: pd.DataFrame,
    plans_per_user: Tuple[int, int] = (1, 4),
    null_plan_ratio: float | None = None,
    seed: int | None = None,
) -> pd.DataFrame:
    """Generate travel plans with per-plan swipe preferences.

    Each user gets 1-4 travel plans with different interests.
    Null plans (planless browsing) are assigned probabilistically via
    NULL_PLAN_PROBABILITY.

    Parameters
    ----------
    users_df : pd.DataFrame
        DataFrame of users (from generate_users).
    plans_per_user : tuple
        Range of plans per user (min, max).
    null_plan_ratio : float, optional
        Fraction of plans that are null (planless).  Overrides
        ``NULL_PLAN_PROBABILITY`` when provided.
    seed : int, optional
        Random seed for reproducibility.

    Returns
    -------
    pd.DataFrame
        Travel plans with columns: plan_id, user_id, plan_persona,
        destination_city, travel_plan_onboarding_wants,
        negative_wants, explore_radius_km,
        destination_type, is_null_plan
    """
    if seed is not None:
        random.seed(seed)
        np.random.seed(seed)

    null_prob = null_plan_ratio if null_plan_ratio is not None else NULL_PLAN_PROBABILITY

    plans = []
    plan_counter = 0

    print(f"[INFO] Generating travel plans for {len(users_df)} users...")

    for _, user in users_df.iterrows():
        user_id = user["user_id"]
        global_persona = user["global_persona"]
        enthusiasm = user["card_swipe_enthusiasm"]
        home_city = user["home_city"]

        # Number of plans varies by trip_frequency
        trip_freq = user["trip_frequency"]
        max_plans = max(1, int(plans_per_user[1] * trip_freq))
        n_plans = random.randint(plans_per_user[0], max_plans)

        for plan_idx in range(n_plans):
            # All plans use NULL_PLAN_PROBABILITY to determine if planless browsing
            is_null_plan = random.random() < null_prob

            # Select plan persona based on affinity
            plan_persona_name = select_plan_persona(global_persona)
            plan_config = PLAN_PERSONAS[plan_persona_name]

            if is_null_plan:
                # Null plan: planless browsing — no swipe cards
                plan_tags = []
                swiped_cards = []
                negative_tags = []
                confidence = 0.0
                pref_strength = {}
            else:
                # Normal plan: simulate swipe session for this plan
                swipe_profile = simulate_plan_swipe_session(
                    plan_persona_name, plan_config, enthusiasm
                )

                # Extract tags from preference strength (equal weights)
                pref_strength = swipe_profile["preference_strength"]
                plan_tags = list(pref_strength.keys()) if pref_strength else []

                swiped_cards = swipe_profile["swiped_cards"]
                negative_tags = swipe_profile["negative_tags"]

            # Destination city: might be different from home
            if random.random() < 0.7:
                # 70% chance visiting a different city
                other_cities = [c for c in UK_CITIES.keys() if c != home_city]
                destination_city = random.choice(other_cities) if other_cities else home_city
            else:
                destination_city = home_city

            plan = {
                "plan_id": f"p{plan_counter:05d}",
                "user_id": user_id,
                "plan_persona": plan_persona_name if not is_null_plan else "null",
                "destination_city": destination_city,
                "destination_type": plan_config.destination_type if not is_null_plan else "general",
                "explore_radius_km": plan_config.explore_radius_km,
                "swiped_cards": "|".join(swiped_cards),
                "is_null_plan": is_null_plan,

                # VarLenSparseFeat format: per-plan swipe card results (empty for null plans)
                "travel_plan_onboarding_wants": "|".join(plan_tags) if plan_tags else "",
                # Negative tags (used by rating simulation, not a model feature)
                "negative_wants": "|".join(negative_tags),

                # Debug info
                "preference_strength": json.dumps(pref_strength),
            }
            plans.append(plan)
            plan_counter += 1

    df = pd.DataFrame(plans)
    print(f"[SUCCESS] Generated {len(df)} travel plans")
    print(f"  Average plans per user: {len(df) / len(users_df):.1f}")
    return df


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
