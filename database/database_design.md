# Database Integration Overview

<<<<<<< HEAD
## 1️⃣ PostgreSQL — Structured, Relational Data (Core Entities)
Used for stable, transactional records such as users, destinations, bookings, and feedback.

| Table                   | Key Columns                                                                 | Purpose                                                                                           |
|-------------------------|-----------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------|
| `users`                 | `user_id`, `name`, `email`, `signup_date`, `avg_click_rate`, `preferred_city_id` | Stores user information, including preferences and click rates.                                  |
| `cities`                | `city_id`, `city_name`, `country`, `lat`, `lon`, `geom`                  | Contains city data with geographical information (requires PostGIS).                             |
| `destinations`          | `dest_id`, `city_id`, `place_name`, `category`, `place_rating`, `price_level`, `lat`, `lon`, `geom` | Stores information about destinations, including ratings and geographical data.                   |
| `weather_context`       | `weather_id`, `city_id`, `date`, `condition`, `temp`, `humidity`, `wind`, `provider`, `fetched_at` | Holds weather data for cities, useful for analysis and correlation with user behavior.            |
| `local_events`          | `event_id`, `city_id`, `name`, `category`, `start_date`, `end_date`, `rating`, `source`, `is_active` | Stores local events for each city, with a flag to indicate active status for event tracking.      |
| `recommendations`       | `rec_id`, `user_id`, `city_id`, `weather_id`, `generated_at`, `travel_date`, `algorithm` | Keeps generated recommendations for users, including metadata about the generation process.       |
| `recommendation_destinations` | `rec_id`, `dest_id`, `rank`, `confidence_score`, `clicked`, `clicked_at`, `feedback_score` | Links destinations to recommendations, storing interaction data and feedback for analysis.         |

---


## 2️⃣ MongoDB (Flexible Events, Features, Snapshots)

Use MongoDB for anything schema-fluid, high-volume, or append-only that we don’t want to constantly reshape in Postgres.

### 1. `user_events` (Clickstream & Behaviour)

Stores every UI action (impressions, views, clicks, dwell times, bookings). Great for downstream analytics & training datasets.

```json
{
  "_id": { "$oid": "..." },         // MongoDB’s automatic document ID, unique identifier in collection
  "rec_id": "55671",                // Later to be join with Recommendation logs' rec_id to measure click success per recommendation batch or retrain DeepFM properly.
  "ts": { "$date": "2025-11-08T10:35:11Z" },    // when the action happened
  "user_id": 123,
  "session_id": "sess_9c6c...",     // which browsing session
  "event": "click",                 // "impression" | "view" | "click" | "book" | "share" // what action
  "entity_type": "destination",     // "destination" | "city" | "collection"  // what kind of thing they clicked
  "entity_id": 987,                 // dest_id from Postgres (keep numeric FK)
  "city_id": 5,                     // for easy filtering
  "context": {
    "travel_date": "2025-12-22",
    "weather": { "condition": "Clear", "temp": 21.5 },
    "events": [{ "event_id": 42, "rank": 4.8 }],
    "surface": "home_recs",        // UI surface/placement
    "rank": 2,                     // position in recommendation list shown to user
    "algo": "deepfm"
  },
  "metrics": {                      // Captures how strongly the user engaged.
    "dwell_ms": 3200,                 
    "scroll_depth": 0.75
  }, // These can become continuous feedback signals (for weighted training or implicit rating strength).
  "device": { "ua": "Chrome/141", "platform": "web" },
  "ab": { "exp": "deepfm-model-comparison", "variant": "B" } // add later for feedback training and comparison of model
}
```

#### Indexes

- `{ user_id: 1, ts: -1 }`
- `{ event: 1, ts: -1 }`
- `{ entity_type: 1, entity_id: 1, ts: -1 }`

#### TTL (Optional for Raw Logs)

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
    }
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

Store materialised features for users and destinations that our models consume. This lets us train/serve without n+1 joins to Postgres.

#### Document Example (User)

```json
{
  "_id": "user:123",
  "type": "user",
  "user_id": 123,
  "updated_at": { "$date": "2025-11-08T10:20:00Z" },
  "features": {
    "avg_click_rate": 0.27,
    "preferred_categories": ["nature", "art"],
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
        └─→ Redis (instant)  ✅
            └─→ Mongo (if Redis miss)  ⚡
                └─→ API (only if Mongo miss) 🐢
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
| Segment         | Meaning                                                                                                                                                               |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rcache:rec:`   | A prefix to group all “recommendation cache” entries.                                                                                                                 |
| `{user_id}`     | The ID of the user the recommendations were generated for.                                                                                                            |
| `{city_id}`     | Which city context the recommendations are about (e.g., browsing Paris).                                                                                              |
| `{travel_date}` | The date the user is planning to travel (affects relevance).                                                                                                          |
| `{algo}`        | The algorithm/model used (e.g., `deepfm`, `collab_filter`, etc.).                                                                                                     |
| `{ctx_hash}`    | A **hash of other context parameters** (like filters, AB test variant, weather, UI surface, etc.) — ensures different UI or context combinations get distinct caches. |

#### Example Key

``` ruby
rcache:rec:123:5:2025-12-22:deepfm:af31c9
```
→ Cached recommendations for user 123 in city 5, planning to travel Dec 22, computed with the DeepFM model, in a specific UI/context.

#### Value

- JSON blob (top-N destination IDs + scores + `generated_at`)
- The **value** stored under that key is a JSON document like:
```json
{
  "destinations": [
    { "id": 987, "score": 0.93 },
    { "id": 654, "score": 0.89 },
    { "id": 321, "score": 0.87 }
  ],
  "generated_at": "2025-11-08T10:34:22Z"
}
```
So the system can quickly serve this instead of rerunning the recommendation model.


#### TTL

- 5–30 minutes 

#### Why we need this
- Recomputing recommendations is slow (needs model inference + feature fetching).
- When a user browses multiple pages or refreshes, their context barely changes.
- Caching lets the system instantly serve results → faster response, lower compute cost.

---

## 2. Per-User/Session Context Cache

Lets our recommendation or personalization system fetch key features instantly, without repeatedly querying slower databases or feature stores. A cache that stores lightweight contextual information about:
- an individual user, and/or
- their current session (i.e., temporary browsing activity).

#### Key

```css
ctx:user:{user_id}
ctx:session:{session_id}
```
#### Type
- HASH
like a small dictionary (key–value pairs inside one Redis key).
That means each ctx:user:123 key can have multiple fields, e.g.:
```bash
HSET ctx:user:123 recent_cats "['beach','mountain']"
HSET ctx:user:123 time_of_day "morning"
```
#### Fields
- Minimal features needed at serving time (e.g., `recent_cats`, `time_of_day`, `weather_pref`, `ab_variant`)
- Small features our recommender needs to make quick decisions.

#### TTL
- 60 minutes

---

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

#### Data Type
Sorted set (Automatically sorted by score)

#### Value
Redis Sorted Set (ZSET) is a data structure where:
- each **member** (in this case, a dest_id, meaning a destination ID)
- is stored with an associated **numeric score** (like popularity or ranking)
- Redis automatically keeps members sorted by score


#### Operations (Command to run on Redis key)
- `ZREVRANGE hot:dest:city:5 0 19 WITHSCORES` to fetch Top-20

#### Refresh
- Recompute via cron/worker every 10–30 minutes

---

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

#### Operations
Each time an event happens, we increment the corresponding Redis counter:
```bash
# When destination 987 is shown (impression)
INCR ctr:dest:987:impr

# When destination 987 is clicked
INCR ctr:dest:987:click

```
Redis will automatically create these integer keys if they don’t exist and increment their values atomically and very fast.

#### CTR (Click-Through Rate) Calculation
CTR = Click/Impression

we don’t compute CTR in Redis itself (Redis just counts).
Instead, we run a periodic background job (e.g., cron, Airflow, worker) that:

1. Reads these counters:
```bash
GET ctr:dest:987:impr
GET ctr:dest:987:click
```

2. Computes CTR = click / impr.

3. Writes it into our feature store:
```json
{
  "dest_id": 987,
  "impressions": 100,
  "clicks": 8,
  "ctr": 0.08,
  "updated_at": "2025-11-08T12:00:00Z"
}

```
---

## 5. Geo proximity (optional fast cache)

If we want instant nearby lookups (PostGIS still the source of truth):
Each Redis GeoSet stores the geographic coordinates of destinations (hotels, attractions, restaurants, etc.) within one city.

#### Key
`geo:city:{city_id}` (Redis GEOSET: `GEOADD` with lon/lat, member=dest_id)

#### Data Type
GEOSET

#### Ops
`GEORADIUSBYMEMBER` / `GEOSEARCH` for “near me” suggestions with a small TTL refreshed from Postgres.

---
## 6. Streams for event pipeline

Use Redis Streams for ingestion → workers → persistence (Mongo/Postgres).
Redis Streams is acting like a Kafka-lite queue for analytics and user behavior events.
Events flow like this:
Frontend → Redis Stream → Consumer workers → MongoDB/Postgres

#### Key
```
```makefile
stream:events
```

#### Payload example
```json
{"ts":"...","user_id":123,"event":"click","dest_id":987,"session_id":"..."}
```

#### Ops
```bash
XADD stream:events * ts "2025-11-10T10:00Z" user_id "123" event "click" dest_id "987" session_id "abc123"
```
| Part                           | Meaning                                                  |
| ------------------------------ | -------------------------------------------------------- |
| `XADD`                         | Redis command to add a new entry to a stream             |
| `stream:events`                | The stream’s key (your “mailbox”)                        |
| `*`                            | Auto-generate a unique message ID (timestamp + sequence) |
| Then pairs of field/value data | `"field" "value"` … just like a small record             |


Consumers:
- Group: `analytics-consumers`
  - Worker 1: Writes raw events to Mongo user_events
  - Worker 2: Updates Postgres (aggregates) (click counts, conversions, etc.)

---
## 7. Job/queue control

Background tasks (refresh hot lists, backfills):
how to use Redis as a background job queue — a simple way to manage tasks that don’t need to run immediately in the app.

#### Keys

- `queue:jobs` (LIST) or `stream:jobs` (STREAM)
- `job:{id}` (HASH) with status, retries, next_run

---
## 8. Rate limiting & abuse protection

Use token bucket / fixed window.

#### Keys

```cpp
ratelimit:ip:{ip}                // simple counter per window
ratelimit:user:{user_id}
```
These keys store a simple number — how many requests have been made recently.
TTL = window length (e.g., 60s). After 60 seconds, Redis automatically deletes that key. The counter resets to zero → new minute, new limit.
Deny if counter exceeds threshold.

| Concept                    | Meaning                                   |
| -------------------------- | ----------------------------------------- |
| `ratelimit:ip:{ip}`        | Count requests per IP                     |
| `ratelimit:user:{user_id}` | Count requests per user                   |
| Value                      | Number of requests in current time window |
| TTL                        | Duration of the window (e.g. 60s)         |
| Rule                       | If count > limit → block / delay the user |

---
## 9. Idempotency & deduplication
Idempotency : "Doing the same request twice should have the same effect as doing it once."
For POST endpoints that could retry:

#### Key

```css
idem:{request_id}
```

#### Value

```css
{"status": "200 OK", "wishlist_id": 555}
```
- stored result / status

#### TTL
- 15–60 minutes

---
## 10. Session store (if needed)
Stores temporary user session data for fast access without hitting the main DB:
- user preferences
- current city
- temporary state (e.g., selected filters)

#### Key

```css
sess:{session_id}
```

#### Type
HASH (user_id, created_at, ab_variant, etc.)
TTL = session lifetime (e.g., 30 mins – 1 hour).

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

## 🔁 Integration Flow
### A. Request → Response (Serving Path)
```text
Client → API Gateway
    ↓
    Redis: check rcache:rec:user:city:date:algo:ctx_hash
        → HIT → return cached recommendations ✅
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
=======
## 1. PostgreSQL — Structured, Relational Data (Core Entities)

Used for stable, transactional records such as users, destinations, bookings, and feedback.

| Table              | Key Columns                                                               | Purpose                                             |
|--------------------|---------------------------------------------------------------------------|----------------------------------------------------|
| users              | user_id (PK), name, email, age, country, signup_date, loyalty_rank, avg_click_rate                    | Core user identity                                  |
| destinations       | dest_id (PK), city, country, region, category (beach/museum/etc), avg_cost, lat, lon, popularity_score, geom (GEOGRAPHY)| Canonical list of travel spots                      |
| temporal_context       | context_id (PK), date, day_of_week, season, is_holiday, time_bucker (morning/afternoon/evening)| Temporal context data                      |
| situational_context       | situ_id (PK), city, date, weather_condition, avg_temp, event_ids (FK to local_events id) | Situational data                    |
| bookings           | booking_id (PK), user_id (FK), dest_id (FK), checkin, checkout, price, status (booked/cancelled), created_at | Historical booking outcomes for training            |
| user_feedback      | feedback_id (PK), user_id (FK), dest_id (FK), rating (1–5), comment, created_at | Explicit ratings to refine recommendations          |
| local_events       | event_id (PK), city, category, start_date, end_date, description        | Stored periodically from Open-Meteo or event APIs  |
| weather_forecasts  | forecast_id (PK), city, date, avg_temp, condition (clear/rainy/etc), humidity, wind | Contextual factor table populated from OpenWeather  |
| recommendation_logs | rec_id (PK), user_id (FK), timestamp, algorithm (LightFM/FM/xLearn), recommended_items (JSONB), clicked (BOOLEAN), clicked_item, context (JSONB), temporal_id (FK), situ_id(FK), user_rank_snapshot(id), geos_bias (JSONB) | Track algorithm outputs for evaluation              |

> **Note**: Use JSONB for flexible columns (e.g., multi-factor recommendation results).

---

## 2. MongoDB — Unstructured / Behavioural Tracking (NoSQL)

Ideal for clickstream, dwell time, and session data with varying structures.

### Collections:

#### user_sessions

```json
{
  "_id": ObjectId,
  "user_id": 1024,
  "session_id": "2025-11-08T12:00:02Z_1024",
  "device": "iPhone 15",
  "start_time": "2025-11-08T12:00:02Z",
  "end_time": "2025-11-08T12:25:30Z",
  "actions": [
    {"timestamp": "12:00:04", "action": "search", "query": "Paris"},
    {"timestamp": "12:00:12", "action": "click", "item_id": "dest_451"},
    {"timestamp": "12:03:20", "action": "abandon"}
  ]
}
```

#### behaviour_metrics

```json
{
  "_id": ObjectId,
  "user_id": 1024,
  "avg_dwell_time": 42.3,
  "click_rate": 0.65,
  "abandon_rate": 0.15,
  "updated_at": "2025-11-08T12:26:00Z"
}
```
#### context_snapshots

```json
{
  "_id": ObjectId,
  "user_id": 1024,
  "timestamp": "2025-11-08T12:30:00Z",
  "location": {"city": "Paris", "lat": 48.8566, "lon": 2.3522},
  "temporal": {"day": "Saturday", "hour": 12, "season": "Autumn"},
  "weather": {"condition": "Clear", "temp": 18},
  "local_events": ["Art Expo", "Wine Festival"],
  "user_rank": 3,
  "recommendations": ["dest_451", "dest_552"],
  "response": "clicked_dest_451"
}
```
➡️ This structure enables ML feature extraction such as “average click rate for users rank ≥ 3 on sunny weekends in Paris”.

## 3. Redis — High-Speed Cache / Real-Time Layer
Used for low-latency data access and temporary state:

| Key Pattern                | Value                                      | TTL      | Usage                                         |
|----------------------------|--------------------------------------------|----------|----------------------------------------------|
| user:<id>:recent_activity   | list of last N actions (JSON strings)     | 5 min    | Live behaviour streaming for ML service      |
| weather:<city>            | current weather object                      | 30 min   | Caching external API data                    |
| recommendations:<user_id>  | list of destinations from latest model run | 10 min   | Fast display in app                          |
| session:<session_id>      | partial interaction buffer                  | active session | Real-time dwell tracking before persistence |

## Integration Overview

| Layer        | Purpose                                          | Sync Direction                   |
|--------------|--------------------------------------------------|----------------------------------|
| PostgreSQL   | Master for stable data (users, bookings, feedback) | CRUD ↔ App                       |
| MongoDB      | Event log & flexible behavioural history         | Stream → ML training             |
| Redis        | Ephemeral cache for API speed & real-time inference | Write-through ↔ ML service       |

---

## Example ML Pipeline

1. Redis receives the latest session actions.
2. ML microservice aggregates with `MongoDB.behaviour_metrics`.
3. Model fetches weather + event context from PostgreSQL tables.
4. Predictions are stored back to `recommendation_logs` (PostgreSQL) and cached to Redis for instant delivery.
>>>>>>> 4ffd99b (Initial idea for database)
