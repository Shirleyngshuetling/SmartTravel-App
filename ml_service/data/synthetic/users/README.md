# User & Plan Generation

Generate synthetic users and travel plans for ML model training.

## [user_generator.py](user_generator.py)

Generate synthetic users with global personas.

### `generate_users(n_users=200, seed=42) → pd.DataFrame`

Creates synthetic users with demographics and behavior traits.

**Parameters:**
- `n_users` — Number of users to generate
- `seed` — Random seed for reproducibility

**Returns:** DataFrame with columns:
```
user_id                  # UUID
global_persona           # Name of assigned persona
age                      # Sampled from persona age_range
home_city                # Random UK city from app.taxonomy.UK_CITY_COORDS
price_sensitivity        # From persona price_max
trip_frequency           # From persona trip_frequency
card_swipe_enthusiasm    # From persona card_swipe_enthusiasm
booking_rate             # From persona booking_rate
```

**Example:**
```python
users_df = generate_users(n_users=500, seed=42)
# Creates 500 users distributed across global personas
```

## [plan_generator.py](plan_generator.py)

Generate travel plans for each user.

### `generate_travel_plans(users_df, n_plans_per_user=(2, 4), seed=42) → pd.DataFrame`

Creates travel plans with per-trip interest configurations.

**Parameters:**
- `users_df` — Users DataFrame from `generate_users()`
- `n_plans_per_user` — Range of plans per user: (min, max)
- `seed` — Random seed for reproducibility

**Returns:** DataFrame with columns:
```
plan_id                  # UUID
user_id                  # Foreign key to users.csv
plan_persona             # Name of assigned plan persona
destination              # UK city destination
wants_museum            # Binary: 1 if persona weights "museum" > threshold
wants_restaurant         # Binary: 1 if persona weights "restaurant" > threshold
wants_cafe              # ...and so on for all tags in WANTS_VOCAB
... (one column per tag in WANTS_VOCAB)
```

**Example:**
```python
users_df = generate_users(n_users=100, seed=42)
plans_df = generate_travel_plans(users_df, n_plans_per_user=(2, 5), seed=42)
# Creates 200-500 plans across 100 users
```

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
