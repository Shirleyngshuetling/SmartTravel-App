# User & Plan Generation

Generate synthetic users and travel plans with swipe card-based preferences for ML model training.

## [user_generator.py](user_generator.py)

Generate synthetic users with global personas and demographics.

### `generate_users(n_users=1500, seed=None) -> pd.DataFrame`

Creates synthetic users with demographics and behavior traits based on global personas.

**Parameters:**
- `n_users` — Number of users to generate (default: 1500)
- `seed` — Random seed for reproducibility

**Returns:** DataFrame with columns:
```
user_id                      # e.g., "u0000", "u0001"
global_persona               # Assigned persona name (young_budget, family_comfort, etc.)
age                          # Sampled from persona age_range
home_city                    # Random UK city from app.taxonomy.UK_CITY_COORDS
price_sensitivity            # From persona price_max (1-5)
trip_frequency               # From persona trip_frequency (0.0-1.0)
card_swipe_enthusiasm        # From persona card_swipe_enthusiasm (0.0-1.0)
booking_rate                 # From persona booking_rate (0.0-1.0)
interactions_per_trip_min    # Min interactions from persona interactions_per_trip[0]
interactions_per_trip_max    # Max interactions from persona interactions_per_trip[1]
```

**Notes:**
- Users do **NOT** have `wants_*` columns (those come from travel plans)
- Learned preferences are computed later by `generate_realistic_behavior.py` from interaction data

**Example:**
```python
from data.synthetic.users.user_generator import generate_users, save_users
users_df = generate_users(n_users=500, seed=42)
save_users(users_df)  # Saves to data/processed/users.csv
```

## [plan_generator.py](plan_generator.py)

Generate travel plans with swipe card-based preferences using plan personas.

### Overview

Each travel plan is created by:
1. Selecting a plan persona (weighted by affinity to user's global persona)
2. Simulating a swipe card session where the user swipes through cards based on the plan persona's `preferred_cards`
3. Recording which cards were swiped (right/left) to generate preference tags
4. (Optional) Creating null plans for planless browsing

### `generate_travel_plans(users_df, plans_per_user=(1, 4), null_plan_ratio=None, seed=None) -> pd.DataFrame`

Creates travel plans with per-plan swipe preferences.

**Parameters:**
- `users_df` — Users DataFrame from `generate_users()`
- `plans_per_user` — Range of plans per user: (min, max) (default: 1-4)
  - Actual max is adjusted by user's `trip_frequency`: `max_plans = int(plans_per_user[1] * trip_frequency)`
- `null_plan_ratio` — Fraction of plans that are null/planless (overrides `NULL_PLAN_PROBABILITY` if provided)
- `seed` — Random seed for reproducibility

**Returns:** DataFrame with columns:
```
plan_id                        # e.g., "p00000", "p00001"
user_id                        # Foreign key to users.csv
plan_persona                   # Assigned persona name (culture_seeker, foodie_trip, etc.) or "null"
destination_city               # UK city destination (70% chance different from home_city)
destination_type               # Category (city_break, culinary, countryside, etc.)
explore_radius_km              # Search radius in km from destination
is_null_plan                   # Boolean: True if planless browsing, False if swipe-based
swiped_cards                   # Pipe-separated card IDs swiped right (empty if null plan)
travel_plan_onboarding_wants   # Pipe-separated preference tags from swiped cards (empty if null plan)
negative_wants                 # Pipe-separated tags explicitly rejected during swiping
preference_strength            # JSON dict: {tag: aggregated_weight} (used for rating simulation)
```

**Plan Types:**

1. **Swipe-based Plans** (70% by default)
   - User swipes through cards aligned with plan persona's `preferred_cards`
   - `travel_plan_onboarding_wants` contains tags from swiped cards
   - `preference_strength` records how many times each tag was swiped

2. **Null Plans** (30% by default, configurable)
   - User browses without a specific plan
   - `is_null_plan = True`
   - `travel_plan_onboarding_wants` is empty
   - Feedback generation uses `GLOBAL_PERSONA_LATENT_TASTES` instead

**Example:**
```python
from data.synthetic.users.user_generator import generate_users
from data.synthetic.users.plan_generator import generate_travel_plans, save_travel_plans

users_df = generate_users(n_users=100, seed=42)
plans_df = generate_travel_plans(users_df, plans_per_user=(1, 4), seed=42)
# Creates ~200-400 plans across 100 users
# ~30% will be null plans (planless browsing)

save_travel_plans(plans_df)  # Saves to data/processed/travel_plans.csv
```

### Swipe Card Simulation

The `simulate_plan_swipe_session()` function:
1. Iterates through all available cards from `app.taxonomy.SWIPE_CARDS`
2. For each card:
   - If card is in plan persona's `preferred_cards`: 75-95% swipe probability
   - Otherwise: 15-40% swipe probability
   - Probability adjusted by user's `card_swipe_enthusiasm`
3. Records swiped cards and their tags
4. Aggregates tag weights (preferred cards count as 2, others count as 1)
5. Returns preference strength dict and negative tags list

## Usage in Pipeline

Typically run via [generate_users_with_swipes.py](../generate_users_with_swipes.py):

```bash
cd ml_service
python -m data.synthetic.generate_users_with_swipes --n_users 500 --seed 42
```

Or programmatically:

```python
from data.synthetic.users.user_generator import generate_users
from data.synthetic.users.plan_generator import generate_travel_plans

users = generate_users(n_users=200, seed=42)
plans = generate_travel_plans(users, n_plans_per_user=(2, 4), seed=42)

users.to_csv("data/processed/users.csv", index=False)
plans.to_csv("data/processed/travel_plans.csv", index=False)
```

## Data Output

Both functions save to `data/processed/` automatically:
- `users.csv` — Synthetic user profiles
- `travel_plans.csv` — User travel plans with interest tags

## Persona Assignment

Each user is assigned a random global persona from:
- `young_budget`
- `family_comfort`
- `affluent_professional`
- `retired_leisure`
- `local_regular`

Each plan is assigned a random plan persona from:
- `culture_seeker`
- `foodie`
- `nature_lover`
- `nightlife_enthusiast`
- `shopping_fan`
- `relaxed_explorer`

Assignment is random but deterministic given a seed.

## Customization

To modify user/plan generation behavior, edit [../shared/personas.py](../shared/personas.py) to change:
- Age ranges, price sensitivity, booking rates
- Interest weights for plan personas
- Exploration radius preferences

Then regenerate:
```bash
python -m data.synthetic.generate_users_with_swipes --seed 42
```
