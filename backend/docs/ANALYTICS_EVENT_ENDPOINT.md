# Explore Page Analytics — Backend Changes

## Overview

A new endpoint `PUT /api/interactions/event` has been added to receive **user-behaviour analytics events** from the Explore page frontend. Events are inserted into the MongoDB `user_events` collection, whose schema is defined in `database/init_mongo.js`.

This is separate from the existing `PUT /api/interactions/view` endpoint (which records recommendation-based interactions into the `user_interactions` collection with PostgreSQL context enrichment). The two flows serve different purposes and do not interfere with each other.

---

## New Endpoint

| Method | Path | Description |
|--------|------|-------------|
| PUT | `/api/interactions/event` | Record a single Explore-page user behaviour event |

### Request Body

The body is a JSON document produced by the frontend `AnalyticsService.buildEvent()`. Required fields are marked with **\***.

```json
{
  "ts": "2025-11-08T10:35:11.000Z",
  "user_id": "u0001",              // *
  "session_id": "sess_abc123...",  // *
  "event": "card_dwell",          // * (see valid values below)
  "page": "explore",              // *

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

### Valid `event` Values

| `event` | Trigger | Metrics |
|---------|---------|---------|
| `card_impression` | POI card >= 50% visible **for at least 1 second** (re-impression after 2 min cooldown) | — |
| `card_dwell` | POI card leaves viewport (each enter/exit = separate dwell record) | `metrics.dwell_ms` (int, ms) |
| `card_click` | User taps a POI card (opens PlaceInsightsModal) | — |
| `modal_dwell` | PlaceInsightsModal closes (time spent viewing AI insights) | `metrics.dwell_ms` (int, ms) |
| `marker_click` | User taps a map marker | — |
| `tripbag_add` | User adds POI to Tripbag | — |
| `tripbag_remove` | User removes POI from Tripbag | — |
| `filter_click` | User changes category filter | `metrics.filter_from`, `metrics.filter_to` |
| `scroll_depth` | User reaches 25/50/75/90% scroll | `metrics.milestone` (double, 0-1) |

### Impression Quality Rules (v2)

- **Minimum Visibility**: Card must stay in viewport >= 1 second before counting as impression (sub-1s glances are ignored)
- **Re-impression Cooldown**: Same card instance must wait 120 seconds after its last impression before a new impression can fire
- **Dwell Independence**: Dwell tracking starts the instant the card enters the viewport, regardless of whether an impression fires

### Category Values

`entity.category` now always resolves to the real place category (matching filter names):

| Valid Category | Notes |
|---------------|-------|
| `Attraction` | Tourist attractions, landmarks |
| `Pub` | Pubs, bars |
| `Library` | Libraries |
| `Hotel` | Hotels, accommodation |
| `Arts Centre` | Arts centres, galleries |

Previously incorrect values like `"explore"`, `"tourism"`, `"amenity"` are no longer produced.

### Responses

| Status | Body | Condition |
|--------|------|-----------|
| 200 | `{ "message": "Event recorded" }` | Success |
| 400 | `{ "error": "Missing required fields: ..." }` | Missing `user_id`, `session_id`, `event`, or `page` |
| 400 | `{ "error": "Invalid event type: ..." }` | `event` value not in the 9 valid types |
| 500 | `{ "error": "Internal server error" }` | MongoDB insert failure |

---

## Files Modified

### 1. `backend/src/routes/interactions.js`

**What changed:** Added one route line.

```js
// PUT /api/interactions/event  — Explore-page user behaviour analytics (-> MongoDB user_events)
router.put("/event", recordUserEventHandler);
```

The import of `recordUserEventHandler` was added to the existing import block. All existing routes (`/wishlist`, `/view`, `/like`, `/dislike`) are unchanged.

### 2. `backend/src/controllers/interactionController.js`

**What changed:** Added `recordUserEventHandler` function and its import.

- Import: added `recordUserEvent` from `interactionService.js`
- Handler: `recordUserEventHandler(req, res)` — delegates to `recordUserEvent(req.body)`, returns 400 for validation errors, 500 for server errors
- All existing handlers (`addToWishlistHandler`, `removeFromWishlistHandler`, `recordViewDetailsHandler`, etc.) are **unchanged**

### 3. `backend/src/services/interactionService.js`

**What changed:** Added `recordUserEvent` function (appended after existing code).

- Validates 4 required fields (`user_id`, `session_id`, `event`, `page`)
- Validates `event` against a whitelist of 9 valid types
- Performs type coercion to match MongoDB `$jsonSchema` validators:
  - `ts` (ISO string) -> `new Date()` (BSON date)
  - `ui.rank` -> `Math.floor()` (BSON int)
  - `metrics.dwell_ms` -> `Math.floor()` (BSON int)
- Inserts into `mongo.collection('user_events')`
- All existing functions (`addToWishlist`, `removeFromWishlist`, `recordViewDetails`) are **unchanged**

### 4. `frontend/utils/AnalyticsService.js`

**What changed:** One line — the fetch URL.

```diff
- fetch(`${API_BASE_URL}/api/interactions/view`, {
+ fetch(`${API_BASE_URL}/api/interactions/event`, {
```

---

## Data Flow

```
Frontend (AnalyticsService.buildEvent)
  |
  | PUT /api/interactions/event  (JSON body)
  v
Controller (recordUserEventHandler)
  |  - returns 400 if validation fails
  v
Service (recordUserEvent)
  |  - type coercion (ts->Date, rank->int, dwell_ms->int)
  v
MongoDB collection: user_events
  |  - schema validated by $jsonSchema in init_mongo.js
  |  - indexed by user_id+ts, session_id+ts, event+ts, entity.id+event+ts
  |  - TTL: auto-expires after 90 days
```

### TEST_MODE_FRONTEND

`TEST_MODE_FRONTEND` in `.env` controls whether the Explore page loads **mock recommendation data** (images, place lists) instead of calling the feed API. It does **NOT** affect analytics — events are always sent to the backend via `PUT /api/interactions/event` regardless of this flag.

---

## Relationship to Existing Code

| Endpoint | Collection | Purpose | Author |
|----------|-----------|---------|--------|
| `PUT /api/interactions/view` | `user_interactions` | Recommendation click/view tracking with PG context enrichment | Ethan W. |
| `PUT /api/interactions/event` | `user_events` | Explore-page behaviour analytics (9 event types) | **Hanze JIN** |

The two endpoints write to **different MongoDB collections** and serve different analytical purposes. No existing code was modified.
