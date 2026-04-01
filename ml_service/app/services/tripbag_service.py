"""app.services.tripbag_service - tripbag recommendation logic.

Extracted from main.py ``smart_recommend`` and ``also_added`` endpoints.
"""

import numpy as np
import pandas as pd
from sklearn.neighbors import BallTree

from app.config import (
    DEFAULT_MAX_RADIUS_KM,
    EARTH_RADIUS_KM,
    TRIPBAG_CONTENT_TOP_K,
    TRIPBAG_FINAL_TOP_K,
    TRIPBAG_TAG_WEIGHT,
    TRIPBAG_PROXIMITY_WEIGHT,
    PROXIMITY_SCALE_FACTOR,
    PROXIMITY_SCALE_MIN,
)


def smart_recommend(
    predictor,
    deepfm_only,
    user_info: dict,
    places: pd.DataFrame,
    saved_place_ids: list[str],
    context: dict,
    max_radius_km: float = DEFAULT_MAX_RADIUS_KM,
) -> dict:
    """Two-stage hybrid recommendation based on tripbag items.

    1. Content-based filtering (tag similarity + proximity)
    2. DeepFM collaborative filtering with real-time context
    """
    saved_places = places[places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids])]
    if saved_places.empty:
        return None

    user_city = saved_places.iloc[0]["city"]

    saved_coords = np.array(
        [(float(p["latitude"]), float(p["longitude"])) for _, p in saved_places.iterrows()],
        dtype=np.float64,
    )
    saved_coords_rad = np.radians(saved_coords)

    candidates = places[
        (places["city"] == user_city)
        & (~places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids]))
    ].copy()

    if candidates.empty:
        return None

    tree = BallTree(saved_coords_rad, metric="haversine")
    radius_radians = max_radius_km / EARTH_RADIUS_KM

    candidate_coords_rad = np.radians(candidates[["latitude", "longitude"]].values.astype(np.float64))
    distances, indices = tree.query(candidate_coords_rad, k=1)
    distances_km = distances.flatten() * EARTH_RADIUS_KM

    candidates = candidates[distances_km <= max_radius_km].copy()
    if candidates.empty:
        return None

    # Recompute after radius filter so shape matches candidates
    candidate_coords_rad = np.radians(candidates[["latitude", "longitude"]].values.astype(np.float64))

    # Adaptive proximity scale
    if len(saved_coords) > 1:
        tree_saved = BallTree(saved_coords_rad, metric="haversine")
        distances_rad, _ = tree_saved.query(saved_coords_rad, k=len(saved_coords))
        distances_km_all = distances_rad[:, -1] * EARTH_RADIUS_KM
        typical_range = np.max(distances_km_all)
        proximity_scale = max(typical_range * PROXIMITY_SCALE_FACTOR, PROXIMITY_SCALE_MIN)
    else:
        proximity_scale = PROXIMITY_SCALE_MIN

    # Tag similarity
    saved_tags_set = set()
    for _, place in saved_places.iterrows():
        tags_str = str(place.get("poi_tags", ""))
        cuisines_str = str(place.get("poi_cuisines", ""))
        if tags_str:
            saved_tags_set.update(tags_str.split("|"))
        if cuisines_str:
            saved_tags_set.update(cuisines_str.split("|"))
    saved_tags_set = {t.strip() for t in saved_tags_set if t.strip()}

    # Vectorized distance calculation
    tree_saved = BallTree(saved_coords_rad, metric="haversine")
    distances_rad, _ = tree_saved.query(candidate_coords_rad, k=len(saved_coords))
    distances_km = distances_rad * EARTH_RADIUS_KM
    candidates["avg_distance_km"] = np.mean(distances_km, axis=1)

    # Compute similarity for each candidate
    similarities = []
    for idx, cand in candidates.iterrows():
        cand_tags_str = str(cand.get("poi_tags", ""))
        cand_cuisines_str = str(cand.get("poi_cuisines", ""))
        cand_tags_set = set()
        if cand_tags_str:
            cand_tags_set.update(cand_tags_str.split("|"))
        if cand_cuisines_str:
            cand_tags_set.update(cand_cuisines_str.split("|"))
        cand_tags_set = {t.strip() for t in cand_tags_set if t.strip()}

        if saved_tags_set and cand_tags_set:
            intersection = len(saved_tags_set & cand_tags_set)
            union = len(saved_tags_set | cand_tags_set)
            tag_similarity = intersection / union if union > 0 else 0
        else:
            tag_similarity = 0

        proximity = max(0, 1 - cand["avg_distance_km"] / proximity_scale)
        similarity = tag_similarity * TRIPBAG_TAG_WEIGHT + proximity * TRIPBAG_PROXIMITY_WEIGHT
        similarities.append(similarity)

    candidates["similarity_score"] = similarities

    top_candidates = candidates.nlargest(TRIPBAG_CONTENT_TOP_K, "similarity_score")
    if top_candidates.empty:
        return None

    deepfm = predictor.deepfm if predictor is not None else deepfm_only
    ranked = deepfm.rank_candidates(
        user_info=user_info,
        candidates_df=top_candidates,
        context=context,
        top_k=TRIPBAG_FINAL_TOP_K,
        compute_tag_matching=True,
    )

    return {
        "tripbag": saved_place_ids,
        "context_used": context,
        "algorithm_params": {
            "max_radius_km": max_radius_km,
            "proximity_scale_km": round(proximity_scale, 2),
            "candidates_considered": len(candidates),
            "saved_tags_count": len(saved_tags_set),
            "similarity_method": "jaccard",
        },
        "recommendations": ranked,
    }


def also_added(
    predictor,
    deepfm_only,
    user_info: dict,
    places: pd.DataFrame,
    saved_place_ids: list[str],
    context: dict,
    cooccurrence: dict,
) -> dict:
    """Recommend places that frequently co-occur in other users' tripbags."""
    if not cooccurrence:
        return {"recommendations": [], "message": "No co-occurrence data available yet"}

    saved_places = places[
        places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids])
    ]
    if saved_places.empty:
        return None

    user_city = saved_places.iloc[0]["city"]

    city_candidates = places[
        (places["city"] == user_city)
        & (~places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids]))
    ].copy()

    cooc_scores = []
    for _, cand in city_candidates.iterrows():
        cand_id = str(cand.get("osm_id", ""))
        score = sum(
            cooccurrence.get(str(sid), {}).get(cand_id, 0)
            for sid in saved_place_ids
        )
        cooc_scores.append(score)

    city_candidates["cooc_score"] = cooc_scores
    cooc_hits = city_candidates[city_candidates["cooc_score"] > 0]

    if cooc_hits.empty:
        return {"recommendations": [], "message": "No co-occurring places found for these saved places"}

    deepfm = predictor.deepfm if predictor is not None else deepfm_only
    top_cooc = cooc_hits.nlargest(TRIPBAG_CONTENT_TOP_K, "cooc_score")
    ranked = deepfm.rank_candidates(
        user_info=user_info,
        candidates_df=top_cooc,
        context=context,
        top_k=TRIPBAG_FINAL_TOP_K,
        compute_tag_matching=True,
    )

    return {
        "tripbag": saved_place_ids,
        "context_used": context,
        "cooccurrence_places_tracked": len(cooccurrence),
        "recommendations": ranked,
    }
