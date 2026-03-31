# API Endpoints for Smart Travel App

Notes: the tables below reflect the current `backend/src/routes` definitions. Where routes are protected by JWT middleware the table notes "Auth: Bearer JWT". If a handler is unimplemented the Outputs column notes that.

### Authentication

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| POST | /api/auth/register | Register a new user | JSON body: { username, password } | { success: boolean, message } |
| POST | /api/auth/login | Authenticate and receive JWT | JSON body: { username, password } | { success: boolean, token?: string, message } |

### Profile (authenticated)

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| GET | /api/user/profile | Get authenticated user's profile | Auth: Bearer JWT | User profile object |
| PATCH | /api/user/profile | Update authenticated user's profile fields | Auth: Bearer JWT; JSON body: fields to update | Updated user profile object |

### Recommendations (public)

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| GET | /api/feed/recommended | Get personalized recommended feed for a user | Query: user_id, city, travel_date (YYYY-MM-DD) | { category_list, recommendations } (see controller for schema) |

### Interactions

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| PUT | /api/interactions/wishlist | Add a place to authenticated user's wishlist | Auth: Bearer JWT; JSON body: { place_id, note?, user_rating? } | { message } |
| DELETE | /api/interactions/wishlist | Remove a place from authenticated user's wishlist | Auth: Bearer JWT; JSON body: { place_id } | { message } |
| PUT | /api/interactions/view | Record view/click interaction and related context | Auth: Bearer JWT; JSON body: { rec_id, session_id, event, entity_type, entity_id, city_id, metrics, device, ab, surface } | { message } |
| PUT | /api/interactions/event | Record Explore-page user behaviour event (analytics) | Auth: Bearer JWT; JSON body: { ts, user_id, session_id, event, page, entity?, ui?, metrics?, device? } | { message } (see [ANALYTICS_EVENT_ENDPOINT.md](./ANALYTICS_EVENT_ENDPOINT.md)) |

### Tripbag / Wishlist

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| GET | /api/tripbag | Get all tripbag items for authenticated user | Auth: Bearer JWT; Query: city_id?, city_name? | Array of tripbag items |
| GET | /api/tripbag/:userId | Get tripbag items for a user (deprecated — prefer GET /api/tripbag) | Auth: Bearer JWT; Query: city_id?, city_name? | Array of tripbag items |
| POST | /api/tripbag | Add a place to the user's tripbag | Auth: Bearer JWT; JSON body: { place_id, notes? } | { message } |
| DELETE | /api/tripbag/:placeId | Remove a place from the user's tripbag | Auth: Bearer JWT | { message } |
| POST | /api/tripbag/smart_recommend | Get smart recommendations based on saved places in tripbag | Auth: Bearer JWT; JSON body: { saved_places: [place_ids], plan_id? } | { recommendations } |

### Destination details

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| GET | /api/destination/details | Get details for a destination by id | Query: id | Destination object (db row with city_name added) |
| GET | /api/destination/nearby | Get destinations within ~5km of a given destination | Query: id | Array of nearby destination rows (up to 10) |
| GET | /api/destination/search | Search destinations by keyword across name, category, tags, and cuisine | Query: query, city | Array of search results (up to 20) |

### Weather

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| GET | /api/weather/current | Get current weather for a city from ML service | Query: city | { source: 'ml', city, results } |

### Proxy

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| GET | /api/proxy/image | Proxy Wikimedia image requests to avoid CORS and preserve headers | Query: url (image URL) | Proxied image bytes (Content-Type preserved) |

### Travel Plan

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| GET | /api/travelplan | Get travel plan details (implementation may vary) | Query or body: plan id | Travel plan details |
| POST | /api/travelplan/create | Create a new travel plan | JSON body: travel plan details | Created travel plan / confirmation |
| DELETE | /api/travelplan/delete | Delete a travel plan by id | JSON body: plan id | { success: boolean } |
| PATCH | /api/travelplan/update | Update an existing travel plan | JSON body: updates | Updated travel plan |

### AI Insights

| Method | Path | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- |
| GET | /api/insights/:placeId | Get AI-generated insights for a place | Params: placeId; Query: planId? | Insights object (match_percentage, dynamic_tags, pro_tips, combine_with, etc.) |
| POST | /api/insights/:placeId/feedback | Record user feedback for a place | Params: placeId; JSON body: { preVisitInterest?, postVisitRating?, feedbackTags?, feedbackNotes? } | { success: true, message } |
| GET | /api/insights/:placeId/feedback | Get user's existing feedback for a place | Params: placeId | Feedback object or { message: "No feedback found" } |

**Required PostgreSQL tables**: `ai_insights_cache` (caching), `user_place_interactions` (feedback). These are created automatically if missing — see migration notes below.

### Notes about ML backend

The backend expects the ML service to expose endpoints such as `/api/feed/recommended` that return recommendation objects with context including:
- Weather
- Location and description
- Rating / confidence score