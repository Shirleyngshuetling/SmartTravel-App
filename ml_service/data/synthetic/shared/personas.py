"""data.synthetic.shared.personas — User and plan persona definitions.

Extracted from ``generate_users_with_swipes.py``.  Defines global user
personas (demographics, behavior traits) and plan personas (interest-focused
per-trip configurations) as structured dataclasses.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class GlobalPersona:
    """User-level demographics and behavior traits.

    Attributes
    ----------
    age_range : tuple[int, int]
        (min_age, max_age) for users with this persona.
    price_max : int
        Maximum price sensitivity (1=budget, 5=luxury).
    card_swipe_enthusiasm : float
        Probability of swiping cards during onboarding (0-1).
    trip_frequency : float
        How often the user takes trips (0-1).
    interactions_per_trip : tuple[int, int]
        (min, max) interactions per trip.
    booking_rate : float
        Probability of booking after swiping (0-1).
    """
    age_range: tuple[int, int]
    price_max: int
    card_swipe_enthusiasm: float
    trip_frequency: float
    interactions_per_trip: tuple[int, int]
    booking_rate: float


@dataclass(frozen=True)
class PlanPersona:
    """Interest-focused per-trip configuration.

    Attributes
    ----------
    tag_weights : dict[str, float]
        Mapping of tag name → interest weight (0-1).
    explore_radius_km : float
        How far the user is willing to explore from saved places.
    """
    tag_weights: dict[str, float]
    explore_radius_km: float = 5.0


# ---------------------------------------------------------------------------
# Global personas: User-level demographics & behavior traits
# ---------------------------------------------------------------------------
GLOBAL_PERSONAS: dict[str, GlobalPersona] = {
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

# ---------------------------------------------------------------------------
# Plan personas: Interest-focused per-trip configurations
# ---------------------------------------------------------------------------
PLAN_PERSONAS: dict[str, PlanPersona] = {
    "culture_seeker": PlanPersona(
        tag_weights={
            "museum": 0.9, "art": 0.8, "historic": 0.7, "gallery": 0.8,
            "cultural": 0.7, "architecture": 0.6,
        },
        explore_radius_km=5.0,
    ),
    "foodie": PlanPersona(
        tag_weights={
            "restaurant": 0.9, "cafe": 0.8, "bar": 0.7, "pub": 0.6,
            "food": 0.9, "dining": 0.8,
        },
        explore_radius_km=3.0,
    ),
    "nature_lover": PlanPersona(
        tag_weights={
            "park": 0.9, "garden": 0.8, "outdoor": 0.7, "nature": 0.8,
            "scenic": 0.7, "walking": 0.6,
        },
        explore_radius_km=10.0,
    ),
    "nightlife_enthusiast": PlanPersona(
        tag_weights={
            "bar": 0.9, "club": 0.8, "pub": 0.7, "entertainment": 0.7,
            "music": 0.6, "nightlife": 0.8,
        },
        explore_radius_km=4.0,
    ),
    "shopping_fan": PlanPersona(
        tag_weights={
            "shopping": 0.9, "market": 0.7, "boutique": 0.6,
            "retail": 0.7, "fashion": 0.6,
        },
        explore_radius_km=5.0,
    ),
    "relaxed_explorer": PlanPersona(
        tag_weights={
            "cafe": 0.7, "park": 0.6, "scenic": 0.7, "walking": 0.6,
            "museum": 0.5, "gallery": 0.5,
        },
        explore_radius_km=6.0,
    ),
}
