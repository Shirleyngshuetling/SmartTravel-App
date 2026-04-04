# Database Integration Overview

## Quick Navigation
- [PostgreSQL Overview](#1-postgresql--structured-relational-data-core-entities)
- [ER Diagram](#database-er-diagram)
- [MongoDB](#2-mongodb-flexible-events-features-snapshots)
- [Redis](#3-redis--otp-challenge-storage)
- [Integration Flow](#integration-flow)

## 1. PostgreSQL — Structured, Relational Data (Core Entities)
Used for stable, transactional records such as users, destinations, plans, trip scheduling, and structured feedback.

| Table                     | Key Columns / Fields                                                                                                                                                                                                                                                                                                             | Purpose                                                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **cities**                | `city_id`, `city_name`, `country`, `geom`                                                                                                                                                                                                                                                                                       | Stores basic city metadata. Supports geospatial operations via PostGIS.                                                |
| **users**                 | `user_id`, `username`, `full_name`, `email`, `password_hash`, `age`, `price_sensitivity`, `preferred_language`, `preferred_distance_unit`, `preferred_temperature_unit`, `preferred_currency`, `last_login`, `is_active`, `created_at`, `updated_at` | Stores user accounts, traveler attributes, and preference information for personalization.                             |
| **profile_images**        | `user_id`, `image_data`, `updated_at`                                                                                                                                                                                                                                                                                            | Stores user profile image data (base64) in a 1:1 relation with users.                                                  |
| **places_of_interest**    | `place_id`, `google_id`, `city_id`, `place_name`, `category`, `popularity_score`, `image_urls`, `geom`, `created_at`, `updated_at`                                                                                          | Core POI dataset used for Explore, Tripbag, itinerary generation, and ML recommendation features.                      |
| **poi_tags**              | `poi_tag_id`, `place_id`, `tag_name`, `created_at`                                                                                                                                                                                                                                                                              | Normalized POI tags (many tags per place). Enforces unique `(place_id, tag_name)`.                                     |
| **poi_cuisines**          | `poi_cuisine_id`, `place_id`, `cuisine_name`, `created_at`                                                                                                                                                                                                                                                                      | Normalized POI cuisines (many cuisines per place). Enforces unique `(place_id, cuisine_name)`.                         |
| **travel_plans**          | `plan_id`, `user_id`, `plan_name`, `city_id`, `start_date`, `end_date`, `created_at`, `updated_at` | Stores a user's trip configuration and core metadata for itinerary planning.       |
| **travel_plan_preferences** | `plan_id`, `preference_key`, `created_at` | Normalized many-to-one preference mapping for travel plans (e.g. chill_cafe, art_history). Replaces fixed boolean columns in `travel_plans`. |
| **trip_days**             | `day_id`, `plan_id`, `day_number`, `date`                                                                                                                                                                                                                                                                                        | Represents individual days within a travel plan. Used to group scheduled activities chronologically.                   |
| **tripbag_items**         | `tripbag_id`, `user_id`, `place_id`, `added_at`                                                                                                                                                                                                                                            | Stores wishlist-style saved places (“Tripbag”), with one record per user-place pair.                            |
| **schedule_entries**      | `schedule_id`, `day_id`, `place_id`, `sequence_order`, `notes`, `is_completed`, `dwell_minutes`, `created_at`, `updated_at`                                                                                                                                              | Represents itinerary items scheduled for each day. Supports ordering, completion status, and time spent at location. |
| **ai_insights_cache**     | `cache_id`, `place_id`, `preference_tag`, `dynamic_tags[]`, `short_description`, `pro_tips[]`, `crowd_vibe_guess`, `created_at`, `updated_at`                                                                                                                                                                                                                               | Caches AI insights for places per preference tag, aligned to the current Place Insights modal payload.                  |
| **user_place_interactions** | `interaction_id`, `user_id`, `place_id`, `pre_visit_interest`, `post_visit_rating`, `feedback_tags`, `created_at`, `updated_at`                                                                                                                                                                                                                                     | Captures pre-visit interest and post-visit feedback for places. Supports AI insights personalization and learning.      |
| **media_pins**            | `pin_id`, `plan_id`, `day_index`, `place_id`, `photo_data`, `mood`, `note`, `geom`, `created_at`                                                                                                                                                                                                                                 | Stores photo, mood, and note footprints captured during a visit. Links to a specific day within a plan and location.   |


---

## Database ER diagram

![ER diagram for database](../admin_documents/Images/database_images/ER_diagram.png)

The ER diagram shows the relational structure of the system’s PostgreSQL database. It highlights entities such as users, cities, places of interest, travel plans, and schedule entries, and shows how one-to-many relationships enforce referential integrity. We have included normalisation to reduce redundancy while ensuring an efficient database.

## 2. MongoDB (Flexible Events, Features, Snapshots)
Tracks discrete events, aggregated features, and model snapshots for ML training and serving.
Use MongoDB for high-volume, append-only event logs and denormalized feature vectors that support real-time inference without n+1 joins to Postgres.

**Collections:**
1. `user_events` - Clickstream events from Explore page with full feature context for training
2. `recommendation_logs` - Immutable snapshots of model inputs/outputs for reproducibility and debugging
3. `feature_store` - Precomputed user and plan feature vectors (tags, weights, behavioral signals)
4. `place_cooccurrence` - Aggregated co-occurrence statistics for "other travellers also saved" recommendations
5. `poi_behavioral_stats` - Per-POI engagement metrics (CTR, impressions, clicks) updated after each recommendation

### 1. `user_events` (Clickstream & Behaviour Events)

Tracks every user interaction on the **Explore** page. Each document represents a single atomic event. Downstream consumers include the analytics dashboard, implicit-rating pipeline, and DeepFM retraining jobs.

#### Event Types

**Explore Page Events:**

| `event` value | Trigger | Signal strength | Entity type |
|---|---|---|---|
| `card_impression` | POI card ≥ 50% visible in viewport for ≥ 1s | Weak positive (awareness) | `destination` |
| `card_dwell` | POI card leaves viewport (carries `dwell_ms`) | Medium positive (attention) | `destination` |
| `card_click` | User taps a POI card (opens PlaceInsightsModal) | Strong positive (explicit interest) | `destination` |
| `modal_dwell` | PlaceInsightsModal closes (carries `dwell_ms`) | Very strong (reading AI insights) | `destination` |
| `marker_click` | User taps a map marker | Explicit interest | `destination` |
| `tripbag_add` | User adds POI to Tripbag | Very strong positive | `destination` |
| `tripbag_remove` | User removes POI from Tripbag | Strong negative (abandonment) | `destination` |
| `filter_click` | User switches category filter | Preference refinement | `filter` |
| `scroll_depth` | User reaches 25/50/75/90% scroll depth | Engagement depth | `page` |

**Roadmap & Scheduling Events:**

| `event` value | Trigger | Signal strength | Notes |
|---|---|---|---|
| `itinerary_add` | User adds POI to Roadmap (schedule) | Strong positive (commitment) | Carries `day_index`, `place_ids` |
| `itinerary_remove` | User removes POI from Roadmap | Negative | Carries `day_index`, `place_ids` |
| `schedule_navigate_click` | User taps "Navigate" in schedule | Very strong (real-world intent) | Carries `origin_id`, `destination_id` |
| `arrange_click` | User reorders POIs in day view | Medium (engagement) | Carries `place_ids` |
| `manual_reorder` | User manually reorders in roadmap | Medium (planning intensity) | Carries `from_index`, `to_index`, `day_index` |
| `ai_sort_used` | User taps "Optimize Day" button | Medium (delegates to AI) | Carries `sort_mode` |
| `roadmap_dwell` | Time spent organizing roadmap | Medium (planning investment) | Carries `dwell_ms` |

**Visit Execution Events:**

| `event` value | Trigger | Signal strength | Notes |
|---|---|---|---|
| `visit_day_complete` | User completes all POIs in a day | Strong (ground truth) | Carries `total_count`, `elapsed_ms` |
| `visit_day_end_early` | User ends a visit day before all POIs | Strong (ground truth) | Carries `completed_count`, `completion_ratio` |
| `poi_completed` | User completes a single POI | Strong (ground truth) | Carries `elapsed_ms`, `was_dwell_prompted` |
| `visit_navigate_click` | User click navigation button for a poi from VisitScreen | Very strong (real-world) | Carries `origin_id`, `destination_id` |
| `trip_ended` | User ends the entire trip | Very strong (ground truth) | Carries `total_pois`, `completed_pois`, `total_days` |

**Feedback & Media Events:**

| `event` value | Trigger | Signal strength | Notes |
|---|---|---|---|
| `feedback_submitted` | User rates a POI (1-5 stars) | Very strong (explicit label) | Carries `rating`, `rating_type`, `feedback_tags` |
| `media_pin_drop` | User captures photo/mood at location | Strong (emotional engagement) | Carries `mood`, `has_note`, `has_photo` |
| `media_pin_share` | User shares media pin | Medium (social validation) | Carries `pin_count` |
| `calendar_export` | User exports trip to calendar | Medium (external validation) | Carries `num_events_exported`, `num_days` |

**Other Events:**

| `event` value | Trigger | Signal strength | Notes |
|---|---|---|---|
| `plan_reopened` | User reopens a previous travel plan | Medium (intent to reuse) | Contextual event |

#### Document Example (card_dwell event)

```json
{
  "_id": { "$oid": "507f1f77bcf86cd799439011" },
  "ts": { "$date": "2025-11-08T10:35:11Z" },
  "user_id": "user123",
  "session_id": "sess_9c6c42d3e4f5",
  "plan_id": null,
  "event": "card_dwell",
  "page": "explore",

  "entity": {
    "type": "destination",
    "id": "378493707",
    "name": "London Bridge",
    "category": "Attraction",
    "poi_tags": "historic|landmark|monument",
    "poi_cuisines": "",
    "poi_popularity": 0.89,
    "poi_city": "London"
  },

  "ui": {
    "surface": "Attraction",
    "rank": 0,
    "scroll_depth": 0.35,
    "card_visible_pct": 0.92,
    "rec_id": "rec_user123_1699427711083_abc123"
  },

  "metrics": {
    "dwell_ms": 3200
  },

  "device": {
    "platform": "ios",
    "model": "iPhone 15",
    "screen": { "w": 393, "h": 852 }
  },

  "context": {
    "weather_condition": "Clear",
    "temperature": 15.2,
    "season": "autumn",
    "time_of_day": "afternoon",
    "hour": 14,
    "event_count": 2,
    "event_rank": 4.5
  }
}
```

#### Other Event Examples

**`filter_click`** — user switches from "All" filter category to "Attraction" filter category:
```json
{
  "event": "filter_click",
  "page": "explore",
  "entity": { "type": "filter", "id": "Attraction", "name": "Attraction" },
  "metrics": { "filter_from": "All", "filter_to": "Attraction" }
}
```

**`tripbag_add`** — user likes a POI:
```json
{
  "event": "tripbag_add",
  "page": "explore",
  "entity": { "type": "destination", "id": "378493707", "name": "London Bridge", "category": "Attraction" }
}
```

**`scroll_depth`** — user reaches 75 % scroll:
```json
{
  "event": "scroll_depth",
  "page": "explore",
  "entity": { "type": "page", "id": "explore" },
  "metrics": { "milestone": 0.75 }
}
```

**`card_click`** — user taps a POI card (opens AI Insights modal):
```json
{
  "event": "card_click",
  "page": "explore",
  "entity": { "type": "destination", "id": "378493707", "name": "London Bridge", "category": "Attraction" },
  "ui": { "surface": "Attraction", "rank": 2, "scroll_depth": 0.35 }
}
```

**`modal_dwell`** — user closes PlaceInsightsModal after reading insights:
```json
{
  "event": "modal_dwell",
  "page": "explore",
  "entity": { "type": "destination", "id": "378493707", "name": "London Bridge", "category": "Attraction" },
  "metrics": { "dwell_ms": 8500 }
}
```

**`marker_click`** — user taps a map marker:
```json
{
  "event": "marker_click",
  "page": "explore",
  "entity": { "type": "destination", "id": "378493707", "name": "London Bridge", "category": "Attraction" }
}
```

#### Indexes

```js
db.user_events.createIndex({ user_id: 1, ts: -1 });               // user timeline
db.user_events.createIndex({ session_id: 1, ts: 1 });             // session replay
db.user_events.createIndex({ event: 1, ts: -1 });                 // aggregate by event type
db.user_events.createIndex({ "entity.id": 1, event: 1, ts: -1 }); // per-POI analytics
db.user_events.createIndex({ page: 1, event: 1, ts: -1 });        // per-page breakdown
```

#### TTL

Expire after 90 days:

```javascript
db.user_events.createIndex({ ts: 1 }, { expireAfterSeconds: 60*60*24*90 })
```


### 2. `recommendation_logs` (Immutable Snapshots)

Mirror what we put in Postgres recommendations, but keep the full opaque payload our ML service generated (excellent for debugging & reproducibility). Postgres keeps the relational joins; Mongo keeps the full blob.

#### Document Example

```json
{
  "_id": { "$oid": "..." },
  "rec_id": 55671,                                      // PK from Postgres
  "ts": { "$date": "2025-11-08T10:30:00Z" },
  "user_id": 123,
  "city_id": 5,
  "travel_date": "2025-12-22",
  "algo": {
    "name": "deepfm",
    "version": "v2.3",
    "hyperparams": { "epochs": 15, "loss": "warp" }
  },
  "context": { /* example as below */ },                // shows "why we predicted this way” (model input snapshot) INPUT -> Model
  "items": [                                            // shows “what we predicted” (model output) OUTPUT <- Model
    { "dest_id": 987, "score": 0.91, "rank": 1 },
    { "dest_id": 654, "score": 0.84, "rank": 2 }
  ],
  "ab": { "exp": "deep-fm-model-comparison", "variant": "B" }, // add later for feedback training
  "runtime_ms": 83                                      // service latency
}

/* snapshot of the world + user state
{ 
    "user": {
        "user_id": 12,
        "recent_clicks": ["beach", "museum"]
    },
    "time": {
        "generated_at": "2025-11-08T10:30:00Z",
        "travel_date": "2025-12-22",
        "season": "Winter"
    },
    "environment": {
        "weather": {
            "condition": "Clear",
            "temp": 21.5
        },
        "event_summary": {
            "event_count": 2,
            "avg_event_rating": 4.6,
            "events": [
                {"id": 12, "name": "Food Market", "rank": 4.8},
                {"id": 15, "name": "Music Festival", "rank": 4.4}
            ]
        }
    },
    "geo": {
        "city_name": "London",
        "country": "UK"
    },
    // Input features snapshot (what model saw)
  "input_features": {
    "user_features": {
      "swiped_tags": ["cafe", "food", "outdoor"],
      "negative_tags": ["nightlife", "bar"],
      "preference_confidence": 0.75,
      "age": 28,
      "persona": "foodie_explorer"
    },
}

*/
```


#### Indexes
- `{ user_id: 1, ts: -1 }`
- `{ rec_id: 1 }` (unique)
- `{ city_id: 1, travel_date: 1, ts: -1 }`

#### Retention
Keep indefinitely or add a 180-day TTL if storage is a concern.

### 3. `feature_store` (Aggregated User & Plan Features)

Precomputed user & destination feature vectors used for DeepFM serving and training. This lets us train/serve without n+1 joins to Postgres.

#### Document Example (User)

```json
{
  "_id": "user:123",
  "type": "user",
  "user_id": 123,
  "updated_at": { "$date": "2025-11-08T10:20:00Z" },
  "features": {
    "avg_click_rate": 0.27,
    "learned_general_wants": "museum|cafe|park",
    "learned_general_weights": "0.92|0.85|0.70",
    "time_decay_click_hist": { "museum": 5.2, "beach": 3.1 },
    "recency_days_since_last_trip": 42
  }
}
```

#### Document Example (Destination)
```json
{
  "_id": "dest:987",
  "type": "destination",
  "dest_id": 987,
  "city_id": 5,
  "updated_at": { "$date": "2025-11-08T09:00:00Z" },
  "features": {
    "popularity": 0.73,
    "avg_stay_minutes": 58.3,
    "click_through_rate": 0.19,
    "category": "museum"
  }
}

```
#### Indexes

- `{ type: 1, updated_at: -1 }`
- `{ “features.category”: 1 }` (optional)

---

## 3. Redis — OTP Challenge Storage
Used for temporary storage of password reset OTP challenges with automatic TTL expiry.

**Currently Implemented:**
1. `password_reset:challenge:...` - OTP challenges for password reset (10-minute TTL)

---

### OTP Challenge Storage

Temporarily stores password reset OTP challenges with attempt tracking and automatic expiry.

#### Key Format
```css
password_reset:challenge:{challengeId}
```

#### Value Structure
```json
{
  "userId": "user123",
  "email": "user@example.com",
  "otpHash": "sha256_hash_of_otp",
  "attempts": 0
}
```

#### TTL
10 minutes (configurable via `PASSWORD_RESET_OTP_TTL_SECONDS` env var, default 600 seconds)

#### Use Case
1. User requests password reset with email/username
2. Backend generates OTP and stores challenge in Redis
3. User submits OTP and challengeId
4. Backend verifies OTP against stored hash
5. On success: challenge deleted, reset token issued
6. On failure: attempt counter incremented; after 5 failed attempts, challenge deleted

#### Attempt Tracking
- Max attempts: 5 (configurable via `PASSWORD_RESET_OTP_MAX_ATTEMPTS`)
- Tracks failed verification attempts within the Redis session
- Auto-deletes challenge after max attempts exceeded

---

**Future Redis Use Cases:**
- Recommendation result caching (short-lived cache for pagination)
- User/session context cache (cold-start feature lookup)
- Hot lists per city (trending destinations)
- Click counters (CTR aggregation)
- Event streaming (clickstream ingestion)
- Rate limiting

## How the Three Stores Fit Together

- **PostgreSQL**: Source of truth for users, cities, destinations, weather_context, local_events, recommendations & recommendation_destinations (relational, reportable).
  
- **MongoDB**: High-volume behaviour logs (`user_events`), full recommendation snapshots (`recommendation_logs`), aggregated user/plan features (`feature_store`), and per-POI engagement stats (`poi_behavioral_stats`).

- **Redis**: Temporary storage for password reset OTP challenges (10-minute TTL).

---

## Typical Flow (Recommendation Request)

1. API receives `/feed?user=123&city=London&travel_date=2025-12-22`

2. Backend (feedService):

   a) Pull user features from Mongo `feature_store` (learned preferences, behavior signals)

   b) Pull POI stats from Mongo `poi_behavioral_stats` (global engagement)

   c) Load place data from Postgres (locations, cuisines, tags)

   d) Call ML service for DeepFM inference with combined features

   e) Enrich results with place details from Postgres

   f) Save outputs:
      - Mongo: `recommendation_logs` (full feature snapshot for training)

   g) Return recommendations

3. Frontend displays recommendations and implicitly logs impressions via PlaceInsightsModal


## Integration Flow

### A. Recommendation Serving (Feed Request)
```
1. Frontend requests feed: GET /api/feed?user_id=X&city=Y&travel_date=Z

2. Backend (feedService):
   ├─ Fetch user features from Mongo.feature_store (learned preferences)
   ├─ Fetch POI stats from Mongo.poi_behavioral_stats (engagement metrics)
   ├─ Load place data from Postgres (locations, cuisines, tags)
   ├─ Call ML service for DeepFM inference
   ├─ Enrich with Postgres.places_of_interest details
   ├─ Save to Mongo.recommendation_logs (full snapshot for training)
   └─ Return ranked recommendations
   
3. Frontend displays recommendations
```

### B. User Interaction & Analytics
```
1. User interacts with recommendation (clicks, adds to tripbag, opens modal):
   ├─ Frontend calls PUT /api/interactions/event
   ├─ Backend (interactionService.persistEvent):
   │  ├─ Enrich event with POI details (tags, cuisines, popularity)
   │  ├─ Save to Mongo.user_events (with full context for training)
   │  └─ Trigger feature re-aggregation if high-intent event
   │
2. Batch jobs (periodic):
   ├─ Read Mongo.user_events (aggregated event stream)
   ├─ Update Mongo.feature_store (user learned preferences)
   └─ Update Mongo.poi_behavioral_stats (POI engagement metrics)
```

### C. AI Insights Generation
```
1. Frontend opens PlaceInsightsModal for a POI:
   ├─ Frontend calls GET /api/place/{place_id}/insights?tags=X
   
2. Backend (aiInsightsService):
   ├─ Check Postgres ai_insights_cache: SELECT by place_id + preference_tag
   │  ├─ HIT -> Return cached insights
   │  └─ MISS ->
   │      ├─ Generate AI insights (LLM call via Ollama)
   │      ├─ Save to Postgres ai_insights_cache
   │      └─ Return insights
```

### D. Password Reset (OTP Flow)
```
1. User requests password reset: POST /api/otp/request-password-reset
   ├─ Backend validates email/username exists in Postgres
   ├─ Generates 6-digit OTP
   ├─ Stores challenge in Redis with 10-minute TTL:
   │  └─ Key: password_reset:challenge:{challengeId}
   │  └─ Value: {userId, email, otpHash, attempts: 0}
   ├─ Sends OTP via email
   └─ Returns challengeId to frontend

2. User submits OTP: POST /api/otp/verify-password-reset-otp
   ├─ Retrieves challenge from Redis
   ├─ Verifies OTP hash matches
   ├─ On success:
   │  ├─ Delete challenge from Redis
   │  ├─ Generate JWT reset token
   │  └─ Return token
   ├─ On failure:
   │  ├─ Increment attempts counter in Redis
   │  ├─ After 5 failed attempts: delete challenge
   │  └─ Return 401 error

3. User resets password: Uses reset token to authenticate password change
```

### E. ML Model Training (Offline Batch Jobs)

**E1. DeepFM Model Training** (Primary Ranking Model)
```
1. Data Extraction (build_deepfm_data.py):
   ├─ Fetch from Postgres:
   │  ├─ Users (age, price_sensitivity, preferences)
   │  ├─ Places (location, category, popularity, tags, cuisines)
   │  ├─ Explicit ratings (post-visit feedback)
   │  └─ Onboarding preferences (swipe card selections)
   │
   ├─ Fetch from MongoDB:
   │  ├─ feature_store (learned user preferences, behavioral signals)
   │  ├─ user_events (all interactions: clicks, dwells, adds, removes)
   │  └─ recommendation_logs (shown POIs with context)
   │
   └─ Mine implicit negatives (shown but not interacted)

2. Label Derivation:
   ├─ Explicit labels: user ratings (1-5 scale)
   ├─ Implicit labels: clicks → positive, impressions without interaction → negative
   └─ Context: timestamp, weather, season, time_of_day, events

3. Model Training:
   ├─ Input: Feature matrix (user, POI, context features)
   ├─ Output: Predicted score (1-5 scale)
   └─ Architecture: Deep learning with field embeddings + linear component
```

**E2. XGBoost Model Training** (Behavioral Tower - Ensemble Component)
```
1. Data Extraction (build_xgboost_data.py):
   ├─ Fetch from MongoDB:
   │  ├─ recommendation_logs (predictions + context)
   │  └─ user_events (all user interactions)
   │
   └─ Build CSV with behavioral features only
      (dwell times, CTR, retention, session patterns, planning intensity)

2. Model Training (xgboost_train.py):
   ├─ Input: Behavioral features (user engagement signals)
   ├─ Output: Predicted score (1-5 scale)
   ├─ Architecture: XGBoost regression with early stopping
   └─ Train/val split: 80/20 chronological per-user
```

---
