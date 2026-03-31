"""
SmartTravel ML API Service
--------------------------
Provides AI-driven recommendations and place info to the main backend.

[SUCCESS] Currently uses CSVs (no DB required)
[SUCCESS] Compatible with planned API endpoints
[SUCCESS] Integrates with trained DeepFM model
"""

import os
import sys
import re
from pathlib import Path
from datetime import datetime, timedelta
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Query, Body, Request
from fastapi.responses import JSONResponse
from apscheduler.schedulers.background import BackgroundScheduler
from runner.pipeline_runner import AggregationRunner, TrainingRunner
from pydantic import BaseModel
import pandas as pd
from geopy.distance import geodesic
import numpy as np
from sklearn.neighbors import BallTree
from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

def sanitize_df(df: pd.DataFrame) -> pd.DataFrame:
    """
    Ensures any DataFrame is 100% JSON-safe.
    Converts ±inf → nan, then fills nan with "unknown".
    """
    df = df.replace([np.inf, -np.inf], np.nan)
    return df.fillna("unknown")


# --- Ensure import paths ---
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.deepfm_predict import DeepFMPredictor
from model.ensemble_predict import EnsemblePredictor
from data.data_fetch.runtime.fetch_weather_forecast import get_weather_for_date, get_openweather_forecast, get_openmeteo_average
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

# ==========================================================
#  Paths & Globals
# ==========================================================
DATA_DIR = PROJECT_ROOT / "data" / "processed"

# [OPTIMIZATION] Global singleton predictor (loaded once at startup)
predictor = None      # EnsemblePredictor (DeepFM + XGBoost)
deepfm_only = None    # Standalone DeepFM fallback

# [BACKGROUND] ML pipeline runners
_aggregation_runner = AggregationRunner()
_training_runner = TrainingRunner()
_scheduler: BackgroundScheduler | None = None

# [CONFIG] Number of extra randomly-sampled POIs appended to the recommended feed
# for exploration / serendipity.  Set to 0 to disable.
DEFAULT_RANDOM_SAMPLE_COUNT = 5

# [CONFIG] Thompson Sampling exploration weight.
# Controls how much the stochastic tag-affinity sample influences final ranking.
#   0.0 = pure exploitation (deterministic ensemble ranking)
#   0.3 = moderate exploration 
#   1.0 = pure Thompson sampling (ignores ensemble scores)
THOMPSON_EPSILON = 0.3


def _get_optimal_alpha() -> float:
    """Load optimal alpha from tuning results CSV."""
    default_alpha = 0.85
    try:
        results_path = DATA_DIR / "alpha_tuning_results.csv"
        if results_path.exists():
            results_df = pd.read_csv(results_path)
            if not results_df.empty:
                best_row = results_df.loc[results_df["mean_ndcg"].idxmax()]
                alpha = float(best_row["alpha"])
                print(f"[ALPHA] Using optimal alpha={alpha:.4f} from tuning")
                return alpha
    except Exception as e:
        print(f"[ALPHA] Could not load alpha tuning results: {e}")
    return default_alpha


def _reload_predictor() -> None:
    """Reinitialise the in-memory predictor after a retraining run."""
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
    """FastAPI lifespan handler - loads ensemble model singleton and places data on startup."""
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
    load_places()

    _training_runner.set_reload_callback(_reload_predictor)
    agg_mins = int(os.getenv("AGGREGATION_INTERVAL_MINUTES", "20"))
    train_mins = int(os.getenv("TRAINING_INTERVAL_MINUTES", "60"))
    _scheduler = BackgroundScheduler()
    _scheduler.add_job(_aggregation_runner.trigger, "interval", minutes=agg_mins,
                       id="feature_aggregation", replace_existing=True)
    _scheduler.add_job(_training_runner.trigger, "interval", minutes=train_mins,
                       id="model_training", replace_existing=True)
    _scheduler.start()
    print(f"[PIPELINE] Scheduler started — aggregation every {agg_mins}min | training every {train_mins}min")

    yield

    _scheduler.shutdown(wait=False)
    print("[INFO] Shutting down ML service...")


app = FastAPI(title="SmartTravel ML Service", version="3.0", lifespan=lifespan)

# ========================================================
# RATE LIMITING
# ========================================================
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
            "retry_after_seconds": 60
        }
    )

# [OPTIMIZATION] Cache loaded data to avoid repeated file I/O
_cached_places = None


# ==========================================================
#  UTILITY: Loaders with Caching
# ==========================================================
def load_places() -> pd.DataFrame:
    """Load POI dataset from PostgreSQL with in-memory caching.
    
    Transforms database structure into DeepFM-compatible format:
    - Joins with cities table to get city_name
    - Expands tags array into binary tag_* columns
    - Expands cuisine into binary cuisine_* columns
    
    Returns
    -------
    pd.DataFrame
        POI records with features for DeepFM inference.
    
    Raises
    ------
    Exception
        If database connection fails.
    """
    global _cached_places
    if _cached_places is None:
        try:
            conn = get_postgres_conn()
            cur = conn.cursor()
            
            # Query all places with city name
            cur.execute("""
                SELECT 
                    p.place_id as osm_id,
                    p.place_name as name,
                    p.category,
                    c.city_name as city,
                    p.lat as latitude,
                    p.lon as longitude,
                    p.popularity_score,
                    COALESCE(tags_agg.tags, ARRAY[]::text[]) as tags,
                    COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) as cuisine,
                    p.description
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
            
            # Convert to DataFrame
            df = pd.DataFrame(rows, columns=[
                'osm_id', 'name', 'category', 'city',
                'latitude', 'longitude', 'popularity_score', 'tags', 'cuisine', 'description'
            ])
            
            # Normalize osm_id to string
            df['osm_id'] = df['osm_id'].astype(str)
            
            # Fill NaN values
            df['popularity_score'] = df['popularity_score'].fillna(0.5)
            
            # =====================================================
            # Convert PostgreSQL arrays directly to VarLen format
            # No need for intermediate binary columns!
            # =====================================================
            
            # Convert tags array to pipe-separated string (VarLen format)
            df['poi_tags'] = df['tags'].apply(
                lambda x: '|'.join(x) if x and isinstance(x, list) else ''
            )
            
            # Convert cuisine array (TEXT[]) to VarLen format
            def cuisines_to_varlen(value):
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
            
            # Count unique tags for logging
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


# ==========================================================
#  DATABASE LOADERS: PostgreSQL + MongoDB
# ==========================================================
def load_user_from_postgres(user_id: str) -> dict | None:
    """Load user data from PostgreSQL by UUID.
    
    Parameters
    ----------
    user_id : str
        UUID of the user (e.g., '23cf8f1a-eac9-483b-90c6-4f19581389a0')
    
    Returns
    -------
    dict | None
        User info dict with keys: user_id, age, price_sensitivity
        or None if user not found.
    """
    try:
        conn = get_postgres_conn()
        cur = conn.cursor()
        
        cur.execute("""
            SELECT user_id, age, price_sensitivity
            FROM users
            WHERE user_id = %s
        """, (user_id,))
        
        row = cur.fetchone()
        cur.close()
        conn.close()
        
        if row is None:
            return None
        
        return {
            "user_id": row[0],
            "age": row[1] if row[1] is not None else 30,  # default age
            "price_sensitivity": row[2] if row[2] is not None else 3,  # default mid-range
        }
    except Exception as e:
        print(f"[WARN] PostgreSQL user lookup failed for {user_id}: {e}")
        return None


def load_plan_preferences_from_postgres(plan_id: str) -> dict:
    """Load travel plan preferences (8 wants_* boolean columns) from PostgreSQL.
    
    Parameters
    ----------
    plan_id : str
        UUID of the travel plan
    
    Returns
    -------
    dict
        Dictionary with wants_chill_cafe, wants_dining_nightlife, etc.
        Empty dict if plan not found.
    """
    wants_columns = [
        "wants_chill_cafe", "wants_dining_nightlife", "wants_art_history",
        "wants_entertainment", "wants_nature", "wants_shopping",
        "wants_accommodation", "wants_attractions"
    ]
    
    try:
        conn = get_postgres_conn()
        cur = conn.cursor()
        
        cur.execute(f"""
            SELECT {', '.join(wants_columns)}
            FROM travel_plans
            WHERE plan_id = %s
        """, (plan_id,))
        
        row = cur.fetchone()
        cur.close()
        conn.close()
        
        if row is None:
            print(f"[INFO] Travel plan {plan_id} not found in PostgreSQL")
            return {}
        
        # Convert to dict: wants_col -> 1 or 0
        result = {}
        for i, col in enumerate(wants_columns):
            result[col] = 1 if row[i] else 0
        
        print(f"[INFO] Loaded plan preferences for {plan_id}: {sum(result.values())} wants enabled")
        return result
        
    except Exception as e:
        print(f"[WARN] PostgreSQL plan lookup failed for {plan_id}: {e}")
        return {}


def load_user_for_recommendation(user_id: str, plan_id: str = None) -> dict | None:
    """Load user info from PostgreSQL with plan preferences.
    
    This is the primary entry point for loading user data for recommendations.
    
    Parameters
    ----------
    user_id : str
        User UUID
    plan_id : str, optional
        Travel plan UUID (if active)
    
    Returns
    -------
    dict | None
        User info dict ready for DeepFM inference, or None if not found
    """
    user_info = load_user_from_postgres(user_id)
    
    if user_info is None:
        print(f"[WARN] User {user_id} not found in PostgreSQL")
        return None
    
    print(f"[INFO] Loaded user {user_id} from PostgreSQL")
    
    # Load plan-specific preferences if plan_id provided
    if plan_id:
        plan_prefs = load_plan_preferences_from_postgres(plan_id)
        user_info.update(plan_prefs)
    else:
        # Set all wants to 0 by default (will be expanded or learned later)
        for col in ["wants_chill_cafe", "wants_dining_nightlife", "wants_art_history",
                    "wants_entertainment", "wants_nature", "wants_shopping",
                    "wants_accommodation", "wants_attractions"]:
            user_info.setdefault(col, 0)
    
    return user_info


def load_excluded_place_ids(user_id: str, plan_id: str = None) -> set:
    """Fetch place IDs already in the user's tripbag or travel plan.

    Queries PostgreSQL for:
    - ``tripbag_items`` where user_id matches and the item has not been removed
    - ``schedule_entries`` joined through ``trip_days`` for the given plan_id

    Parameters
    ----------
    user_id : str
        User UUID.
    plan_id : str, optional
        Travel plan UUID.  When provided, places already scheduled in any day
        of that plan are also excluded.

    Returns
    -------
    set
        Set of place_id strings to exclude from recommendations.
    """
    excluded = set()
    try:
        conn = get_postgres_conn()
        cur = conn.cursor()

        # 1) Places actively in the user's tripbag (not removed)
        cur.execute("""
            SELECT place_id
            FROM tripbag_items
            WHERE user_id = %s AND removed_at IS NULL
        """, (user_id,))
        excluded.update(row[0] for row in cur.fetchall())

        # 2) Places already scheduled in the travel plan
        if plan_id:
            cur.execute("""
                SELECT DISTINCT se.place_id
                FROM schedule_entries se
                JOIN trip_days td ON se.day_id = td.day_id
                WHERE td.plan_id = %s AND se.place_id IS NOT NULL
            """, (plan_id,))
            excluded.update(row[0] for row in cur.fetchall())

        cur.close()
        conn.close()
        print(f"[FILTER] Loaded {len(excluded)} excluded place IDs for user={user_id}, plan_id={plan_id}")
    except Exception as e:
        print(f"[WARN] Could not load excluded place IDs for {user_id}: {e}")

    return excluded


# ==========================================================
#  UTILITY HELPERS
# ==========================================================

# [CONFIG] Event-based score boost.
# Per-category base boost: each matched event category contributes this amount,
# scaled by how many events exist in that category (event density).
# Total boost is capped at MAX_EVENT_BOOST to prevent extreme re-ranking.
BOOST_PER_CATEGORY = 0.05
MAX_EVENT_BOOST = 0.20


def apply_event_boost(
    results: list[dict],
    candidates_df,
    events_df,
    boost_per_cat: float = BOOST_PER_CATEGORY,
    max_boost: float = MAX_EVENT_BOOST,
) -> list[dict]:
    """Apply a scaled score boost to POIs whose tags match active events.

    Boost scales by:
    - Number of matching categories: +``boost_per_cat`` per matched category.
    - Event density: categories with more events produce a stronger signal
      (weight ranges from 1.0x for 1 event up to 2.0x for 10+ events).

    Total boost per POI is capped at ``max_boost``.

    Parameters
    ----------
    results : list[dict]
        Ranked recommendation results (must contain ``place_id`` and ``score``
        or ``prediction``).
    candidates_df : DataFrame
        Candidate POIs with ``osm_id``, ``poi_tags``, ``category``.
    events_df : DataFrame
        Events returned by ``fetch_events_with_fallback``.  Expected to have
        a ``category`` column.  May be empty.
    boost_per_cat : float
        Base additive boost per matched event category (default 0.05).
    max_boost : float
        Maximum total boost per POI (default 0.20).

    Returns
    -------
    list[dict]
        Results with ``event_boost`` field added and scores adjusted.
        Re-sorted by adjusted score.
    """
    if events_df is None or events_df.empty or boost_per_cat <= 0:
        print(f"[DEBUG-BOOST] Skipping event boost (events_empty={events_df is None or events_df.empty}, boost_per_cat={boost_per_cat})")
        return results

    # Count events per category for density weighting
    category_counts: dict[str, int] = {}
    if "category" in events_df.columns:
        category_counts = events_df["category"].dropna().value_counts().to_dict()

    print(f"[DEBUG-BOOST] Event counts per category: {category_counts}")

    # Build per-category boost: base * event_weight
    # event_weight: 1.0 (1 event) -> 2.0 (10+ events), linear ramp
    category_boost: dict[str, float] = {}
    category_to_tags: dict[str, set[str]] = {}
    for event_cat, count in category_counts.items():
        matched = EVENT_CATEGORY_TO_POI_TAGS.get(event_cat, set())
        if not matched:
            print(f"[DEBUG-BOOST]   '{event_cat}' ({count} events) -> NO matching POI tags in taxonomy")
            continue
        event_weight = min(1.0 + (count - 1) / 9, 2.0)  # 1 event=1.0x, 10+=2.0x
        cat_boost = boost_per_cat * event_weight
        category_boost[event_cat] = cat_boost
        category_to_tags[event_cat] = matched
        print(f"[DEBUG-BOOST]   '{event_cat}' ({count} events) -> weight={event_weight:.2f}x, boost={cat_boost:.4f}, tags={matched}")

    if not category_to_tags:
        print(f"[DEBUG-BOOST] No boosted tags resolved - skipping boost")
        return results

    # Build lookup: place_id -> set of tags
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

        # Sum boost across all matched categories
        total_boost = 0.0
        matched_cats = []
        for event_cat, tags in category_to_tags.items():
            if poi_tags & tags:
                total_boost += category_boost[event_cat]
                matched_cats.append(event_cat)

        if total_boost > 0:
            total_boost = min(total_boost, max_boost)  # cap
            item["event_boost"] = total_boost
            score_key = "slot_score" if "slot_score" in item else "prediction"
            old_score = item[score_key]
            item[score_key] = old_score + total_boost
            boosted_count += 1
        else:
            item["event_boost"] = 0.0

    # Re-sort by the adjusted score
    sort_key = "slot_score" if results and "slot_score" in results[0] else "prediction"
    results.sort(key=lambda r: r[sort_key], reverse=True)

    print(f"[EVENT_BOOST] {boosted_count}/{len(results)} POIs boosted "
          f"(categories: {dict(category_boost)})")

    return results


def determine_season(date_obj: datetime) -> str:
    """Map a datetime to meteorological season (Northern Hemisphere).
    
    Parameters
    ----------
    date_obj : datetime
        Date for which to determine the season.
    
    Returns
    -------
    str
        One of 'winter', 'spring', 'summer', 'autumn'.
    """
    m = date_obj.month
    if m in [12, 1, 2]:
        return "winter"
    if m in [3, 4, 5]:
        return "spring"
    if m in [6, 7, 8]:
        return "summer"
    return "autumn"


def determine_time_of_day(hour: int) -> str:
    """Map hour of day to time-of-day category.
    
    Parameters
    ----------
    hour : int
        Hour in 24-hour format (0-23).
    
    Returns
    -------
    str
        One of 'morning', 'afternoon', 'evening'.
    """
    if hour < 12:
        return "morning"
    if hour < 17:
        return "afternoon"
    return "evening"


def dedupe_ranked_results(results: list[dict]) -> list[dict]:
    """Deduplicate ranked recommendation rows by place_id while preserving order."""
    seen = set()
    deduped = []
    for item in results:
        pid = str(item.get("place_id", "")).strip()
        if not pid or pid in seen:
            continue
        seen.add(pid)
        deduped.append(item)
    return deduped


# ==========================================================
#  SWIPE CARD → fine-grained wants_* expansion
#
#  SWIPE_CARD_TAGS is imported from app.taxonomy (single source
#  of truth shared with generate_users_with_swipes.py).
# ==========================================================
def expand_swipe_preferences(user_info: dict) -> dict:
    """Expand 8 high-level wants_* into 71 fine-grained wants_* features.

    If user_info already has fine-grained wants_* (e.g. from users.csv),
    this is a no-op.  If it only has the 8 high-level columns (e.g. from
    PostgreSQL), each swiped card sets all its constituent tags to 1.

    The function is idempotent — calling it twice has no extra effect.
    """
    # Check if fine-grained features already exist (users.csv path)
    if "wants_pub" in user_info:
        return user_info

    # Expand 8 high-level → 71 fine-grained
    for card_name, tags in SWIPE_CARD_TAGS.items():
        card_col = f"wants_{card_name}"
        card_val = user_info.get(card_col, 0)
        is_wanted = int(card_val) == 1 if card_val is not None else False

        for tag in tags:
            tag_col = f"wants_{tag}"
            if tag_col not in user_info:
                user_info[tag_col] = 1 if is_wanted else 0

    return user_info


def build_travel_plan_onboarding_wants_varlen(user_info: dict) -> dict:
    """Build VarLen travel_plan_onboarding_wants from binary wants_* flags.

    Converts the 8 PostgreSQL boolean columns (or 71 expanded wants_*)
    into pipe-separated VarLen format expected by DeepFM.

    Returns
    -------
    dict
        user_info with travel_plan_onboarding_wants field added (empty string if no preferences)
    """
    # Collect all wants_* that are set to 1
    wants_tags = []
    for key, val in user_info.items():
        if key.startswith("wants_") and val == 1:
            tag = key.replace("wants_", "")
            wants_tags.append(tag)

    # Build VarLen string (pipe-separated, uniform weights so no weight field)
    user_info["travel_plan_onboarding_wants"] = "|".join(wants_tags) if wants_tags else ""

    if wants_tags:
        print(f"[BUILD_VARLEN] travel_plan_onboarding_wants: {len(wants_tags)} tags -> {user_info['travel_plan_onboarding_wants'][:100]}...")
    else:
        print(f"[BUILD_VARLEN] travel_plan_onboarding_wants: empty (no plan preferences)")

    return user_info


# ==========================================================
#  FEATURE STORE: Apply learned preferences to user_info
# ==========================================================
def apply_learned_features(user_info: dict, user_id: str, plan_id: str = None) -> dict:
    """Look up learned features and apply them to user_info for DeepFM inference.

    This function retrieves learned preferences from the feature_store and
    populates the model's expected VarLen columns:
    - ``learned_general_wants``/``learned_general_weights``: from user_features (null-plan browsing)
    - ``learned_plan_wants``/``learned_plan_weights``: from plan_features (in-plan browsing)

    When *plan_id* is provided, BOTH user_features (general) and plan_features
    (plan-specific) are fetched so the model receives all preference signals.

    The original ``user_info`` dict is modified in-place and also returned.
    """
    try:
        db = get_mongo_db()
        fs = db["feature_store"]

        general_doc = None
        plan_doc = None

        # 1) Always look for user-level features (general preferences from null-plan browsing)
        general_doc = fs.find_one({
            "type": "user_features",
            "user_id": user_id,
            "plan_id": None,
        })
        if general_doc:
            print(f"[FEATURE_STORE] Found user-level features for user={user_id}")

        # 2) If plan_id is provided, also look for plan-specific features
        if plan_id:
            plan_doc = fs.find_one({
                "type": "plan_features",
                "user_id": user_id,
                "plan_id": plan_id,
            })
            if plan_doc:
                print(f"[FEATURE_STORE] Found plan-specific features for user={user_id}, plan={plan_id}")

    except Exception as e:
        print(f"[WARN] feature_store lookup failed for {user_id}: {e}")
        return user_info

    if not general_doc and not plan_doc:
        print(f"[FEATURE_STORE] No learned features found for user={user_id}, plan_id={plan_id}")
        user_info["learned_general_wants"] = ""
        user_info["learned_general_weights"] = ""
        user_info["learned_plan_wants"] = ""
        user_info["learned_plan_weights"] = ""
        user_info["has_learned_features"] = False
        return user_info

    applied = []
    user_info["has_learned_features"] = True

    # =====================================================================
    # Read learned_general_wants/weights from user_features doc
    # =====================================================================
    if general_doc and general_doc.get("learned_general_wants", "").strip():
        user_info["learned_general_wants"] = general_doc["learned_general_wants"]
        user_info["learned_general_weights"] = general_doc.get("learned_general_weights", "")
        tag_count = len(general_doc["learned_general_wants"].split('|'))
        applied.append(f"learned_general_wants={tag_count} tags")
        print(f"[VARLEN_CHECK] learned_general_wants: {user_info['learned_general_wants'][:80]}...")
    else:
        user_info["learned_general_wants"] = ""
        user_info["learned_general_weights"] = ""

    # =====================================================================
    # Read learned_plan_wants/weights from plan_features doc
    # =====================================================================
    if plan_doc and plan_doc.get("learned_plan_wants", "").strip():
        user_info["learned_plan_wants"] = plan_doc["learned_plan_wants"]
        user_info["learned_plan_weights"] = plan_doc.get("learned_plan_weights", "")
        tag_count = len(plan_doc["learned_plan_wants"].split('|'))
        applied.append(f"learned_plan_wants={tag_count} tags")
        print(f"[VARLEN_CHECK] learned_plan_wants: {user_info['learned_plan_wants'][:80]}...")
    else:
        user_info["learned_plan_wants"] = ""
        user_info["learned_plan_weights"] = ""

    if applied:
        sources = []
        if general_doc:
            sources.append("user_features")
        if plan_doc:
            sources.append(f"plan_features(plan_id={plan_id})")
        print(f"[FEATURE_STORE] Applied learned prefs from {' + '.join(sources)}: {', '.join(applied)}")
    else:
        print(f"[FEATURE_STORE] Feature store docs found but no learned features present")

    return user_info


# ==========================================================
#  Thompson Sampling slot allocation
# ==========================================================
def _resolve_poi_wants_tags(poi_tags_str: str, poi_category: str) -> set:
    """Extract the set of wants-feature tags that a POI matches.

    Combines the POI's VarLen ``poi_tags`` with the category mapping used
    by the aggregator so the same tag vocabulary is used for matching.
    """
    tags = set()
    if poi_tags_str:
        for t in poi_tags_str.split("|"):
            t = t.strip()
            if t:
                tags.add(t)
    # Also map the POI's display category through the aggregator's taxonomy
    cat_key = normalise_category(poi_category) if poi_category else None
    if cat_key:
        if cat_key in CATEGORY_TO_WANTS:
            tags.update(CATEGORY_TO_WANTS[cat_key])
        elif cat_key in VALID_WANTS_FEATURES:
            tags.add(cat_key)
    return tags


def thompson_resample(
    results: list[dict],
    candidates_df,
    fs_doc: dict | None,
    epsilon: float = THOMPSON_EPSILON,
    top_k: int = 50,
) -> list[dict]:
    """Re-rank ensemble results using Thompson Sampling on per-tag Beta posteriors.

    For each candidate POI, a Thompson-sampled tag affinity is computed by
    drawing from the Beta posterior of each matching user-preference tag and
    averaging.  The final slot score blends the deterministic ensemble
    prediction with the stochastic affinity:

        slot_score = (1 - epsilon) × ensemble_score + epsilon × thompson_affinity

    This directs exploration toward POIs whose tags the system is uncertain
    about, rather than wasting exploration budget on uniform random samples.

    Parameters
    ----------
    results : list[dict]
        Ranked results from the ensemble (must contain ``place_id`` and
        ``prediction``).
    candidates_df : DataFrame
        Full candidate set with ``osm_id``, ``poi_tags``, ``category``.
    fs_doc : dict or None
        The user's ``feature_store`` document.  Must contain
        ``wants_beta_alpha`` and ``wants_beta_beta`` (true posterior
        parameters).  If None, returns results unchanged.
    epsilon : float
        Exploration weight in [0, 1].
    top_k : int
        Number of slots to fill.

    Returns
    -------
    list[dict]
        Re-ranked results with ``thompson_affinity`` added to each item.
    """
    if not fs_doc or epsilon <= 0:
        return results[:top_k]

    stored_alpha = fs_doc.get("wants_beta_alpha", {})
    stored_beta = fs_doc.get("wants_beta_beta", {})

    if not stored_alpha:
        return results[:top_k]

    # Build per-tag Beta posteriors directly from stored α/β evidence counts.
    # The prior (BETA_PRIOR_ALPHA, BETA_PRIOR_BETA) is added here so that
    # feature_store stores only the observed evidence, not the prior.
    wants_posteriors: dict[str, tuple[float, float]] = {}
    for tag, obs_alpha in stored_alpha.items():
        obs_beta = stored_beta.get(tag, 0.0)
        wants_posteriors[tag] = (
            BETA_PRIOR_ALPHA + obs_alpha,
            BETA_PRIOR_BETA + obs_beta,
        )

    # Build lookup: place_id → poi_tags set
    poi_tags_lookup: dict[str, set] = {}
    for _, row in candidates_df.iterrows():
        pid = str(row.get("osm_id", ""))
        poi_tags_lookup[pid] = _resolve_poi_wants_tags(
            str(row.get("poi_tags", "")),
            str(row.get("category", "")),
        )

    # Sample and blend
    resampled = []
    for item in results:
        pid = str(item["place_id"])
        poi_tags = poi_tags_lookup.get(pid, set())

        # Thompson sample: draw from Beta posterior of each matching tag, average
        samples = []
        for tag in poi_tags:
            if tag in wants_posteriors:
                a, b = wants_posteriors[tag]
                samples.append(np.random.beta(a, b))

        if samples:
            thompson_affinity = float(np.mean(samples))
        else:
            # POI matches no tracked tags → neutral affinity
            thompson_affinity = 0.5

        # Normalize ensemble score to [0, 1] range (predictions are 1-5)
        norm_prediction = (item["prediction"] - 1.0) / 4.0 if item["prediction"] > 0 else 0.0

        slot_score = (1.0 - epsilon) * norm_prediction + epsilon * thompson_affinity

        resampled.append({
            **item,
            "thompson_affinity": round(thompson_affinity, 4),
            "slot_score": round(slot_score, 4),
        })

    # Sort by slot_score descending
    resampled.sort(key=lambda r: r["slot_score"], reverse=True)
    return resampled[:top_k]


# ==========================================================
#  RECOMMENDED FEED (FIXED)
# ==========================================================
class RecommendedRequest(BaseModel):
    """Body model for POST /api/feed/recommended — avoids URL-length limits for exclude_ids."""
    user_id: str
    city: str
    travel_date: str | None = None
    travel_end_date: str | None = None
    plan_id: str | None = None
    random_sample_count: int | None = None
    limit: int | None = 50
    exclude_ids: str | None = None

@app.post("/api/feed/recommended")
def post_recommended(body: RecommendedRequest):
    """POST variant — reads all params from JSON body to avoid URL-length limits."""
    return get_recommended(
        user_id=body.user_id,
        city=body.city,
        travel_date=body.travel_date,
        travel_end_date=body.travel_end_date,
        plan_id=body.plan_id,
        random_sample_count=body.random_sample_count,
        limit=body.limit if body.limit is not None else 50,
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
    limit: int = Query(50, description="Max number of ranked POIs to return"),
    exclude_ids: str = Query(None, description="Comma-separated place IDs to exclude (already seen by client)"),
):
    """
    Fully context-aware, DeepFM-compatible recommendation endpoint.
    This version passes EVERY required feature to the model.

    When *plan_id* is provided, per-plan learned preferences take priority.
    When absent, falls back to user-level general preferences.

    Context rules:
      - With travel_date:  destination city on the planned trip date (Planning Phase)
      - Without travel_date: destination city today (In-Destination / general browsing)
    """

    print("🍉"*100) # EMOJI FOR DEBUGGING 

    # --- Load user from PostgreSQL (with CSV fallback) ---
    user_info = load_user_for_recommendation(user_id, plan_id=plan_id)
    if user_info is None:
        raise HTTPException(status_code=404, detail=f"User '{user_id}' not found")

    # --- Expand 8 swipe cards → 71 fine-grained wants_* (for PostgreSQL users) ---
    user_info = expand_swipe_preferences(user_info)
    
    # --- Apply learned preferences from feature_store ---
    user_info = apply_learned_features(user_info, user_id, plan_id=plan_id)
    
    # --- Build VarLen travel_plan_onboarding_wants from binary wants_* flags ---
    # This converts PostgreSQL boolean columns to DeepFM VarLen format
    user_info = build_travel_plan_onboarding_wants_varlen(user_info)
    
    # --- FEATURE VERIFICATION: Check what DeepFM will receive ---
    print("\n" + "="*80)
    print("[DEEPFM INPUT VERIFICATION]")
    print("="*80)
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
    print("="*80 + "\n")

    # --- Convert travel date (default to today for general / in-destination browsing) ---
    effective_travel_date = travel_date or datetime.now().date().isoformat()
    try:
        date_obj = datetime.fromisoformat(effective_travel_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid travel_date format")

    # --- Determine season + time ---
    hour = datetime.now().hour
    season = determine_season(date_obj)
    time_of_day = determine_time_of_day(hour)

    # --- Weather ---
    # For date ranges (multi-day trips), use the monthly average so the model
    # gets a general climate signal rather than one arbitrary day's forecast.
    # For single-day selections, use the specific day's weather.
    is_date_range = (
        travel_end_date
        and travel_end_date != effective_travel_date
    )
    try:
        if is_date_range:
            weather, temp = get_openmeteo_average(city, date_obj.month)
            if weather is None:
                weather, temp = "Clear", 16.0
            print(f"[WEATHER] Date range detected ({effective_travel_date} → {travel_end_date}). "
                  f"Using monthly average: {weather}, {temp:.1f}°C")
        else:
            weather, temp = get_weather_for_date(city, effective_travel_date)
    except Exception:
        weather, temp = "Clear", 16.0

    # --- Events ---
    # For date ranges, fetch events across all days with proportional limits.
    # e.g., 50 events / 10 days = 5 events per day, then combine top results.
    try:
        events = fetch_events_with_fallback(
            city=city,
            travel_date=effective_travel_date,
            travel_end_date=travel_end_date if is_date_range else None,
            event_limit=50  # Total events across all days
        )
    except Exception as e:
        print(f"[WARN] Event fetching failed: {e}")
        events = pd.DataFrame()

    # --- Build FULL CONTEXT (DeepFM Compatible) ---
    context = {
        "season": season,
        "hour": hour,
        "time_of_day": time_of_day,
        "weather_condition": weather,
        "temperature": temp,
    }

    # ======================================================
    # LOAD PLACES AND PREPARE CANDIDATES
    # ======================================================
    places = load_places()

    # Only consider places in the city
    candidates = places[places["city"].str.lower() == city.lower()].copy()
    if candidates.empty:
        raise HTTPException(status_code=404, detail=f"No places found in {city}")

    # Filter out places already in the user's tripbag or scheduled in the plan
    excluded_ids = load_excluded_place_ids(user_id, plan_id=plan_id)
    if excluded_ids:
        before = len(candidates)
        candidates = candidates[~candidates["osm_id"].isin(excluded_ids)]
        print(f"[FILTER] Removed {before - len(candidates)} already-saved/scheduled places. {len(candidates)} candidates remain.")

    # Filter out client-supplied exclude_ids (already-seen POIs for infinite scroll)
    if exclude_ids:
        client_exclude = [eid.strip() for eid in exclude_ids.split(",") if eid.strip()]
        if client_exclude:
            before = len(candidates)
            # Check how many of the exclude IDs actually exist in candidates
            matching = candidates[candidates["osm_id"].isin(client_exclude)]
            candidates = candidates[~candidates["osm_id"].isin(client_exclude)]
    else:
        pass


    # ======================================================
    # SELECT REQUIRED COLUMNS FOR DEEPFM
    # ======================================================
    # VarLen features (poi_tags, poi_cuisines) are already in the DataFrame
    # from load_places() - no need to generate from binary columns
    required_place_columns = [
        "osm_id", "name", "category", "city",
        "latitude", "longitude",
        "popularity_score", "poi_tags", "poi_cuisines"
    ]
    
    candidates = candidates[required_place_columns]
    
    # Fill missing values
    candidates["name"] = candidates["name"].fillna("Unknown Place")
    candidates["category"] = candidates["category"].fillna("unknown")
    candidates["city"] = candidates["city"].fillna("unknown")
    candidates["poi_tags"] = candidates["poi_tags"].fillna("")
    candidates["poi_cuisines"] = candidates["poi_cuisines"].fillna("")

    # Ensure one candidate row per POI id (defensive against duplicate source rows)
    before_dedupe = len(candidates)
    candidates = candidates.drop_duplicates(subset=["osm_id"], keep="first")
    if len(candidates) < before_dedupe:
        print(f"[DEDUP] Dropped {before_dedupe - len(candidates)} duplicate candidate rows by osm_id")

    # ======================================================
    # COLD START DETECTION: Fallback to popularity ranking
    # ======================================================
    has_learned = user_info.get("has_learned_features", False)
    has_plan_prefs = user_info.get("travel_plan_onboarding_wants", "").strip() != ""
    has_learned_prefs = (
        user_info.get("learned_general_wants", "").strip() != ""
        or user_info.get("learned_plan_wants", "").strip() != ""
    )
    
    is_cold_start = not has_learned and not has_plan_prefs and not has_learned_prefs

    # Thompson Sampling pool size: score more candidates than needed so the
    # stochastic resampling has a wider pool to draw exploration picks from.
    n_random = random_sample_count if random_sample_count is not None else DEFAULT_RANDOM_SAMPLE_COUNT
    ranked_limit = max(limit - n_random, 1)  # at least 1 ranked result
    thompson_pool_size = min(limit * 2, len(candidates)) if not is_cold_start else ranked_limit

    if is_cold_start:
        print("\n" + "!"*80)
        print("[COLD START DETECTED]")
        print("!"*80)
        print(f"User {user_id} has no learned features or plan preferences.")
        print("Falling back to POPULARITY-BASED ranking (no DeepFM).")
        print("!"*80 + "\n")
        
        # Sort by popularity_score instead of using DeepFM
        candidates_sorted = candidates.sort_values(
            "popularity_score", ascending=False
        ).head(ranked_limit)
        
        # Build results in same format as DeepFM output
        results = []
        for idx, row in candidates_sorted.iterrows():
            results.append({
                "place_id": row["osm_id"],
                "name": row["name"],
                "category": row["category"],
                "city": row["city"],
                "prediction": float(row["popularity_score"]) * 5.0,  # Scale to 1-5 range
                "poi_tags": row.get("poi_tags", ""),
                "poi_cuisines": row.get("poi_cuisines", ""),
                "popularity_score": row["popularity_score"],
                "tag_match_ratio": 0.0,  # No matching for cold start
                "weighted_match_score": 0.0,
            })
    else:
        # ======================================================
        # RANK CANDIDATES USING ENSEMBLE (DeepFM + XGBoost)
        # ======================================================
        behavioral = {}  
        if predictor is not None:
            # --- Ensemble mode: fetch behavioral features for XGBoost ---
            print("\n" + "="*80)
            print("[ENSEMBLE RANKING] DeepFM + XGBoost")
            print("="*80)
            print(f"Alpha = {predictor.alpha:.2f} (DeepFM={predictor.alpha:.0%}, XGBoost={1-predictor.alpha:.0%})")
            if has_plan_prefs:
                print(f"  DeepFM: Onboarding preferences: {len(user_info['travel_plan_onboarding_wants'].split('|'))} tags")
            if user_info.get("learned_general_wants", "").strip():
                print(f"  DeepFM: Learned general preferences: {len(user_info['learned_general_wants'].split('|'))} tags")
            if user_info.get("learned_plan_wants", "").strip():
                print(f"  DeepFM: Learned plan preferences: {len(user_info['learned_plan_wants'].split('|'))} tags")
            print("="*80 + "\n")

            # Fetch user behavioral snapshot from feature_store for XGBoost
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
                    print(f"[XGB] No behavioral features for user {user_id} — using defaults")

                # Load global POI CTR
                place_ids = candidates["osm_id"].astype(str).tolist()
                poi_stats = db["poi_behavioral_stats"].find(
                    {"place_id": {"$in": place_ids}},
                    {"place_id": 1, "global_poi_ctr": 1},
                )
                for stat in poi_stats:
                    poi_ctr_lookup[stat["place_id"]] = stat.get("global_poi_ctr", 0.0)
                print(f"[XGB] Loaded POI CTR for {len(poi_ctr_lookup)} places")
            except Exception as e:
                print(f"[WARN] Failed to load behavioral/POI features: {e}")

            results = predictor.rank_candidates(
                user_info=user_info,
                candidates_df=candidates,
                behavioral=behavioral,
                context=context,
                poi_ctr_lookup=poi_ctr_lookup,
                top_k=thompson_pool_size,
                compute_tag_matching=True,
            )
        else:
            # --- DeepFM-only fallback ---
            print("\n" + "="*80)
            print("[DEEPFM RANKING] (no XGBoost available)")
            print("="*80)
            if has_plan_prefs:
                print(f"  Onboarding preferences (PostgreSQL): {len(user_info['travel_plan_onboarding_wants'].split('|'))} tags")
            if user_info.get("learned_general_wants", "").strip():
                print(f"  Learned general preferences (MongoDB): {len(user_info['learned_general_wants'].split('|'))} tags")
            if user_info.get("learned_plan_wants", "").strip():
                print(f"  Learned plan preferences (MongoDB): {len(user_info['learned_plan_wants'].split('|'))} tags")
            print("="*80 + "\n")

            results = deepfm_only.rank_candidates(
                user_info=user_info,
                candidates_df=candidates,
                context=context,
                top_k=thompson_pool_size,
                compute_tag_matching=True,
            )

        # ==================================================
        # EVENT BOOST: Apply before Thompson sampling so event-relevant
        # POIs can be promoted into the final selection pool
        # ==================================================
        results = apply_event_boost(
            results=results,
            candidates_df=candidates,
            events_df=events,
        )

        # THOMPSON SAMPLING: Directed exploration via Beta posteriors
        # Use plan-specific posteriors when plan_id exists, fall back to user-level
        fs_doc_for_thompson = None
        try:
            db = get_mongo_db()
            if plan_id:
                fs_doc_for_thompson = db["feature_store"].find_one({
                    "type": "plan_features",
                    "user_id": user_id,
                    "plan_id": plan_id,
                })
                if fs_doc_for_thompson:
                    print(f"[THOMPSON] Using plan_features for plan {plan_id}")
            if fs_doc_for_thompson is None:
                fs_doc_for_thompson = behavioral if behavioral else db["feature_store"].find_one({
                    "type": "user_features",
                    "user_id": user_id,
                    "plan_id": None,
                })
                if fs_doc_for_thompson:
                    print(f"[THOMPSON] Using user_features (general browsing)")
        except Exception:
            fs_doc_for_thompson = None

        results = thompson_resample(
            results=results,
            candidates_df=candidates,
            fs_doc=fs_doc_for_thompson,
            epsilon=THOMPSON_EPSILON,
            top_k=limit,
        )

    # Defensive dedupe: guarantee unique place_ids in final response order
    results = dedupe_ranked_results(results)

    # ======================================================
    # MINIMAL RESPONSE: Only return place_id and scores
    # Backend will fetch all POI details from PostgreSQL
    # ======================================================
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

    # ======================================================
    # BUILD USER FEATURES SNAPSHOT FOR LOGGING
    # Include VarLen features for fine-tuning data generation
    # ======================================================
    user_features_snapshot = {
        "user_id": user_id,
        "age": user_info.get("age"),
        "price_sensitivity": user_info.get("price_sensitivity"),
        # VarLen features
        "travel_plan_onboarding_wants": user_info.get("travel_plan_onboarding_wants", ""),
        "learned_general_wants": user_info.get("learned_general_wants", ""),
        "learned_general_weights": user_info.get("learned_general_weights", ""),
        "learned_plan_wants": user_info.get("learned_plan_wants", ""),
        "learned_plan_weights": user_info.get("learned_plan_weights", ""),
        # Metadata
        "has_learned_features": user_info.get("has_learned_features", False),
        "is_cold_start": is_cold_start,
        "ranking_method": "popularity" if is_cold_start else ("ensemble" if predictor is not None else "deepfm"),
    }

    # ======================================================
    # RETURN RESPONSE (minimal - backend fetches POI details)
    # ======================================================
    # Summarise active events for the response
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
        "travel_date": effective_travel_date,   # resolved date (today if none supplied)
        "context_used": context,
        "events": {
            "count": event_count,
            "categories": active_event_categories,
        },
        "user_features": user_features_snapshot,  # for recommendation_logs
        "recommendations": minimal_results,
    }


# ==========================================================
#  NEARBY
# ==========================================================
@app.get("/api/feed/nearby")
def get_nearby(city: str):
    places = load_places()
    subset = places[places["city"].str.lower() == city.lower()].sample(
        n=min(10, len(places))
    )
    return sanitize_df(subset).to_dict(orient="records")

# ==========================================================
#  DESTINATION DETAILS
# ==========================================================
@app.get("/api/destination/details")
def get_destination_details(place_id: str):
    places = load_places()
    place = places[places["osm_id"].astype(str) == str(place_id)]

    if place.empty:
        raise HTTPException(404, "Place not found")
    return sanitize_df(place).iloc[0].to_dict()

@app.get("/api/destination/related")
def get_related_destinations(category: str, city: str):
    """Return related places by category & city using VarLen tags."""
    places = load_places()
    
    # Filter by city
    city_places = places[places["city"].str.lower() == city.lower()].copy()
    
    if city_places.empty:
        raise HTTPException(404, f"No places found in {city}")
    
    # Search in poi_tags, poi_cuisines, and category
    category_lower = category.lower()
    
    def matches_category(row):
        # Check tags
        tags_str = str(row.get('poi_tags', '')).lower()
        if category_lower in tags_str:
            return True
        # Check cuisines
        cuisines_str = str(row.get('poi_cuisines', '')).lower()
        if category_lower in cuisines_str:
            return True
        # Check category fields
        if category_lower in str(row.get('category', '')).lower():
            return True
        return False
    
    filtered = city_places[city_places.apply(matches_category, axis=1)]
    
    if filtered.empty:
        raise HTTPException(404, f"No related destinations for '{category}' in {city}")
    
    # Sample up to 5 results
    subset = filtered.sample(n=min(5, len(filtered)))
    
    return sanitize_df(subset).to_dict(orient="records")

# ==========================================================
#  DESTINATION SCORE
# ==========================================================
@app.get("/api/destination/recommendation_score")
def get_recommendation_score(
    user_id: str,
    place_id: str,
    travel_date: str = Query(None, description="ISO date for destination context (e.g. '2026-07-15'); defaults to today"),
):
    # Load user from PostgreSQL with CSV fallback
    user_info = load_user_for_recommendation(user_id)
    places = load_places()

    p = places[places["osm_id"].astype(str) == str(place_id)]

    if user_info is None or p.empty:
        raise HTTPException(404, "User or place not found")

    # --- Derive destination context from travel_date + place city ---
    # Context must reflect the DESTINATION on the planned trip date,
    # not the server's current location or time.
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
        weather_condition, temperature = "Clear", 16.0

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
    """Simple keyword search for POIs."""
    places = load_places()
    matches = places[
        (places["city"].str.lower() == city.lower())
        & (places["name"].str.lower().str.contains(keyword.lower()))
    ]
    if matches.empty:
        raise HTTPException(status_code=404, detail="No matching destinations found")
    return sanitize_df(matches.head(10)).to_dict(orient="records")

# ==========================================================
#  Smart Recommendation in Tripbag
# ==========================================================

# need from backend
# POST /api/tripbag/smart_recommend
# Content-Type: application/json

# {
#   "user_id": "u0001",
#   "saved_places": ["google_123", "osm_567"]
# }

@app.post("/api/tripbag/smart_recommend")
@limiter.limit("10/minute")
def smart_recommend(request: Request, data: dict = Body(...)):
    """
    Recommend additional destinations based on trip bag items.
    Two-stage hybrid approach:
    1. Content-based filtering (tag similarity + proximity)
    2. DeepFM collaborative filtering with real-time context
    
    Improvements:
    - Radius-based pre-filtering for efficiency
    - Adaptive proximity decay based on saved place spread
    - BallTree spatial indexing for O(n log m) distance calculations
    """

    user_id = data.get("user_id")
    saved_place_ids = data.get("saved_places", [])
    travel_date = data.get("travel_date")
    plan_id = data.get("plan_id")  # optional — per-plan learned preferences
    max_radius_km = data.get("max_radius_km", 5.0)  # Configurable radius

    if not user_id or not saved_place_ids:
        raise HTTPException(400, "Missing user_id or saved_places")

    # --- Load data ---
    places = load_places()

    # --- Load user from PostgreSQL with CSV fallback ---
    user_info = load_user_for_recommendation(user_id, plan_id=plan_id)
    if user_info is None:
        raise HTTPException(404, "User not found")

    # --- Expand 8 swipe cards → 71 fine-grained wants_* (for PostgreSQL users) ---
    user_info = expand_swipe_preferences(user_info)
    # --- Apply learned preferences from feature_store ---
    user_info = apply_learned_features(user_info, user_id, plan_id=plan_id)

    # --- Validate saved places ---
    saved_places = places[places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids])]
    if saved_places.empty:
        raise HTTPException(404, "Saved POIs not found")

    user_city = saved_places.iloc[0]["city"]

    # =====================================================
    # CONTEXT GENERATION (not hardcoded anymore)
    # =====================================================
    try:
        date_obj = datetime.fromisoformat(travel_date) if travel_date else datetime.now()
    except Exception:
        date_obj = datetime.now()

    season = determine_season(date_obj)
    hour = datetime.now().hour
    time_of_day = determine_time_of_day(hour)

    # Weather
    try:
        weather_condition, temperature = get_weather_for_date(user_city, date_obj.date().isoformat())
    except Exception:
        weather_condition, temperature = "Clear", 18.0

    context = {
        "weather_condition": weather_condition,
        "season": season,
        "temperature": temperature,
        "hour": hour,
        "time_of_day": time_of_day,
    }

    # =====================================================
    # RADIUS-BASED PRE-FILTERING (Vectorized with BallTree)
    # =====================================================
    saved_coords = np.array([(float(p["latitude"]), float(p["longitude"])) for _, p in saved_places.iterrows()], dtype=np.float64)
    saved_coords_rad = np.radians(saved_coords)

    candidates = places[
        (places["city"] == user_city) &
        (~places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids]))
    ].copy()

    if candidates.empty:
        raise HTTPException(404, f"No candidates in {user_city}")

    # Build BallTree with haversine metric for vectorized distance queries
    tree = BallTree(saved_coords_rad, metric='haversine')

    # Convert max_radius_km to radians (Earth radius ≈ 6371 km)
    EARTH_RADIUS_KM = 6371.0
    radius_radians = max_radius_km / EARTH_RADIUS_KM

    # Query: for each candidate, find if ANY saved place is within radius
    candidate_coords_rad = np.radians(candidates[['latitude', 'longitude']].values.astype(np.float64))
    distances, indices = tree.query(candidate_coords_rad, k=1)

    # distances are in radians, convert to km
    distances_km = distances.flatten() * EARTH_RADIUS_KM

    # Keep only candidates within radius of at least one saved place
    candidates = candidates[distances_km <= max_radius_km].copy()

    if candidates.empty:
        raise HTTPException(404, f"No candidates within {max_radius_km}km of saved places")

    # =====================================================
    # ADAPTIVE PROXIMITY DECAY (Vectorized)
    # =====================================================
    # Calculate spread of saved places to determine appropriate proximity scale
    if len(saved_coords) > 1:
        # Use BallTree to compute pairwise distances between saved places
        tree_saved = BallTree(saved_coords_rad, metric='haversine')
        # Query k=n to get all pairwise distances
        distances_rad, _ = tree_saved.query(saved_coords_rad, k=len(saved_coords))
        # Convert from radians to km, take max distance
        distances_km = distances_rad[:, -1] * EARTH_RADIUS_KM
        typical_range = np.max(distances_km)
        proximity_scale = max(typical_range * 1.5, 2.0)  # At least 2km scale
    else:
        proximity_scale = 5.0  # Default for single saved place
    
    # =====================================================
    # TAG SIMILARITY WITH VARLEN FORMAT
    # =====================================================
    # Extract all unique tags from saved places
    saved_tags_set = set()
    for _, place in saved_places.iterrows():
        tags_str = str(place.get('poi_tags', ''))
        cuisines_str = str(place.get('poi_cuisines', ''))
        if tags_str:
            saved_tags_set.update(tags_str.split('|'))
        if cuisines_str:
            saved_tags_set.update(cuisines_str.split('|'))
    
    saved_tags_set = {t.strip() for t in saved_tags_set if t.strip()}
    
    # FULLY VECTORIZED: Distance calculation for all candidates at once using BallTree
    cand_coords = candidates[['latitude', 'longitude']].values.astype(np.float64)
    cand_coords_rad = np.radians(cand_coords)

    # Use BallTree to compute distances from each candidate to all saved places
    tree_saved = BallTree(saved_coords_rad, metric='haversine')
    distances_rad, _ = tree_saved.query(cand_coords_rad, k=len(saved_coords))
    distances_km = distances_rad * EARTH_RADIUS_KM

    # Calculate average distance from each candidate to all saved places
    avg_distances = np.mean(distances_km, axis=1)
    candidates['avg_distance_km'] = avg_distances
    
    # Compute tag similarity and proximity for each candidate
    similarities = []
    for idx, cand in candidates.iterrows():
        # Tag similarity (Jaccard-style overlap with saved places)
        cand_tags_str = str(cand.get('poi_tags', ''))
        cand_cuisines_str = str(cand.get('poi_cuisines', ''))
        cand_tags_set = set()
        if cand_tags_str:
            cand_tags_set.update(cand_tags_str.split('|'))
        if cand_cuisines_str:
            cand_tags_set.update(cand_cuisines_str.split('|'))
        cand_tags_set = {t.strip() for t in cand_tags_set if t.strip()}
        
        # Calculate Jaccard similarity
        if saved_tags_set and cand_tags_set:
            intersection = len(saved_tags_set & cand_tags_set)
            union = len(saved_tags_set | cand_tags_set)
            tag_similarity = intersection / union if union > 0 else 0
        else:
            tag_similarity = 0

        # Adaptive proximity similarity
        proximity = max(0, 1 - cand['avg_distance_km'] / proximity_scale)

        # Hybrid similarity (70% tags, 30% proximity)
        similarity = tag_similarity * 0.7 + proximity * 0.3
        similarities.append(similarity)

    candidates["similarity_score"] = similarities

    # =====================================================
    # TWO-STAGE RANKING: Content-based → Collaborative filtering
    # =====================================================
    # Stage 1: Select top 10 by content-based similarity
    top_candidates = candidates.nlargest(10, "similarity_score")
    
    if top_candidates.empty:
        raise HTTPException(404, "No suitable recommendations found")

    # Stage 2: Re-rank with DeepFM using real-time context
    deepfm = predictor.deepfm if predictor is not None else deepfm_only
    ranked = deepfm.rank_candidates(
        user_info=user_info,
        candidates_df=top_candidates,
        context=context,
        top_k=5,
        compute_tag_matching=True
    )

    return {
        "user_id": user_id,
        "tripbag": saved_place_ids,
        "context_used": context,
        "algorithm_params": {
            "max_radius_km": max_radius_km,
            "proximity_scale_km": round(proximity_scale, 2),
            "candidates_considered": len(candidates),
            "saved_tags_count": len(saved_tags_set),
            "similarity_method": "jaccard"
        },
        "recommendations": ranked,
    }


# ==========================================================
#  Co-occurrence recommendations ("Others also added")
# ==========================================================
@app.post("/api/tripbag/also_added")
def also_added(data: dict = Body(...)):
    """Recommend places that frequently co-occur in other users' tripbags.

    Uses cross-user tripbag_add session data to find places that are
    commonly saved together with the caller's saved places.  Candidates
    are drawn from the entire city (no radius filter) since the
    co-occurrence signal itself acts as the relevance filter.

    Results are re-ranked by DeepFM with real-time context.

    Body::

        {
            "user_id": "u0001",
            "saved_places": ["osm_123", "osm_456"],
            "travel_date": "2026-03-15"   // optional
        }
    """
    user_id = data.get("user_id")
    saved_place_ids = data.get("saved_places", [])
    travel_date = data.get("travel_date")
    plan_id = data.get("plan_id")  # optional — per-plan learned preferences

    if not user_id or not saved_place_ids:
        raise HTTPException(400, "Missing user_id or saved_places")

    # --- Load co-occurrence data ---
    try:
        db = get_mongo_db()
        cooc_doc = db["place_cooccurrence"].find_one(
            {"type": "place_cooccurrence"}
        )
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

    # --- Load user + places ---
    places = load_places()

    # --- Load user from PostgreSQL with CSV fallback ---
    user_info = load_user_for_recommendation(user_id, plan_id=plan_id)
    if user_info is None:
        raise HTTPException(404, "User not found")
    user_info = expand_swipe_preferences(user_info)
    user_info = apply_learned_features(user_info, user_id, plan_id=plan_id)

    # --- Determine city from saved places ---
    saved_places = places[
        places["osm_id"].astype(str).isin([str(x) for x in saved_place_ids])
    ]
    if saved_places.empty:
        raise HTTPException(404, "Saved POIs not found")
    user_city = saved_places.iloc[0]["city"]

    # --- All city candidates (no radius filter) ---
    city_candidates = places[
        (places["city"] == user_city)
        & (~places["osm_id"].astype(str).isin(
            [str(x) for x in saved_place_ids]
        ))
    ].copy()

    # --- Score by co-occurrence ---
    cooc_scores = []
    for _, cand in city_candidates.iterrows():
        cand_id = str(cand.get("osm_id", ""))
        score = sum(
            cooccurrence.get(str(sid), {}).get(cand_id, 0)
            for sid in saved_place_ids
        )
        cooc_scores.append(score)

    city_candidates["cooc_score"] = cooc_scores

    # Only keep places that actually co-occur
    cooc_hits = city_candidates[city_candidates["cooc_score"] > 0]

    if cooc_hits.empty:
        return {
            "user_id": user_id,
            "tripbag": saved_place_ids,
            "recommendations": [],
            "message": "No co-occurring places found for these saved places",
        }

    # --- Context for DeepFM re-rank ---
    try:
        date_obj = (
            datetime.fromisoformat(travel_date) if travel_date
            else datetime.now()
        )
    except Exception:
        date_obj = datetime.now()

    season = determine_season(date_obj)
    hour = datetime.now().hour

    try:
        weather_condition, temperature = get_weather_for_date(
            user_city, date_obj.date().isoformat()
        )
    except Exception:
        weather_condition, temperature = "Clear", 18.0

    context = {
        "weather_condition": weather_condition,
        "season": season,
        "temperature": temperature,
        "hour": hour,
        "time_of_day": determine_time_of_day(hour),
    }

    # --- Re-rank top co-occurring candidates with DeepFM ---
    deepfm = predictor.deepfm if predictor is not None else deepfm_only
    top_cooc = cooc_hits.nlargest(10, "cooc_score")
    ranked = deepfm.rank_candidates(
        user_info=user_info,
        candidates_df=top_cooc,
        context=context,
        top_k=5,
        compute_tag_matching=True,
    )

    return {
        "user_id": user_id,
        "tripbag": saved_place_ids,
        "context_used": context,
        "cooccurrence_places_tracked": len(cooccurrence),
        "recommendations": ranked,
    }


# ==========================================================
#  Onboarding
# ==========================================================

@app.post("/api/user/onboarding")
def user_onboarding(data: dict = Body(...)):
    """
    Save user onboarding preferences.
    Currently mocked — would normally insert into DB.
    """
    user_id = data.get("user_id", "new_user")
    preferences = data.get("preferences", [])
    print(f"[INFO] Onboarding received for {user_id}: {preferences}")
    return {"status": "success", "user_id": user_id, "preferences": preferences}


# ==========================================================
#  FEATURE AGGREGATION (trigger from cron / admin)
# ==========================================================
@app.post("/api/features/aggregate")
def trigger_aggregation(data: dict = Body({})):
    """Recompute feature_store for one user or all users.

    Body examples::

        {"user_id": "u0001"}                        # user-level + all plans
        {"user_id": "u0001", "plan_id": "plan_xyz"} # single plan only
        {}                                           # all users + all plans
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
#  ML PIPELINE — background runner endpoints
# ==========================================================

@app.post("/api/ml/aggregation/trigger")
def trigger_aggregation_job():
    """Manually trigger feature aggregation for all users (runs in background)."""
    started = _aggregation_runner.trigger()
    if not started:
        raise HTTPException(status_code=409, detail="Aggregation already running")
    return {"status": "started"}


@app.get("/api/ml/aggregation/status")
def aggregation_job_status():
    """Return current status of the background aggregation job."""
    return _aggregation_runner.get_status()


@app.post("/api/ml/training/trigger")
def trigger_training_job():
    """Manually trigger the full retraining pipeline (runs in background)."""
    started = _training_runner.trigger()
    if not started:
        raise HTTPException(status_code=409, detail="Training already running")
    return {"status": "started"}


@app.get("/api/ml/training/status")
def training_job_status():
    """Return current status of the background training job."""
    return _training_runner.get_status()


# ==========================================================
#  WEATHER-ALERT RECOMMENDATIONS
# ==========================================================

# Weather conditions considered significant enough to trigger special recs
SIGNIFICANT_WEATHER = {"Rain", "Drizzle", "Thunderstorm", "Snow"}
EXTREME_HEAT_THRESHOLD = 35  # °C

# Weather-specific labels for alerts
WEATHER_LABELS = {
    "Rain": [
        "Avoid the rain on {day}",
        "Stay dry on {day}",
        "Indoor plans for rainy {day}",
        "Shelter from the rain on {day}",
    ],
    "Drizzle": [
        "Light rain coming {day}",
        "Drizzly {day} ahead",
        "Keep it covered on {day}",
    ],
    "Thunderstorm": [
        "Thunderstorm warning for {day}",
        "Take cover on {day}",
        "Hunker down on stormy {day}",
        "Storm-proof your {day} plans",
    ],
    "Snow": [
        "Snow day on {day}",
        "Cozy up on snowy {day}",
        "Winter wonderland on {day}",
        "Brave the snow on {day}",
    ],
}

def get_weather_alert_label(weather: str, day_name: str, temp: float = None) -> str:
    """Generate a contextual label for weather alerts."""
    if weather in WEATHER_LABELS:
        import random
        label_template = random.choice(WEATHER_LABELS[weather])
        return label_template.format(day=day_name)
    elif temp is not None and temp >= EXTREME_HEAT_THRESHOLD:
        heat_level = "extreme heat" if temp >= 40 else "scorching heat"
        return f"Beat the {heat_level} on {day_name}"
    return f"Weather alert for {day_name}"

class WeatherAlertRequest(BaseModel):
    user_id: str
    city: str
    start_date: str
    end_date: str
    plan_id: str | None = None

@app.post("/api/feed/weather_alerts")
def get_weather_alert_recommendations(body: WeatherAlertRequest):
    """Return recommendations for days with significant weather events.

    Detects rain, thunderstorms, snow, or extreme heat during the trip dates,
    then runs the model specifically with that weather context and returns
    indoor / weather-appropriate POIs for those days.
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

    required_place_columns = [
        "osm_id", "name", "category", "city",
        "latitude", "longitude",
        "popularity_score", "poi_tags", "poi_cuisines"
    ]
    candidates = candidates[required_place_columns].drop_duplicates(subset=["osm_id"], keep="first")
    candidates["name"] = candidates["name"].fillna("Unknown Place")
    candidates["category"] = candidates["category"].fillna("unknown")
    candidates["city"] = candidates["city"].fillna("unknown")
    candidates["poi_tags"] = candidates["poi_tags"].fillna("")
    candidates["poi_cuisines"] = candidates["poi_cuisines"].fillna("")

    try:
        start = datetime.fromisoformat(body.start_date)
        end = datetime.fromisoformat(body.end_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")

    now = datetime.now()
    alerts = []
    # Track place IDs already recommended so each alert shows different places
    used_place_ids = set()

    # Build lookup for place details from candidates (shared across alerts)
    place_lookup = {
        str(row["osm_id"]): row
        for _, row in candidates.iterrows()
    }

    # Scan each day for significant weather
    current = start
    while current <= end:
        date_str = current.date().isoformat()
        days_ahead = (current - now).days

        weather, temp = None, None
        try:
            weather, temp = get_weather_for_date(body.city, date_str)
        except Exception:
            pass

        is_significant = (
            (weather in SIGNIFICANT_WEATHER) or
            (temp is not None and temp >= EXTREME_HEAT_THRESHOLD)
        )

        if is_significant and days_ahead <= 5:
            # Build context with this specific weather
            season = determine_season(current)
            hour = datetime.now().hour
            context = {
                "season": season,
                "hour": hour,
                "time_of_day": determine_time_of_day(hour),
                "weather_condition": weather,
                "temperature": temp,
            }

            day_name = current.strftime("%A")
            label = get_weather_alert_label(weather, day_name, temp)

            # Exclude places already used by previous alerts
            day_candidates = candidates[~candidates["osm_id"].astype(str).isin(used_place_ids)]
            if day_candidates.empty:
                # All places used up — fall back to full candidates
                day_candidates = candidates

            # Run model with this weather context
            try:
                if predictor is not None:
                    results = predictor.rank_candidates(
                        user_info=user_info,
                        candidates_df=day_candidates,
                        behavioral={},
                        context=context,
                        poi_ctr_lookup={},
                        top_k=6,
                        compute_tag_matching=False,
                    )
                elif deepfm_only is not None:
                    results = deepfm_only.rank_candidates(
                        user_info=user_info,
                        candidates_df=day_candidates,
                        context=context,
                        top_k=6,
                        compute_tag_matching=False,
                    )
                else:
                    results = []
            except Exception as e:
                print(f"[WARN] Weather alert ranking failed for {date_str}: {e}")
                results = []

            if results:
                chosen = results[:6]
                for r in chosen:
                    used_place_ids.add(str(r["place_id"]))
                alerts.append({
                    "date": date_str,
                    "day_name": day_name,
                    "weather": weather,
                    "temperature": temp,
                    "label": label,
                    "recommendations": [
                        {
                            "place_id": r["place_id"],
                            "name": place_lookup.get(str(r["place_id"]), {}).get("name", r.get("name", "")),
                            "category": place_lookup.get(str(r["place_id"]), {}).get("category", r.get("category", "")),
                            "prediction": r["prediction"],
                        }
                        for r in chosen
                    ],
                })

        current = current + timedelta(days=1)

    return {"alerts": alerts}


# ==========================================================
#  ROOT
# ==========================================================
@app.get("/")
def root():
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
