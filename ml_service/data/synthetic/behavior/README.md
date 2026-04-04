# User-POI Interaction Simulation

Generate realistic user-POI interactions (feedback) for DeepFM model training using swipe-based preferences, survey calibration, and contextual factors.

## Overview

This module generates user-POI feedback rows by:
1. **Preference Matching**: Comparing user plan preferences (`travel_plan_onboarding_wants`) with POI features (`tag_*` features)
2. **Latent Tastes**: Using global persona latent tastes for null plans (planless browsing)
3. **Survey Calibration**: Applying survey-based weight functions for realistic distributions
4. **Stratified Sampling**: Weighting POI sampling to include both preferred and exploratory interactions
5. **Context Factors**: Incorporating weather, season, distance, time of day
6. **User Behavior**: Factoring in booking rates, price sensitivity, card_swipe_enthusiasm

## [poi_loader.py](poi_loader.py)

Load POI dataset and provide feature extraction utilities.

### `load_poi_dataset(path=None) -> pd.DataFrame`

Load the POI training dataset from `data/processed/deepfm_training_dataset.csv`:
```python
from data.synthetic.behavior.poi_loader import load_poi_dataset
poi_df = load_poi_dataset()
# Columns: poi_id, ..., tag_museum, tag_restaurant, cuisine_italian, ..., quality metrics
```

### `get_tag_fields(pois_df) -> List[str]`

Extract all `tag_*` columns from POI dataframe (POI feature tags).

### `get_cuisine_fields(pois_df) -> List[str]`

Extract all `cuisine_*` columns from POI dataframe.

### `parse_varlen_prefs(row, wants_col="travel_plan_onboarding_wants") -> List[str]`

Parse pipe-separated preference tags from travel plan's `travel_plan_onboarding_wants` column.

### `load_poi_calibration(path=None) -> dict`

Load pre-computed POI statistics from `poi_calibration.pkl`:
```python
from data.synthetic.behavior.poi_loader import load_poi_calibration
poi_stats = load_poi_calibration()
# Returns: {tag: {frequency, correlations, quality_signals}, ...}
```

### `compute_haversine_distances(lat1, lon1, lat2, lon2) -> float`

Calculate geographic distance between two coordinates (used for proximity weighting).

## [feedback_generator.py](feedback_generator.py)

Generate user-POI interaction feedback rows using survey-calibrated algorithms.

### `generate_realistic_behavior(n_interactions_per_plan=(5, 20), seed=None) -> pd.DataFrame`

Generate user-POI feedback rows. This is the main entry point (no parameters needed if users.csv and travel_plans.csv exist).

**Parameters:**
- `n_interactions_per_plan` — (min, max) interactions per plan (default: 5-20)
- `seed` — Random seed for reproducibility

**Returns:** DataFrame with columns:
```
user_id                 # User ID
poi_id                  # POI ID
timestamp               # Interaction datetime
interaction_type        # "rating", "bookmark", or "view"
rating                  # 1-5 stars (NaN if not a rating interaction)
booking                 # 0 or 1 (1 if user booked POI)
tag_museum             # POI feature: 1 if POI has museum tag, 0 otherwise
tag_restaurant         # POI feature: 1 if POI has restaurant tag, 0 otherwise
... (one column per tag in WANTS_VOCAB)
```

**Algorithm Overview:**

For each user-plan combination:

1. **Determine preferences:**
   - If swipe-based plan: Use `travel_plan_onboarding_wants` tags
   - If null plan: Use `GLOBAL_PERSONA_LATENT_TASTES[global_persona]`

2. **Stratified POI Sampling:**
   - Compute relevance score for each POI based on preference match
   - Split POIs into "relevant" (top 45%) and "exploratory" (bottom 55%)
   - Sample POIs: 70% from relevant, 30% from exploratory (promotes discovery)

3. **For each sampled POI, calculate rating:**
   - Tag match weight (preference vs POI features)
   - Negative tag penalty (avoid tags from `negative_wants`)
   - Distance weight (nearby POIs preferred)
   - Weather sensitivity (outdoor POIs penalized in rain/snow)
   - Season adjustment (using `SEASONAL_PREFERENCES`)
   - POI popularity weight
   - Trip style weight (plan type affects rating)
   - Add noise for realism

4. **Apply booking logic:**
   - If rating >= threshold: Apply user's `booking_rate` probability
   - Generate timestamp with contextual hour/season variance

**Fallback Behavior:**

If users.csv or travel_plans.csv don't exist:
- `generate_users_with_personas()` creates synthetic users from `BEHAVIOR_PERSONAS`
- Plans are generated from those synthetic users

### `_weighted_sample(df, n) -> pd.DataFrame`

Stratified sampling with probability capping to prevent single POI dominance.

## [rating_simulator.py](rating_simulator.py)

Utilities for generating contextual factors and computing realistic ratings.

### Context Generation

#### `get_season(timestamp) -> str`

Determine season (winter, spring, summer, autumn) from datetime.

#### `generate_context(year, season, destination_coords, n_records=1) -> List[dict]`

Generate contextual factors for timestamp(s):
```python
context = generate_context(
    year=2023,
    season="summer",
    destination_coords=(51.5074, -0.1278),  # London
    n_records=100
)
# Returns: [{weather, temperature, hour_of_day, month, destination_lat, destination_lon}, ...]
```

**Generated fields:**
- `weather` — One of Clear, Clouds, Rain, Snow, Fog
- `temperature` — Sampled from season-appropriate range
- `hour_of_day` — 0-23, biased toward daytime
- `month` — 1-12 matching season
- `destination_lat`, `destination_lon` — POI location

#### `apply_context_noise(context) -> dict`

Add realistic noise to context (temperature jitter, hour variation, etc.) using `CONTEXT_TEMP_NOISE_STD` and `CONTEXT_HOUR_JITTER_STD`.

### Rating Calculation

#### `calculate_realistic_rating(user_preferences, poi_features, context, **kwargs) -> int | None`

Compute a rating (1-5 stars) based on:

**Inputs:**
- `user_preferences` — Dict of {tag: weight} from travel plan or latent tastes
- `poi_features` — Dict of {tag: binary} from POI data
- `context` — Dict with weather, season, distance, hour_of_day, etc.

**Computation steps:**
1. **Preference match score**: Sum of tag matches weighted by user preference * POI feature
2. **Negative tag penalty**: Subtract weight for tags in `negative_wants`
3. **Distance decay**: Apply exponential decay based on distance from destination
4. **Weather adjustment**: Apply `WEATHER_OUTDOOR_PENALTY` or `WEATHER_INDOOR_BOOST` based on context
5. **Seasonal adjustment**: Apply `SEASONAL_PREFERENCES` boost for season-aligned tags
6. **POI quality weight**: Factor in POI quality signals (popularity, completeness)
7. **User tendency**: Adjust by booking_rate and price_sensitivity
8. **Add noise**: Apply `RATING_NOISE_STD` Gaussian noise for realism

**Returns:** Rating (1-5), or None if preference match is below threshold


## Usage in Pipeline

Typically run via [generate_realistic_behavior.py](../generate_realistic_behavior.py):

```bash
cd ml_service
python data/synthetic/generate_realistic_behavior.py
```

Or programmatically:

```python
from data.synthetic.behavior.feedback_generator import generate_realistic_behavior

# Generate feedback (assumes users.csv and travel_plans.csv exist)
feedback = generate_realistic_behavior(
    n_interactions_per_plan=(5, 20),
    seed=42
)

# Save is automatic to data/processed/feedback.csv
```

For full pipeline with user/plan generation:

```python
from data.synthetic.users.user_generator import generate_users, save_users
from data.synthetic.users.plan_generator import generate_travel_plans, save_travel_plans
from data.synthetic.behavior.feedback_generator import generate_realistic_behavior

# Step 1: Generate users and plans
users = generate_users(n_users=500, seed=42)
save_users(users)

plans = generate_travel_plans(users, seed=42)
save_travel_plans(plans)

# Step 2: Generate feedback from users and plans
feedback = generate_realistic_behavior(
    n_interactions_per_plan=(5, 20),
    seed=42
)
```

## Data Output

Generates `data/processed/feedback.csv` with user-POI interactions:
- ~5-20 interactions per user-plan pair
- Realistic ratings based on:
  - User preferences (from swipe cards or latent tastes)
  - POI tag features
  - Geographic distance and exploration radius
  - Weather, season, and time of day
  - User booking behavior
- Includes negative interactions (low ratings) for realistic distribution

## Survey Calibration

Rating generation is enhanced by survey calibration functions:
- `get_tag_match_weight()` — Weight tags based on survey data
- `get_negative_tag_penalty()` — Penalize disliked tags
- `get_weather_sensitivity()` — Adjust for weather conditions
- `get_event_boost()` — Boost ratings during events
- `get_trip_style_weight()` — Weight by trip/plan type
- `get_poi_ranking_weight()` — Use POI popularity rankings
- `get_popularity_preference()` — User preference for popular vs. niche
- `get_preferred_time_periods()` — Weight by time of day preferences

These functions load from `survey_calibration.pkl` for realistic behavior matching.

## Example: Preference Matching

**Swipe-based plan example:**
- User has `travel_plan_onboarding_wants = "restaurant|cafe|museum"`
- Preference strength: `{restaurant: 2, cafe: 2, museum: 1}` (2x weight for preferred cards)
- POI has `tag_restaurant=1, tag_cafe=1, tag_museum=0, tag_nightlife=1`
- Match score: `(1 * 2) + (1 * 2) + (0 * 1) = 4` (high match)
- Context: 2 km away, sunny summer day
- **Result:** High rating (4-5 stars) likely with booking

**Null plan example:**
- User is "young_budget" global persona with no specific plan
- Latent tastes: `{bar: 0.85, nightlife: 0.80, cafe: 0.75}`
- POI has `tag_bar=1, tag_nightlife=0, tag_cafe=1`
- Match score: `(1 * 0.85) + (0 * 0.80) + (1 * 0.75) = 1.6` (medium match)
- Context: 10 km away, evening time
- **Result:** Medium rating (3-4 stars) with moderate booking probability

## Customization

To modify interaction simulation:

1. **Edit user personas** in [../shared/personas.py](../shared/personas.py):
   - Change `booking_rate` to adjust booking frequency
   - Modify `card_swipe_enthusiasm` to affect preference strength

2. **Edit plan personas:**
   - Change `preferred_cards` to adjust which cards are preferred
   - Modify `explore_radius_km` to affect distance weighting

3. **Edit latent tastes:**
   - Modify `GLOBAL_PERSONA_LATENT_TASTES` to change null-plan behavior

4. **Edit seasonal/context preferences** in [../shared/config.py](../shared/config.py):
   - Adjust `SEASONAL_PREFERENCES`
   - Modify weather adjustment factors

5. **Regenerate feedback:**
   ```bash
   python data/synthetic/generate_realistic_behavior.py
   ```

## See Also

- [../generate_realistic_behavior.py](../generate_realistic_behavior.py) — Main orchestrator
- [../shared/personas.py](../shared/personas.py) — Persona definitions
- [../shared/config.py](../shared/config.py) — Vocabulary and paths
