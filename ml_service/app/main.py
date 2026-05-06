"""
SmartTravel ML API Service
--------------------------
Provides AI-driven recommendations and place info to the main backend.

[SUCCESS] Currently uses CSVs (no DB required)
[SUCCESS] Compatible with planned API endpoints
[SUCCESS] Integrates with trained DeepFM model

Architecture: Thin routing layer.  Business logic lives in app.services/*.

Endpoints
---------
- POST /api/feed/recommended  - Fully context-aware DeepFM recommendations
- GET  /api/feed/recommended  - Same as POST but via query params
- GET  /api/feed/nearby       - Random POIs in a city
- GET  /api/destination/details - Single POI details by osm_id
- GET  /api/destination/related - Related POIs by category & city
- GET  /api/destination/search  - Keyword search for POIs
- POST /api/tripbag/smart_recommend - Two-stage hybrid (content + DeepFM)
- POST /api/tripbag/also_added      - Co-occurrence-based recommendations
- POST /api/feed/weather_alerts     - Weather-aware recommendations
- POST /api/user/onboarding         - Save user preferences (mocked)
- POST /api/features/aggregate      - Trigger feature aggregation
- POST /api/ml/aggregation/trigger  - Background aggregation job
- POST /api/ml/training/trigger     - Background training job
"""

import os
import re
import random
import sys
from pathlib import Path
from datetime import datetime, timedelta
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query, Body, Request
from fastapi.responses import JSONResponse
from apscheduler.schedulers.background import BackgroundScheduler
from runner.pipeline_runner import AggregationRunner, TrainingRunner
from pydantic import BaseModel
import pandas as pd
import numpy as np
from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

# --- Ensure import paths ---
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.deepfm_predict import DeepFMPredictor
from model.ensemble_predict import EnsemblePredictor
from data.data_fetch.runtime.fetch_weather_forecast import get_weather_for_date
from data.data_fetch.runtime.fetch_events import fetch_events_with_fallback
from app.feature_aggregator import (
    aggregate_single_user, aggregate_all_users,
    BETA_PRIOR_ALPHA, BETA_PRIOR_BETA,
)
from app.taxonomy import (
    SWIPE_CARD_TAGS, normalise_category, CATEGORY_TO_WANTS,
    VALID_WANTS_FEATURES, EVENT_CATEGORY_TO_POI_TAGS, DEFAULT_CITY,
)
from database.db_connect import get_mongo_db, get_postgres_conn

# Service layer
from app.config import (
    DEFAULT_RANDOM_SAMPLE_COUNT,
    THOMPSON_EPSILON,
    BOOST_PER_CATEGORY,
    MAX_EVENT_BOOST,
    EVENT_FETCH_LIMIT,
    THOMPSON_POOL_MULTIPLIER,
    DEFAULT_LIMIT,
    DEFAULT_NEARBY_COUNT,
    DEFAULT_RELATED_COUNT,
    DEFAULT_SEARCH_COUNT,
    RATE_LIMIT_RETRY_SECONDS,
    DEFAULT_AGGREGATION_INTERVAL_MINUTES,
    DEFAULT_TRAINING_INTERVAL_MINUTES,
    DEFAULT_ALPHA,
    MAX_ALPHA,
    FALLBACK_WEATHER,
    FALLBACK_TEMP_SINGLE,
    FALLBACK_TEMP_MULTI,
    SIGNIFICANT_WEATHER,
    EXTREME_HEAT_THRESHOLD,
    WEATHER_LABELS,
    WEATHER_ALERT_LOOKAHEAD_DAYS,
    WEATHER_ALERT_TOP_K,
    DEFAULT_MAX_RADIUS_KM,
    EARTH_RADIUS_KM,
    TRIPBAG_CONTENT_TOP_K,
    TRIPBAG_FINAL_TOP_K,
    TRIPBAG_TAG_WEIGHT,
    TRIPBAG_PROXIMITY_WEIGHT,
    PROXIMITY_SCALE_FACTOR,
    PROXIMITY_SCALE_MIN,
    SCORE_MIN,
    SCORE_MAX,
    SCORE_RANGE,
    NEUTRAL_AFFINITY,
)
from app.services.recommendation_service import (
    apply_event_boost,
    thompson_resample,
    prepare_candidates,
    rank_cold_start,
    rank_with_ensemble,
    load_behavioral_features,
    load_thompson_doc,
)
from app.services.user_service import (
    load_user_from_postgres,
    load_plan_preferences_from_postgres,
    load_user_for_recommendation,
    load_excluded_place_ids,
    expand_swipe_preferences,
    build_travel_plan_onboarding_wants_varlen,
    apply_learned_features,
)
from app.services.tripbag_service import smart_recommend as do_smart_recommend, also_added as do_also_added
from app.services.weather_alert_service import get_weather_alerts, get_weather_alert_label
from app.services.place_service import (
    get_nearby as get_nearby_places,
    get_destination_details as get_place_details,
    get_related_destinations as get_related_places,
    search_destination as search_places,
)
from app.utils.context_builder import determine_season, determine_time_of_day, build_context, build_context_for_tripbag
from app.utils.response_formatter import sanitize_df, dedupe_ranked_results

# ==========================================================
#  Paths & Globals
# ==========================================================
DATA_DIR = PROJECT_ROOT / "data" / "processed"

# [OPTIMIZATION] Global singleton predictor (loaded once at startup)
# This avoids reloading the heavy DeepFM/XGBoost models on every request.
predictor = None      # EnsemblePredictor (DeepFM + XGBoost)
deepfm_only = None    # Standalone DeepFM fallback (used when XGBoost unavailable)

# [BACKGROUND] ML pipeline runners
# These manage the scheduled feature aggregation and model retraining jobs.
_aggregation_runner = AggregationRunner()
_training_runner = TrainingRunner()
_scheduler: BackgroundScheduler | None = None

# [BACKGROUND] In-memory places cache
# Loaded once from PostgreSQL at startup to avoid repeated DB queries.
_cached_places: pd.DataFrame | None = None


def _get_optimal_alpha() -> float:
    """Load optimal alpha from tuning results CSV.

    Alpha controls the DeepFM/XGBoost ensemble weighting:
      prediction = alpha * deepfm_score + (1 - alpha) * xgboost_score

    The optimal value is determined offline via NDCG-based tuning.
    Falls back to DEFAULT_ALPHA if the tuning CSV is unavailable.
    """
    try:
        results_path = DATA_DIR / "alpha_tuning_results.csv"
        if results_path.exists():
            results_df = pd.read_csv(results_path)
            if not results_df.empty:
                best_row = results_df.loc[results_df["mean_ndcg"].idxmax()]
                raw_alpha = float(best_row["alpha"])
                alpha = min(raw_alpha, MAX_ALPHA)
                if alpha != raw_alpha:
                    print(
                        f"[ALPHA] Capped alpha from {raw_alpha:.4f} to {alpha:.4f}"
                    )
                else:
                    print(f"[ALPHA] Using optimal alpha={alpha:.4f} from tuning")
                return alpha
    except Exception as e:
        print(f"[ALPHA] Could not load alpha tuning results: {e}")
    return min(DEFAULT_ALPHA, MAX_ALPHA)


def _reload_predictor() -> None:
    """Reinitialise the in-memory predictor after a retraining run.

    Called by the TrainingRunner when a new model checkpoint is saved.
    Swaps the old predictor for the new one without restarting the server.
    Falls back to DeepFM-only if the XGBoost model is unavailable.
    """
    global predictor, deepfm_only

    alpha = _get_optimal_alpha()

    try:
        predictor = EnsemblePredictor(alpha=alpha)
        deepfm_only = None
        print(f"[PIPELINE] Predictor reloaded with alpha={alpha:.4f}")
    except FileNotFoundError as e:
        deepfm_only = DeepFMPredictor()
        predictor = None
        print(f"[PIPELINE] Fallback to DeepFM after reload ({e}).")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """FastAPI lifespan handler - loads models and starts background scheduler.

    On startup:
    1. Load the DeepFM + XGBoost ensemble (or DeepFM-only fallback).
    2. Cache the POI dataset from PostgreSQL into memory.
    3. Start the background scheduler for periodic aggregation/training.

    On shutdown:
    1. Stop the background scheduler.
    """
    global predictor, deepfm_only, _scheduler

    alpha = _get_optimal_alpha()

    try:
        predictor = EnsemblePredictor(alpha=alpha)
        print(f"[SUCCESS] SmartTravel Ensemble (DeepFM + XGBoost) loaded with alpha={alpha:.4f}")
    except FileNotFoundError as e:
        print(f"[WARN] XGBoost model not available ({e}). Falling back to DeepFM only.")
        deepfm_only = DeepFMPredictor()
        predictor = None
        print("[SUCCESS] SmartTravel DeepFM model loaded (no ensemble).")
    _load_places()

    _training_runner.set_reload_callback(_reload_predictor)
    agg_mins = int(os.getenv("AGGREGATION_INTERVAL_MINUTES", str(DEFAULT_AGGREGATION_INTERVAL_MINUTES)))
    train_mins = int(os.getenv("TRAINING_INTERVAL_MINUTES", str(DEFAULT_TRAINING_INTERVAL_MINUTES)))
    _scheduler = BackgroundScheduler()
    _scheduler.add_job(_aggregation_runner.trigger, "interval", minutes=agg_mins,
                       id="feature_aggregation", replace_existing=True)
    _scheduler.add_job(_training_runner.trigger, "interval", minutes=train_mins,
                       id="model_training", replace_existing=True)
    _scheduler.start()
    print(f"[PIPELINE] Scheduler started - aggregation every {agg_mins}min | training every {train_mins}min")

    yield

    _scheduler.shutdown(wait=False)
    print("[INFO] Shutting down ML service...")


app = FastAPI(title="SmartTravel ML Service", version="3.0", lifespan=lifespan)

# ========================================================
# RATE LIMITING
# ========================================================
# Protects endpoints from abuse.  Currently applied to the
# /api/tripbag/smart_recommend endpoint (10 requests/minute).
limiter = Limiter(key_func=get_remote_address)
app.state.limiter = limiter

@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={
            "error": "Too many requests",
            "details": "Rate limit exceeded. Please wait before trying again.",
            "code": "RATE_LIMIT_EXCEEDED",
            "retry_after_seconds": RATE_LIMIT_RETRY_SECONDS,
        }
    )


# ==========================================================
#  PLACE LOADING (cached)
# ==========================================================

def _load_places() -> pd.DataFrame:
    """Load POI dataset from PostgreSQL with in-memory caching.

    The first call fetches all places with their tags and cuisines
    via a single query (with LATERAL joins for array aggregation).
    Subsequent calls return the cached DataFrame.

    Returns
    -------
    pd.DataFrame
        Columns: osm_id, name, category, city, latitude, longitude,
        popularity_score, tags, cuisine, poi_tags, poi_cuisines.
    """
    global _cached_places
    if _cached_places is None:
        try:
            conn = get_postgres_conn()
            cur = conn.cursor()

            cur.execute("""
                SELECT
                    p.place_id as osm_id,
                    p.place_name as name,
                    p.category,
                    c.city_name as city,
                    ST_Y(p.geom::geometry) as latitude,
                    ST_X(p.geom::geometry) as longitude,
                    p.popularity_score,
                    COALESCE(tags_agg.tags, ARRAY[]::text[]) as tags,
                    COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) as cuisine
                FROM places_of_interest p
                JOIN cities c ON p.city_id = c.city_id
                LEFT JOIN LATERAL (
                    SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
                    FROM poi_tags pt
                    WHERE pt.place_id = p.place_id
                ) tags_agg ON TRUE
                LEFT JOIN LATERAL (
                    SELECT array_agg(pc.cuisine_name ORDER BY pc.cuisine_name) AS cuisine
                    FROM poi_cuisines pc
                    WHERE pc.place_id = p.place_id
                ) cuisines_agg ON TRUE
            """)

            rows = cur.fetchall()
            cur.close()
            conn.close()

            if not rows:
                raise Exception("No places found in PostgreSQL database")

            df = pd.DataFrame(rows, columns=[
                'osm_id', 'name', 'category', 'city',
                'latitude', 'longitude', 'popularity_score', 'tags', 'cuisine'
            ])

            df['osm_id'] = df['osm_id'].astype(str)
            df['popularity_score'] = df['popularity_score'].fillna(0.5)

            # Convert tag/cuisine arrays to pipe-separated VarLen strings
            # for DeepFM multi-hot encoding
            df['poi_tags'] = df['tags'].apply(
                lambda x: '|'.join(x) if x and isinstance(x, list) else ''
            )

            def cuisines_to_varlen(value):
                """Normalise cuisine field to pipe-separated lowercase tokens."""
                if isinstance(value, list):
                    return '|'.join(str(v).strip().lower() for v in value if str(v).strip())
                if isinstance(value, str) and value.strip():
                    return '|'.join(
                        token.strip().lower()
                        for token in re.split(r'[;|,]', value)
                        if token.strip()
                    )
                return ''

            df['poi_cuisines'] = df['cuisine'].apply(cuisines_to_varlen)

            all_tags = set()
            for tags_list in df['tags']:
                if tags_list and isinstance(tags_list, list):
                    all_tags.update(tags_list)

            _cached_places = df
            print(f"[SUCCESS] Loaded {len(df)} places from PostgreSQL")
            print(f"           Tags: {len(all_tags)} unique tags")
            unique_cuisines = set()
            for cuisine_value in df['cuisine']:
                if isinstance(cuisine_value, list):
                    unique_cuisines.update(str(v).strip().lower() for v in cuisine_value if str(v).strip())
                elif isinstance(cuisine_value, str) and cuisine_value.strip():
                    unique_cuisines.update(
                        token.strip().lower()
                        for token in re.split(r'[;|,]', cuisine_value)
                        if token.strip()
                    )
            print(f"           Cuisines: {len(unique_cuisines)} unique cuisines")

        except Exception as e:
            print(f"[ERROR] Failed to load places from PostgreSQL: {e}")
            raise Exception(f"Database error: {e}")

    return _cached_places


# Re-export for backward compatibility (tests import this)
load_places = _load_places


# ==========================================================
#  REQUEST MODELS
# ==========================================================

class RecommendedRequest(BaseModel):
    """Body model for POST /api/feed/recommended.

    Mirrors the GET query parameters but allows longer payloads
    (e.g. large exclude_ids lists) without URL-length limits.
    """
    user_id: str
    city: str
    travel_date: str | None = None
    travel_end_date: str | None = None
    plan_id: str | None = None
    random_sample_count: int | None = None
    limit: int | None = DEFAULT_LIMIT
    exclude_ids: str | None = None


class WeatherAlertRequest(BaseModel):
    """Body model for POST /api/feed/weather_alerts."""
    user_id: str
    city: str
    start_date: str
    end_date: str
    plan_id: str | None = None


# ==========================================================
#  ROUTES: Recommended feed
# ==========================================================

@app.post("/api/feed/recommended")
def post_recommended(body: RecommendedRequest):
    """POST variant of the recommendation endpoint.

    Reads all parameters from the JSON body to avoid URL-length limits
    when the client sends a large exclude_ids list.
    Delegates to the shared ``_get_recommended`` implementation.
    """
    return _get_recommended(
        user_id=body.user_id,
        city=body.city,
        travel_date=body.travel_date,
        travel_end_date=body.travel_end_date,
        plan_id=body.plan_id,
        random_sample_count=body.random_sample_count,
        limit=body.limit if body.limit is not None else DEFAULT_LIMIT,
        exclude_ids=body.exclude_ids,
    )


@app.get("/api/feed/recommended")
def get_recommended(
    user_id: str,
    city: str,
    travel_date: str = Query(None, description="ISO date for destination context; defaults to today for general browsing"),
    travel_end_date: str = Query(None, description="ISO end date; when set and different from travel_date, uses monthly average weather"),
    plan_id: str = Query(None, description="Active travel plan ID; null for general exploration"),
    random_sample_count: int = Query(None, description="Extra random POIs to append for exploration; defaults to DEFAULT_RANDOM_SAMPLE_COUNT"),
    limit: int = Query(DEFAULT_LIMIT, description="Max number of ranked POIs to return"),
    exclude_ids: str = Query(None, description="Comma-separated place IDs to exclude (already seen by client)"),
):
    """Fully context-aware, DeepFM-compatible recommendation endpoint.

    This is the core recommendation endpoint.  It:
    1. Loads user profile from PostgreSQL (age, price sensitivity, plan prefs).
    2. Expands 8 high-level wants_* into 71 fine-grained features.
    3. Applies learned features from MongoDB feature_store (if available).
    4. Builds context (weather, season, time-of-day).
    5. Fetches active events for the destination.
    6. Ranks candidates via DeepFM + XGBoost ensemble (or cold-start fallback).
    7. Applies event-based score boosts and Thompson Sampling re-ranking.

    Returns a minimal response with place_id, scores, and feature snapshots
    for debugging / observability.
    """
    return _get_recommended(
        user_id=user_id,
        city=city,
        travel_date=travel_date,
        travel_end_date=travel_end_date,
        plan_id=plan_id,
        random_sample_count=random_sample_count,
        limit=limit,
        exclude_ids=exclude_ids,
    )


def _get_recommended(
    user_id: str,
    city: str,
    travel_date: str | None = None,
    travel_end_date: str | None = None,
    plan_id: str | None = None,
    random_sample_count: int | None = None,
    limit: int = DEFAULT_LIMIT,
    exclude_ids: str | None = None,
) -> dict:
    """Core recommendation logic - shared by GET and POST routes.

    Pipeline:
    1. Load user → expand preferences → apply learned features
    2. Build context (weather/season/time)
    3. Fetch events
    4. Filter candidates (city, exclusions)
    5. Detect cold-start → rank (popularity vs ensemble)
    6. Apply event boost + Thompson Sampling
    7. Dedupe and format minimal response
    """

    # --- Load user ---
    user_info = load_user_for_recommendation(user_id, plan_id=plan_id)
    if user_info is None:
        raise HTTPException(status_code=404, detail=f"User '{user_id}' not found")

    # --- Expand preferences ---
    # Expand 8 high-level wants_* (e.g. wants_chill_cafe) into 71 fine-grained
    # wants_* features (e.g. wants_cafe, wants_park, wants_pub) using the taxonomy.
    user_info = expand_swipe_preferences(user_info)
    user_info = apply_learned_features(user_info, user_id, plan_id=plan_id)
    user_info = build_travel_plan_onboarding_wants_varlen(user_info)

    # --- FEATURE VERIFICATION ---
    # Debug output showing exactly what VarLen features DeepFM will receive.
    # This is critical for diagnosing why recommendations may not match expectations.
    print("\n" + "=" * 80)
    print("[DEEPFM INPUT VERIFICATION]")
    print("=" * 80)
    print(f"User: {user_id} | Plan: {plan_id or 'null'}")
    print(f"Has learned features: {user_info.get('has_learned_features', False)}")
    print(f"\nVarLen Features (what DeepFM receives):")
    print(f"  travel_plan_onboarding_wants (from PostgreSQL): {user_info.get('travel_plan_onboarding_wants', '')[:100]}...")
    print(f"  learned_general_wants (from MongoDB): {user_info.get('learned_general_wants', '')[:100]}...")
    print(f"  learned_general_weights (from MongoDB): {user_info.get('learned_general_weights', '')[:100]}...")
    print(f"  learned_plan_wants (from MongoDB): {user_info.get('learned_plan_wants', '')[:100]}...")
    print(f"  learned_plan_weights (from MongoDB): {user_info.get('learned_plan_weights', '')[:100]}...")
    print(f"\nUser attributes:")
    print(f"  age: {user_info.get('age')} | price_sensitivity: {user_info.get('price_sensitivity')}")
    print("=" * 80 + "\n")

    # --- Date ---
    # Default to today if no travel date specified (general browsing mode).
    effective_travel_date = travel_date or datetime.now().date().isoformat()
    try:
        datetime.fromisoformat(effective_travel_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid travel_date format")

    # --- Context ---
    # Build context dict: season, weather, time-of-day.
    # Uses monthly average weather if travel_end_date differs from travel_date.
    context = build_context(city, effective_travel_date, travel_end_date)

    # --- Events ---
    # Fetch active events for the destination.  These are used to boost
    # POI scores for categories that match event types (e.g. "festival" → "attraction").
    is_date_range = travel_end_date and travel_end_date != effective_travel_date
    try:
        events = fetch_events_with_fallback(
            city=city,
            travel_date=effective_travel_date,
            travel_end_date=travel_end_date if is_date_range else None,
            event_limit=EVENT_FETCH_LIMIT,
        )
    except Exception as e:
        print(f"[WARN] Event fetching failed: {e}")
        events = pd.DataFrame()

    # --- Places ---
    places = load_places()

    # --- Client exclude IDs ---
    # Place IDs the client has already shown (to avoid duplicates in infinite scroll).
    client_exclude_ids = None
    if exclude_ids:
        client_exclude_ids = [eid.strip() for eid in exclude_ids.split(",") if eid.strip()]

    # --- Excluded place IDs ---
    # Place IDs already saved in the user's tripbag or scheduled in their travel plan.
    excluded_ids = load_excluded_place_ids(user_id, plan_id=plan_id)

    # --- Prepare candidates ---
    # Filter to city, remove excluded IDs, ensure required columns.
    candidates = prepare_candidates(places, city, excluded_ids, client_exclude_ids)
    if candidates.empty:
        raise HTTPException(status_code=404, detail=f"No places found in {city}")

    # --- Cold-start detection ---
    # A user is "cold start" if they have no learned features (MongoDB),
    # no onboarding preferences (PostgreSQL), and no plan preferences.
    # Cold-start users get popularity-based ranking instead of DeepFM.
    has_learned = user_info.get("has_learned_features", False)
    has_plan_prefs = user_info.get("travel_plan_onboarding_wants", "").strip() != ""
    has_learned_prefs = (
        user_info.get("learned_general_wants", "").strip() != ""
        or user_info.get("learned_plan_wants", "").strip() != ""
    )
    is_cold_start = not has_learned and not has_plan_prefs and not has_learned_prefs

    n_random = random_sample_count if random_sample_count is not None else DEFAULT_RANDOM_SAMPLE_COUNT
    n_random = max(n_random, 0)
    ranked_limit = max(limit - n_random, 1)
    thompson_pool_size = min(limit * THOMPSON_POOL_MULTIPLIER, len(candidates)) if not is_cold_start else ranked_limit

    # --- Rank ---
    if is_cold_start:
        # Fallback: rank by popularity_score (no DeepFM/XGBoost needed).
        results = rank_cold_start(candidates, ranked_limit)
    else:
        # Full ensemble ranking:
        # 1. Load behavioral features (XGBoost tower input) and POI CTR.
        # 2. Rank with DeepFM + XGBoost ensemble (or DeepFM-only fallback).
        # 3. Apply event-based score boosts.
        # 4. Re-rank with Thompson Sampling for exploration.
        behavioral, poi_ctr_lookup = load_behavioral_features(
            user_id, candidates["osm_id"].astype(str).tolist()
        )
        results = rank_with_ensemble(
            predictor, deepfm_only, user_info, candidates, context,
            behavioral, poi_ctr_lookup, thompson_pool_size,
        )

        # Event boost: increase scores for POIs whose tags match active events.
        results = apply_event_boost(results, candidates, events)

        # Thompson sampling: blend deterministic ensemble scores with
        # stochastic per-tag affinity samples for exploration.
        fs_doc_for_thompson = load_thompson_doc(user_id, plan_id, behavioral)
        results = thompson_resample(results, candidates, fs_doc_for_thompson, epsilon=THOMPSON_EPSILON, top_k=ranked_limit)

    # --- Append random exploration samples ---
    if n_random > 0 and len(results) < limit:
        existing_ids = {str(item.get("place_id", "")) for item in results}
        remaining = candidates[~candidates["osm_id"].astype(str).isin(existing_ids)]
        remaining_slots = max(limit - len(results), 0)
        if not remaining.empty and remaining_slots > 0:
            sample_n = min(n_random, remaining_slots, len(remaining))
            sampled = remaining.sample(n=sample_n, replace=False)
            for _, row in sampled.iterrows():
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
                    "event_boost": 0.0,
                    "is_random_sample": True,
                })

    # Dedupe: remove duplicate place_ids while preserving rank order.
    results = dedupe_ranked_results(results)

    # Minimal response: only include fields the client needs.
    # Full POI details are fetched separately via /api/destination/details.
    minimal_results = [
        {
            "place_id": item["place_id"],
            "prediction": item["prediction"],
            "score": item.get("slot_score", item["prediction"]),
            "tag_match_ratio": item.get("tag_match_ratio", 0.0),
            "weighted_match_score": item.get("weighted_match_score", 0.0),
            "thompson_affinity": item.get("thompson_affinity"),
            "event_boost": item.get("event_boost", 0.0),
            "is_random_sample": item.get("is_random_sample", False),
        }
        for item in results
    ]

    # Snapshot of user features used for this recommendation.
    # Useful for debugging why a user got certain recommendations.
    user_features_snapshot = {
        "user_id": user_id,
        "age": user_info.get("age"),
        "price_sensitivity": user_info.get("price_sensitivity"),
        "travel_plan_onboarding_wants": user_info.get("travel_plan_onboarding_wants", ""),
        "learned_general_wants": user_info.get("learned_general_wants", ""),
        "learned_general_weights": user_info.get("learned_general_weights", ""),
        "learned_plan_wants": user_info.get("learned_plan_wants", ""),
        "learned_plan_weights": user_info.get("learned_plan_weights", ""),
        "has_learned_features": user_info.get("has_learned_features", False),
        "is_cold_start": is_cold_start,
        "ranking_method": "popularity" if is_cold_start else ("ensemble" if predictor is not None else "deepfm"),
    }

    event_count = len(events) if events is not None and not events.empty else 0
    active_event_categories = (
        list(events["category"].dropna().unique())
        if event_count > 0 and "category" in events.columns
        else []
    )

    return {
        "timestamp": datetime.now().isoformat(),
        "user_id": user_id,
        "city": city,
        "travel_date": effective_travel_date,
        "context_used": context,
        "events": {
            "count": event_count,
            "categories": active_event_categories,
        },
        "user_features": user_features_snapshot,
        "recommendations": minimal_results,
    }


# ==========================================================
#  ROUTES: Nearby
# ==========================================================

@app.get("/api/feed/nearby")
def get_nearby(city: str):
    """Return a random sample of POIs in the given city.

    Used for initial exploration / browsing when the user hasn't
    specified preferences.  Returns DEFAULT_NEARBY_COUNT places.
    """
    places = load_places()
    subset = places[places["city"].str.lower() == city.lower()].sample(
        n=min(DEFAULT_NEARBY_COUNT, len(places))
    )
    return sanitize_df(subset).to_dict(orient="records")


# ==========================================================
#  ROUTES: Destination
# ==========================================================

@app.get("/api/destination/details")
def get_destination_details(place_id: str):
    """Return full details for a single POI by osm_id.

    Used when the client needs complete information about a place
    (name, category, tags, coordinates, etc.).
    """
    places = load_places()
    place = places[places["osm_id"].astype(str) == str(place_id)]
    if place.empty:
        raise HTTPException(404, "Place not found")
    return sanitize_df(place).iloc[0].to_dict()


@app.get("/api/destination/related")
def get_related_destinations(category: str, city: str):
    """Return related places by category & city using VarLen tags.

    Searches for POIs whose tags or cuisines contain the given category
    keyword.  Used for "more like this" recommendations.
    """
    places = load_places()
    results = get_related_places(places, category, city, limit=DEFAULT_RELATED_COUNT)
    if not results:
        raise HTTPException(404, f"No related destinations for '{category}' in {city}")
    return sanitize_df(pd.DataFrame(results)).to_dict(orient="records")


@app.get("/api/destination/recommendation_score")
def get_recommendation_score(
    user_id: str,
    place_id: str,
    plan_id: str = Query(None, description="Optional active travel plan ID for plan-specific preferences"),
    travel_date: str = Query(None, description="ISO date for destination context (e.g. '2026-07-15'); defaults to today"),
):
    """Return a single DeepFM prediction score for a (user, place) pair.

    Used for A/B testing, debugging, or when the client needs to
    evaluate a specific POI without running the full ranking pipeline.
    """
    user_info = load_user_for_recommendation(user_id, plan_id=plan_id)
    places = load_places()
    p = places[places["osm_id"].astype(str) == str(place_id)]

    if user_info is None or p.empty:
        raise HTTPException(404, "User or place not found")

    # Keep parity with the main recommendation pipeline by converting
    # selected_preferences into model-ready wants_* and VarLen features.
    user_info = expand_swipe_preferences(user_info)
    user_info = apply_learned_features(user_info, user_id, plan_id=plan_id)
    user_info = build_travel_plan_onboarding_wants_varlen(user_info)

    try:
        date_obj = datetime.fromisoformat(travel_date) if travel_date else datetime.now()
    except ValueError:
        date_obj = datetime.now()

    place_city = p.iloc[0].get("city", DEFAULT_CITY)
    season = determine_season(date_obj)
    hour = datetime.now().hour
    time_of_day = determine_time_of_day(hour)

    try:
        weather_condition, temperature = get_weather_for_date(place_city, date_obj.date().isoformat())
    except Exception:
        weather_condition, temperature = FALLBACK_WEATHER, FALLBACK_TEMP_SINGLE

    row = {
        **user_info,
        **p.iloc[0].to_dict(),
        "temperature": temperature,
        "weather_condition": weather_condition,
        "season": season,
        "hour": hour,
        "time_of_day": time_of_day,
    }

    deepfm = predictor.deepfm if predictor is not None else deepfm_only
    score = deepfm.predict_score(row)
    return {"user_id": user_id, "osm_id": place_id, "prediction": score}


@app.get("/api/destination/search")
def search_destination(city: str, keyword: str):
    """Simple keyword search for POIs by name.

    Case-insensitive substring match on the POI name field.
    Used for the destination search bar in the client.
    """
    places = load_places()
    results = search_places(places, city, keyword, limit=DEFAULT_SEARCH_COUNT)
    if not results:
        raise HTTPException(status_code=404, detail="No matching destinations found")
    return sanitize_df(pd.DataFrame(results)).to_dict(orient="records")


# ==========================================================
#  ROUTES: Tripbag
# ==========================================================

@app.post("/api/tripbag/smart_recommend")
@limiter.limit("10/minute")
def smart_recommend_endpoint(request: Request, data: dict = Body(...)):
    """Recommend additional destinations based on trip bag items.

    Two-stage hybrid recommendation:
    1. Content-based filtering: tag similarity + proximity to saved places
    2. DeepFM collaborative filtering: re-rank top content-based candidates

    Rate-limited to 10 requests/minute due to computational cost.
    """
    user_id = data.get("user_id")
    saved_place_ids = data.get("saved_places", [])
    travel_date = data.get("travel_date")
    plan_id = data.get("plan_id")
    max_radius_km = data.get("max_radius_km", DEFAULT_MAX_RADIUS_KM)

    if not user_id or not saved_place_ids:
        raise HTTPException(400, "Missing user_id or saved_places")

    places = load_places()
    user_info = load_user_for_recommendation(user_id, plan_id=plan_id)
    if user_info is None:
        raise HTTPException(404, "User not found")

    user_info = expand_swipe_preferences(user_info)
    user_info = apply_learned_features(user_info, user_id, plan_id=plan_id)
    user_info = build_travel_plan_onboarding_wants_varlen(user_info)

    saved_places = places[places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids])]
    if saved_places.empty:
        raise HTTPException(404, "Saved POIs not found")

    user_city = saved_places.iloc[0]["city"]
    context = build_context_for_tripbag(user_city, travel_date)

    result = do_smart_recommend(
        predictor, deepfm_only, user_info, places,
        saved_place_ids, context, max_radius_km,
    )
    if result is None:
        raise HTTPException(404, "No suitable recommendations found")

    return {
        "user_id": user_id,
        "tripbag": saved_place_ids,
        **result,
    }


@app.post("/api/tripbag/also_added")
def also_added_endpoint(data: dict = Body(...)):
    """Recommend places that frequently co-occur in other users' tripbags.

    Uses the place_cooccurrence collection (computed during feature aggregation)
    to find places that are often saved together with the user's current tripbag.
    Then re-ranks via DeepFM with the user's context.
    """
    user_id = data.get("user_id")
    saved_place_ids = data.get("saved_places", [])
    travel_date = data.get("travel_date")
    plan_id = data.get("plan_id")

    if not user_id or not saved_place_ids:
        raise HTTPException(400, "Missing user_id or saved_places")

    try:
        db = get_mongo_db()
        cooc_doc = db["place_cooccurrence"].find_one({"type": "place_cooccurrence"})
        cooccurrence = cooc_doc.get("cooccurrence", {}) if cooc_doc else {}
    except Exception:
        cooccurrence = {}

    if not cooccurrence:
        return {
            "user_id": user_id,
            "tripbag": saved_place_ids,
            "recommendations": [],
            "message": "No co-occurrence data available yet",
        }

    places = load_places()
    user_info = load_user_for_recommendation(user_id, plan_id=plan_id)
    if user_info is None:
        raise HTTPException(404, "User not found")
    user_info = expand_swipe_preferences(user_info)
    user_info = apply_learned_features(user_info, user_id, plan_id=plan_id)
    user_info = build_travel_plan_onboarding_wants_varlen(user_info)

    saved_places = places[places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids])]
    if saved_places.empty:
        raise HTTPException(404, "Saved POIs not found")
    user_city = saved_places.iloc[0]["city"]

    try:
        date_obj = datetime.fromisoformat(travel_date) if travel_date else datetime.now()
    except Exception:
        date_obj = datetime.now()

    season = determine_season(date_obj)
    hour = datetime.now().hour

    try:
        weather_condition, temperature = get_weather_for_date(user_city, date_obj.date().isoformat())
    except Exception:
        weather_condition, temperature = FALLBACK_WEATHER, FALLBACK_TEMP_MULTI

    context = {
        "weather_condition": weather_condition,
        "season": season,
        "temperature": temperature,
        "hour": hour,
        "time_of_day": determine_time_of_day(hour),
    }

    result = do_also_added(
        predictor, deepfm_only, user_info, places,
        saved_place_ids, context, cooccurrence,
    )
    if result is None:
        raise HTTPException(404, "Saved POIs not found")

    return {
        "user_id": user_id,
        "tripbag": saved_place_ids,
        **result,
    }


# ==========================================================
#  ROUTES: Onboarding
# ==========================================================

@app.post("/api/user/onboarding")
def user_onboarding(data: dict = Body(...)):
    """Save user onboarding preferences. Currently mocked.

    In production, this would persist the user's initial preference
    selections (e.g. from the swipe card onboarding flow) to PostgreSQL
    so they are available for the first recommendation call.
    """
    user_id = data.get("user_id", "new_user")
    preferences = data.get("preferences", [])
    print(f"[INFO] Onboarding received for {user_id}: {preferences}")
    return {"status": "success", "user_id": user_id, "preferences": preferences}


# ==========================================================
#  ROUTES: Feature aggregation
# ==========================================================

@app.post("/api/features/aggregate")
def trigger_aggregation(data: dict = Body({})):
    """Recompute feature_store for one user or all users.

    Triggers the feature aggregation pipeline which reads raw user_events
    from MongoDB, computes behavioral features (dwell, CTR, learned preferences,
    etc.), and upserts them into the feature_store collection.

    If user_id is provided, aggregates only that user (optionally one plan).
    If omitted, aggregates all users.
    """
    user_id = data.get("user_id")
    plan_id = data.get("plan_id")
    if user_id:
        doc = aggregate_single_user(user_id, plan_id=plan_id)
        if not doc:
            label = f"user {user_id}"
            if plan_id:
                label += f" plan {plan_id}"
            raise HTTPException(404, f"No events for {label}")
        learned_field = "learned_general_wants" if doc["type"] == "user_features" else "learned_plan_wants"
        return {
            "status": "ok",
            "type": doc["type"],
            "user_id": user_id,
            "plan_id": doc.get("plan_id"),
            learned_field: doc.get(learned_field, ""),
            "avg_dwell_ms": doc["avg_dwell_ms"],
            "total_clicks": doc["total_clicks"],
        }
    else:
        count = aggregate_all_users()
        return {"status": "ok", "users_processed": count}


# ==========================================================
#  ROUTES: ML pipeline status
# ==========================================================

@app.post("/api/ml/aggregation/trigger")
def trigger_aggregation_job():
    """Manually trigger feature aggregation for all users (runs in background).

    Starts the AggregationRunner which processes all users' events
    and updates the feature_store collection.  Returns 409 if a run
    is already in progress.
    """
    started = _aggregation_runner.trigger()
    if not started:
        raise HTTPException(status_code=409, detail="Aggregation already running")
    return {"status": "started"}


@app.get("/api/ml/aggregation/status")
def aggregation_job_status():
    """Return current status of the background aggregation job.

    Returns: {status, started_at, finished_at, users_processed, error}
    """
    return _aggregation_runner.get_status()


@app.post("/api/ml/training/trigger")
def trigger_training_job():
    """Manually trigger the full retraining pipeline (runs in background).

    Starts the TrainingRunner which:
    1. Aggregates features for all users.
    2. Trains the DeepFM model on the latest feature data.
    3. Trains the XGBoost model (if enabled).
    4. Reloads the in-memory predictor with the new model.

    Returns 409 if a run is already in progress.
    """
    started = _training_runner.trigger()
    if not started:
        raise HTTPException(status_code=409, detail="Training already running")
    return {"status": "started"}


@app.get("/api/ml/training/status")
def training_job_status():
    """Return current status of the background training job.

    Returns: {status, started_at, finished_at, error}
    """
    return _training_runner.get_status()


# ==========================================================
#  ROUTES: Weather alerts
# ==========================================================

@app.post("/api/feed/weather_alerts")
def get_weather_alert_recommendations(body: WeatherAlertRequest):
    """Return recommendations for days with significant weather events.

    For each day in the date range that has significant weather
    (rain, thunderstorm, snow, or extreme heat), returns a set of
    POI recommendations suitable for that weather condition.

    Uses the weather forecast API to check conditions for each day.
    Only generates alerts for days within WEATHER_ALERT_LOOKAHEAD_DAYS.
    """
    user_info = load_user_for_recommendation(body.user_id, plan_id=body.plan_id)
    if user_info is None:
        raise HTTPException(status_code=404, detail=f"User '{body.user_id}' not found")

    user_info = expand_swipe_preferences(user_info)
    user_info = apply_learned_features(user_info, body.user_id, plan_id=body.plan_id)
    user_info = build_travel_plan_onboarding_wants_varlen(user_info)

    places = load_places()
    candidates = places[places["city"].str.lower() == body.city.lower()].copy()
    if candidates.empty:
        return {"alerts": []}

    candidates = candidates[
        ["osm_id", "name", "category", "city", "latitude", "longitude",
         "popularity_score", "poi_tags", "poi_cuisines"]
    ].drop_duplicates(subset=["osm_id"], keep="first")
    candidates["name"] = candidates["name"].fillna("Unknown Place")
    candidates["category"] = candidates["category"].fillna("unknown")
    candidates["city"] = candidates["city"].fillna("unknown")
    candidates["poi_tags"] = candidates["poi_tags"].fillna("")
    candidates["poi_cuisines"] = candidates["poi_cuisines"].fillna("")

    try:
        alerts = get_weather_alerts(
            predictor, deepfm_only, user_info, candidates,
            body.city, body.start_date, body.end_date,
        )
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")

    return {"alerts": alerts}


# ==========================================================
#  ROOT
# ==========================================================

@app.get("/")
def root():
    """Health check endpoint.  Returns service status and available endpoints."""
    return {
        "message": "SmartTravel ML API running",
        "endpoints": [
            "/api/feed/recommended",
            "/api/feed/nearby",
            "/api/feed/weather_alerts",
            "/api/destination/details",
            "/api/destination/recommendation_score",
            "/api/destination/search",
            "/api/tripbag/smart_recommend",
            "/api/tripbag/also_added",
            "/api/user/onboarding",
            "/api/features/aggregate",
        ],
    }
