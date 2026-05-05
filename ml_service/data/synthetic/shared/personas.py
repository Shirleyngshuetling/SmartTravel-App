"""data.synthetic.shared.personas — User and plan persona definitions.

Extracted from ``generate_users_with_swipes.py`` and
``generate_realistic_behavior.py``.  Single source of truth for global user
personas, plan personas, affinity matrices, and latent taste profiles.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Tuple


# =========================================================================
# GlobalPersona dataclass
# =========================================================================
@dataclass(frozen=True)
class GlobalPersona:
    """User-level demographics and behavior traits."""

    age_range: tuple[int, int]
    price_max: int
    card_swipe_enthusiasm: float
    trip_frequency: float
    interactions_per_trip: tuple[int, int]
    booking_rate: float


# =========================================================================
# Global personas: User-level demographics & behavior traits
# =========================================================================
GLOBAL_PERSONAS: Dict[str, GlobalPersona] = {
    "young_budget": GlobalPersona(
        age_range=(18, 28),
        price_max=2,
        card_swipe_enthusiasm=0.6,
        trip_frequency=0.8,
        interactions_per_trip=(15, 30),
        booking_rate=0.15,
    ),
    "family_comfort": GlobalPersona(
        age_range=(32, 50),
        price_max=4,
        card_swipe_enthusiasm=0.5,
        trip_frequency=0.5,
        interactions_per_trip=(10, 20),
        booking_rate=0.35,
    ),
    "affluent_professional": GlobalPersona(
        age_range=(28, 55),
        price_max=5,
        card_swipe_enthusiasm=0.7,
        trip_frequency=0.6,
        interactions_per_trip=(12, 25),
        booking_rate=0.40,
    ),
    "retired_leisure": GlobalPersona(
        age_range=(55, 75),
        price_max=4,
        card_swipe_enthusiasm=0.5,
        trip_frequency=0.4,
        interactions_per_trip=(8, 18),
        booking_rate=0.45,
    ),
    "local_regular": GlobalPersona(
        age_range=(20, 70),
        price_max=3,
        card_swipe_enthusiasm=0.75,
        trip_frequency=0.95,
        interactions_per_trip=(8, 15),
        booking_rate=0.20,
    ),
}

# =========================================================================
# PlanPersona dataclass
# =========================================================================
@dataclass
class PlanPersona:
    """Per-trip interest configuration."""

    preferred_cards: List[str]
    explore_radius_km: int
    destination_type: str
    description: str


# =========================================================================
# Plan personas: Interest-focused per-trip configurations
# =========================================================================
PLAN_PERSONAS: Dict[str, PlanPersona] = {
    "culture_seeker": PlanPersona(
        preferred_cards=["art_history", "entertainment", "attractions"],
        explore_radius_km=100,
        destination_type="city_break",
        description="Museums, galleries, historic sites",
    ),
    "foodie_trip": PlanPersona(
        preferred_cards=["dining_nightlife", "chill_cafe", "shopping"],
        explore_radius_km=50,
        destination_type="culinary",
        description="Restaurants, cafes, markets",
    ),
    "nature_escape": PlanPersona(
        preferred_cards=["nature", "attractions"],
        explore_radius_km=150,
        destination_type="countryside",
        description="Parks, outdoor activities, scenic views",
    ),
    "family_fun": PlanPersona(
        preferred_cards=["nature", "entertainment", "attractions", "chill_cafe"],
        explore_radius_km=80,
        destination_type="family",
        description="Kid-friendly attractions, parks, family dining",
    ),
    "nightlife_social": PlanPersona(
        preferred_cards=["dining_nightlife", "entertainment"],
        explore_radius_km=30,
        destination_type="nightlife",
        description="Bars, clubs, social venues",
    ),
    "relaxation_wellness": PlanPersona(
        preferred_cards=["chill_cafe", "accommodation", "nature"],
        explore_radius_km=60,
        destination_type="wellness",
        description="Spas, quiet cafes, peaceful retreats",
    ),
    "shopping_spree": PlanPersona(
        preferred_cards=["shopping", "chill_cafe", "dining_nightlife"],
        explore_radius_km=40,
        destination_type="shopping",
        description="Markets, malls, boutiques",
    ),
    "quick_local": PlanPersona(
        preferred_cards=["chill_cafe", "dining_nightlife"],
        explore_radius_km=15,
        destination_type="local",
        description="Nearby casual outings",
    ),
}

# =========================================================================
# Compatibility matrix: which plan personas suit which global personas
# Higher weight = more likely to be chosen
# =========================================================================
PERSONA_PLAN_AFFINITY: Dict[str, Dict[str, float]] = {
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

# Probability of generating a "null" travel plan (planless browsing)
NULL_PLAN_PROBABILITY: float = 0.3

# =========================================================================
# Latent Tastes per Global Persona (for null-plan rating generation)
# =========================================================================
GLOBAL_PERSONA_LATENT_TASTES: Dict[str, Dict[str, float]] = {
    "young_budget": {
        "bar": 0.85, "nightlife": 0.80, "cafe": 0.75, "park": 0.65,
        "social": 0.70, "entertainment": 0.60, "restaurant": 0.55,
        "museum": 0.35, "shopping": 0.50,
    },
    "family_comfort": {
        "park": 0.90, "museum": 0.80, "zoo": 0.85, "aquarium": 0.80,
        "restaurant": 0.70, "family": 0.90, "nature": 0.75,
        "attraction": 0.70, "cafe": 0.55,
    },
    "affluent_professional": {
        "restaurant": 0.90, "gallery": 0.80, "bar": 0.70, "cafe": 0.65,
        "hotel": 0.60, "wellness": 0.55, "cultural": 0.65,
        "shopping": 0.60, "dining": 0.80,
    },
    "retired_leisure": {
        "historic": 0.90, "museum": 0.85, "garden": 0.80, "cafe": 0.75,
        "church": 0.65, "nature": 0.70, "cultural": 0.75,
        "gallery": 0.60, "park": 0.65,
    },
    "local_regular": {
        "restaurant": 0.85, "cafe": 0.80, "shopping": 0.70, "park": 0.65,
        "bar": 0.60, "pub": 0.65, "bakery": 0.55,
        "food": 0.60, "social": 0.50,
    },
}

# =========================================================================
# Behavior-specific personas (fallback for generate_realistic_behavior.py)
# =========================================================================
BEHAVIOR_PERSONAS: Dict[str, Dict[str, Any]] = {
    "budget_tourist": {
        "age_range": (18, 28),
        "price_max": 2,
        "preferred_categories": ["museum", "park", "cafe", "attraction"],
        "trip_frequency": 0.8,
        "interactions_per_trip": (15, 30),
        "booking_rate": 0.15,
    },
    "family_traveler": {
        "age_range": (32, 50),
        "price_max": 4,
        "preferred_categories": ["park", "museum", "attraction", "zoo", "aquarium"],
        "trip_frequency": 0.5,
        "interactions_per_trip": (10, 20),
        "booking_rate": 0.35,
    },
    "foodie_explorer": {
        "age_range": (25, 45),
        "price_max": 5,
        "preferred_categories": ["restaurant", "cafe", "bar", "pub", "food"],
        "trip_frequency": 0.9,
        "interactions_per_trip": (20, 40),
        "booking_rate": 0.25,
    },
    "business_traveler": {
        "age_range": (28, 55),
        "price_max": 5,
        "preferred_categories": ["restaurant", "hotel", "cafe", "bar"],
        "trip_frequency": 0.4,
        "interactions_per_trip": (5, 12),
        "booking_rate": 0.45,
    },
    "culture_enthusiast": {
        "age_range": (30, 65),
        "price_max": 4,
        "preferred_categories": ["museum", "gallery", "theater", "attraction", "historic"],
        "trip_frequency": 0.6,
        "interactions_per_trip": (12, 25),
        "booking_rate": 0.30,
    },
    "local_explorer": {
        "age_range": (20, 70),
        "price_max": 3,
        "preferred_categories": ["restaurant", "cafe", "park", "shopping", "bar"],
        "trip_frequency": 0.95,
        "interactions_per_trip": (8, 15),
        "booking_rate": 0.20,
    },
}
