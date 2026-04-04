# Synthetic Data Generation

This module generates realistic synthetic user data and user-POI interactions for DeepFM model training using a swipe card-based preference system with survey calibration.

## Overview

The synthetic data generation system creates three interconnected datasets:

1. **Users** (`users.csv`) — Synthetic users with demographics and behavior traits (global personas)
2. **Travel Plans** (`travel_plans.csv`) — Per-trip interest configurations based on swipe card preferences
3. **Feedback** (`feedback.csv`) — User-POI interactions (ratings, bookings, views) for model training

Key features:
- **Swipe Card System**: Users swipe through cards to generate plan-specific preferences
- **Null Plans**: 30% of plans are "planless browsing" using latent tastes instead of swipes
- **Survey Calibration**: Rating generation uses survey-based weight functions
- **Stratified Sampling**: POI sampling balances relevance (70%) with exploration (30%)
- **Context Awareness**: Weather, season, distance, and time-of-day effects on ratings

## Directory Structure

```
ml_service/data/synthetic/
├── README.md                          # This file
├── generate_users_with_swipes.py      # Main entry point: generates users and travel plans
├── generate_realistic_behavior.py     # Main entry point: generates user-POI interactions
│
├── shared/                            # Shared utilities
│   ├── config.py                      # Paths, constants, vocabulary
│   └── personas.py                    # User and plan persona definitions
│
├── users/                             # User generation
│   ├── user_generator.py              # Generate synthetic users with demographics
│   └── plan_generator.py              # Generate travel plans for users
│
├── behavior/                          # User interaction simulation
│   ├── poi_loader.py                  # Load POI features from training dataset
│   ├── feedback_generator.py          # Generate user-POI feedback rows
│   └── rating_simulator.py            # Simulate realistic rating scores
│
└── calibration/                       # Data calibration for realistic distributions
    ├── calibrate_poi_statistics.py    # Calibrate POI feature distributions
    ├── load_survey.py                 # Load survey/reference data
    ├── survey_processor.py            # Process survey data
    ├── poi_calibration.pkl            # Cached POI statistics
    └── survey_calibration.pkl         # Cached survey statistics
```

## Key Components

### Personas System

The system uses three types of personas to define user behavior:

#### Global Personas (User-level)

Define demographics and general behavior traits (5 personas):

| Persona | Age | Price Max | Swipe Enthusiasm | Trip Frequency | Booking Rate | Interactions/Trip |
|---------|-----|-----------|------------------|----------------|--------------|-------------------|
| `young_budget` | 18-28 | 2 | 0.6 | 0.8 | 0.15 | 15-30 |
| `family_comfort` | 32-50 | 4 | 0.5 | 0.5 | 0.35 | 10-20 |
| `affluent_professional` | 28-55 | 5 | 0.7 | 0.6 | 0.40 | 12-25 |
| `retired_leisure` | 55-75 | 4 | 0.5 | 0.4 | 0.45 | 8-18 |
| `local_regular` | 20-70 | 3 | 0.75 | 0.95 | 0.20 | 8-15 |

#### Plan Personas (Trip-level)

Define swipe card preferences per trip. Each persona selects from `app.taxonomy.SWIPE_CARDS` during the swipe simulation (8 personas):

| Persona | Preferred Cards | Radius | Destination Type |
|---------|---|---|---|
| `culture_seeker` | Art/History, Entertainment, Attractions | 100 km | City break |
| `foodie_trip` | Dining/Nightlife, Cafes, Shopping | 50 km | Culinary |
| `nature_escape` | Nature, Attractions | 150 km | Countryside |
| `family_fun` | Nature, Entertainment, Attractions, Cafes | 80 km | Family |
| `nightlife_social` | Dining/Nightlife, Entertainment | 30 km | Nightlife |
| `relaxation_wellness` | Cafes, Accommodation, Nature | 60 km | Wellness |
| `shopping_spree` | Shopping, Cafes, Dining | 40 km | Shopping |
| `quick_local` | Cafes, Dining | 15 km | Local |

#### Persona Affinity Matrix

Determines which plan personas are likely for each global persona (weighted selection). Example: `young_budget` has high affinity (1.5) for `nightlife_social` but lower affinity (0.7) for `shopping_spree`.

#### Latent Tastes (Null-plan behavior)

Each global persona has a latent taste profile for planless browsing (when `is_null_plan=True`):
```
young_budget: {bar: 0.85, nightlife: 0.80, cafe: 0.75, ...}
family_comfort: {park: 0.90, zoo: 0.85, museum: 0.80, ...}
affluent_professional: {restaurant: 0.90, bar: 0.70, cafe: 0.65, ...}
```

### Shared Configuration

[shared/config.py](shared/config.py) — Single source of truth for:
- **Vocabulary**: Tag mappings for wants_* and tag_* features
- **Paths**: Input/output dataset locations
- **Constants**: Earth radius, calibration directories

### User & Plan Generation

**[users/user_generator.py](users/user_generator.py)**
- Generates `n_users` synthetic users
- Assigns global persona to each user
- Generates demographics (age, home_city, price_sensitivity, etc.)

**[users/plan_generator.py](users/plan_generator.py)**
- Generates travel plans for each user
- Assigns plan personas (interest configurations) to plans
- Creates wants_* preference vectors based on plan persona

### User-POI Interaction Simulation

**[behavior/poi_loader.py](behavior/poi_loader.py)**
- Loads POI dataset from `deepfm_training_dataset.csv`
- Extracts tag_* features for each POI
- Caches POI information for fast access

**[behavior/feedback_generator.py](behavior/feedback_generator.py)**
- Generates user-POI interaction feedback rows
- Implements preference matching: user wants_* vs POI tag_* features
- Incorporates contextual factors (weather, season, distance)
- Generates feedback for each user-plan combination

**[behavior/rating_simulator.py](behavior/rating_simulator.py)**
- Simulates realistic rating scores (1-5 stars)
- Factors in POI quality, user preferences, context
- Includes booking probabilities based on user persona

### Calibration

**[calibration/](calibration/)**
- Calibrates synthetic data to match real distributions
- `calibrate_poi_statistics.py` — Compute POI feature statistics
- `load_survey.py` — Load reference survey/validation data
- `survey_processor.py` — Process survey responses
- Pre-computed statistics: `poi_calibration.pkl`, `survey_calibration.pkl`

## Data Generation Pipeline

### Step 1: Generate Users and Travel Plans

```bash
cd ml_service
python data/synthetic/generate_users_with_swipes.py
```

**What happens:**
1. Generates 10,000 users (edit script to change `n=10000`)
2. Assigns each user a global persona
3. For each user, generates 1-4 travel plans based on trip_frequency
4. For each plan:
   - Selects a plan persona (weighted by affinity to global persona)
   - Simulates a swipe session on cards to generate `travel_plan_onboarding_wants`
   - 30% of plans are marked as null (planless browsing)

**Outputs:**
```
data/processed/users.csv
  -> user_id, global_persona, age, home_city, price_sensitivity, 
    trip_frequency, card_swipe_enthusiasm, booking_rate,
    interactions_per_trip_min, interactions_per_trip_max

data/processed/travel_plans.csv
  -> plan_id, user_id, plan_persona, destination_city, destination_type,
    explore_radius_km, swiped_cards, is_null_plan,
    travel_plan_onboarding_wants, negative_wants, preference_strength
```

**To customize:**
- Edit the `n=10000` parameter in the script
- Edit personas in `shared/personas.py`

### Step 2: Generate User-POI Interactions (Feedback)

```bash
cd ml_service
python data/synthetic/generate_realistic_behavior.py
```

**What happens:**
1. Loads users.csv and travel_plans.csv
2. For each user-plan pair:
   - Determines preferences (from swipe cards OR latent tastes for null plans)
   - Computes relevance scores for all POIs
   - Stratified sampling: 70% from relevant POIs, 30% from exploratory POIs
   - For each sampled POI:
     - Calculate preference match score
     - Apply survey calibration weights
     - Apply context adjustments (weather, season, distance)
     - Add noise for realism
     - Determine booking outcome (with user's booking_rate probability)

**Outputs:**
```
data/processed/feedback.csv
  -> user_id, poi_id, timestamp, interaction_type, rating, booking,
    tag_museum, tag_restaurant, ... (one column per tag in WANTS_VOCAB)
```

**To customize:**
- Edit the `n_interactions_per_plan=(5, 20)` parameter in the script
- Edit personas/affinity in `shared/personas.py`
- Edit survey weights in `calibration/load_survey.py`
- Regenerate poi_calibration.pkl by running `calibration/calibrate_poi_statistics.py`

## Input Files

### Required for Feedback Generation

| File | Purpose | Source |
|------|---------|--------|
| `deepfm_training_dataset.csv` | POI data with tag_*, cuisine_*, quality features | Data pipeline (external) |
| `users.csv` | User demographics with global personas | Step 1 output (required) |
| `travel_plans.csv` | Travel plans with swipe preferences | Step 1 output (required) |

### Optional (for Calibration)

| File | Purpose |
|------|---------|
| `data/synthetic/calibration/poi_calibration.pkl` | POI statistics (auto-generated if missing) |
| `data/synthetic/calibration/survey_calibration.pkl` | Survey statistics for weight functions |

## Output Files

Generated in `data/processed/`:

| File | Purpose | Records |
|------|---------|---------|
| `users.csv` | Synthetic users with demographics | 10,000 (default, configurable) |
| `travel_plans.csv` | Travel plans with swipe preferences | ~15,000-25,000 (1-4 per user) |
| `feedback.csv` | User-POI interactions for training | ~150,000-250,000 (10 interactions/plan average) |

### CSV Schema

#### users.csv
```
user_id,global_persona,age,home_city,price_sensitivity,trip_frequency,
card_swipe_enthusiasm,booking_rate,interactions_per_trip_min,interactions_per_trip_max
```
Example:
```
u0000,young_budget,24,London,2,0.8,0.6,0.15,15,30
u0001,family_comfort,42,Manchester,4,0.5,0.5,0.35,10,20
```

#### travel_plans.csv
```
plan_id,user_id,plan_persona,destination_city,destination_type,explore_radius_km,
swiped_cards,is_null_plan,travel_plan_onboarding_wants,negative_wants,preference_strength
```
Example (swipe-based plan):
```
p00000,u0000,foodie_trip,Edinburgh,culinary,50,
dining_nightlife|chill_cafe,false,restaurant|cafe,bar|nightlife,
{"restaurant": 2, "cafe": 2}
```
Example (null plan):
```
p00001,u0000,null,Brighton,general,0,
,true,,,"{}"""
```

#### feedback.csv
```
user_id,poi_id,timestamp,interaction_type,rating,booking,
tag_museum,tag_restaurant,tag_cafe,... (one per tag in vocabulary)
```
Example:
```
u0000,poi_12345,2024-01-15 14:30:00,rating,4,1,0,1,0,...
u0000,poi_67890,2024-01-15 15:45:00,rating,2,0,1,0,0,...
```

## Reproducibility

All scripts support random seeds for deterministic output. Edit the scripts to set seed:

```python
# In generate_users_with_swipes.py
users_df, plans_df = generate_users_with_swipe_preferences(n=10000)  # Uses random seed by default

# In generate_realistic_behavior.py
feedback_df = generate_realistic_behavior(n_interactions_per_plan=(5,20), seed=42)
```

Same seed -> identical output across runs.

## Configuration & Customization

### Modify User Behavior

Edit [shared/personas.py](shared/personas.py) - GlobalPersona:

```python
GLOBAL_PERSONAS["young_budget"] = GlobalPersona(
    age_range=(18, 28),
    price_max=2,
    card_swipe_enthusiasm=0.7,  # Increase from 0.6 (more likely to swipe)
    trip_frequency=0.8,
    interactions_per_trip=(15, 30),
    booking_rate=0.15,
)
```

### Modify Plan Behavior

Edit [shared/personas.py](shared/personas.py) - PlanPersona and affinity:

```python
# Change which cards a plan persona prefers
PLAN_PERSONAS["foodie_trip"] = PlanPersona(
    preferred_cards=["dining_nightlife", "chill_cafe", "shopping"],
    explore_radius_km=50,
    destination_type="culinary",
    description="Food and dining exploration",
)

# Change affinity: how likely each global persona is to pick this plan
PERSONA_PLAN_AFFINITY["young_budget"]["foodie_trip"] = 1.0  # Increase from 0.8
```

### Modify Null-Plan Preferences

Edit [shared/personas.py](shared/personas.py) - GLOBAL_PERSONA_LATENT_TASTES:

```python
GLOBAL_PERSONA_LATENT_TASTES["young_budget"] = {
    "bar": 0.90,  # Increase from 0.85
    "nightlife": 0.80,
    "cafe": 0.75,
        ...
    }
```

### Modify Context Effects

Edit [shared/config.py](shared/config.py):

```python
# Seasonal preferences
SEASONAL_PREFERENCES["summer"] = {
    "park": 1.5, "beach": 1.6, "outdoor": 1.4, ...
}

# Weather effects
WEATHER_OUTDOOR_PENALTY = 1.5  # Increase outdoor POI penalty in bad weather
WEATHER_INDOOR_BOOST = 0.8     # Indoor boost factor

# Noise parameters (for realism)
RATING_NOISE_STD = 0.05        # Adjust rating variation
USER_TASTE_STD = 0.05          # Adjust user preference variation
```

### Modify Survey-Based Weights

Edit [calibration/load_survey.py](calibration/load_survey.py):

```python
def get_tag_match_weight(tag, poi_features):
    # Modify how tag matches affect rating
    return 1.0 + 0.1 * poi_features.get(tag, 0)
```

### Regenerate All Data

After making changes to personas:

```bash
cd ml_service

# Step 1: Regenerate users and plans
python data/synthetic/generate_users_with_swipes.py

# Step 2: Regenerate feedback
python data/synthetic/generate_realistic_behavior.py
```

Or to update calibration statistics:

```bash
# Pre-compute POI statistics
python -m data.synthetic.calibration.calibrate_poi_statistics

# Regenerate feedback with new calibration
python data/synthetic/generate_realistic_behavior.py
```

## Architecture Notes

### Design Rationale

1. **Three-tier persona system** — Global (user demographics) + Plan (trip interests) + Latent tastes (fallback for null plans) enables rich behavioral modeling
2. **Swipe card simulation** — Realistic preference generation through interactive card swiping
3. **Null plans** — 30% planless browsing captures exploratory user behavior
4. **Stratified sampling** — 70% relevant + 30% exploratory POIs balances realism and discovery
5. **Survey calibration** — Weight functions from real data ensure realistic distributions
6. **Modular structure** — Separate modules for users, behaviors, calibration support independent testing
7. **Two-stage pipeline** — Users/plans independent of POI data enables flexible persona iteration
8. **Shared config** — Single vocabulary ensures consistent feature encoding across all datasets

### Data Flow

```
Global Personas (demographics, behavior)
         |
[user_generator.py] -> users.csv
         |
         + PERSONA_PLAN_AFFINITY (weighted selection)
         + PLAN_PERSONAS (swipe card templates)
         |
[plan_generator.py: simulate_plan_swipe_session()]
         |
[plan_generator.py] -> travel_plans.csv (swipe results + null plans)
         |
         + deepfm_training_dataset.csv (POI data)
         + poi_calibration.pkl (POI statistics)
         + survey_calibration.pkl (weight functions)
         + GLOBAL_PERSONA_LATENT_TASTES (null plan fallback)
         |
[feedback_generator.py: stratified sampling + rating simulation]
         |
[feedback_generator.py] -> feedback.csv (interactions for model training)
```

### Key Algorithms

**Swipe Card Simulation** (plan_generator.py:32-99)
- Iterate through cards from `app.taxonomy.SWIPE_CARDS`
- Probability = base_prob + (enthusiasm * modifier)
- Preferred cards: 75-95% swipe probability
- Non-preferred cards: 15-40% swipe probability
- Aggregate swiped tag weights (2x for preferred, 1x for others)

**Stratified POI Sampling** (feedback_generator.py)
- Compute relevance score for each POI
- Split: top 45% (relevant), bottom 55% (exploratory)
- Sample: 70% from relevant, 30% from exploratory
- Prevents dominance, promotes discovery

**Survey-Calibrated Rating** (feedback_generator.py + load_survey.py)
- Base match score: preference tags × POI features
- Apply survey weight functions (tag, weather, trip style, POI ranking, popularity, time)
- Apply distance decay
- Apply seasonal adjustments
- Add Gaussian noise

### Dependencies

- `pandas` — Data manipulation
- `numpy` — Numerical operations and random sampling
- `app.taxonomy` — SWIPE_CARDS, ALL_WANTS_TAGS, UK_CITY_COORDS
- Generated datasets in `data/processed/` (deepfm_training_dataset.csv, users.csv, travel_plans.csv)
- Calibration pickles in `data/synthetic/calibration/`

## Common Tasks

### Regenerate all synthetic data with default settings
```bash
cd ml_service
python data/synthetic/generate_users_with_swipes.py && \
python data/synthetic/generate_realistic_behavior.py
```

### Generate with custom dataset size
1. Edit `generate_users_with_swipes.py` line 68: `generate_users_with_swipe_preferences(n=20000)`
2. Run `python data/synthetic/generate_users_with_swipes.py`
3. Run `python data/synthetic/generate_realistic_behavior.py`

### Generate with different interaction count
1. Edit `generate_realistic_behavior.py` line 44: `generate_realistic_behavior(n_interactions_per_plan=(10, 30))`
2. Run `python data/synthetic/generate_realistic_behavior.py`

### Change booking rates for all personas
1. Edit `shared/personas.py`: Modify `booking_rate` in all GlobalPersona definitions
2. Regenerate: `python data/synthetic/generate_users_with_swipes.py && python data/synthetic/generate_realistic_behavior.py`

### Adjust exploration vs. preference weighting
1. Edit `feedback_generator.py`: Change `RELEVANT_SAMPLE_RATIO` or `_weighted_sample()` logic
2. Regenerate: `python data/synthetic/generate_realistic_behavior.py`

## See Also

- [app/taxonomy.py](../../app/taxonomy.py) — Tag definitions and city coordinates
- [data/processed/](../processed/) — Generated datasets
- [ml_service/tests/](../tests/) — Unit tests for synthetic data
