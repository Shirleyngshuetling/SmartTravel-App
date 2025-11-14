## Redis — High-Speed Cache / Real-Time Layer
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

## 5. Geo proximity (optional fast cache)

If we want instant nearby lookups (PostGIS still the source of truth):

#### Key
`geo:city:{city_id}` (Redis GEOSET: `GEOADD` with lon/lat, member=dest_id)

#### Ops
`GEORADIUSBYMEMBER` / `GEOSEARCH` for “near me” suggestions with a small TTL refreshed from Postgres.

## 6. Streams for event pipeline

Use Redis Streams for ingestion → workers → persistence (Mongo/Postgres).

#### Key

```makefile
stream:events
```

#### Payload
```json
{"ts":"...","user_id":123,"event":"click","dest_id":987,"session_id":"..."}
```

Consumers:
- group analytics-consumers → writes to Mongo user_events and aggregates.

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

#### Value
- stored result / status
#### TTL
- 15–60 minutes

## 10. Session store 

#### Key

```css
sess:{session_id}
```

#### Type
HASH (user_id, created_at, ab_variant, etc.)
TTL = session lifetime.