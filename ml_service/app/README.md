# SmartTravel ML Service Application

The ML service application layer that powers AI-driven recommendations and place discovery for the SmartTravel platform.

## Architecture Overview

The `app/` layer encapsulates all business logic for recommendations, user preferences, and POI data access:

```
Dependencies (external to app/)
  ↓
  • model/ (DeepFM, XGBoost predictors)
  • data/data_fetch/ (runtime weather, events)
  • database/ (PostgreSQL, MongoDB)
```

## Module Structure

### Core Modules

#### **`main.py`** — FastAPI application & endpoints
- **Role**: HTTP routing layer; coordinates all services
- **Key Endpoints**:
  - `POST /api/feed/recommended` — Full context-aware DeepFM recommendations
  - `GET /api/feed/nearby` — Random POIs in a city
  - `GET /api/destination/details` — Single POI details
  - `GET /api/destination/related` — Related POIs by category
  - `GET /api/destination/search` — Keyword search
  - `POST /api/tripbag/smart_recommend` — Hybrid content + DeepFM ranking
  - `POST /api/tripbag/also_added` — Co-occurrence recommendations
  - `POST /api/feed/weather_alerts` — Weather-aware recommendations
  - `POST /api/ml/aggregation/trigger` — Trigger feature aggregation job
  - `POST /api/ml/training/trigger` — Trigger model retraining job
- **Global State**:
  - `predictor` — EnsemblePredictor singleton (DeepFM + XGBoost)
  - `deepfm_only` — Fallback DeepFM model
  - `_scheduler` — BackgroundScheduler for aggregation/training
  - `_places_cache` — In-memory POI DataFrame cache

#### **`config.py`** — Centralized configuration (47 tunable parameters)
- **Model Config**: alpha (DeepFM/XGBoost weight), score range (1-5), neutral affinity
- **API Config**: default limits, rate limit retry seconds
- **Weather Config**: fallback values, significant weather conditions, temperature thresholds
- **Recommendation Config**: Thompson sampling epsilon, event boost, random sampling
- **Feature Store Config**: Evidence scoring thresholds, beta-binomial priors
- **Scheduler Config**: Aggregation and training intervals
- All magic numbers centralized -> easy to tune and test

#### **`taxonomy.py`** — Single source of truth for mappings
- **10 UK Cities**: Nottingham, London, Manchester, Birmingham, Edinburgh, Bristol, Glasgow, Liverpool, Leeds, Cardiff
- **8 Swipe Cards** (onboarding) -> **71 wants_* features** (DeepFM model)
  - `wants_chill_cafe` -> cafe, bakery, library, books, casual_dining, sweet
  - `wants_dining_nightlife` -> restaurant, bar, pub, nightclub, fast_food
  - `wants_art_history` -> museum, gallery, historic places
  - `wants_entertainment` -> cinema, theatre, music venue, comedy club
  - `wants_nature` -> park, garden, hiking, viewpoint
  - `wants_shopping` -> mall, shop, bookstore, gift shop
  - `wants_accommodation` -> hotel, hostel, airbnb
  - `wants_attractions` -> theme park, zoo, aquarium, attraction
- **POI Tag Features** (30 sparse): tag_italian, tag_museum, tag_vegetarian, etc.
- **Event -> POI Tag Mappings**: Map event categories to POI tags for boost logic
- **Semantic Mappings**: Connect OSM categories to DeepFM feature space
- **Importers**: Used by model, data fetch, synthetic generation, feature aggregation

#### **`feature_aggregator.py`** — Behavioral feature computation
- **Role**: Reads user clickstream from MongoDB, computes `wants_*` overrides
- **Strategy**: Four-part evidence-based scoring (not naive max normalization)
  1. **Activity Normalization** — Adjusts for user activity level (new/casual vs power users)
  2. **Absolute Thresholding** — Asymptotic curve prevents premature saturation
  3. **High-Intent Overrides** — Only high scores (>0.65) if ≥50% hard actions
  4. **Impression Dampening** — Penalizes consistently-ignored categories
- **Output**: `feature_store` MongoDB collection with per-user learned preferences
- **Runnable**: Can be triggered via API or scheduled background job

### Services Layer (`services/`)

Each service encapsulates domain logic for a specific function. All imported by `main.py`.

#### **`recommendation_service.py`** — Core ranking & boosting logic
- **Cold-start detection**: Identifies users with insufficient behavioral data
- **Event boosting**: Matches event categories to POI tags, applies scaled boost
- **Thompson sampling**: Exploration vs exploitation trade-off using Beta-Binomial
- **Ensemble ranking**: Coordinates DeepFM + XGBoost predictions
- **Functions**:
  - `apply_event_boost()` — Boost POI scores based on active events
  - `thompson_resample()` — Sample candidate pool using Thompson sampling
  - `prepare_candidates()` — Pre-filter and prepare candidates for ranking
  - `rank_cold_start()` — Default ranking for users with no learned preferences
  - `rank_with_ensemble()` — DeepFM + XGBoost fusion ranking

#### **`user_service.py`** — User data loading
- **PostgreSQL loaders**: Load user age, price sensitivity, plan preferences
- **Learned preference merging**: Combine plan preferences with learned behaviors
- **Preference expansion**: Expand 8 swipe-card preferences to 71 wants_* features
- **Exclusions**: Manage excluded places (POIs user has already visited)
- **Functions**:
  - `load_user_from_postgres()` — Fetch basic user info
  - `load_plan_preferences_from_postgres()` — Fetch travel plan wants
  - `load_user_for_recommendation()` — Full user context (age, preferences, plan)
  - `expand_swipe_preferences()` — 8 cards -> 71 fine-grained wants

#### **`place_service.py`** — POI data access
- **CSV-based POI store**: Loads merged training data as pandas DataFrame
- **Search & filtering**: By location, category, name, city
- **Related POIs**: Find similar attractions in same city
- **Details**: Full POI record with all metadata
- **Functions**:
  - `get_nearby()` — Random POIs in a city (for /api/feed/nearby)
  - `get_destination_details()` — Full details by osm_id
  - `get_related_destinations()` — POIs in same category/city
  - `search_destination()` — Keyword search across POI names/descriptions

#### **`tripbag_service.py`** — Saved-place recommendations
- **Two-stage hybrid approach**:
  1. Content-based filtering by tag similarity + proximity to saved places
  2. DeepFM re-ranking of top-K content candidates
- **Proximity weighting**: Adaptive radius based on spread of saved places
- **Co-occurrence analysis**: "Also added" recommendations (users who added X also added Y)
- **Functions**:
  - `smart_recommend()` — Hybrid content + DeepFM for saved places
  - `also_added()` — Co-occurrence-based "people also liked"

#### **`weather_alert_service.py`** — Weather-aware recommendations
- **Weather monitoring**: Tracks days with significant weather (rain, snow, storms)
- **Alert generation**: Creates recommendations for affected days
- **Extreme temperature alerts**: Separate handling for heat/cold
- **Alert labels**: User-friendly messaging with personalized variants
- **Functions**:
  - `get_weather_alerts()` — Fetch weather alerts for trip dates
  - `get_weather_alert_label()` — Generate user-friendly alert message

### Utilities Layer (`utils/`)

Extracted helper functions used across services and main.py.

#### **`context_builder.py`** — Runtime context generation
- **Weather fetching**: Calls runtime data_fetch to get current/forecast weather
- **Season determination**: Maps datetime -> meteorological season
- **Time-of-day**: Maps hour -> morning/afternoon/evening
- **Context composition**: Builds full context dict for DeepFM inference
- **Functions**:
  - `determine_season()` — Meteorological season (winter/spring/summer/autumn)
  - `determine_time_of_day()` — Time category (morning/afternoon/evening)
  - `build_context()` — Composite context with weather, season, time

#### **`response_formatter.py`** — Output formatting
- **Sanitization**: Removes sensitive/internal columns from POI data
- **Deduplication**: Removes duplicate POIs from ranked results
- **Score formatting**: Converts predictions to user-facing scores

### Feature Store Sub-package (`feature_store/`)

Backend for behavioral feature aggregation. Modular design with clear concerns:

#### **`constants.py`** — Tunable parameters
- Event type weights (card_click, tripbag_add, poi_completed, etc.)
- Dwell quality weights
- Feedback rating scale
- Time decay half-life
- Evidence scoring thresholds (activity normalization, intent override, impression dampening)
- Beta-Binomial priors

#### **`event_processor.py`** — Event accumulation
- `EventAccumulator` class: Loops through raw events, bins by category, applies time decay
- Computes weighted preference scores per category

#### **`scoring.py`** — Pure scoring functions
- Time decay (exponential half-life)
- Evidence-based curve (1 - e^(-0.15 × points))
- Intent override logic
- Impression dampening

#### **`document_builder.py`** — Feature document assembly
- Merges accumulated category scores with existing learned preferences
- Applies evidence-based thresholds
- Builds MongoDB document for `feature_store` collection

#### **`poi_stats.py`** — Global POI statistics
- Click-through rates (CTR) by POI
- Used for cold-start ranking fallback

#### **`cooccurrence.py`** — Place co-occurrence
- Builds co-occurrence matrix (users who added X also added Y)
- Used by `tripbag_service.also_added()`

## Data Flow Examples

### Example 1: User Requests Recommendations

```
POST /api/feed/recommended
  ↓ (main.py)
1. Load user (PostgreSQL) -> age, price_sensitivity, plan preferences
2. Expand preferences (8 cards -> 71 wants_*)
3. Load learned features (MongoDB feature_store)
4. Fetch runtime context (weather, season, time, city)
5. Fetch events (Overpass runtime API)
6. Prepare candidates (filter by city, exclude visited)
7. Apply event boost (match events to POI tags)
8. Thompson sample (exploration vs exploitation)
9. Rank with ensemble (DeepFM + XGBoost)
10. Return top-K ranked POIs with explanations
```

### Example 2: Background Aggregation Job

```
POST /api/ml/aggregation/trigger
  ↓ (scheduled via APScheduler)
1. Read raw user_events from MongoDB
2. Accumulate events per category (with time decay)
3. Apply evidence-based scoring (4-part strategy)
4. Compute learned wants_* overrides
5. Upsert feature_store MongoDB doc per user
6. Next inference uses learned preferences
```

### Example 3: Tripbag Smart Recommendation

```
POST /api/tripbag/smart_recommend
  ↓ (main.py -> tripbag_service)
1. Load user's saved places (tripbag)
2. Extract tags from saved places
3. Compute adaptive search radius (based on place spread)
4. Content-based filtering: Find POIs by tag similarity + proximity
5. Rerank top-K with DeepFM + user context
6. Return final top-K recommendations
```

## Configuration & Tuning

All tunable parameters in `config.py`:
- **Model fusion**: `DEFAULT_ALPHA` (0.85) weights DeepFM vs XGBoost
- **Thompson sampling**: `THOMPSON_EPSILON` (0.3) controls exploration/exploitation
- **Event boost**: `BOOST_PER_CATEGORY` (0.05) per event category, capped at `MAX_EVENT_BOOST` (0.20)
- **Weather alerts**: `WEATHER_ALERT_LOOKAHEAD_DAYS` (5) only for near-term
- **Tripbag proximity**: `TRIPBAG_PROXIMITY_WEIGHT` (0.3) vs tag similarity (0.7)

Modify values in `config.py` without changing code logic.

## Error Handling

- **Missing user**: Falls back to default age/price_sensitivity
- **PostgreSQL down**: Caches continue working; new aggregation skipped
- **Model loading failure**: Serves 503 with retry hint
- **Weather API failure**: Uses fallback weather constants
- **Event fetch failure**: Returns empty events (graceful degradation)
- **Rate limit (429)**: Waits `RATE_LIMIT_RETRY_SECONDS` before retry

## Logging & Debugging

All modules use structured logging:
```
[INFO] User u0001 onboarding complete
[DEBUG] Thompson pool size: 50
[WARN] PostgreSQL user lookup failed: connection timeout
[ERROR] DeepFM model not found at path/to/model
```

Debug endpoints available:
- `GET /api/debug/config` — Current configuration values
- `GET /api/debug/cache` — In-memory cache stats
- `POST /api/debug/aggregate?user_id=u0001` — Aggregate single user

## Testing

Unit tests should mock:
- `database.db_connect` — Use fixtures for PostgreSQL/MongoDB
- `data.data_fetch.runtime` — Mock weather/event fetching
- `model.ensemble_predict` — Stub predictor with fixed scores

See `tests/` directory for examples.

## External Dependencies & Integration

The `app/` module is the **business logic layer** that depends on external components:

### External Modules (read from):
- **`model/deepfm_predict`** — DeepFM predictor (singleton loaded in main.py)
- **`model/ensemble_predict`** — XGBoost fusion predictor (singleton loaded in main.py)
- **`data/data_fetch/runtime`** — Runtime weather & event fetching (weather_router, event_router)
- **`database/db_connect`** — PostgreSQL & MongoDB connections

### Data Stores:
- **PostgreSQL** — User profiles, travel plans, user preferences
- **MongoDB** — User events (raw clickstream), feature_store (learned preferences), POI stats
- **CSV** — POI data from training pipeline (`data/processed/merged_data.csv`)

### Downstream:
- Serves JSON API responses to the main backend (SmartTravel API)

## Python Dependencies

Core:
- `fastapi` — HTTP framework
- `pandas`, `numpy` — Data manipulation
- `apscheduler` — Background task scheduling
- `slowapi` — Rate limiting

Database:
- `psycopg2` — PostgreSQL client
- `pymongo` — MongoDB client

All managed in `requirements.txt` at project root.
