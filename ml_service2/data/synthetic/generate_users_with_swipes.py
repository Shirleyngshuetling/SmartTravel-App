"""
SmartTravel - Enhanced User Generator with Swipe Card Simulation
----------------------------------------------------------------
Generates users with realistic swipe-based preference profiles.

Key Output: users_with_swipes.csv with static wants_* features for each user.
"""

import random
import pandas as pd
import numpy as np
import json
from pathlib import Path
from typing import Dict, List
from collections import Counter

BASE_DIR = Path(__file__).resolve().parents[2]
PROCESSED_DIR = BASE_DIR / "data" / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True) # Ensure directory exists

# ==========================================================
# Swipe Card Definitions (ALIGNED with actual POI tags)
# ==========================================================
SWIPE_CARDS = {
    "chill_cafe": {
        "name": "Chill & Cafe",
        "tags": [
            "cafe", "bakery", "library", "books", "casual_dining", "sweet",
        ],
    },
    "dining_nightlife": {
        "name": "Dining & Nightlife",
        "tags": [
            "restaurant", "bar", "nightlife", "social", "food", "dining",
            "pub", "quick_service", "fast_food", "takeaway",
        ],
    },
    "art_history": {
        "name": "Art & History",
        "tags": [
            "museum", "art", "church", "historic", "cultural", "gallery",
            "place_of_worship", "monument", "memorial", "archaeological_site",
            "stately_home", "ruins", "manor", "townhall", "courthouse",
            "windmill", "dovecote", "folly", "locomotive", "ship", "aircraft",
            "tomb", "optical_telegraph", "technical_monument",
        ],
    },
    "entertainment": {
        "name": "Entertainment",
        "tags": [
            "entertainment", "cinema", "theatre", "nightclub", "social",
            "amusement_arcade", "aquarium", "casino", "theme_park",
        ],
    },
    "nature": {
        "name": "Nature & Parks",
        "tags": ["park", "outdoor", "nature", "recreation", "family", "garden", "scenic", "viewpoint"],
    },
    "shopping": {
        "name": "Shopping & Indoor",
        "tags": ["shopping", "market", "mall", "marketplace"],
    },
    "accommodation": {
        "name": "Accommodation",
        "tags": ["hotel", "accommodation", "wellness", "guest_house", "apartment", "room", "house"],
    },
    "attractions": {
        "name": "Tourist Attractions",
        "tags": ["attraction", "tourist_attraction", "point_of_interest", "zoo"],
    },
}
# Consolidate all possible wants_* tags
ALL_WANTS_TAGS = list(set(tag for card in SWIPE_CARDS.values() for tag in card["tags"]))


# ==========================================================
# User Personas (Your existing personas + swipe tendencies)
# ==========================================================
PERSONAS = {
    "budget_tourist": {
        "age_range": (18, 28),
        "explore_radius_km": 150,
        "price_max": 2,
        "preferred_cards": ["nature", "art_history", "chill_cafe", "attractions"],
        "card_swipe_enthusiasm": 0.6,
        "trip_frequency": 0.8,
        "interactions_per_trip": (15, 30),
        "booking_rate": 0.15,
    },
    "family_traveler": {
        "age_range": (32, 50),
        "explore_radius_km": 80,
        "price_max": 4,
        "preferred_cards": ["nature", "entertainment", "attractions", "chill_cafe"],
        "card_swipe_enthusiasm": 0.5,
        "trip_frequency": 0.5,
        "interactions_per_trip": (10, 20),
        "booking_rate": 0.35,
    },
    "foodie_explorer": {
        "age_range": (25, 45),
        "explore_radius_km": 120,
        "price_max": 5,
        "preferred_cards": ["dining_nightlife", "chill_cafe", "shopping"],
        "card_swipe_enthusiasm": 0.8,
        "trip_frequency": 0.9,
        "interactions_per_trip": (20, 40),
        "booking_rate": 0.25,
    },
    "business_traveler": {
        "age_range": (28, 55),
        "explore_radius_km": 50,
        "price_max": 5,
        "preferred_cards": ["dining_nightlife", "accommodation"],
        "card_swipe_enthusiasm": 0.4,
        "trip_frequency": 0.4,
        "interactions_per_trip": (5, 12),
        "booking_rate": 0.45,
    },
    "culture_enthusiast": {
        "age_range": (30, 65),
        "explore_radius_km": 100,
        "price_max": 4,
        "preferred_cards": ["art_history", "entertainment", "attractions"],
        "card_swipe_enthusiasm": 0.7,
        "trip_frequency": 0.6,
        "interactions_per_trip": (12, 25),
        "booking_rate": 0.30,
    },
    "local_explorer": {
        "age_range": (20, 70),
        "explore_radius_km": 30,
        "price_max": 3,
        "preferred_cards": ["chill_cafe", "nature", "shopping", "dining_nightlife"],
        "card_swipe_enthusiasm": 0.75,
        "trip_frequency": 0.95,
        "interactions_per_trip": (8, 15),
        "booking_rate": 0.20,
    },
}

UK_CITIES = {
    "London": (51.5074, -0.1278),
    "Manchester": (53.4808, -2.2426),
    "Birmingham": (52.4862, -1.8904),
    "Edinburgh": (55.9533, -3.1883),
    "Glasgow": (55.8642, -4.2518),
    "Liverpool": (53.4084, -2.9916),
    "Nottingham": (52.9548, -1.1581),
}

# ==========================================================
# Swipe Session Simulator
# ==========================================================
def simulate_swipe_session(persona_name: str, persona_config: Dict) -> Dict:
    """
    Simulate a user's swipe session over the available swipe cards.

    The session simulates a user swiping right on preferred cards and
    left on others, accumulating tag-level preference strengths and a
    simple negative-tag list for disliked categories.

    Parameters
    ----------
    persona_name : str
        Key of the persona from :data:`PERSONAS` used to bias swipes.
    persona_config : dict
        Persona configuration dictionary (expects keys like
        ``card_swipe_enthusiasm`` and ``preferred_cards``).

    Returns
    -------
    dict
        Dictionary containing:
        - ``swiped_cards``: list of card ids swiped right
        - ``swiped_tags``: list of tags collected from swiped cards
        - ``negative_tags``: list of tags disliked (from left-swiped cards)
        - ``preference_strength``: mapping tag -> aggregated weight
        - ``preference_confidence``: float in [0,1] reflecting swipe signal
        - ``total_swipes``: total number of cards processed
    """
    swiped_cards = []
    negative_cards = []
    preference_strength = Counter()
    
    enthusiasm = persona_config["card_swipe_enthusiasm"]
    preferred_cards = persona_config["preferred_cards"]
    
    for card_id, card_info in SWIPE_CARDS.items():
        if card_id in preferred_cards:
            swipe_prob = 0.7 + (enthusiasm * 0.25)
        else:
            swipe_prob = 0.2 + (enthusiasm * 0.3)
            
        swipe_prob = np.clip(swipe_prob + random.uniform(-0.1, 0.1), 0, 1)
        
        if random.random() < swipe_prob:
            swiped_cards.append(card_id)
            # Add all tags from this card, weighting by the card's preference
            for tag in card_info["tags"]:
                # Use a slightly higher weight for preferred cards
                weight = 2 if card_id in preferred_cards else 1
                preference_strength[tag] += weight
        else:
            negative_cards.append(card_id)
    
    # Collect all swiped tags (unique)
    swiped_tags = list(preference_strength.keys())
    
    # Collect negative tags
    negative_tags = set()
    for card_id in negative_cards:
        # Only include tags in negative list if they weren't swiped right on
        for tag in SWIPE_CARDS[card_id]["tags"]:
            if tag not in swiped_tags:
                negative_tags.add(tag)
    negative_tags = list(negative_tags)
    
    # Calculate confidence
    confidence = min(len(swiped_cards) / 6, 1.0)
    
    return {
        "swiped_cards": swiped_cards,
        "swiped_tags": swiped_tags,
        "negative_tags": negative_tags,
        "preference_strength": dict(preference_strength),
        "preference_confidence": round(confidence, 2),
        "total_swipes": len(swiped_cards) + len(negative_cards),
    }


# ==========================================================
# Enhanced User Generation
# ==========================================================
def generate_users_with_swipe_preferences(n: int = 500) -> pd.DataFrame:
    """
    Generate a DataFrame of synthetic users with swipe-derived preferences.

    This function simulates swipe sessions for each generated user and
    materialises ``wants_*`` binary features (one column per tag) which
    downstream training pipelines expect.

    Parameters
    ----------
    n : int, optional
        Number of users to generate (default 500).

    Returns
    -------
    pandas.DataFrame
        Generated users including swipe-derived fields and wants_* features.
    """

    users = []

    print(f"[INFO] Generating {n} users with swipe preferences...")
    
    for i in range(n):
        persona_name = random.choice(list(PERSONAS.keys()))
        persona_config = PERSONAS[persona_name]
        
        age = random.randint(*persona_config["age_range"])
        home_city = random.choice(list(UK_CITIES.keys()))
        
        # Simulate swipe session
        swipe_profile = simulate_swipe_session(persona_name, persona_config)
        
        # Base user record
        user = {
            "user_id": f"u{i:04d}",
            "age": age,
            "home_city": home_city,
            "persona": persona_name,
            "price_sensitivity": persona_config["price_max"],
            "explore_radius_km": persona_config["explore_radius_km"],
            
            # Swipe-based features
            "swiped_cards": "|".join(swipe_profile["swiped_cards"]),
            "swiped_tags": "|".join(swipe_profile["swiped_tags"]),
            "negative_tags": "|".join(swipe_profile["negative_tags"]),
            "preference_confidence": swipe_profile["preference_confidence"],
            "total_swipes": swipe_profile["total_swipes"],
            
            # Store preference strength as JSON string (needed for merging/matching)
            "preference_strength": json.dumps(swipe_profile["preference_strength"]),
        }
        
        # Add binary "wants_*" features for each tag
        # These are the original features DeepFM expects to learn cross-features
        for tag in ALL_WANTS_TAGS:
            user[f"wants_{tag}"] = 1 if tag in swipe_profile["swiped_tags"] else 0
        
        users.append(user)
        
        if (i + 1) % 100 == 0:
            print(f"  Generated {i + 1}/{n} users...")
    
    df = pd.DataFrame(users)
    
    print(f"\n[SUCCESS] Generated {len(df)} users")
    return df


# ==========================================================
# Entry Point
# ==========================================================
if __name__ == "__main__":
    # Generate enhanced users
    users = generate_users_with_swipe_preferences(n=500)
    
    # Save
    out_path = PROCESSED_DIR / "users.csv" # Overwrite base users.csv
    users.to_csv(out_path, index=False)
    print(f"\n[SUCCESS] Saved enhanced users → {out_path}")
    
    # Show sample
    print("\n[INFO] Sample user profile:")
    sample = users.iloc[0]
    print(f"  User: {sample['user_id']}")
    print(f"  Persona: {sample['persona']}")
    print(f"  Swiped tags: {sample['swiped_tags'][:100]}...")
    print(f"  Confidence: {sample['preference_confidence']}")
    print(f"  wants_ tags count: {sum(1 for col in users.columns if col.startswith('wants_') and sample[col] == 1)}")