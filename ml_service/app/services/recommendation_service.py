"""app.services.recommendation_service - core recommendation logic.

Extracted from main.py ``get_recommended``.  Contains cold-start detection,
ensemble ranking, event boosting, and Thompson sampling.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from app.taxonomy import (
    SWIPE_CARD_TAGS,
    normalise_category,
    CATEGORY_TO_WANTS,
    VALID_WANTS_FEATURES,
    EVENT_CATEGORY_TO_POI_TAGS,
)
from app.config import (
    DEFAULT_RANDOM_SAMPLE_COUNT,
    THOMPSON_EPSILON,
    BOOST_PER_CATEGORY,
    MAX_EVENT_BOOST,
    EVENT_FETCH_LIMIT,
    THOMPSON_POOL_MULTIPLIER,
    SCORE_RANGE,
    SCORE_MIN,
    NEUTRAL_AFFINITY,
)
from app.feature_aggregator import BETA_PRIOR_ALPHA, BETA_PRIOR_BETA
from database.db_connect import get_mongo_db
from data.data_fetch.runtime.fetch_events import fetch_events_with_fallback


# ---------------------------------------------------------------------------
# Event boost
# ---------------------------------------------------------------------------

def apply_event_boost(
    results: list[dict],
    candidates_df: pd.DataFrame,
    events_df: pd.DataFrame | None,
    boost_per_cat: float = BOOST_PER_CATEGORY,
    max_boost: float = MAX_EVENT_BOOST,
) -> list[dict]:
    """Apply a scaled score boost to POIs whose tags match active events.

    Uses EVENT_CATEGORY_TO_POI_TAGS mapping to match event categories to
    POI attributes, then applies boosted scores up to max_boost. Re-sorts
    results by the updated scores.

    Parameters
    ----------
    results : list[dict]
        Ranked POI results from ensemble ranking.
    candidates_df : pd.DataFrame
        Full candidate places DataFrame with osm_id and poi_tags columns.
    events_df : pd.DataFrame, optional
        DataFrame of active events with 'category' column; if None or empty,
        returns results unchanged.
    boost_per_cat : float
        Base score boost per matched event category.
    max_boost : float
        Maximum total boost per POI across all matched categories.

    Returns
    -------
    list[dict]
        Updated results with 'event_boost' field added and 'slot_score' or
        'prediction' incremented by the event boost, sorted by new scores.
    """
    if events_df is None or events_df.empty or boost_per_cat <= 0:
        return results

    category_counts: dict[str, int] = {}
    if "category" in events_df.columns:
        category_counts = events_df["category"].dropna().value_counts().to_dict()

    print(f"[DEBUG-BOOST] Event counts per category: {category_counts}")

    category_boost: dict[str, float] = {}
    category_to_tags: dict[str, set[str]] = {}
    for event_cat, count in category_counts.items():
        matched = EVENT_CATEGORY_TO_POI_TAGS.get(event_cat, set())
        if not matched:
            print(f"[DEBUG-BOOST]   '{event_cat}' ({count} events) -> NO matching POI tags in taxonomy")
            continue
        event_weight = min(1.0 + (count - 1) / 9, 2.0)
        cat_boost = boost_per_cat * event_weight
        category_boost[event_cat] = cat_boost
        category_to_tags[event_cat] = matched
        print(f"[DEBUG-BOOST]   '{event_cat}' ({count} events) -> weight={event_weight:.2f}x, boost={cat_boost:.4f}, tags={matched}")

    if not category_to_tags:
        return results

    poi_tags_lookup: dict[str, set[str]] = {}
    for _, row in candidates_df.iterrows():
        pid = str(row.get("osm_id", ""))
        tags = set()
        tags_str = str(row.get("poi_tags", ""))
        if tags_str:
            tags.update(t.strip().lower() for t in tags_str.split("|") if t.strip())
        poi_tags_lookup[pid] = tags

    boosted_count = 0
    for item in results:
        pid = str(item["place_id"])
        poi_tags = poi_tags_lookup.get(pid, set())

        total_boost = 0.0
        matched_cats = []
        for event_cat, tags in category_to_tags.items():
            if poi_tags & tags:
                total_boost += category_boost[event_cat]
                matched_cats.append(event_cat)

        if total_boost > 0:
            total_boost = min(total_boost, max_boost)
            item["event_boost"] = total_boost
            score_key = "slot_score" if "slot_score" in item else "prediction"
            old_score = item[score_key]
            item[score_key] = old_score + total_boost
            boosted_count += 1
        else:
            item["event_boost"] = 0.0

    sort_key = "slot_score" if results and "slot_score" in results[0] else "prediction"
    results.sort(key=lambda r: r[sort_key], reverse=True)

    print(f"[EVENT_BOOST] {boosted_count}/{len(results)} POIs boosted "
          f"(categories: {dict(category_boost)})")

    return results


# ---------------------------------------------------------------------------
# Thompson Sampling helpers
# ---------------------------------------------------------------------------

def _resolve_poi_wants_tags(poi_tags_str: str, poi_category: str) -> set:
    """Extract the set of wants-feature tags that a POI matches."""
    tags = set()
    if poi_tags_str:
        for t in poi_tags_str.split("|"):
            t = t.strip()
            if t:
                tags.add(t)
    cat_key = normalise_category(poi_category) if poi_category else None
    if cat_key:
        if cat_key in CATEGORY_TO_WANTS:
            tags.update(CATEGORY_TO_WANTS[cat_key])
        elif cat_key in VALID_WANTS_FEATURES:
            tags.add(cat_key)
    return tags


def thompson_resample(
    results: list[dict],
    candidates_df: pd.DataFrame,
    fs_doc: dict | None,
    epsilon: float = THOMPSON_EPSILON,
    top_k: int = 50,
) -> list[dict]:
    """Re-rank ensemble results using Thompson Sampling on per-tag Beta posteriors.

    For each POI, samples from Beta posteriors of matching tags and combines
    with normalized prediction scores using epsilon (exploration weight).
    Re-sorts and returns top_k results.

    Parameters
    ----------
    results : list[dict]
        Ranked POI results from ensemble ranking with 'prediction' scores.
    candidates_df : pd.DataFrame
        Full candidate places DataFrame with osm_id, poi_tags, and category.
    fs_doc : dict, optional
        Feature store document with 'wants_beta_alpha' and 'wants_beta_beta';
        if None or empty, returns top_k results unchanged.
    epsilon : float
        Exploration weight (0.0 = pure exploitation, 1.0 = pure exploration).
    top_k : int
        Number of results to return after re-ranking.

    Returns
    -------
    list[dict]
        Top-k re-ranked results with 'thompson_affinity' and 'slot_score' added,
        sorted by slot_score descending.
    """
    if not fs_doc or epsilon <= 0:
        return results[:top_k]

    stored_alpha = fs_doc.get("wants_beta_alpha", {})
    stored_beta = fs_doc.get("wants_beta_beta", {})

    if not stored_alpha:
        return results[:top_k]

    wants_posteriors: dict[str, tuple[float, float]] = {}
    for tag, obs_alpha in stored_alpha.items():
        obs_beta = stored_beta.get(tag, 0.0)
        wants_posteriors[tag] = (
            BETA_PRIOR_ALPHA + obs_alpha,
            BETA_PRIOR_BETA + obs_beta,
        )

    poi_tags_lookup: dict[str, set] = {}
    for _, row in candidates_df.iterrows():
        pid = str(row.get("osm_id", ""))
        poi_tags_lookup[pid] = _resolve_poi_wants_tags(
            str(row.get("poi_tags", "")),
            str(row.get("category", "")),
        )

    resampled = []
    for item in results:
        pid = str(item["place_id"])
        poi_tags = poi_tags_lookup.get(pid, set())

        samples = []
        for tag in poi_tags:
            if tag in wants_posteriors:
                a, b = wants_posteriors[tag]
                samples.append(np.random.beta(a, b))

        if samples:
            thompson_affinity = float(np.mean(samples))
        else:
            thompson_affinity = NEUTRAL_AFFINITY

        norm_prediction = (item["prediction"] - SCORE_MIN) / SCORE_RANGE if item["prediction"] > 0 else 0.0
        slot_score = (1.0 - epsilon) * norm_prediction + epsilon * thompson_affinity

        resampled.append({
            **item,
            "thompson_affinity": round(thompson_affinity, 4),
            "slot_score": round(slot_score, 4),
        })

    resampled.sort(key=lambda r: r["slot_score"], reverse=True)
    return resampled[:top_k]


# ---------------------------------------------------------------------------
# Candidate preparation
# ---------------------------------------------------------------------------

REQUIRED_PLACE_COLUMNS = [
    "osm_id", "name", "category", "city",
    "latitude", "longitude",
    "popularity_score", "poi_tags", "poi_cuisines",
]


def prepare_candidates(
    places: pd.DataFrame,
    city: str,
    excluded_ids: set[str],
    client_exclude_ids: list[str] | None = None,
) -> pd.DataFrame:
    """Filter and prepare candidate POIs for ranking.

    Filters by city, removes excluded/saved/scheduled POIs, deduplicates,
    fills missing values, and selects required columns for model input.

    Parameters
    ----------
    places : pd.DataFrame
        Full places DataFrame from database.
    city : str
        Destination city name (case-insensitive match).
    excluded_ids : set[str]
        OSM IDs of POIs to exclude (saved/scheduled places).
    client_exclude_ids : list[str], optional
        Additional OSM IDs to exclude from client request; if None, not applied.

    Returns
    -------
    pd.DataFrame
        Filtered and prepared candidates with REQUIRED_PLACE_COLUMNS,
        with missing values filled and duplicates removed by osm_id.
    """
    candidates = places[places["city"].str.lower() == city.lower()].copy()
    if candidates.empty:
        return candidates

    if excluded_ids:
        before = len(candidates)
        candidates = candidates[~candidates["osm_id"].isin(excluded_ids)]
        print(f"[FILTER] Removed {before - len(candidates)} already-saved/scheduled places. {len(candidates)} candidates remain.")

    if client_exclude_ids:
        before = len(candidates)
        candidates = candidates[~candidates["osm_id"].isin(client_exclude_ids)]
        if len(candidates) < before:
            print(f"[FILTER] Removed {before - len(candidates)} client-excluded places.")

    candidates = candidates[REQUIRED_PLACE_COLUMNS].copy()
    candidates["name"] = candidates["name"].fillna("Unknown Place")
    candidates["category"] = candidates["category"].fillna("unknown")
    candidates["city"] = candidates["city"].fillna("unknown")
    candidates["poi_tags"] = candidates["poi_tags"].fillna("")
    candidates["poi_cuisines"] = candidates["poi_cuisines"].fillna("")

    before_dedupe = len(candidates)
    candidates = candidates.drop_duplicates(subset=["osm_id"], keep="first")
    if len(candidates) < before_dedupe:
        print(f"[DEDUP] Dropped {before_dedupe - len(candidates)} duplicate candidate rows by osm_id")

    return candidates


# ---------------------------------------------------------------------------
# Cold-start ranking
# ---------------------------------------------------------------------------

def rank_cold_start(candidates: pd.DataFrame, limit: int) -> list[dict]:
    """Fallback popularity-based ranking when no learned features exist.

    Sorts candidates by popularity_score descending and returns top N as
    ranked results with additional fields for API response formatting.

    Parameters
    ----------
    candidates : pd.DataFrame
        Prepared candidate POIs with popularity_score column.
    limit : int
        Maximum number of POIs to return.

    Returns
    -------
    list[dict]
        Top-limit POIs as list of dicts with fields: place_id, name, category,
        city, prediction (popularity scaled to 1-5), tag_match_ratio, etc.
    """
    print("\n" + "!" * 80)
    print("[COLD START DETECTED]")
    print("!" * 80)
    print("Falling back to POPULARITY-BASED ranking (no DeepFM).")
    print("!" * 80 + "\n")

    candidates_sorted = candidates.sort_values(
        "popularity_score", ascending=False
    ).head(limit)

    results = []
    for idx, row in candidates_sorted.iterrows():
        results.append({
            "place_id": row["osm_id"],
            "name": row["name"],
            "category": row["category"],
            "city": row["city"],
            "prediction": float(row["popularity_score"]) * 5.0,
            "poi_tags": row.get("poi_tags", ""),
            "poi_cuisines": row.get("poi_cuisines", ""),
            "popularity_score": row["popularity_score"],
            "tag_match_ratio": 0.0,
            "weighted_match_score": 0.0,
        })
    return results


# ---------------------------------------------------------------------------
# Ensemble / DeepFM ranking
# ---------------------------------------------------------------------------

def rank_with_ensemble(
    predictor,
    deepfm_only,
    user_info: dict,
    candidates: pd.DataFrame,
    context: dict,
    behavioral: dict,
    poi_ctr_lookup: dict,
    top_k: int,
) -> list[dict]:
    """Rank candidates using ensemble (DeepFM + XGBoost) or DeepFM-only fallback.

    Routes to ensemble predictor if available, otherwise uses DeepFM-only model.
    Logs preference info and model weights before ranking.

    Parameters
    ----------
    predictor : object or None
        Ensemble predictor with rank_candidates() method (DeepFM + XGBoost).
    deepfm_only : object
        Fallback DeepFM-only predictor with rank_candidates() method.
    user_info : dict
        User features including onboarding_wants, learned_general_wants,
        learned_plan_wants.
    candidates : pd.DataFrame
        Prepared candidate POIs DataFrame.
    context : dict
        Contextual features (season, hour, weather, temperature).
    behavioral : dict
        User behavioral snapshot from feature_store.
    poi_ctr_lookup : dict
        POI click-through rate lookup by place_id.
    top_k : int
        Number of top results to return.

    Returns
    -------
    list[dict]
        Ranked POIs from ensemble or DeepFM model with scores and metadata.
    """
    if predictor is not None:
        print("\n" + "=" * 80)
        print("[ENSEMBLE RANKING] DeepFM + XGBoost")
        print("=" * 80)
        print(f"Alpha = {predictor.alpha:.2f} (DeepFM={predictor.alpha:.0%}, XGBoost={1 - predictor.alpha:.0%})")
        if user_info.get("travel_plan_onboarding_wants", "").strip():
            print(f"  DeepFM: Onboarding preferences: {len(user_info['travel_plan_onboarding_wants'].split('|'))} tags")
        if user_info.get("learned_general_wants", "").strip():
            print(f"  DeepFM: Learned general preferences: {len(user_info['learned_general_wants'].split('|'))} tags")
        if user_info.get("learned_plan_wants", "").strip():
            print(f"  DeepFM: Learned plan preferences: {len(user_info['learned_plan_wants'].split('|'))} tags")
        print("=" * 80 + "\n")

        return predictor.rank_candidates(
            user_info=user_info,
            candidates_df=candidates,
            behavioral=behavioral,
            context=context,
            poi_ctr_lookup=poi_ctr_lookup,
            top_k=top_k,
            compute_tag_matching=True,
        )
    else:
        print("\n" + "=" * 80)
        print("[DEEPFM RANKING] (no XGBoost available)")
        print("=" * 80)
        if user_info.get("travel_plan_onboarding_wants", "").strip():
            print(f"  Onboarding preferences (PostgreSQL): {len(user_info['travel_plan_onboarding_wants'].split('|'))} tags")
        if user_info.get("learned_general_wants", "").strip():
            print(f"  Learned general preferences (MongoDB): {len(user_info['learned_general_wants'].split('|'))} tags")
        if user_info.get("learned_plan_wants", "").strip():
            print(f"  Learned plan preferences (MongoDB): {len(user_info['learned_plan_wants'].split('|'))} tags")
        print("=" * 80 + "\n")

        return deepfm_only.rank_candidates(
            user_info=user_info,
            candidates_df=candidates,
            context=context,
            top_k=top_k,
            compute_tag_matching=True,
        )


# ---------------------------------------------------------------------------
# Behavioral feature loading
# ---------------------------------------------------------------------------

def load_behavioral_features(user_id: str, candidate_ids: list[str]) -> tuple[dict, dict]:
    """Load user behavioral snapshot and POI CTR from MongoDB.

    Fetches user-level feature_store doc (dwell, CTR, engagement metrics)
    and poi_behavioral_stats for candidate places (CTR, interaction counts).

    Parameters
    ----------
    user_id : str
        User ID to look up in feature_store.
    candidate_ids : list[str]
        OSM IDs of candidate POIs to fetch stats for.

    Returns
    -------
    tuple[dict, dict]
        (behavioral_snapshot, poi_ctr_lookup) where behavioral_snapshot is
        the user's feature_store doc (or {} if not found) and poi_ctr_lookup
        is a dict mapping osm_id to global_poi_ctr (or {} if collection missing).
    """
    behavioral = {}
    poi_ctr_lookup = {}
    try:
        db = get_mongo_db()
        fs_doc = db["feature_store"].find_one({
            "type": "user_features",
            "user_id": user_id,
            "plan_id": None,
        })
        if fs_doc:
            behavioral = fs_doc
            print(f"[XGB] Loaded behavioral features for user {user_id}")
        else:
            print(f"[XGB] No behavioral features for user {user_id} - using defaults")

        poi_stats = db["poi_behavioral_stats"].find(
            {"place_id": {"$in": candidate_ids}},
            {"place_id": 1, "global_poi_ctr": 1},
        )
        for stat in poi_stats:
            poi_ctr_lookup[stat["place_id"]] = stat.get("global_poi_ctr", 0.0)
        print(f"[XGB] Loaded POI CTR for {len(poi_ctr_lookup)} places")
    except Exception as e:
        print(f"[WARN] Failed to load behavioral/POI features: {e}")

    return behavioral, poi_ctr_lookup


def load_thompson_doc(user_id: str, plan_id: str | None, behavioral: dict) -> dict | None:
    """Load feature_store document for Thompson Sampling."""
    fs_doc = None
    try:
        db = get_mongo_db()
        if plan_id:
            fs_doc = db["feature_store"].find_one({
                "type": "plan_features",
                "user_id": user_id,
                "plan_id": plan_id,
            })
            if fs_doc:
                print(f"[THOMPSON] Using plan_features for plan {plan_id}")
        if fs_doc is None:
            fs_doc = behavioral if behavioral else db["feature_store"].find_one({
                "type": "user_features",
                "user_id": user_id,
                "plan_id": None,
            })
            if fs_doc:
                print(f"[THOMPSON] Using user_features (general browsing)")
    except Exception:
        fs_doc = None
    return fs_doc
