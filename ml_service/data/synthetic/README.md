# Synthetic Data Generation

This module generates realistic synthetic user data and user-POI interactions for ML model training and testing.

## Overview

The synthetic data generation system creates three interconnected datasets:

1. **Users** (`users.csv`) — Synthetic users with demographics and behavior traits
2. **Travel Plans** (`travel_plans.csv`) — Per-trip interest configurations linked to users
3. **Feedback** (`feedback.csv`) — User-POI interactions (ratings, bookings, interactions) for DeepFM training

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

The system uses two types of personas to define user behavior:

#### Global Personas (User-level)

Define demographics and general behavior traits:

| Persona | Age | Price Max | Swipe Enthusiasm | Trip Frequency | Booking Rate |
|---------|-----|-----------|------------------|----------------|--------------|
| `young_budget` | 18-28 | 2 | 0.6 | 0.8 | 0.15 |
| `family_comfort` | 32-50 | 4 | 0.5 | 0.5 | 0.35 |
| `affluent_professional` | 28-55 | 5 | 0.7 | 0.6 | 0.40 |
| `retired_leisure` | 55-75 | 4 | 0.5 | 0.4 | 0.45 |
| `local_regular` | 20-70 | 3 | 0.75 | 0.95 | 0.20 |

#### Plan Personas (Trip-level)

Define interest-focused configurations per trip:

| Persona | Primary Interests | Exploration Radius |
|---------|-------------------|--------------------|
| `culture_seeker` | Museum, Art, Historic | 5 km |
| `foodie` | Restaurant, Cafe, Dining | 3 km |
| `nature_lover` | Park, Garden, Outdoor | 10 km |
| `nightlife_enthusiast` | Bar, Club, Music | 4 km |
| `shopping_fan` | Shopping, Market, Fashion | 5 km |
| `relaxed_explorer` | Cafe, Park, Walking | 6 km |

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
python -m data.synthetic.generate_users_with_swipes
```

**Options:**
```
--n_users N              Number of users to generate (default: 200)
--n_plans_per_user N     Travel plans per user (default: 2-4)
--seed N                 Random seed for reproducibility (default: 42)
```

**Outputs:**
- `data/processed/users.csv` — User demographics and behaviors
- `data/processed/travel_plans.csv` — Per-trip interest configurations

### Step 2: Generate User-POI Interactions

```bash
cd ml_service
python -m data.synthetic.generate_realistic_behavior
```

**Options:**
```
--n_interactions N M     Min-max interactions per plan (default: 5-20)
--seed N                 Random seed for reproducibility (default: 42)
```

**Outputs:**
- `data/processed/feedback.csv` — User-POI interaction records for DeepFM training

## Input Files

All scripts expect the following files in `data/processed/`:

| File | Purpose | Source |
|------|---------|--------|
| `deepfm_training_dataset.csv` | POI data with tag_* features | Data pipeline |
| `users.csv` | User demographics (generated by step 1) | Generate step 1 |
| `travel_plans.csv` | User trip plans (generated by step 1) | Generate step 1 |

## Output Files

Generated in `data/processed/`:

| File | Purpose | Records |
|------|---------|---------|
| `users.csv` | Synthetic users with demographics | ~200 (configurable) |
| `travel_plans.csv` | User travel plans with interests | ~400-800 (2-4 per user) |
| `feedback.csv` | User-POI interactions | ~2000-6000 (5-20 per plan) |

### CSV Schema

#### users.csv
```
user_id,global_persona,age,home_city,price_sensitivity,trip_frequency,
card_swipe_enthusiasm,booking_rate
```

#### travel_plans.csv
```
plan_id,user_id,plan_persona,destination,wants_museum,wants_restaurant,...
```

#### feedback.csv
```
user_id,poi_id,timestamp,interaction_type,rating,booking,tag_museum,...
```

## Reproducibility

All scripts use random seeds for deterministic output:

```python
# Generate with seed 123
python -m data.synthetic.generate_users_with_swipes --seed 123
python -m data.synthetic.generate_realistic_behavior --seed 123
```

Same seed → identical output across runs.

## Configuration & Customization

Modify behavior by editing [shared/personas.py](shared/personas.py):

```python
# Edit global persona traits
GLOBAL_PERSONAS["young_budget"] = GlobalPersona(
    age_range=(18, 28),
    price_max=2,
    card_swipe_enthusiasm=0.7,  # Increase from 0.6
    ...
)

# Edit plan persona interests
PLAN_PERSONAS["foodie"] = PlanPersona(
    tag_weights={
        "restaurant": 0.95,  # Increase from 0.9
        "cafe": 0.9,
        ...
    },
    explore_radius_km=3.0,
)
```

Rebuild datasets after changes:
```bash
python -m data.synthetic.generate_users_with_swipes --seed 42
python -m data.synthetic.generate_realistic_behavior --seed 42
```

## Architecture Notes

### Design Rationale

1. **Two-stage pipeline** — Users/plans are independent of POI data, enabling flexible persona iteration
2. **Persona-based system** — Explicit persona definitions make behavior reproducible and auditable
3. **Modular structure** — Separate modules for users, behaviors, calibration support independent testing
4. **Shared config** — Single vocabulary ensures consistent feature encoding across all datasets
5. **Calibration layer** — Pre-computed statistics enable realistic distributions without explicit rules

### Dependencies

- `pandas` — Data manipulation
- `numpy` — Numerical operations
- `app.taxonomy` — Shared tag vocabularies, city coordinates
- Generated datasets in `data/processed/`

## Common Tasks

### Regenerate all synthetic data
```bash
python -m data.synthetic.generate_users_with_swipes --seed 42 && \
python -m data.synthetic.generate_realistic_behavior --seed 42
```

### Generate larger dataset
```bash
python -m data.synthetic.generate_users_with_swipes --n_users 1000 --seed 42
python -m data.synthetic.generate_realistic_behavior --n_interactions 20 50 --seed 42
```

### Change user behaviors
1. Edit `shared/personas.py`
2. Regenerate: `python -m data.synthetic.generate_users_with_swipes --seed 42`
3. Regenerate interactions: `python -m data.synthetic.generate_realistic_behavior --seed 42`

## See Also

- [app/taxonomy.py](../../app/taxonomy.py) — Tag definitions and city coordinates
- [data/processed/](../processed/) — Generated datasets
- [ml_service/tests/](../tests/) — Unit tests for synthetic data
