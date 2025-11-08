# Database Integration Overview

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