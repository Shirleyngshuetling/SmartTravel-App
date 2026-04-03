# Services Layer

Business logic extracted from `main.py` into focused, testable service modules. Each service handles a specific domain.

## Module Overview

```
main.py (routing layer)
    ↓
services/
├── recommendation_service.py    ← Core ranking logic
├── user_service.py              ← User data loading
├── place_service.py             ← POI data access
├── tripbag_service.py           ← Saved-place recommendations
└── weather_alert_service.py     ← Weather-aware recommendations
```

## Services

### 1. `recommendation_service.py` — Core Ranking

**Responsibility**: DeepFM inference, event boosting, Thompson sampling, ensemble ranking.

#### Key Functions

##### `apply_event_boost(results, candidates_df, events_df, boost_per_cat, max_boost)`
Boosts POI scores based on active events.

**Algorithm**:
1. Count events by category from events_df
2. Map event categories to POI tags (using taxonomy)
3. For each POI, check if its tags match any event categories
4. Apply scaled boost: `boost = boost_per_cat * event_weight`
   - Event weight = min(1.0 + (count-1)/9, 2.0) (scales with event count, capped at 2x)
5. Cap total boost at `max_boost`

**Example**:
```
Events: 3 concerts in city
  -> event_weight = min(1.0 + 2/9, 2.0) = 1.22x
  -> boost = 0.05 * 1.22 = 0.061 per category

POI "Royal Concert Hall" has tag "entertainment"
  -> Boost score by 0.061 (scaled by rank if multiple matches)
```

**Usage in main.py**:
```python
events_df = fetch_events_with_fallback(city, date)
results = apply_event_boost(results, candidates_df, events_df)
```

##### `thompson_resample(candidates_df, limit, pool_size, epsilon, affinity_lookup, beta_params)`
Thompson sampling for exploration vs exploitation.

**Algorithm** (Beta-Binomial):
1. For each candidate POI, look up learned affinity (from feature store)
2. Initialize Beta distribution: Beta(alpha=1, beta=1) if no learned preference
3. Update Beta with learned data: Beta(alpha=learned_alpha, beta=learned_beta)
4. Sample from Beta distribution (probabilistic sampling based on learned affinity)
5. Weight: exploitation (high affinity -> high sample) vs exploration (low affinity can be sampled)
6. Rank by sample, return top-K

**Parameters**:
- `epsilon` (THOMPSON_EPSILON, default 0.3) — Controls exploration weight
  - 0.0 = pure exploitation (rank by learned affinity)
  - 1.0 = pure exploration (uniform random)
- `pool_size` = limit × THOMPSON_POOL_MULTIPLIER (e.g., 50 × 2 = 100 candidates)

**Effect**:
- New users (no learned affinity) -> more uniform sampling (exploration)
- Experienced users (strong affinity) -> weighted toward learned preferences (exploitation)
- Still includes some randomness (epsilon weight) to discover new places

**Usage**:
```python
beta_params = load_thompson_doc(user_id)
candidates = thompson_resample(candidates_df, limit=50, epsilon=0.3, beta_params=beta_params)
```

##### `prepare_candidates(candidates_df, limit, user_excluded_ids, city, category)`
Pre-filters candidates for ranking.

**Steps**:
1. Filter by city (if provided)
2. Filter by category (if provided)
3. Exclude visited POIs (from user's excluded list)
4. Drop rows with missing critical fields
5. Limit to `limit` candidates

**Usage**:
```python
excluded = load_excluded_place_ids(user_id)
candidates = prepare_candidates(candidates_df, limit=100, user_excluded_ids=excluded, city="London")
```

##### `rank_cold_start(candidates_df, limit, season, time_of_day, weather, temperature)`
Default ranking for users with no learned preferences.

**Strategy**:
1. Compute POI popularity score (from global stats)
2. Boost based on seasonality/weather fit
   - Example: indoor venues (museums, restaurants) boost in rainy weather
   - Outdoor venues (parks) boost in good weather
3. Boost based on time of day
   - Morning: cafes, breakfast spots
   - Evening: restaurants, bars, entertainment
4. Return top-K by boosted popularity score

**Usage**:
```python
if is_cold_start(user_id):
    results = rank_cold_start(candidates_df, limit=50, season="summer", weather="Sunny")
```

##### `rank_with_ensemble(candidates_df, context, wants, limit)`
Calls DeepFM + XGBoost for ranking.

**Algorithm**:
1. Build feature vectors for each candidate
   - Dense features: distance_to_center, poi_density, weather, temperature, season, time_of_day
   - Sparse features: category, city, tag_* (cuisine), wants_* (user preferences)
2. Call DeepFM model: `deepfm_pred = deepfm.predict(features)`
3. Call XGBoost (clickstream tower): `xgboost_pred = xgboost.predict(features)`
4. Fuse predictions: `final_score = (1 - alpha) * deepfm_pred + alpha * xgboost_pred`
   - alpha = 0.85 (default, tunable via config)
5. Rank by final score, return top-K

**Usage**:
```python
context = build_context(city, travel_date)
wants = merge_preferences(plan_wants, learned_wants)
results = rank_with_ensemble(candidates_df, context, wants, limit=50)
```

##### `load_behavioral_features(user_id)` & `load_thompson_doc(user_id)`
MongoDB helpers to load learned preferences.

```python
# Load learned wants_* features from feature_store
learned = load_behavioral_features("u0001")
# Returns: {"wants_museum": 0.78, "wants_cafe": 0.45, ...}

# Load Beta-Binomial parameters
beta_params = load_thompson_doc("u0001")
# Returns: {"wants_museum": {"alpha": 4, "beta": 2}, ...}
```

---

### 2. `user_service.py` — User Data Loading

**Responsibility**: Load and merge user data from PostgreSQL with learned preferences.

#### Key Functions

##### `load_user_from_postgres(user_id) -> dict | None`
Basic user info from PostgreSQL `users` table.

```python
user = load_user_from_postgres("u0001")
# Returns: {"user_id": "u0001", "age": 28, "price_sensitivity": 4}
# Returns None if not found
```

Fields:
- `user_id` — UUID
- `age` — Defaults to DEFAULT_AGE (30) if null
- `price_sensitivity` — 1=budget to 5=luxury; defaults to DEFAULT_PRICE_SENSITIVITY (3)

##### `load_plan_preferences_from_postgres(plan_id) -> dict`
Travel plan preferences (8 swipe card choices).

```python
prefs = load_plan_preferences_from_postgres("plan_123")
# Returns: {
#   "wants_chill_cafe": 1,
#   "wants_dining_nightlife": 0,
#   "wants_art_history": 1,
#   "wants_entertainment": 0,
#   "wants_nature": 1,
#   "wants_shopping": 0,
#   "wants_accommodation": 1,
#   "wants_attractions": 1
# }
```

Returns empty dict if plan not found.

##### `load_user_for_recommendation(user_id, plan_id) -> dict`
Combined user + plan data (primary entry point).

```python
user = load_user_for_recommendation("u0001", plan_id="plan_123")
# Returns: {
#   "user_id": "u0001",
#   "age": 28,
#   "price_sensitivity": 4,
#   "wants_chill_cafe": 1,
#   "wants_dining_nightlife": 0,
#   ...
# }
```

**Fallback chain**:
- Load user from PostgreSQL
- Load plan preferences from PostgreSQL
- Merge both, return combined dict
- If user not found, warn and continue (uses defaults)
- If plan not found, warn and continue (empty plan preferences)

##### `load_excluded_place_ids(user_id) -> set[str]`
POIs the user has already visited (to exclude from recommendations).

Loads from:
- User's tripbag history
- User's completed visits (from tracking table)
- User's feedback submissions

Returns set of osm_ids to exclude from ranking.

##### `expand_swipe_preferences(swipe_dict) -> dict`
Expands 8 swipe cards to 71 wants_* features (from taxonomy).

```python
swipes = {"wants_chill_cafe": 1, "wants_nature": 1}
expanded = expand_swipe_preferences(swipes)
# Returns: {
#   "wants_cafe": 1,
#   "wants_bakery": 1,
#   "wants_library": 1,
#   ...
#   "wants_park": 1,
#   "wants_garden": 1,
#   ...
# }
```

Uses `SWIPE_CARDS` mapping from taxonomy.

##### `build_travel_plan_onboarding_wants_varlen(plan_id) -> dict`
Variant of expand_swipe_preferences that validates against VALID_WANTS_FEATURES.

Ensures only valid features are included in the final wants dict.

##### `apply_learned_features(wants, learned) -> dict`
Merges plan preferences with learned preferences (learned takes priority).

```python
wants = {"wants_museum": 0, "wants_cafe": 1}
learned = {"wants_museum": 0.78, "wants_cafe": 0.2}
merged = apply_learned_features(wants, learned)
# Returns: {"wants_museum": 0.78, "wants_cafe": 0.2}
```

**Logic**:
- If learned score exists -> use learned score
- Otherwise -> use plan preference (0 or 1)
- Ensures continuous learned scores override binary plan choices

---

### 3. `place_service.py` — POI Data Access

**Responsibility**: CSV-based POI store, search, filtering.

All POI data comes from `data/processed/merged_data.csv` (result of training pipeline).

#### Key Functions

##### `get_nearby(city, limit=DEFAULT_NEARBY_COUNT) -> list[dict]`
Random POIs in a city.

```python
pois = get_nearby("London", limit=10)
# Returns: [{
#   "osm_id": "123456",
#   "name": "British Museum",
#   "category": "tourism",
#   "latitude": 51.526,
#   "longitude": -0.127,
#   "distance_to_center": 0.5,
#   ...
# }, ...]
```

**Algorithm**:
1. Filter merged_data by city
2. Randomly sample `limit` rows
3. Return as list of dicts

Used for `/api/feed/nearby` endpoint.

##### `get_destination_details(osm_id) -> dict | None`
Full POI record by osm_id.

```python
poi = get_destination_details("123456")
# Returns complete row from merged_data.csv
# or None if not found
```

Used for `/api/destination/details` endpoint.

##### `get_related_destinations(osm_id, limit=DEFAULT_RELATED_COUNT) -> list[dict]`
Related POIs (same category, same city).

```python
related = get_related_destinations("123456", limit=5)
# Find original POI, then find others in same category/city
```

**Algorithm**:
1. Load POI by osm_id
2. Extract category, city
3. Filter merged_data for same category AND city
4. Exclude the original POI itself
5. Sort by POI popularity (CTR)
6. Return top-K

Used for `/api/destination/related` endpoint.

##### `search_destination(keyword, city=None, limit=DEFAULT_SEARCH_COUNT) -> list[dict]`
Keyword search across POI names/descriptions.

```python
results = search_destination("museum", city="London", limit=10)
# Search by: name (fuzzy match), description, tags
```

**Algorithm**:
1. Normalize keyword (lowercase)
2. Filter merged_data by city (if provided)
3. Search across columns: name, description, poi_tags, category
4. Fuzzy match (substring search)
5. Rank by relevance (exact name match > tag match > description match)
6. Return top-K

Used for `/api/destination/search` endpoint.

---

### 4. `tripbag_service.py` — Saved-Place Recommendations

**Responsibility**: Two-stage hybrid recommendations (content-based + DeepFM).

#### Key Functions

##### `smart_recommend(user_id, plan_id, context, limit=TRIPBAG_FINAL_TOP_K) -> list[dict]`
Hybrid recommendation for saved places.

**Two-stage approach**:

**Stage 1: Content-Based Filtering**
1. Load user's saved places (tripbag)
2. Extract tags from saved places (e.g., "museum", "restaurant")
3. Compute tag frequency distribution
4. Compute adaptive proximity radius:
   - Find spread of saved places (distance between furthest pair)
   - radius = max(spread × PROXIMITY_SCALE_FACTOR, PROXIMITY_SCALE_MIN)
   - Logic: If saved places spread across city, search wider; if clustered, search narrower
5. Filter POI pool:
   - Same city
   - Within adaptive radius of at least one saved place
   - Not already in tripbag
6. Score by content similarity:
   - tag_similarity = overlap(poi_tags, saved_tags) / len(saved_tags)
   - proximity = 1 - (distance / radius)
   - content_score = TRIPBAG_TAG_WEIGHT × tag_similarity + TRIPBAG_PROXIMITY_WEIGHT × proximity
7. Select top-K content candidates (TRIPBAG_CONTENT_TOP_K)

**Stage 2: DeepFM Re-ranking**
1. Build feature vectors for content candidates
2. Call DeepFM with user context
3. Rank by DeepFM prediction
4. Return top-K final recommendations

**Example**:
```
Saved places: British Museum (museums, London), Natural History Museum (museums, London)
  -> Tag distribution: {"museum": 2, "history": 2}
  -> Spread: 0.5 km
  -> Radius: max(0.5 × 1.5, 2.0) = 2.0 km

Content-based candidates within 2 km of either saved place:
  -> National Gallery (museums, 1.2 km from BM, tag overlap: 1/2)
  -> National Portrait Gallery (museums, 1.3 km from BM, tag overlap: 1/2)
  -> Tate Modern (museums, 1.8 km from NHM, tag overlap: 1/2)
  -> ... select top-10 by content_score

DeepFM re-ranking:
  -> Rank 10 candidates by DeepFM
  -> Return top-5 recommendations
```

##### `also_added(user_id, poi_id, limit=DEFAULT_RELATED_COUNT) -> list[dict]`
Co-occurrence-based recommendations.

**Algorithm**:
1. Load POI by poi_id
2. Query co-occurrence matrix: users who added this POI also added...
3. Get top-K POIs by co-occurrence strength
4. Exclude: already in user's tripbag, already recommended recently
5. Return as "People who liked X also liked Y" suggestions

**Example**:
```
POI: Eiffel Tower (visited from Paris trip)
Co-occurrence matrix:
  -> 0.35 -> Arc de Triomphe
  -> 0.28 -> Versailles Palace
  -> 0.22 -> Sacré-Cœur
  -> ...
Return: [Arc de Triomphe, Versailles Palace, Sacré-Cœur]
```

Used for `/api/tripbag/also_added` endpoint.

---

### 5. `weather_alert_service.py` — Weather-Aware Recommendations

**Responsibility**: Generate weather-aware alerts and recommendations.

#### Key Functions

##### `get_weather_alerts(city, trip_start, trip_end) -> list[dict]`
Fetch weather alerts for trip dates.

**Algorithm**:
1. Parse trip date range
2. Fetch weather for each day (using runtime data_fetch)
3. Check for significant weather:
   - Rain, Drizzle, Thunderstorm, Snow (from config.SIGNIFICANT_WEATHER)
   - Temperature extremes: > EXTREME_HEAT_THRESHOLD (35°C)
   - Only flag if within WEATHER_ALERT_LOOKAHEAD_DAYS (5 days)
4. For each alert day, find relevant POIs:
   - Rainy day -> indoor venues (museums, cafes, theaters)
   - Hot day -> cool/water venues (pools, water parks, shaded parks)
   - Snowy day -> winter activities (skiing, ice rinks, cozy cafes)
5. Rank POIs by relevance and user preference
6. Return top-K per alert day (WEATHER_ALERT_TOP_K, default 6)

**Output**:
```python
alerts = get_weather_alerts("London", "2024-04-15", "2024-04-20")
# Returns: [{
#   "alert_date": "2024-04-17",
#   "weather": "Rain",
#   "temperature": 12.0,
#   "alert_label": "Stay dry on Wednesday",
#   "recommendations": [
#     {"name": "British Museum", ...},
#     {"name": "National Gallery", ...},
#     ...
#   ]
# }, ...]
```

##### `get_weather_alert_label(weather_condition, day_name) -> str`
Generate user-friendly alert message.

```python
label = get_weather_alert_label("Rain", "Wednesday")
# Returns one of:
#   "Avoid the rain on Wednesday"
#   "Stay dry on Wednesday"
#   "Indoor plans for rainy Wednesday"
#   "Shelter from the rain on Wednesday"
# (randomly selected for variety)
```

Labels configured in `config.WEATHER_LABELS`.

---

## Service Usage Pattern in main.py

```python
@app.post("/api/feed/recommended")
async def get_recommended(
    user_id: str,
    plan_id: str,
    city: str,
    travel_date: str,
    travel_end_date: str = None,
):
    # 1. Load user data
    user = load_user_for_recommendation(user_id, plan_id)
    
    # 2. Load learned preferences
    learned = load_behavioral_features(user_id)
    wants = apply_learned_features(user_get_wants(), learned)
    
    # 3. Build context
    context = build_context(city, travel_date, travel_end_date)
    
    # 4. Prepare candidates
    candidates = place_service.prepare_candidates(...)
    
    # 5. Fetch events
    events = fetch_events_with_fallback(city, travel_date, travel_end_date)
    
    # 6. Check cold-start
    if is_cold_start(user_id):
        results = rank_cold_start(candidates, ...)
    else:
        # Thompson sampling
        candidates = thompson_resample(candidates, ...)
        
        # Ensemble ranking
        results = rank_with_ensemble(candidates, context, wants)
    
    # 7. Apply event boost
    results = apply_event_boost(results, candidates, events)
    
    # 8. Format and return
    return format_response(results)
```

## Error Handling

All service functions use consistent error handling:
```python
try:
    result = operation()
except DatabaseError as e:
    print(f"[WARN] Database error: {e}")
    return default_value  # graceful fallback
except Exception as e:
    print(f"[ERROR] Unexpected error: {e}")
    raise HTTPException(status_code=500)
```

Services fail gracefully:
- Missing user -> use defaults
- Database down -> use cached data
- Invalid POI ID -> return None
- Search with no results -> return empty list
