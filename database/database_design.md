# Database Integration Overview

## Quick Navigation
- [PostgreSQL Overview](#1-postgresql--structured-relational-data-core-entities)
- [ER Diagram](#database-er-diagram)
- [MongoDB](#2-mongodb-flexible-events-features-snapshots)
- [Redis](#3️⃣-redis--high-speed-cache--real-time-layer)
- [Integration Flow](#integration-flow)
- [ML Lifecycle](#c-ml-training--model-lifecycle)

## 1 PostgreSQL — Structured, Relational Data (Core Entities)
Used for stable, transactional records such as users, destinations, plans, trip scheduling, and structured feedback.

| Table                     | Key Columns / Fields                                                                                                                                                                                                                                                                                                             | Purpose                                                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **cities**                | `city_id`, `city_name`, `country`, `lat`, `lon`, `geom`                                                                                                                                                                                                                                                                          | Stores basic city metadata. Supports geospatial operations via PostGIS.                                                |
| **users**                 | `user_id`, `username`, `full_name`, `email`, `password_hash`, `age`, `price_sensitivity`, `home_city`, `signup_date`, `last_login`, `is_active`, `created_at`, `updated_at`                                                                                                                                            | Stores user accounts, traveler attributes, and preference information for personalization.                             |
| **profile_images**        | `user_id`, `image_data`, `updated_at`                                                                                                                                                                                                                                                                                            | Stores user profile image data (base64) in a 1:1 relation with users.                                                  |
| **places_of_interest**    | `place_id`, `google_id`, `city_id`, `place_name`, `description`, `category`, `popularity_score`, `image_urls`, `typical_duration_minutes`, `lat`, `lon`, `geom`, `created_at`, `updated_at`                                                                                          | Core POI dataset used for Explore, Tripbag, itinerary generation, and ML recommendation features.                      |
| **poi_tags**              | `poi_tag_id`, `place_id`, `tag_name`, `created_at`                                                                                                                                                                                                                                                                              | Normalized POI tags (many tags per place). Enforces unique `(place_id, tag_name)`.                                     |
| **poi_cuisines**          | `poi_cuisine_id`, `place_id`, `cuisine_name`, `created_at`                                                                                                                                                                                                                                                                      | Normalized POI cuisines (many cuisines per place). Enforces unique `(place_id, cuisine_name)`.                         |
| **travel_plans**          | `plan_id`, `user_id`, `plan_name`, `city_id`, `start_date`, `end_date`, `wants_chill_cafe`, `wants_dining_nightlife`, `wants_art_history`, `wants_entertainment`, `wants_nature`, `wants_shopping`, `wants_accommodation`, `wants_attractions`, `created_at`, `updated_at` | Stores a user's trip configuration and thematic preferences, defining the base structure for itinerary planning.       |
| **trip_days**             | `day_id`, `plan_id`, `day_number`, `date`                                                                                                                                                                                                                                                                                        | Represents individual days within a travel plan. Used to group scheduled activities chronologically.                   |
| **tripbag_items**         | `tripbag_id`, `user_id`, `place_id`, `added_at`, `notes`, `user_rating`, `removed_at`                                                                                                                                                                                                                                            | Stores wishlist-style saved places (“Tripbag”), with one active record per user-place pair.                            |
| **schedule_entries**      | `schedule_id`, `day_id`, `place_id`, `sequence_order`, `notes`, `is_completed`, `created_at`, `updated_at`                                                                                                                                                         | Represents itinerary items scheduled for each day. Supports ordering and completion status.          |
| **search_history**        | `search_id`, `user_id`, `search_query`, `search_filters(JSONB)`, `result_count`, `searched_at`                                                                                                                                                                                                                                   | Stores user search activity for personalization and UI history display.                                                |
| **ai_insights_cache**     | `cache_id`, `place_id`, `context_hash`, `dynamic_tags[]`, `short_description`, `pro_tips[]`, `crowd_vibe_guess`, `match_percentage`, `created_at`, `expires_at`, `updated_at`                                                                                                                                                                                                                               | Caches AI insights for places with 24-hour TTL, aligned to the current Place Insights modal payload.                                 |
| **user_place_interactions** | `interaction_id`, `user_id`, `place_id`, `pre_visit_interest`, `pre_visit_at`, `post_visit_rating`, `post_visit_at`, `feedback_tags`, `feedback_notes`, `created_at`, `updated_at`                                                                                                                                                                                                                                     | Captures pre-visit interest and post-visit feedback for places. Supports AI insights personalization and learning.          |


---

## Database ER diagram

![ER diagram for database](admin_documents/Images/database_images/ER_diagram.png)

The ER diagram shows the relational structure of the system’s PostgreSQL database. It highlights entities such as users, cities, places, plans, and schedules, and shows how one-to-many relationships enforce referential integrity. We have included normalisation to reduce redundancy while ensuring an efficient database.

This ER diagram was used, using: https://dbdiagram.io/d 

Code created in dbdiagram for the er diagrma:
```
Table cities {
  city_id text [pk]
  city_name varchar
  country varchar
  lat float
  lon float
  geom geography
}

Table users {
  user_id text [pk]
  username varchar
  full_name varchar
  email varchar
  password_hash varchar
  age integer
  price_sensitivity integer
  signup_date timestamp
  last_login timestamp
  is_active boolean
  created_at timestamp
  updated_at timestamp
}

Table profile_images {
  user_id text [pk]
  image_data text
  updated_at timestamp
}

Table places_of_interest {
  place_id text [pk]
  google_id text
  city_id text
  place_name varchar
  description text
  category varchar
  popularity_score float
  image_urls text
  typical_duration_minutes integer
  lat float
  lon float
  geom geography
  created_at timestamp
  updated_at timestamp
}

Table poi_tags {
  poi_tag_id text [pk]
  place_id text
  tag_name varchar
  created_at timestamp

  Indexes {
    (place_id, tag_name) [unique]
  }
}

Table poi_cuisines {
  poi_cuisine_id text [pk]
  place_id text
  cuisine_name varchar
  created_at timestamp

  Indexes {
    (place_id, cuisine_name) [unique]
  }
}

Table travel_plans {
  plan_id text [pk]
  user_id text
  plan_name varchar
  city_id text
  start_date date
  end_date date
  wants_chill_cafe boolean
  wants_dining_nightlife boolean
  wants_art_history boolean
  wants_entertainment boolean
  wants_nature boolean
  wants_shopping boolean
  wants_accommodation boolean
  wants_attractions boolean
  created_at timestamp
  updated_at timestamp
}

Table trip_days {
  day_id text [pk]
  plan_id text
  day_number integer
  date date

  Indexes {
    (plan_id, day_number) [unique]
  }
}

Table tripbag_items {
  tripbag_id text [pk]
  user_id text
  place_id text
  added_at timestamp
  notes text
  user_rating integer
  removed_at timestamp

  Indexes {
    (user_id, place_id) [unique]
  }
}

Table schedule_entries {
  schedule_id text [pk]
  day_id text
  place_id text
  sequence_order integer
  notes text
  is_completed boolean
  created_at timestamp
  updated_at timestamp
}

Table search_history {
  search_id text [pk]
  user_id text
  search_query varchar
  search_filters jsonb
  result_count integer
  searched_at timestamp
}

Table ai_insights_cache {
  cache_id text [pk]
  place_id text
  context_hash text
  dynamic_tags text[]
  short_description text
  pro_tips text[]
  crowd_vibe_guess varchar
  match_percentage integer
  created_at timestamp
  expires_at timestamp
  updated_at timestamp

  Indexes {
    (place_id, context_hash) [unique]
  }
}

Table user_place_interactions {
  interaction_id text [pk]
  user_id text
  place_id text
  pre_visit_interest integer
  pre_visit_at timestamp
  post_visit_rating integer
  post_visit_at timestamp
  feedback_tags text[]
  feedback_notes text
  created_at timestamp
  updated_at timestamp

  Indexes {
    (user_id, place_id) [unique]
  }
}

/* Relationships */

Ref: profile_images.user_id > users.user_id
Ref: places_of_interest.city_id > cities.city_id
Ref: poi_tags.place_id > places_of_interest.place_id
Ref: poi_cuisines.place_id > places_of_interest.place_id
Ref: travel_plans.user_id > users.user_id
Ref: travel_plans.city_id > cities.city_id
Ref: trip_days.plan_id > travel_plans.plan_id
Ref: tripbag_items.user_id > users.user_id
Ref: tripbag_items.place_id > places_of_interest.place_id
Ref: schedule_entries.day_id > trip_days.day_id
Ref: schedule_entries.place_id > places_of_interest.place_id
Ref: search_history.user_id > users.user_id
Ref: ai_insights_cache.place_id > places_of_interest.place_id
Ref: user_place_interactions.user_id > users.user_id
Ref: user_place_interactions.place_id > places_of_interest.place_id
```

## 2 MongoDB (Flexible Events, Features, Snapshots)
Tracks discrete final events.
Use MongoDB for anything schema-fluid, high-volume, or append-only that we don’t want to constantly reshape in Postgres.

### 1. `user_events` (Explore-Page Clickstream & Behaviour)

Tracks every user interaction on the **Explore** page. Each document represents a single atomic event. Downstream consumers include the analytics dashboard, implicit-rating pipeline, and DeepFM retraining jobs.

#### Event Types

| `event` value | Trigger | Signal strength | Entity type |
|---|---|---|---|
| `card_impression` | POI card ≥ 50 % visible in viewport for ≥ 1 s | Weak positive (awareness) | `destination` |
| `card_dwell` | POI card leaves viewport (carries `dwell_ms`) | Medium positive (attention) | `destination` |
| `card_click` | User taps a POI card (opens PlaceInsightsModal) | Explicit interest | `destination` |
| `modal_dwell` | PlaceInsightsModal closes (carries `dwell_ms`) | Strong engagement (reading AI insights) | `destination` |
| `marker_click` | User taps a map marker | Explicit interest | `destination` |
| `tripbag_add` | User adds POI to Tripbag | Strong positive | `destination` |
| `tripbag_remove` | User removes POI from Tripbag | Negative / abandonment | `destination` |
| `filter_click` | User switches category filter | Preference refinement | `filter` |
| `scroll_depth` | User reaches 25 / 50 / 75 / 90 % scroll | Engagement depth | `page` |

#### Document Example

```json
{
  "_id": { "$oid": "..." },
  "ts": { "$date": "2025-11-08T10:35:11Z" },
  "user_id": "u0001",
  "session_id": "sess_9c6c...",
  "event": "card_dwell",
  "page": "explore",

  "entity": {
    "type": "destination",
    "id": "378493707",
    "name": "London Bridge",
    "category": "Attraction"
  },

  "ui": {
    "surface": "Attraction",
    "rank": 0,
    "scroll_depth": 0.35,
    "card_visible_pct": 0.92
  },

  "metrics": {
    "dwell_ms": 3200
  },

  "device": {
    "platform": "ios",
    "model": "iPhone 15",
    "screen": { "w": 393, "h": 852 }
  }
}
```

#### Other Event Examples

**`filter_click`** — user switches from "All" to "Attraction":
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

### 3. `feature_store` (Denormalised Model Features)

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
- `{ "features.category": 1 }` (optional)

### 4. `external_cache` (Raw API Payloads)

Retain raw weather/event API responses for debugging & reprocessing.

#### Document Example

```json
{
  "_id": "weather:openweather:city=5:date=2025-12-22",
  "kind": "weather",
  "provider": "openweather",
  "city_id": 5,
  "date": "2025-12-22",
  "fetched_at": { "$date": "2025-11-08T10:00:00Z" },
  "payload": { /* entire provider JSON */ }
}
```

#### Indexes

- `{ kind: 1, city_id: 1, date: 1 }` (unique)
- TTL on `fetched_at` if we want expiry (e.g., 14 days)

#### Why do we need this `extenal_cache` when we already have tables like `weather_context` and `local_events` in Postgres
- external_cache in MongoDB → store only 7–14 days (raw JSON)
- ETL job writes simplified summary to Postgres weather_context
- weather_context keeps years of historical, clean data

This supports both **ML training (needs history)** and **fast serving (needs cache)**.

Request path:
```scss
    Client → DeepFM service
        └─→ Redis (instant)
            └─→ Mongo (if Redis miss)
                └─→ API (only if Mongo miss)
```

### 5. `location_interactions` (Fine-Grained UI Behaviour)
Tracks continuous signals.
Stores high-resolution behavioural traces of how users interact with each specific destination card or map item.
This goes far beyond generic clickstream (user_events) and captures the full interaction lifecycle:
- scroll position
- card visible window time
- hover duration
- tap / press attempts
- card index in feed
- visibility ratio
- UI surface (Explore / Trending / Recommended / Map)
- device context (mobile/web)
- AB test variants

#### Document Example
```json
{
  "_id": { "$oid": "..." },                       // MongoDB document ID
  "ts": { "$date": "2025-11-08T10:34:11Z" },      // when the interaction happened

  "user_id": 123,                                 // user performing the interaction
  "session_id": "sess_91abc",                    // Redis session or backend session token
  "rec_id": 55671,                               // link back to the recommendation batch (Postgres + rec_logs)
  "city_id": 5,                                  // target city context
  "dest_id": 987,                                // referenced destination (from Postgres)

  "ui": {
    "surface": "explore",                        // UI screen: "explore" | "home_recs" | "trending" | "nearby" | "map"
    "card_index": 7,                             // card position within the feed
    "scroll_depth": 0.82,                        // how deep the user has scrolled (0 → top)
    "visibility": {
      "ratio": 0.63,                             // % of card visible in viewport (0 → 1)
      "visible_duration_ms": 1450                // how long the card stayed visible
    },
    "hover_ms": 300,                             // mouse hover (web) or long-press preview (mobile)
    "pressed": false,                            // whether user attempted to tap/press the card
    "viewport": {
      "height": 816,
      "width": 375,
      "scroll_y": 1440                           // scroll offset at the time of capture
    }
  },

  "interaction": {
    "type": "view",                              // "view" | "hover" | "press" | "scrolled" | "preview"
    "intent_score": 0.42                         // optional implicit intent score (computed later)
  },

  "context": {
    "travel_date": "2025-12-22",
    "weather_condition": "Clear",
    "local_events_active": 2,
    "time_of_day": "morning",
    "ab_variant": "B"
  },

  "device": {
    "ua": "Chrome/141",
    "platform": "web",                           // "web" | "ios" | "android"
    "screen": { "w": 390, "h": 844 }
  }
}

```

#### Why
This data is far too granular, high-volume, and schema-volatile for PostgreSQL.
Use cases include:
- Real-time UX heatmaps (“which card positions get attention?”)
- Adjusting ranking weights based on dwell time or visibility
- Detecting user behaviour patterns (“scroll but no click”)
- Training future deep ranking models (pairwise or implicit loss)
- A/B testing UI surfaces

#### Indexes
```js
db.location_interactions.createIndex({ user_id: 1, ts: -1 });
db.location_interactions.createIndex({ dest_id: 1, ts: -1 });
db.location_interactions.createIndex({ city_id: 1, ts: -1 });
db.location_interactions.createIndex({ session_id: 1, ts: -1 });
db.location_interactions.createIndex({ rec_id: 1 });
```

#### TTL
30-90days

```js
db.location_interactions.createIndex(
  { ts: 1 },
  { expireAfterSeconds: 60*60*24*60 }   // 60 days
);

```

---

## 3️⃣ Redis — High-Speed Cache / Real-Time Layer
Used for low-latency data access and temporary state:

## Key Naming Conventions

`<namespace>:<what>:<identifiers>`

---

## 1. Recommendation Result Cache

Avoid recomputing for the same `(user, city, date, algorithm, context hash)`.

#### Key
```css
rcache:rec:{user_id}:{city_id}:{travel_date}:{algo}:{ctx_hash}
```

## 2. Per-User/Session Context Cache

Lets our recommendation or personalization system fetch key features instantly, without repeatedly querying slower databases or feature stores. A cache that stores lightweight contextual information about:
- an individual user, and/or
- their current session (i.e., temporary browsing activity).

#### Key

```css
ctx:user:{user_id}
ctx:session:{session_id}
```

## 3. Hot Lists per City (Precomputed/Top-K)
A precomputed list of the top destinations per city, ranked by a numeric score (popularity, bookings, clicks, blended model score, etc.). It uses a Redis Sorted Set (ZSET) so members are ordered by score and Top-K reads are O(logN + K).

#### Key
```cpp
hot:dest:city:{city_id}              // ZSET dest_id -> score (ZSET using dest_id as the member and score as the value.)
```
It means that for every city, we'll have one Redis key that stores that city’s “hot” destinations.

For example:
```cpp
hot:dest:city:5
```
→ this key might store the “Top destinations in city #5” (e.g., Paris).

## 4. Click Counters & Funnels
To keep lightweight, real-time counters for:
- **Impressions** (how many times something was shown)
- **Clicks** (how many times users clicked it)
Then, later, we compute metrics like CTR = clicks / impressions and push that into our analytics or feature store (MongoDB / Postgres).

#### Key
```css
ctr:dest:{dest_id}                   // INCR on impressions/clicks
ctr:dest:{dest_id}:impr
ctr:dest:{dest_id}:click
```
| Key                        | Meaning                                               | Example              |
| -------------------------- | ----------------------------------------------------- | -------------------- |
| `ctr:dest:{dest_id}`       | Base prefix for all CTR counters for this destination | `ctr:dest:987`       |
| `ctr:dest:{dest_id}:impr`  | Total **impressions** for that destination            | `ctr:dest:987:impr`  |
| `ctr:dest:{dest_id}:click` | Total **clicks** for that destination                 | `ctr:dest:987:click` |

Compute CTR = click/impr periodically into Mongo feature_store or Postgres.

## 5. Geo proximity (optional fast cache)

If we want instant nearby lookups (PostGIS still the source of truth):

#### Key
`geo:city:{city_id}` (Redis GEOSET: `GEOADD` with lon/lat, member=dest_id)

## 6. Streams for event pipeline

Use Redis Streams for ingestion → workers → persistence (Mongo/Postgres).

#### Key

```makefile
stream:events
```

## 7. Job/queue control

Background tasks (refresh hot lists, backfills):

#### Keys

- `queue:jobs` (LIST) or `stream:jobs` (STREAM)

- `job:{id}` (HASH) with status, retries, next_run

## 8. Rate limiting & abuse protection

Use token bucket / fixed window.

#### Keys

```cpp
ratelimit:ip:{ip}                // simple counter per window
ratelimit:user:{user_id}
```
TTL = window length (e.g., 60s). Deny if counter exceeds threshold.

## 9. Idempotency & dedup

For POST endpoints that could retry:

#### Key

```css
idem:{request_id}
```

## 10. Session store 

#### Key

```css
sess:{session_id}
```
---

## How the Three Stores Fit Together

- **PostgreSQL**: Source of truth for users, cities, destinations, weather_context, local_events, recommendations & recommendation_destinations (relational, reportable).
  
- **MongoDB**: High-volume behaviour logs, full recommendation snapshots, feature_store for training/serving, raw external API payloads with TTL.

- **Redis**: Hot caches (recommendations, hot lists, user/session context), counters, streams for real-time pipelines, rate limits, and idempotency.

---

## Minimal “Golden Path” (Request → Response)

1. API receives `/recommendations?user=123&city=5&date=2025-12-22`
2. Compute a small `ctx_hash` (weather bucket, event summary, time-of-day, user rank).
3. Redis GET `rcache:rec:123:5:2025-12-22:lightfm:{ctx_hash}`

   - **HIT** → Return cached list; async log to Mongo `user_events` (“impression”).
   - **MISS** → Call ML service:
     a) Pull minimal features from Redis `ctx:user:123` (or Mongo `feature_store` if cold)  
     b) Join core data from Postgres (destinations)  
     c) Produce ranked list →
        - Write to Postgres: `recommendations` + `recommendation_destinations`
        - Write to Mongo: `recommendation_logs` (full blob)
        - Redis `SETEX` the rcache key
        - Log to Mongo `user_events` (impression)


## Integration Flow
### A. Request → Response (Serving Path)
```text
Client → API Gateway
    ↓
    Redis: check rcache:rec:user:city:date:algo:ctx_hash
        → HIT → return cached recommendations
        → MISS →
            ↳ Load minimal features from Redis ctx:user:123
               or Mongo feature_store (cold start)
            ↳ Join static data from Postgres (destinations, cities)
            ↳ Fetch weather/events:
                 Redis (if hot) → Mongo external_cache → API
            ↳ Run DeepFM inference
            ↳ Save outputs:
                 Postgres.recommendations + recommendation_destinations
                 Mongo.recommendation_logs (full snapshot)
            ↳ Cache results in Redis (SETEX)
            ↳ Log “impression” to Mongo.user_events
    ↓
Client receives recommendations

```

### B. Feedback Loop (User Behaviour)
1. User clicks a destination
→ Frontend sends `/track` with `rec_id`
→ Backend writes event to Redis stream:events

2. Worker consumes stream → saves document to Mongo.user_events.

3. Batch jobs aggregate new clicks → update CTRs in Redis and Mongo.feature_store.

4. Periodic feature refresh writes updated aggregates back to PostgreSQL for reporting.


### C. ML Training / Model Lifecycle

1. **Data Extraction**
- Join Mongo.recommendation_logs (predictions) with Mongo.user_events (clicks) on rec_id.
- Label positive (clicked) vs. negative (ignored) items.

2. **Feature Preparation**
- Merge labelled interactions with Mongo.feature_store user/destination features.
- Pull structured metadata (weather, events, city) from PostgreSQL.

3. **Model Training**
- Train or retrain DeepFM on this combined dataset.

4. **Model Deployment**
- Export model weights → ML microservice.
- Update algo.version in Mongo and Redis caches.

5. **A/B Testing**
- Split users by variant (A/B).
- Compare click/book rates using Mongo.user_events.ab.
---
