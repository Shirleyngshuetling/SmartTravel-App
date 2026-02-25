"""
SmartTravel - User & Travel Plan Generator with Swipe Card Simulation
----------------------------------------------------------------------
Generates users with global profiles and per-plan travel preferences.

ARCHITECTURE:
  - Users have GLOBAL traits (demographics, behavior patterns)
  - Travel plans have PLAN-SPECIFIC interests (travel_plan_wants)

Output Files:
  users.csv:
    - user_id, global_persona, age, home_city, price_sensitivity
    - trip_frequency, card_swipe_enthusiasm, booking_rate

  travel_plans.csv:
    - plan_id, user_id, plan_persona, destination_city
    - travel_plan_wants: pipe-separated tag names (per-plan interests)
    - negative_wants: pipe-separated rejected tags
    - explore_radius_km

The VarLenSparseFeat columns are now per-plan, not per-user.
"""

import random
import pandas as pd
import numpy as np
import json
import sys
from pathlib import Path
from typing import Dict, List, Tuple
from collections import Counter

BASE_DIR = Path(__file__).resolve().parents[2]
PROCESSED_DIR = BASE_DIR / "data" / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# Ensure project root is importable
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from app.taxonomy import SWIPE_CARDS, ALL_WANTS_TAGS

# Build a stable vocabulary mapping: tag_name → integer index (1-based, 0=padding)
WANTS_VOCAB: Dict[str, int] = {tag: idx + 1 for idx, tag in enumerate(sorted(ALL_WANTS_TAGS))}
WANTS_VOCAB_SIZE: int = len(WANTS_VOCAB) + 1  # +1 for padding idx 0


# ==========================================================
# GLOBAL PERSONAS: User-level demographics & behavior traits
# ==========================================================
GLOBAL_PERSONAS = {
    "young_budget": {
        "age_range": (18, 28),
        "price_max": 2,
        "card_swipe_enthusiasm": 0.6,
        "trip_frequency": 0.8,
        "interactions_per_trip": (15, 30),
        "booking_rate": 0.15,
    },
    "family_comfort": {
        "age_range": (32, 50),
        "price_max": 4,
        "card_swipe_enthusiasm": 0.5,
        "trip_frequency": 0.5,
        "interactions_per_trip": (10, 20),
        "booking_rate": 0.35,
    },
    "affluent_professional": {
        "age_range": (28, 55),
        "price_max": 5,
        "card_swipe_enthusiasm": 0.7,
        "trip_frequency": 0.6,
        "interactions_per_trip": (12, 25),
        "booking_rate": 0.40,
    },
    "retired_leisure": {
        "age_range": (55, 75),
        "price_max": 4,
        "card_swipe_enthusiasm": 0.5,
        "trip_frequency": 0.4,
        "interactions_per_trip": (8, 18),
        "booking_rate": 0.45,
    },
    "local_regular": {
        "age_range": (20, 70),
        "price_max": 3,
        "card_swipe_enthusiasm": 0.75,
        "trip_frequency": 0.95,
        "interactions_per_trip": (8, 15),
        "booking_rate": 0.20,
    },
}

# ==========================================================
# PLAN PERSONAS: Interest-focused per-trip configurations
# ==========================================================
PLAN_PERSONAS = {
    "culture_seeker": {
        "preferred_cards": ["art_history", "entertainment", "attractions"],
        "explore_radius_km": 100,
        "destination_type": "city_break",
        "description": "Museums, galleries, historic sites",
    },
    "foodie_trip": {
        "preferred_cards": ["dining_nightlife", "chill_cafe", "shopping"],
        "explore_radius_km": 50,
        "destination_type": "culinary",
        "description": "Restaurants, cafes, markets",
    },
    "nature_escape": {
        "preferred_cards": ["nature", "attractions"],
        "explore_radius_km": 150,
        "destination_type": "countryside",
        "description": "Parks, outdoor activities, scenic views",
    },
    "family_fun": {
        "preferred_cards": ["nature", "entertainment", "attractions", "chill_cafe"],
        "explore_radius_km": 80,
        "destination_type": "family",
        "description": "Kid-friendly attractions, parks, family dining",
    },
    "nightlife_social": {
        "preferred_cards": ["dining_nightlife", "entertainment"],
        "explore_radius_km": 30,
        "destination_type": "nightlife",
        "description": "Bars, clubs, social venues",
    },
    "relaxation_wellness": {
        "preferred_cards": ["chill_cafe", "accommodation", "nature"],
        "explore_radius_km": 60,
        "destination_type": "wellness",
        "description": "Spas, quiet cafes, peaceful retreats",
    },
    "shopping_spree": {
        "preferred_cards": ["shopping", "chill_cafe", "dining_nightlife"],
        "explore_radius_km": 40,
        "destination_type": "shopping",
        "description": "Markets, malls, boutiques",
    },
    "quick_local": {
        "preferred_cards": ["chill_cafe", "dining_nightlife"],
        "explore_radius_km": 15,
        "destination_type": "local",
        "description": "Nearby casual outings",
    },
}

# Compatibility matrix: which plan personas suit which global personas
# Higher weight = more likely to be chosen
PERSONA_PLAN_AFFINITY = {
    "young_budget": {
        "culture_seeker": 1.0, "foodie_trip": 0.8, "nature_escape": 1.2,
        "nightlife_social": 1.5, "quick_local": 1.0, "shopping_spree": 0.7,
    },
    "family_comfort": {
        "family_fun": 2.0, "nature_escape": 1.2, "culture_seeker": 0.8,
        "relaxation_wellness": 0.6, "foodie_trip": 0.5,
    },
    "affluent_professional": {
        "foodie_trip": 1.5, "culture_seeker": 1.3, "nightlife_social": 1.0,
        "relaxation_wellness": 1.2, "shopping_spree": 1.0,
    },
    "retired_leisure": {
        "culture_seeker": 1.5, "nature_escape": 1.3, "relaxation_wellness": 1.2,
        "foodie_trip": 0.8, "family_fun": 0.5,
    },
    "local_regular": {
        "quick_local": 2.0, "foodie_trip": 1.2, "relaxation_wellness": 1.0,
        "shopping_spree": 0.8, "culture_seeker": 0.5,
    },
}

UK_CITIES = {
    "London": (51.5074, -0.1278),
    "Manchester": (53.4808, -2.2426),
    "Birmingham": (52.4862, -1.8904),
    "Edinburgh": (55.9533, -3.1883),
    "Bristol": (51.4545, -2.5879),
    "Glasgow": (55.8642, -4.2518),
    "Liverpool": (53.4084, -2.9916),
    "Nottingham": (52.9548, -1.1581),
    "Leeds": (53.8008, -1.5491),
    "Cardiff": (51.4816, -3.1791),
}

# Probability of generating a "null" travel plan (no travel_plan_wants)
NULL_PLAN_PROBABILITY = 0.15  # ~15% of plans will be null plans


# ==========================================================
# Swipe Session Simulator (per Travel Plan)
# ==========================================================
def simulate_plan_swipe_session(
    plan_persona_name: str,
    plan_config: Dict,
    enthusiasm: float
) -> Dict:
    """
    Simulate a swipe session for a specific travel plan.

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

    preferred_cards = plan_config["preferred_cards"]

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
        # Fallback: random from all plan personas
        return random.choice(list(PLAN_PERSONAS.keys()))

    plan_names = list(affinities.keys())
    weights = [affinities[p] for p in plan_names]
    total = sum(weights)
    probs = [w / total for w in weights]

    return np.random.choice(plan_names, p=probs)


def generate_general_wants(global_persona_name: str, enthusiasm: float) -> Dict:
    """
    Generate user-level general_wants by aggregating preferences across
    the user's most likely plan personas.

    This provides fallback preferences for null travel plans (plans without
    specific travel_plan_wants).

    Parameters
    ----------
    global_persona_name : str
        Key of the global persona from :data:`GLOBAL_PERSONAS`.
    enthusiasm : float
        User's card_swipe_enthusiasm.

    Returns
    -------
    dict
        Dictionary containing:
        - ``general_tags``: list of aggregated tags
        - ``general_weights``: list of normalized weights
        - ``preference_strength``: mapping tag -> aggregated weight
    """
    affinities = PERSONA_PLAN_AFFINITY.get(global_persona_name, {})
    if not affinities:
        affinities = {k: 1.0 for k in PLAN_PERSONAS.keys()}

    # RANDOMLY sample 2-4 plan personas weighted by affinity (creates variation)
    n_plans_to_sample = random.randint(2, 4)
    plan_names = list(affinities.keys())
    weights = [affinities[p] for p in plan_names]
    total = sum(weights)
    probs = [w / total for w in weights]
    
    sampled_plans = np.random.choice(
        plan_names, 
        size=min(n_plans_to_sample, len(plan_names)), 
        replace=False, 
        p=probs
    )
    
    # Aggregate tags from sampled plan personas
    aggregated_strength = Counter()

    for plan_name in sampled_plans:
        plan_config = PLAN_PERSONAS[plan_name]
        preferred_cards = plan_config["preferred_cards"]
        # Use original affinity for weighting
        affinity_weight = affinities[plan_name]

        for card_id, card_info in SWIPE_CARDS.items():
            if card_id in preferred_cards:
                # Add significant randomness per user
                randomness = random.uniform(0.5, 1.5)
                tag_weight = affinity_weight * (0.4 + enthusiasm * 0.6) * randomness
                for tag in card_info["tags"]:
                    aggregated_strength[tag] += tag_weight

    # Randomly drop 20-40% of tags for more variation
    if aggregated_strength:
        tags_to_keep = list(aggregated_strength.keys())
        dropout_rate = random.uniform(0.2, 0.4)
        n_to_keep = max(5, int(len(tags_to_keep) * (1 - dropout_rate)))
        
        # Keep top weighted tags plus some random ones
        sorted_tags = sorted(aggregated_strength.items(), key=lambda x: -x[1])
        top_n = int(n_to_keep * 0.7)
        random_n = n_to_keep - top_n
        
        top_tags = dict(sorted_tags[:top_n])
        remaining_tags = dict(sorted_tags[top_n:])
        
        if remaining_tags and random_n > 0:
            random_tags = dict(random.sample(list(remaining_tags.items()), 
                                            min(random_n, len(remaining_tags))))
            aggregated_strength = {**top_tags, **random_tags}
        else:
            aggregated_strength = top_tags

    # Normalize to [0.05, 1.0] with substantial noise
    max_strength = max(aggregated_strength.values()) if aggregated_strength else 1.0
    if max_strength <= 0:
        max_strength = 1.0

    general_tags = []
    general_weights = []
    for tag, raw_weight in aggregated_strength.items():
        normalized = raw_weight / max_strength
        # Add significant noise for variation between users
        noisy = float(np.clip(normalized + np.random.normal(0, 0.15), 0.05, 1.0))
        general_tags.append(tag)
        general_weights.append(round(noisy, 4))

    return {
        "general_tags": general_tags,
        "general_weights": general_weights,
        "preference_strength": dict(aggregated_strength),
    }


# ==========================================================
# User Generation (Global Attributes Only)
# ==========================================================
def generate_users(n: int = 1500) -> pd.DataFrame:
    """
    Generate users with global persona attributes and general_wants.

    Parameters
    ----------
    n : int
        Number of users to generate.

    Returns
    -------
    pd.DataFrame
        Users with columns: user_id, global_persona, age, home_city,
        price_sensitivity, trip_frequency, card_swipe_enthusiasm,
        booking_rate, interactions_per_trip_min, interactions_per_trip_max,
        general_wants, general_weights
    """
    users = []

    print(f"[INFO] Generating {n} users with global personas...")

    for i in range(n):
        global_persona_name = random.choice(list(GLOBAL_PERSONAS.keys()))
        persona_config = GLOBAL_PERSONAS[global_persona_name]

        age = random.randint(*persona_config["age_range"])
        home_city = random.choice(list(UK_CITIES.keys()))
        enthusiasm = persona_config["card_swipe_enthusiasm"]

        # Generate user-level general_wants (fallback for null plans)
        general_profile = generate_general_wants(global_persona_name, enthusiasm)

        user = {
            "user_id": f"u{i:04d}",
            "global_persona": global_persona_name,
            "age": age,
            "home_city": home_city,
            "price_sensitivity": persona_config["price_max"],
            "trip_frequency": persona_config["trip_frequency"],
            "card_swipe_enthusiasm": enthusiasm,
            "booking_rate": persona_config["booking_rate"],
            "interactions_per_trip_min": persona_config["interactions_per_trip"][0],
            "interactions_per_trip_max": persona_config["interactions_per_trip"][1],
            # User-level general preferences (fallback for null plans)
            "general_wants": "|".join(general_profile["general_tags"]) if general_profile["general_tags"] else "",
        }
        users.append(user)

        if (i + 1) % 500 == 0:
            print(f"  Generated {i + 1}/{n} users...")

    df = pd.DataFrame(users)
    print(f"[SUCCESS] Generated {len(df)} users")
    return df


# ==========================================================
# Travel Plan Generation (Per-Plan Preferences)
# ==========================================================
def generate_travel_plans(
    users_df: pd.DataFrame,
    plans_per_user: Tuple[int, int] = (1, 4)
) -> pd.DataFrame:
    """
    Generate travel plans with per-plan swipe preferences.

    Each user gets 1-4 travel plans with different interests.

    Parameters
    ----------
    users_df : pd.DataFrame
        DataFrame of users (from generate_users).
    plans_per_user : tuple
        Range of plans per user (min, max).

    Returns
    -------
    pd.DataFrame
        Travel plans with columns: plan_id, user_id, plan_persona,
        destination_city, travel_plan_wants,
        negative_wants, explore_radius_km, preference_confidence,
        destination_type
    """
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

        for _ in range(n_plans):
            # Some plans are "null plans" - using general_wants fallback
            is_null_plan = random.random() < NULL_PLAN_PROBABILITY

            # Select plan persona based on affinity
            plan_persona_name = select_plan_persona(global_persona)
            plan_config = PLAN_PERSONAS[plan_persona_name]

            if is_null_plan:
                # Null plan: no travel_plan_wants, will use general_wants fallback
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
                "destination_type": plan_config["destination_type"] if not is_null_plan else "general",
                "explore_radius_km": plan_config["explore_radius_km"],
                "swiped_cards": "|".join(swiped_cards),
                "is_null_plan": is_null_plan,

                # VarLenSparseFeat format: per-plan preferences (empty for null plans)
                "travel_plan_wants": "|".join(plan_tags) if plan_tags else "",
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


# ==========================================================
# Combined Generation (backward compatibility alias)
# ==========================================================
def generate_users_with_swipe_preferences(n: int = 1500) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """
    Generate both users and travel plans.

    Parameters
    ----------
    n : int
        Number of users to generate.

    Returns
    -------
    tuple
        (users_df, plans_df)
    """
    users_df = generate_users(n=n)
    plans_df = generate_travel_plans(users_df)
    return users_df, plans_df


# ==========================================================
# Entry Point
# ==========================================================
if __name__ == "__main__":
    # Generate users and travel plans
    users_df, plans_df = generate_users_with_swipe_preferences(n=5000)

    # Save users
    users_path = PROCESSED_DIR / "users.csv"
    users_df.to_csv(users_path, index=False)
    print(f"\n[SUCCESS] Saved users → {users_path}")

    # Save travel plans
    plans_path = PROCESSED_DIR / "travel_plans.csv"
    plans_df.to_csv(plans_path, index=False)
    print(f"[SUCCESS] Saved travel plans → {plans_path}")

    # Summary statistics
    print("\n" + "=" * 60)
    print("GENERATION SUMMARY")
    print("=" * 60)

    print(f"\nUsers: {len(users_df)}")
    print("  Global persona distribution:")
    for persona, count in users_df["global_persona"].value_counts().items():
        print(f"    {persona}: {count} ({count/len(users_df)*100:.1f}%)")

    print(f"\nTravel Plans: {len(plans_df)}")
    print(f"  Average plans per user: {len(plans_df) / len(users_df):.2f}")

    # Null plan statistics
    null_plans = plans_df["is_null_plan"].sum() if "is_null_plan" in plans_df.columns else 0
    print(f"  Null plans (using general_wants): {null_plans} ({null_plans/len(plans_df)*100:.1f}%)")

    print("  Plan persona distribution:")
    for persona, count in plans_df["plan_persona"].value_counts().items():
        print(f"    {persona}: {count} ({count/len(plans_df)*100:.1f}%)")

    print("\n  Sample travel plan:")
    sample = plans_df.iloc[0]
    print(f"    Plan ID: {sample['plan_id']}")
    print(f"    User: {sample['user_id']}")
    print(f"    Plan Persona: {sample['plan_persona']}")
    print(f"    Destination: {sample['destination_city']}")
    print(f"    Is Null Plan: {sample.get('is_null_plan', False)}")
    wants = sample['travel_plan_wants'][:80] if sample['travel_plan_wants'] else "(empty - uses general_wants)"
    print(f"    Travel Plan Wants: {wants}...")

    # Sample user with general_wants
    print("\n  Sample user with general_wants:")
    sample_user = users_df.iloc[0]
    print(f"    User ID: {sample_user['user_id']}")
    print(f"    Global Persona: {sample_user['global_persona']}")
    general = sample_user.get("general_wants", "")[:80] if sample_user.get("general_wants", "") else "(none)"
    print(f"    General Wants: {general}...")