# Feature Store — Behavioral Feature Computation

Sub-package responsible for computing learned user preferences from clickstream events. This is the **engine** that powers personalization — all heavy lifting for evidence-based scoring lives here.

## Overview

The feature store pipeline transforms raw user interactions into calibrated preference scores:

```
MongoDB user_events collection
          ↓
    [event_processor.py]
     Event accumulation with time decay
          ↓
    [scoring.py]
   Evidence-based curve + intent checks
          ↓
  [document_builder.py]
  MongoDB feature_store document
          ↓
   At inference time, main.py merges
   these learned preferences with
   plan preferences
```

## Architecture

### 1. Constants & Configuration (`constants.py`)

**Single source of truth** for all tunable weights and thresholds.

**Event Type Weights** (per interaction type):
```python
EVENT_WEIGHTS = {
    "card_click": 1.0,          # User clicked on POI card
    "card_dwell": 0.3,          # User looked at card (no click)
    "modal_dwell": 0.5,         # User opened detail modal
    "card_impression": 0.1,     # Card was shown to user
    "tripbag_add": 1.2,         # User saved to trip (strong signal)
    "tripbag_remove": -1.2,     # User removed from trip (disinterest)
    "poi_completed": 2.5,       # User physically visited (ground truth)
    "visit_navigate_click": 1.8,# Navigation intent
    "feedback_submitted": 1.5,  # Explicit feedback
    # ... more event types
}
```

**Dwell Quality**:
- `CARD_DWELL_CLICK_WEIGHT = 0.3` — Dwell followed by click
- `CARD_DWELL_NO_CLICK_WEIGHT = 0.15` — Dwell alone

**Feedback Rating** (1-5 scale):
- `FEEDBACK_RATING_NEUTRAL = 3.0` — Midpoint (neutral)
- `FEEDBACK_RATING_MAX = 5.0` — Max rating
- `FEEDBACK_BASE_WEIGHT = 1.5` — Weight magnitude at extremes

**Time Decay**:
- `DECAY_HALF_LIFE_DAYS = 14.0` — Events older than this contribute ~50% weight

**Evidence Scoring Thresholds**:
- `ACTIVITY_BASELINE_LEVEL = 100` — Session size normalization target
- `EVIDENCE_CURVE_STEEPNESS = 0.15` — Asymptotic curve slope
- `HIGH_INTENT_THRESHOLD = 0.65` — Minimum score requiring hard actions
- `HIGH_INTENT_MIN_RATIO = 0.5` — % hard actions needed
- `IMPRESSION_DAMPENING_MIN_IMPRESSIONS = 5` — Min shows before penalty
- `IMPRESSION_DAMPENING_ENGAGEMENT_RATIO = 0.1` — Min engagement %

**Beta-Binomial Priors**:
- `BETA_PRIOR_ALPHA = 1.0, BETA_PRIOR_BETA = 1.0` — Uniform prior
- `HARD_ACTION_ALPHA_INCREMENT = 3, SOFT_ACTION_ALPHA_INCREMENT = 1` — Update rules

### 2. Event Processing (`event_processor.py`)

**Core class**: `EventAccumulator`

Transforms raw MongoDB `user_events` into structured preference scores.

**Input**: List of user events
```json
{
  "user_id": "u0001",
  "event_type": "card_click",
  "category": "museum",
  "timestamp": "2024-01-15T10:30:00Z",
  "poi_id": "osm_123456"
}
```

**Process**:
1. Group events by category (museum, restaurant, park, etc.)
2. For each event, apply:
   - Event type weight (from `EVENT_WEIGHTS`)
   - Time decay (exponential half-life)
   - Special handling for feedback (linear scale from 1-5 rating)
3. Accumulate weighted points per category
4. Apply dwell quality (dwell_click vs dwell_alone)

**Output**: Dict of category -> accumulated_points
```python
{
  "museum": 45.2,     # Normalized points
  "restaurant": 12.5,
  "park": 8.1,
  # ...
}
```

### 3. Scoring Functions (`scoring.py`)

**Pure functions** for scoring logic (no side effects).

#### Time Decay
```python
def decay_weight(days_old: float, half_life: float) -> float:
    """Exponential decay: 0.5^(days_old / half_life)"""
    return 0.5 ** (days_old / half_life)
```

Example: 14 days old -> 0.5 weight, 28 days old -> 0.25 weight

#### Evidence-Based Curve
```python
def evidence_score(normalized_points: float, steepness: float) -> float:
    """Asymptotic curve: 1 - e^(-steepness * points)"""
    return 1 - math.exp(-steepness * normalized_points)
```

Key property: Requires substantial points to approach 1.0, preventing premature saturation.

At 50 points: ~53% score. At 100 points: ~78% score.

#### Activity Normalization
```python
def normalize_for_activity(
    points: float,
    total_weighted_events: float,
    baseline: float = 100
) -> float:
    """Adjust points for user activity level.
    
    Formula: (points / total_events) * baseline
    """
```

**Why critical**: Without this, active users (1000 events) inflate all categories.
- Active user: 30 museum events / 200 total -> 15 normalized
- Casual user: 5 museum events / 20 total -> 25 normalized
  -> Casual user gets higher score

#### Intent Override
```python
def check_high_intent(
    hard_action_points: float,
    total_points: float,
    threshold: float = 0.65
) -> bool:
    """Only allow high scores if ≥50% of evidence comes from hard actions.
    
    Hard actions: tripbag_add, navigate, itinerary_add, feedback
    Soft actions: card_click, card_dwell, impressions
    """
```

Prevents high scores from passive exposure.

#### Impression Dampening
```python
def apply_impression_dampening(
    score: float,
    engagement_rate: float,
    min_impressions: int = 5
) -> float:
    """Penalize consistently-ignored categories.
    
    If shown 5+ times with <10% engagement -> penalty
    Example: Museum shown 50 times, clicked 1 -> strong penalty
    """
```

### 4. Document Building (`document_builder.py`)

**Assembles final feature_store MongoDB document**.

**Input**:
- Raw accumulated scores per category (from `event_processor`)
- Existing learned preferences (from prior aggregation)

**Process**:
1. Apply activity normalization
2. Apply evidence-based curve
3. Apply high-intent override
4. Apply impression dampening
5. Merge with existing learned preferences (weighted by recency)
6. Compute timestamp and version info

**Output**: MongoDB document
```json
{
  "user_id": "u0001",
  "version": 2,
  "timestamp": "2024-01-20T15:30:00Z",
  "learned_wants": {
    "wants_museum": 0.78,
    "wants_cafe": 0.45,
    "wants_restaurant": 0.62,
    "wants_nature": 0.35,
    # ... all 71 wants_* features
  },
  "feature_metadata": {
    "museum": {
      "raw_points": 45.2,
      "normalized_points": 23.1,
      "intent_qualified": true,
      "engagement_rate": 0.45,
      "confidence": 0.78
    }
  },
  "total_events_processed": 127,
  "aggregation_duration_seconds": 1.23
}
```

### 5. POI Statistics (`poi_stats.py`)

**Computes global POI metrics** used for cold-start and fallback ranking.

Metrics per POI:
- Click-through rate (CTR): `clicks / impressions`
- Completion rate: `visits / views`
- Average rating: aggregated from feedback
- Popularity score: derived from CTR + completion + rating

**Usage**: When a user has no learned preferences (cold-start), rank by POI popularity.

### 6. Co-occurrence Analysis (`cooccurrence.py`)

**Builds place co-occurrence matrix**: Users who added X also added Y.

**Algorithm**:
1. For each user's tripbag, find pairs of added places
2. Increment co-occurrence count for each pair
3. Normalize by total co-occurrences

**Output**: Co-occurrence graph
```
museum_A -> 0.3 -> restaurant_B (30% of users who added A also added B)
museum_A -> 0.2 -> park_C
# ...
```

**Usage**: `tripbag_service.also_added()` uses this to recommend related places.

## Four-Part Evidence-Based Scoring Strategy

This is the **core innovation** of the feature store. Instead of naive max normalization:

### Problem with Max Normalization
```
User A: [100 museum clicks, 50 restaurant clicks] -> museum:1.0, restaurant:0.5
User B: [2 museum clicks, 1 restaurant click] -> museum:1.0, restaurant:0.5
```
Both users appear to have same preferences! But User A has 150 events while User B has 3.

### Solution: Four-Part Strategy

**Part 1: Activity Normalization**
- Adjust scores based on total activity
- User A: 100/150*100 = 66.7 normalized, User B: 2/3*100 = 66.7 normalized
  -> Now both show ~same absolute score

**Part 2: Absolute Thresholding (Asymptotic Curve)**
- score = 1 - e^(-0.15 × normalized_points)
- Curve: 0 points -> 0%, 50 points -> 53%, 100 points -> 78%, 200+ -> ~98%
- Prevents premature saturation (few clicks ≠ 1.0 score)

**Part 3: High-Intent Override**
- If score > 0.65, require ≥50% of evidence from "hard" actions
- Hard: tripbag_add, navigate, itinerary_add, feedback
- Soft: card_click, card_dwell, impressions
- Example: User scrolled 20 restaurant cards (soft) but never saved one -> score capped at 0.65

**Part 4: Impression Dampening**
- Track: How many times was category shown vs engaged?
- If shown 5+ times with <10% engagement -> penalty
- Example: Museum card shown 50 times, clicked 1 -> strong penalty despite some click

## Data Flow: Raw Events -> Learned Preferences

```
user_events (MongoDB)
   ↓
[Event Processor]
  - Group by category
  - Apply time decay: older events worth less
  - Apply event type weight
  ↓
Accumulated scores per category
  ↓
[Activity Normalization]
  - Adjust for total_events: (points/total)*100
  ↓
Normalized points
  ↓
[Evidence Curve]
  - score = 1 - e^(-0.15 * points)
  ↓
Provisional scores (0-1 range)
  ↓
[High-Intent Override]
  - If score > 0.65, check hard_action_ratio ≥ 0.5
  - If not, cap at 0.65
  ↓
[Impression Dampening]
  - If engagement_rate < 10% and impressions > 5, apply penalty
  ↓
Final learned preferences (wants_* features)
  ↓
[Document Builder]
  - Merge with existing learned preferences
  - Add metadata
  ↓
MongoDB feature_store document
```

## Example: User Museum Preference

**Raw events** (last 30 days):
```
card_impression: 50 events (weight 0.1 each)   -> 5.0 points
card_click: 8 events (weight 1.0 each)         -> 8.0 points
card_dwell: 3 events (weight 0.3 each)         -> 0.9 points
tripbag_add: 2 events (weight 1.2 each)        -> 2.4 points
card_impression (post-click): 20 events        -> no additional points (already clicked)
─────────────────────────────────────────────────────────
Total: 16.3 weighted points
```

**Activity normalization** (total_weighted_events = 120):
```
normalized = (16.3 / 120) * 100 = 13.6 normalized points
```

**Evidence curve** (steepness = 0.15):
```
score = 1 - e^(-0.15 * 13.6) = 1 - e^(-2.04) = 1 - 0.131 = 0.869
```

**High-intent check**:
```
hard_action_points = 2.4 (tripbag_add) + 0.3 (feedback) = 2.7
hard_ratio = 2.7 / 16.3 = 0.166 = 16.6%

Threshold: ≥50%? NO -> But score is 0.869 > 0.65
-> Cap at 0.65
```

**Impression dampening**:
```
engagement = (8 clicks + 2 adds) / 50 impressions = 10 / 50 = 20%
Threshold: ≥10%? YES -> No penalty
-> Final score: 0.65
```

**Result**: `wants_art_history` (museum maps to this) = 0.65

## Running Feature Aggregation

### Programmatic
```python
from app.feature_aggregator import aggregate_all_users, aggregate_single_user

# All users
await aggregate_all_users()

# Single user
await aggregate_single_user("u0001")
```

### CLI
```bash
python -m app.feature_aggregator          # all users
python -m app.feature_aggregator u0001    # single user
```

### HTTP (triggered by main.py endpoints)
```bash
POST /api/ml/aggregation/trigger
```

### Scheduled
APScheduler runs every `DEFAULT_AGGREGATION_INTERVAL_MINUTES` (60 minutes by default).

## Monitoring & Debugging

Check aggregation job:
```python
# In MongoDB
db.feature_store.find_one({"user_id": "u0001"})

# Get feature_metadata to debug scoring
{
  "user_id": "u0001",
  "feature_metadata": {
    "museum": {
      "raw_points": 16.3,
      "normalized_points": 13.6,
      "score_before_intent": 0.869,
      "score_after_intent": 0.65,
      "engagement_rate": 0.20,
      "final_score": 0.65
    }
  }
}
```

## Performance Notes

- **Aggregation for 1000 users**: ~60-90 seconds (MongoDB reads + computation)
- **Per-user computation**: ~50-100ms (event accumulation + scoring)
- **Memory**: Loads entire event stream for user -> O(n_events) memory
- **Database**: Single write per user per aggregation run (upsert)

For large user bases, consider:
- Parallelizing across user shards
- Incremental aggregation (delta from last run)
- Caching scored categories

## Integration with Main Service

`main.py` loads learned preferences at request time:

```python
# Load learned features from feature_store
learned_features = load_behavioral_features(user_id)

# Merge with plan preferences
wants = merge_preferences(plan_wants, learned_features)

# Pass to DeepFM model
prediction = predictor.predict(context, wants, candidates)
```

This means **preference learning is decoupled from inference** — new learned preferences are automatically available on next request after aggregation.
