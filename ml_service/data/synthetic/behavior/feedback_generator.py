"""data.synthetic.behavior.feedback_generator — Generate feedback rows and save CSV.

Extracted from ``generate_realistic_behavior.py``.  Generates user-POI
interaction feedback rows using the exact same algorithms as the working
script: per-plan iteration, vectorized distances, stratified sampling,
survey calibration, and learned preference computation.
"""

from __future__ import annotations

import random
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from app.taxonomy import (
    ALL_WANTS_TAGS,
    UK_CITY_COORDS,
    DEFAULT_CITY,
)
from data.synthetic.shared.config import (
    WANTS_VOCAB,
    USER_TASTE_STD,
    RELEVANT_SAMPLE_RATIO,
    USER_DATASET,
    TRAVEL_PLANS_DATASET,
    OUTPUT_FEEDBACK,
)
from data.synthetic.shared.personas import (
    GLOBAL_PERSONA_LATENT_TASTES,
    BEHAVIOR_PERSONAS,
)
from data.synthetic.behavior.poi_loader import (
    load_poi_dataset,
    get_tag_fields,
    get_cuisine_fields,
    parse_varlen_prefs,
    load_poi_calibration,
    compute_haversine_distances,
)
from data.synthetic.behavior.rating_simulator import (
    get_season,
    generate_context,
    apply_context_noise,
    calculate_realistic_rating,
)
from data.synthetic.calibration import load_survey
from data.synthetic.calibration.load_survey import (
    get_tag_match_weight,
    get_negative_tag_penalty,
    get_weather_sensitivity,
    get_event_boost,
    get_trip_style_weight,
    get_poi_ranking_weight,
    get_popularity_preference,
    get_preferred_time_periods,
)

UK_CITIES = dict(UK_CITY_COORDS)


# =========================================================================
# Fallback user generator
# =========================================================================
def generate_users_with_personas(n: int = 500) -> pd.DataFrame:
    """Fallback user generator (used when generate_users_with_swipes.py
    has not been run first)."""
    users = []
    for i in range(n):
        persona_name = random.choice(list(BEHAVIOR_PERSONAS.keys()))
        persona = BEHAVIOR_PERSONAS[persona_name].copy()
        age = random.randint(*persona["age_range"])
        users.append({
            "user_id": f"u{i:04d}",
            "age": age,
            "persona": persona_name,
            "price_sensitivity": persona["price_max"],
        })
    df = pd.DataFrame(users)
    print(f"[INFO] Generated {len(df)} users across {len(BEHAVIOR_PERSONAS)} personas")
    return df


# =========================================================================
# Stratified POI Sampling
# =========================================================================
def _weighted_sample(df: pd.DataFrame, n: int) -> pd.DataFrame:
    """Weighted sample with probability capping to avoid dominance."""
    if n <= 0:
        return df.iloc[:0]
    if n >= len(df):
        return df

    w = df["weight"].values.astype(np.float64).copy()
    w = np.clip(w, 1e-6, None)
    w /= w.sum()
    max_prob = (1.0 - 1e-6) / n
    for _ in range(20):
        if w.max() <= max_prob:
            break
        w = np.minimum(w, max_prob)
        w /= w.sum()
    df = df.copy()
    df["weight"] = w
    return df.sample(n=n, weights="weight", replace=False)


def stratified_sample_pois(
    nearby_places: pd.DataFrame,
    n_interactions: int,
) -> pd.DataFrame:
    """Sample POIs with stratification to ensure a healthy relevant/random mix.

    Splits nearby POIs into *relevant* (match_ratio > 0) and *non-relevant*
    pools, then draws ~RELEVANT_SAMPLE_RATIO from the relevant pool and the
    remainder from the non-relevant pool.
    """
    if n_interactions >= len(nearby_places):
        return nearby_places

    has_match = "match_ratio" in nearby_places.columns
    if not has_match:
        return _weighted_sample(nearby_places, n_interactions)

    relevant = nearby_places[nearby_places["match_ratio"] > 0]
    non_relevant = nearby_places[nearby_places["match_ratio"] <= 0]

    if len(relevant) == 0 or len(non_relevant) == 0:
        return _weighted_sample(nearby_places, n_interactions)

    n_relevant = max(1, int(round(n_interactions * RELEVANT_SAMPLE_RATIO)))
    n_random = n_interactions - n_relevant

    n_relevant = min(n_relevant, len(relevant))
    n_random = min(n_random, len(non_relevant))

    remaining = n_interactions - (n_relevant + n_random)
    if remaining > 0:
        extra_relevant = min(remaining, len(relevant) - n_relevant)
        n_relevant += extra_relevant
        remaining -= extra_relevant
        if remaining > 0:
            n_random += min(remaining, len(non_relevant) - n_random)

    sampled_relevant = _weighted_sample(relevant, n_relevant)
    sampled_random = _weighted_sample(non_relevant, n_random)

    return pd.concat([sampled_relevant, sampled_random], ignore_index=False)


# =========================================================================
# Main Behavior Generation
# =========================================================================
def generate_realistic_behavior() -> pd.DataFrame:
    """Generate realistic user-POI interactions for DeepFM training.

    Uses the per-plan architecture:
    - Users have global attributes (age, price_sensitivity, etc.)
    - Travel plans have per-trip interests (travel_plan_onboarding_wants)
    - Interactions are generated per travel plan, not per user
    """
    # Load calibration
    SURVEY = load_survey.load_survey_weights()
    SURVEY_CATEGORY_WEIGHTS: Dict[str, float] = {}
    if SURVEY:
        combined_weights: Dict[str, float] = {}
        for key in ("trip_style_weights", "poi_category_rankings"):
            for category, weight in SURVEY.get(key, {}).items():
                combined_weights[category] = max(
                    combined_weights.get(category, 0.0), float(weight)
                )
        SURVEY_CATEGORY_WEIGHTS = combined_weights

    POI_CALIB = load_poi_calibration()

    # Load data
    print("\n" + "=" * 70)
    print("GENERATING DEEPFM TRAINING DATA (per-plan architecture)")
    print("=" * 70)

    users = pd.read_csv(USER_DATASET)
    places = load_poi_dataset()

    # Load travel plans
    if TRAVEL_PLANS_DATASET.exists():
        travel_plans = pd.read_csv(TRAVEL_PLANS_DATASET)
        has_varlen = "travel_plan_onboarding_wants" in travel_plans.columns
        print(f"[SUCCESS] Loaded {len(travel_plans)} travel plans")
    else:
        print("[WARNING] travel_plans.csv not found! Run generate_users_with_swipes.py first.")
        print("          Falling back to legacy user-based generation...")
        has_varlen = "onboarding_wants" in users.columns
        travel_plans = None

    has_legacy = any(col.startswith("wants_") for col in users.columns)
    if travel_plans is None and not has_varlen and not has_legacy:
        print("[WARNING] Users missing preference data! Run generate_users_with_swipes.py first.")
        print("          Generating fallback users without swipes...")
        users = generate_users_with_personas(n=len(users))
        users.to_csv(USER_DATASET, index=False)
        travel_plans = None
        has_varlen = False
        has_legacy = False

    # Clean POI data
    places = places.dropna(subset=["latitude", "longitude"]).reset_index(drop=True)
    print(f"\n[SUCCESS] Loaded {len(users)} users and {len(places)} POIs")

    if POI_CALIB:
        print(f"[SUCCESS] Using POI calibration from {POI_CALIB['total_pois']} real POIs")
    else:
        print("[WARNING] POI calibration not found - using POI features directly")

    TAG_FIELDS = get_tag_fields(places)
    CUISINE_FIELDS = get_cuisine_fields(places)

    print(f"\nFeature Analysis:")
    print(f"  Preference format: {'per-plan VarLen' if (travel_plans is not None and has_varlen) else 'legacy'}")
    print(f"  POI tag_* features: {len(TAG_FIELDS)}")
    print(f"  POI cuisine_* features: {len(CUISINE_FIELDS)}")

    # Pre-compute city coordinates lookup
    city_coords = {city: coords for city, coords in UK_CITIES.items()}

    poi_lat_rad = np.radians(places["latitude"].values)
    poi_lon_rad = np.radians(places["longitude"].values)

    category_series = places["category"].fillna("").str.lower()
    category_mask_cache: Dict[str, pd.Series] = {}

    def get_category_mask(keyword: str) -> pd.Series:
        key = keyword.lower()
        if key not in category_mask_cache:
            category_mask_cache[key] = category_series.str.contains(key, regex=False)
        return category_mask_cache[key]

    print("\n[PROGRESS] Generating interactions...")

    feedback_rows: List[Dict[str, Any]] = []
    start_date = datetime(2024, 1, 1)

    # Hidden per-user taste bias
    user_taste_bias_map = {
        uid: float(np.random.normal(0, USER_TASTE_STD))
        for uid in users["user_id"].tolist()
    }

    # Accumulators for learned preferences
    user_null_plan_rows: Dict[str, List[int]] = {}
    user_active_plan_rows: Dict[str, Dict[str, List[int]]] = {}

    # ==================================================================
    # Per-plan iteration
    # ==================================================================
    if travel_plans is not None:
        plans_with_users = travel_plans.merge(users, on="user_id", how="left")
        print(f"  Processing {len(plans_with_users)} travel plans...")

        for idx, plan in plans_with_users.iterrows():
            uid = plan["user_id"]
            plan_id = plan["plan_id"]

            destination_city = plan.get("destination_city", DEFAULT_CITY)
            if destination_city not in city_coords:
                destination_city = DEFAULT_CITY

            user_lat, user_lon = city_coords[destination_city]

            plan_prefs = parse_varlen_prefs(
                plan, wants_col="travel_plan_onboarding_wants"
            )

            is_null_plan = plan.get("is_null_plan", False) or not plan_prefs

            if is_null_plan:
                plan_prefs = {}
                global_persona = plan.get("global_persona", "local_regular")
                latent_tastes = GLOBAL_PERSONA_LATENT_TASTES.get(
                    global_persona, {"restaurant": 0.5, "park": 0.5}
                ).copy()
                for tag in latent_tastes:
                    latent_tastes[tag] = float(np.clip(
                        latent_tastes[tag] + random.uniform(-0.2, 0.2), 0.1, 1.0
                    ))
                rating_prefs = latent_tastes
            else:
                rating_prefs = plan_prefs

            negative_tags = [
                tag.strip()
                for tag in str(plan.get("negative_wants", "")).split("|")
                if tag.strip()
            ]

            trip_date = start_date + timedelta(days=random.randint(0, 364))
            season = get_season(trip_date)
            is_weekend = trip_date.weekday() >= 5
            context = generate_context(trip_date, season, destination_city, survey=SURVEY)
            context = apply_context_noise(context)

            # Vectorized distance calculation
            distances = compute_haversine_distances(
                user_lat, user_lon, poi_lat_rad, poi_lon_rad
            )

            nearby_places = places.copy()
            nearby_places["distance_km"] = distances
            nearby_places["weight"] = np.exp(-nearby_places["distance_km"] / 100.0)

            # Apply plan preferences boost
            if plan_prefs:
                wanted_tags = [t for t, s in plan_prefs.items() if s >= 0.05]
                wanted_tag_cols = [f"tag_{t}" for t in wanted_tags if f"tag_{t}" in TAG_FIELDS]
                wanted_cuisine_cols = [f"cuisine_{t}" for t in wanted_tags if f"cuisine_{t}" in CUISINE_FIELDS]

                if wanted_tag_cols or wanted_cuisine_cols:
                    all_wanted_cols = wanted_tag_cols + wanted_cuisine_cols
                    col_weights = []
                    for col in all_wanted_cols:
                        tag = col.replace("tag_", "").replace("cuisine_", "")
                        col_weights.append(plan_prefs.get(tag, 0.5))
                    col_weights_arr = np.array(col_weights)

                    match_vals = nearby_places[all_wanted_cols].values
                    weighted_match = (match_vals * col_weights_arr).sum(axis=1)
                    total_weight = col_weights_arr.sum()
                    match_ratio = weighted_match / max(total_weight, 0.01)
                    nearby_places["match_ratio"] = match_ratio

                    boost_multiplier = np.where(
                        match_ratio >= 0.7, 3.0,
                        np.where(match_ratio >= 0.3, 1.5 + match_ratio * 1.5,
                                 np.where(match_ratio > 0, 1.0 + match_ratio * 0.5, 1.0))
                    )
                    nearby_places["weight"] *= boost_multiplier

            # Sample interactions for this plan
            interactions_min = int(plan.get("interactions_per_trip_min", 8))
            interactions_max = int(plan.get("interactions_per_trip_max", 20))
            n_interactions = random.randint(interactions_min, interactions_max)
            n_interactions = min(n_interactions, len(nearby_places))

            sampled_places = stratified_sample_pois(nearby_places, n_interactions)

            # Generate ratings
            for _, place in sampled_places.iterrows():
                rating = calculate_realistic_rating(
                    user=plan,
                    place=place,
                    season=season,
                    is_weekend=is_weekend,
                    tag_fields=TAG_FIELDS,
                    cuisine_fields=CUISINE_FIELDS,
                    trip_prefs=rating_prefs,
                    context=context,
                    negative_tags=negative_tags,
                    user_taste_bias=user_taste_bias_map.get(uid, 0.0),
                    survey=SURVEY,
                    survey_category_weights=SURVEY_CATEGORY_WEIGHTS,
                )

                row: Dict[str, Any] = {
                    "user_id": uid,
                    "plan_id": plan_id,
                    "poi_id": place["osm_id"],
                    "poi_category": place.get("category", ""),
                    "feedback_rating": rating,
                    "timestamp": trip_date.isoformat(),
                    "season": season,
                    "time_of_day": context["time_of_day"],
                    "hour": context["hour"],
                    "temperature": context["temperature"],
                    "weather_condition": context["weather_condition"],
                    # Per-plan swipe card results (empty for null plans)
                    "travel_plan_onboarding_wants": plan.get("travel_plan_onboarding_wants", ""),
                    "is_null_plan": is_null_plan,
                    # Learned preferences — populated in post-processing
                    "learned_general_wants": "",
                    "learned_general_weights": "",
                    "learned_plan_wants": "",
                    "learned_plan_weights": "",
                    # POI VarLen tags
                    "poi_tags": "|".join([c.replace("tag_", "") for c in TAG_FIELDS if place.get(c, 0) == 1]),
                    "poi_tag_weights": "|".join(["1.0" for c in TAG_FIELDS if place.get(c, 0) == 1]),
                    "poi_cuisines": "|".join([c.replace("cuisine_", "") for c in CUISINE_FIELDS if place.get(c, 0) == 1]),
                    "poi_cuisine_weights": "|".join(["1.0" for c in CUISINE_FIELDS if place.get(c, 0) == 1]),
                }

                feedback_rows.append(row)
                row_idx = len(feedback_rows) - 1
                if is_null_plan:
                    user_null_plan_rows.setdefault(uid, []).append(row_idx)
                else:
                    user_active_plan_rows.setdefault(uid, {}).setdefault(plan_id, []).append(row_idx)

            if (idx + 1) % 200 == 0:
                print(f"  Processed {idx + 1}/{len(plans_with_users)} plans... ({len(feedback_rows)} interactions)")

    # ==========================================================
    # Compute learned preferences from interactions
    # ==========================================================
    def _accumulate_evidence(row_indices: List[int]) -> Tuple[str, str]:
        """Accumulate tag evidence from interaction rows.

        Uses rating-based signal weighting: only interactions with rating >= 2.5
        contribute, and higher ratings produce stronger signals.
        """
        tag_evidence: Dict[str, float] = {}
        tag_counts: Dict[str, int] = {}

        for ri in row_indices:
            r = feedback_rows[ri]
            rating = r["feedback_rating"]
            if rating < 2.5:
                continue

            signal = (rating - 2.5) / 2.5

            poi_tags_str = r.get("poi_tags", "")
            if poi_tags_str:
                for tag in poi_tags_str.split("|"):
                    tag = tag.strip()
                    if not tag:
                        continue
                    tag_evidence[tag] = tag_evidence.get(tag, 0.0) + signal
                    tag_counts[tag] = tag_counts.get(tag, 0) + 1

            poi_cuisines_str = r.get("poi_cuisines", "")
            if poi_cuisines_str:
                for cuisine in poi_cuisines_str.split("|"):
                    cuisine = cuisine.strip()
                    if not cuisine:
                        continue
                    tag_evidence[cuisine] = tag_evidence.get(cuisine, 0.0) + signal
                    tag_counts[cuisine] = tag_counts.get(cuisine, 0) + 1

        if not tag_evidence:
            return "", ""

        learned = {}
        for tag, total_signal in tag_evidence.items():
            count = tag_counts[tag]
            avg_signal = total_signal / count
            freq_bonus = min(count / 5.0, 1.0) * 0.2
            learned[tag] = float(np.clip(avg_signal + freq_bonus, 0.05, 1.0))

        learned = {t: w for t, w in learned.items() if t in WANTS_VOCAB}

        for tag in learned:
            learned[tag] = float(np.clip(
                learned[tag] + np.random.normal(0, 0.08), 0.05, 1.0
            ))

        sorted_learned = sorted(learned.items(), key=lambda x: -x[1])
        sorted_learned = sorted_learned[:25]

        tags_str = "|".join(t for t, _ in sorted_learned)
        weights_str = "|".join(f"{w:.4f}" for _, w in sorted_learned)
        return tags_str, weights_str

    # --- Pass 1: learned_general_wants per user ---
    print("\n[PROGRESS] Computing learned_general_wants from null-plan interactions...")

    all_user_rows: Dict[str, List[int]] = {}
    for uid, indices in user_null_plan_rows.items():
        all_user_rows.setdefault(uid, []).extend(indices)
    for uid, plan_dict in user_active_plan_rows.items():
        for plan_id, indices in plan_dict.items():
            all_user_rows.setdefault(uid, []).extend(indices)

    users_without_null = 0
    for uid, all_indices in all_user_rows.items():
        null_indices = user_null_plan_rows.get(uid, [])
        if null_indices:
            general_tags, general_weights = _accumulate_evidence(null_indices)
        else:
            general_tags, general_weights = "", ""
            users_without_null += 1

        for ri in all_indices:
            feedback_rows[ri]["learned_general_wants"] = general_tags
            feedback_rows[ri]["learned_general_weights"] = general_weights

    if users_without_null > 0:
        print(f"[WARNING] {users_without_null} users have no null-plan interactions (empty learned_general_wants)")

    # --- Pass 2: learned_plan_wants per (user, plan) ---
    print("[PROGRESS] Computing learned_plan_wants from active-plan interactions...")

    for uid, plan_dict in user_active_plan_rows.items():
        for plan_id, plan_indices in plan_dict.items():
            plan_tags, plan_weights = _accumulate_evidence(plan_indices)
            for ri in plan_indices:
                feedback_rows[ri]["learned_plan_wants"] = plan_tags
                feedback_rows[ri]["learned_plan_weights"] = plan_weights

    # Save feedback
    feedback_df = pd.DataFrame(feedback_rows)
    feedback_df.to_csv(OUTPUT_FEEDBACK, index=False)

    print(f"\n" + "=" * 70)
    print("TRAINING DATA GENERATION COMPLETE")
    print("=" * 70)
    print(f"\nDataset Statistics:")
    print(f"  Total interactions: {len(feedback_df):,}")
    print(f"  Unique users: {feedback_df['user_id'].nunique()}")
    print(f"  Unique POIs: {feedback_df['poi_id'].nunique()}")
    print(f"  Avg interactions per user: {len(feedback_df) / feedback_df['user_id'].nunique():.1f}")

    print(f"\nRating Metrics:")
    print(f"  Avg rating: {feedback_df['feedback_rating'].mean():.2f}")
    print(f"  Rating std: {feedback_df['feedback_rating'].std():.2f}")

    print(f"\nContext Features:")
    print(f"  Seasons: {feedback_df['season'].value_counts().to_dict()}")
    print(f"  Avg temperature: {feedback_df['temperature'].mean():.1f}")

    print(f"\nOutput File: {OUTPUT_FEEDBACK}")
    print(f"  Total columns: {len(feedback_df.columns)}")
    print(f"  VarLen preference columns: travel_plan_onboarding_wants, learned_general_wants, learned_plan_wants, poi_tags, poi_cuisines")

    n_with_general = (feedback_df["learned_general_wants"].str.len() > 0).sum()
    n_with_plan = (feedback_df["learned_plan_wants"].str.len() > 0).sum()
    print(f"  Rows with learned_general_wants: {n_with_general:,} ({n_with_general / len(feedback_df):.1%})")
    print(f"  Rows with learned_plan_wants: {n_with_plan:,} ({n_with_plan / len(feedback_df):.1%})")

    if "is_null_plan" in feedback_df.columns:
        n_null = feedback_df["is_null_plan"].sum()
        n_active = len(feedback_df) - n_null
        print(f"\nPlan Type Statistics:")
        print(f"  Null plan interactions (planless browsing): {n_null:,} ({n_null / len(feedback_df):.1%})")
        print(f"  Active plan interactions: {n_active:,} ({n_active / len(feedback_df):.1%})")

    print("\n" + "=" * 70)

    return feedback_df


def generate_feedback(
    users_df: pd.DataFrame,
    plans_df: pd.DataFrame,
    poi_features: Dict[str, Dict],
    n_interactions_per_plan: Tuple[int, int] = (3, 10),
    seed: int | None = None,
) -> pd.DataFrame:
    """Generate synthetic user-POI feedback rows.

    For each plan, selects POIs from ``poi_features``, derives user wants
    (from travel plan tags for active plans, from latent tastes for null
    plans), simulates a rating, and returns a feedback DataFrame.

    Parameters
    ----------
    users_df : pd.DataFrame
        Users DataFrame (from :func:`generate_users`).
    plans_df : pd.DataFrame
        Travel plans DataFrame (from :func:`generate_travel_plans`).
    poi_features : dict
        POI feature lookup (from :func:`extract_poi_features` or manually
        constructed).
    n_interactions_per_plan : tuple
        (min, max) number of POI interactions per plan.
    seed : int, optional
        Random seed for reproducibility.

    Returns
    -------
    pd.DataFrame
        Feedback rows with columns: user_id, plan_id, poi_id, rating,
        user_wants, season, time_of_day, weather, distance_km.
    """
    from data.synthetic.behavior.poi_loader import compute_tag_match_score
    from data.synthetic.behavior.rating_simulator import compute_context_score, simulate_rating, get_season

    if seed is not None:
        random.seed(seed)
        np.random.seed(seed)

    user_map = users_df.set_index("user_id").to_dict("index")
    poi_ids = list(poi_features.keys())
    if not poi_ids:
        return pd.DataFrame()

    seasons = ["winter", "spring", "summer", "autumn"]
    times_of_day = ["morning", "afternoon", "evening"]
    weather_options = ["Clear", "Clouds", "Rain"]

    rows: List[Dict] = []

    for _, plan in plans_df.iterrows():
        user_id = plan["user_id"]
        plan_id = plan["plan_id"]
        user = user_map.get(user_id, {})
        global_persona = user.get("global_persona", "young_budget")

        is_null = bool(plan.get("is_null_plan", False))

        # Resolve user wants for this plan
        if is_null:
            latent = GLOBAL_PERSONA_LATENT_TASTES.get(global_persona, {})
            user_wants = set(latent.keys())
        else:
            wants_str = str(plan.get("travel_plan_onboarding_wants", ""))
            user_wants = {t.strip() for t in wants_str.split("|") if t.strip()} if wants_str else set()

        negative_str = str(plan.get("negative_wants", ""))
        negative_tags = {t.strip() for t in negative_str.split("|") if t.strip()} if negative_str else set()

        n_interactions = random.randint(*n_interactions_per_plan)
        selected_pois = random.choices(poi_ids, k=n_interactions)

        season = random.choice(seasons)
        time_of_day = random.choice(times_of_day)
        weather = random.choice(weather_options)

        for poi_id in selected_pois:
            poi = poi_features[poi_id]
            poi_tags = poi.get("poi_tags", set())
            poi_cuisines = poi.get("poi_cuisines", set())
            distance_km = random.uniform(0.5, 20.0)

            rating = simulate_rating(
                user_wants=user_wants,
                negative_tags=negative_tags,
                poi_tags=poi_tags,
                poi_cuisines=poi_cuisines,
                poi_quality=poi,
                season=season,
                time_of_day=time_of_day,
                weather=weather,
                distance_km=distance_km,
            )

            rows.append({
                "user_id": user_id,
                "plan_id": plan_id,
                "poi_id": poi_id,
                "rating": rating,
                "user_wants": "|".join(sorted(user_wants)),
                "season": season,
                "time_of_day": time_of_day,
                "weather": weather,
                "distance_km": round(distance_km, 2),
            })

    return pd.DataFrame(rows)


def save_feedback(df: pd.DataFrame, path: str | None = None) -> str:
    """Save feedback DataFrame to CSV.

    Parameters
    ----------
    df : pd.DataFrame
        Feedback DataFrame from ``generate_realistic_behavior()``.
    path : str, optional
        Output path.  Defaults to ``OUTPUT_FEEDBACK``.

    Returns
    -------
    str
        Path where the CSV was saved.
    """
    from data.synthetic.shared.config import PROCESSED_DIR
    path = path or str(OUTPUT_FEEDBACK)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
    return path
