# User-POI Interaction Simulation

Generate realistic user-POI interactions (feedback) for DeepFM model training.

## Overview

This module simulates how users interact with Points of Interest (POIs) based on:
- User preferences from travel plans (`wants_*` tags)
- POI features (`tag_*` tags)
- Contextual factors (distance, season, weather, time of day)
- User personas (booking rates, price sensitivity)

## [poi_loader.py](poi_loader.py)

Load and cache POI features from the training dataset.

### `load_poi_dataset() → pd.DataFrame`

Load the POI dataset:
```python
from data.synthetic.behavior.poi_loader import load_poi_dataset
poi_df = load_poi_dataset()
# Columns: poi_id, name, location, tag_museum, tag_restaurant, ...
```

### `extract_poi_features() → dict`

Extract POI features into structured format:
```python
from data.synthetic.behavior.poi_loader import extract_poi_features
poi_features = extract_poi_features()
# Returns: {poi_id: {tag_name: weight, ...}, ...}
```

Used by feedback generator to match user preferences with POI characteristics.

## [feedback_generator.py](feedback_generator.py)

Generate user-POI interaction feedback rows.

### `generate_feedback(users_df, plans_df, poi_features, ...) → pd.DataFrame`

Generate user-POI interactions.

**Parameters:**
- `users_df` — Users DataFrame from user generation
- `plans_df` — Travel plans DataFrame from plan generation
- `poi_features` — POI features dict from `poi_loader.extract_poi_features()`
- `n_interactions_per_plan` — (min, max) interactions per plan
- `seed` — Random seed for reproducibility

**Returns:** DataFrame with columns:
```
user_id                 # User performing interaction
poi_id                  # POI being rated/bookmarked
timestamp               # Interaction datetime
interaction_type        # "rating", "bookmark", "view"
rating                  # 1-5 stars (if rating)
booking                 # 0/1 (if booking)
tag_museum             # POI feature: 1 if has museum tag
tag_restaurant         # POI feature: 1 if has restaurant tag
... (one column per tag in vocabulary)
```

### `save_feedback(feedback_df, output_path)`

Save feedback DataFrame to CSV:
```python
from data.synthetic.behavior.feedback_generator import save_feedback
save_feedback(feedback_df, "data/processed/feedback.csv")
```

## [rating_simulator.py](rating_simulator.py)

Simulate realistic rating scores for user-POI pairs.

### `simulate_rating(user_persona, plan_persona, poi_features, ...) → int`

Compute a rating (1-5 stars) based on:
- User preferences (from plan_persona's wants_* tags)
- POI characteristics (tag_* features)
- Contextual factors (distance, weather, season, time of day)
- User booking tendency

**Parameters:**
- `user_persona` — Global persona for user
- `plan_persona` — Plan persona for this trip
- `poi_features` — POI tag weights
- `context` — Dict with distance, season, weather, time_of_day
- Other modifiers

**Returns:** Rating (1-5) or None if user wouldn't interact

**Example:**
```python
from data.synthetic.behavior.rating_simulator import simulate_rating
rating = simulate_rating(
    user_persona="young_budget",
    plan_persona="foodie",
    poi_features={"restaurant": 0.9, "cafe": 0.7},
    context={"distance_km": 2, "weather": "sunny"},
)
# Returns 4 if high match, 1 if low match
```


## Usage in Pipeline

Typically run via [generate_realistic_behavior.py](../generate_realistic_behavior.py):

```bash
cd ml_service
python -m data.synthetic.generate_realistic_behavior --n_interactions 5 20 --seed 42
```

Or programmatically:

```python
from data.synthetic.behavior.poi_loader import extract_poi_features
from data.synthetic.behavior.feedback_generator import generate_feedback, save_feedback
from data.synthetic.users.user_generator import generate_users
from data.synthetic.users.plan_generator import generate_travel_plans

# Load data
users = generate_users(n_users=200, seed=42)
plans = generate_travel_plans(users, seed=42)
poi_features = extract_poi_features()

# Generate interactions
feedback = generate_feedback(
    users, plans, poi_features,
    n_interactions_per_plan=(5, 20),
    seed=42
)

# Save
save_feedback(feedback, "data/processed/feedback.csv")
```

## Data Output

Generates `data/processed/feedback.csv` with user-POI interactions:
- ~5-20 interactions per user plan
- Realistic ratings based on user preferences and POI features
- Contextual variation (season, weather, distance effects)

## Preference Matching Algorithm

Rating computation:
1. **Base score** — How well POI matches user preferences (wants_* vs tag_*)
2. **POI quality** — Quality signals from the training data
3. **Context adjustment** — Season, weather, time of day modifiers
4. **User tendency** — Booking rate and price sensitivity
5. **Final rating** — Combined signal, normalized to 1-5 scale

Example:
- User is a "culture_seeker" (museums, art, historic)
- Plan persona has wants_museum=1, wants_restaurant=0
- POI has tag_museum=0.95, tag_restaurant=0.1
- Context: nearby, sunny, summer
- **Result:** High rating (4-5 stars)

## Customization

To modify interaction simulation:

1. **Edit personas** in [../shared/personas.py](../shared/personas.py):
   - Change `tag_weights` to adjust interest levels
   - Change `booking_rate` to adjust interaction tendency

2. **Edit rating logic** in [rating_simulator.py](rating_simulator.py):
   - Adjust how preference match is computed
   - Modify context factors (distance, season, etc.)

3. **Regenerate feedback:**
   ```bash
   python -m data.synthetic.generate_realistic_behavior --seed 42
   ```

## See Also

- [../generate_realistic_behavior.py](../generate_realistic_behavior.py) — Main orchestrator
- [../shared/personas.py](../shared/personas.py) — Persona definitions
- [../shared/config.py](../shared/config.py) — Vocabulary and paths
