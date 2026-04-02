# Shared Utilities

Shared configuration and definitions used across all synthetic data generation modules.

## [config.py](config.py)

Single source of truth for:
- **Vocabulary**: Tag-to-index mappings from `app.taxonomy.ALL_WANTS_TAGS`
- **Paths**: Input/output dataset locations in `data/processed/` and `data/synthetic/calibration/`
- **Constants**: Earth radius, calibration directories

**Key exports:**
- `WANTS_VOCAB` — Tag → vocabulary index mapping
- `WANTS_VOCAB_SIZE` — Total tags + 1 (for padding)
- `POI_DATASET` — Input POI features
- `USER_DATASET` — Input user data
- `TRAVEL_PLANS_DATASET` — Input travel plans
- `OUTPUT_FEEDBACK` — Output interactions (feedback.csv)

## [personas.py](personas.py)

Dataclass definitions for user and plan behavior personas.

### GlobalPersona

User-level demographics and behavior traits:

```python
@dataclass
class GlobalPersona:
    age_range: tuple[int, int]              # (min_age, max_age)
    price_max: int                          # 1=budget → 5=luxury
    card_swipe_enthusiasm: float            # 0-1 probability
    trip_frequency: float                   # 0-1 how often
    interactions_per_trip: tuple[int, int]  # (min, max) interactions
    booking_rate: float                     # 0-1 probability
```

Pre-defined personas:
- `young_budget` — Budget-conscious, high trip frequency
- `family_comfort` — Moderate spending, medium trip frequency
- `affluent_professional` — Luxury preferences, good booking rate
- `retired_leisure` — Flexible spending, lower trip frequency
- `local_regular` — Budget-friendly, very high trip frequency

### PlanPersona

Interest-focused per-trip configuration:

```python
@dataclass
class PlanPersona:
    tag_weights: dict[str, float]      # Tag → interest weight (0-1)
    explore_radius_km: float           # How far to explore (default: 5.0)
```

Pre-defined personas:
- `culture_seeker` — Museums, art, historic sites
- `foodie` — Restaurants, cafes, dining
- `nature_lover` — Parks, gardens, outdoor activities
- `nightlife_enthusiast` — Bars, clubs, entertainment
- `shopping_fan` — Shopping, markets, retail
- `relaxed_explorer` — Mixed culture/nature/cafe interests

## Usage

Import from other modules:

```python
from data.synthetic.shared.config import POI_DATASET, USER_DATASET, WANTS_VOCAB
from data.synthetic.shared.personas import GLOBAL_PERSONAS, PLAN_PERSONAS

# Access predefined personas
young_user = GLOBAL_PERSONAS["young_budget"]
foodie_plan = PLAN_PERSONAS["foodie"]
```

## Customization

To modify behavior for all synthetic data generation:

1. **Edit personas:** Modify `GLOBAL_PERSONAS` or `PLAN_PERSONAS` dictionaries
2. **Edit paths:** Update dataset paths in `config.py` if structure changes
3. **Add new personas:** Add to the dictionaries in `personas.py`

Example: Create a "luxury_traveler" persona:

```python
# In personas.py, add to GLOBAL_PERSONAS:
"luxury_traveler": GlobalPersona(
    age_range=(35, 65),
    price_max=5,
    card_swipe_enthusiasm=0.8,
    trip_frequency=0.7,
    interactions_per_trip=(15, 35),
    booking_rate=0.50,
)
```

Then regenerate synthetic data with the new persona included.
