# Integration Tests for SmartTravelApp

This document outlines the test plan for the integration of SmartTravelApp. Integration tests include checking that the system works together rather than on its own.

**Backend test layout**
- `backend/tests/*.test.js` (top level) — mocked-client unit tests, run with `npm run test:unit`. Examples: `passwordResetFlow.test.js`, `sanity.test.js`, plus `controllers/`, `services/`, `middleware/` directories.
- `backend/tests/integration/*.test.js` — true integration tests (real Express via supertest, real Postgres + Mongo). Run with `npm run test:integration`:
  - [`integrationAuth.test.js`](../../backend/tests/integration/integrationAuth.test.js) — i1–i3, i24–i26 (login + register).
  - [`integration4-11.test.js`](../../backend/tests/integration/integration4-11.test.js) — i4–i11 (settings & preferences), i18–i20 (analytics events + abandonment), i21 (wishlist removal).

**Running locally** (matches what GitLab CI runs):
```bash
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from backend-test backend-test
docker compose -f docker-compose.test.yml down -v   # cleanup
```
The trailing `backend-test` limits startup to that service plus its declared dependencies (`postgres-test`, `mongo-test`, `redis-test`); the ml-service containers in the same compose file are skipped. DBs auto-init from `database/init_postgres.sql` / `init_mongo.js`. The backend container is built from `backend/Dockerfile.test` so jest + babel configs are present.

**CI:** unit tests run in the `backend-unit-tests` job (no DBs); integration tests run in the `backend-integration-tests` job which uses the same compose file.


## Quick Navigation:
- [Test Plan](#test-plan)
- [Test allocations](#test-allocations)


## Test plan:
|Test ID|Test|Type of test|Inputs|Expected Outcome|Pass/Fail|
|-------|----|------------|------|----------------|---------|
| i1    | Login correct user (`POST /api/auth/login`) | Valid | seeded user; correct password | 200 + `{ message: "Login successful", token, user }` | P |
| i2    | Login with wrong password (`POST /api/auth/login`) | Invalid | seeded user; wrong password | 401 + `"Incorrect username or password."` | P |
| i3    | Login with wrong username (`POST /api/auth/login`) | Invalid | non-existent username | 401 + `"Incorrect username or password."` | P |
| i4    | Update travel preference (`POST /api/user/onboarding`) | Valid | `preferred_categories: ["cafes","parks"]` | 200 + Mongo `feature_store` doc with `type: "user_features"`, `learned_general_wants = "cafes\|parks"`, `learned_general_weights = "1.0\|1.0"` | P |
| i5    | Add new travel preference (`POST /api/user/onboarding`) | Valid | `preferred_categories: ["cafes"]` | 200 + Mongo `feature_store` doc with `learned_general_wants = "cafes"` | P |
| i6    | Modify budget — `price_sensitivity` (`PATCH /api/user/profile`) | Valid | `price_sensitivity: 4` | 200 + Postgres `users.price_sensitivity = 4` | P |
| i7    | Change preferred language (`PATCH /api/user/profile`) — *re-scoped from "destination preference" (no such column on `users`)* | Valid | `preferred_language: "fr"` | 200, response and Postgres row both `"fr"` | P |
| i8    | Currency changed (`PATCH /api/user/profile`) | Valid | `preferred_currency: "USD"` | 200, response `preferred_currency = "USD"`, Postgres row updated | P |
| i9    | Likes a place — wishlist save (`POST /api/interactions/wishlist`) | Valid | `place_id` of seeded POI | 2xx + `tripbag_items` row inserted for `(user_id, place_id)` | P |
| i10   | Distance units changed (`PATCH /api/user/profile`) | Valid | `preferred_distance_unit: "km"` | 200, response and Postgres row both `"km"` | P |
| i11   | Temperature units changed (`PATCH /api/user/profile`) | Valid | `preferred_temperature_unit: "F"` (column is VARCHAR(5); schema uses 1-letter codes like default `'C'`) | 200, response and Postgres row both `"F"` | P |
| i12   | Generate personalised recommendations. | Valid | Like chill cafe on tindercards in start up | App should recommend cafes depending on location, weather, time, etc... | |
| i13   | Update recommendations after user action | Valid | User clicks on places. | Recommendations update to show similar experiences. | | 
| i14   | Update recommendations after user action | Valid | User ignores places. | Recommendations update to not show similar experiences and save in database. | | 
| i14b  | Update recommendations after long dwell *(renumbered from duplicate i14)* | Valid | User spends a long time browsing, e.g. 20 seconds on one place | Recommendations update to not show similar experiences and save in database | | 
| i15   | Handle trip itinerary | Valid | User presses AI tool to generate itinerary | AI should create the perfect itinerary in terms of distance, time and user productivity. | 
| i16   | Handle trip itinerary | Valid | User chooses intinerary | AI should not change the itinerary and save trip in database. | |
| i17   | Learns user behaviour | Valid | User provided with a rating | Rating reflected on how much they would enjoy a place based on popularity, recent browses and contextual factors. |
| i18   | Click-stream tracking (`PUT /api/interactions/event`) | Valid | `event: "card_click"`, `page: "explore"`, `entity: {…}` | 200 + Mongo `user_events` doc with `event="card_click"`, matching `session_id` / `entity.id`, `ts` populated | P |
| i19   | Dwell-time tracking (`PUT /api/interactions/event`) | Valid | `event: "card_dwell"`, `metrics.dwell_ms: 22000` | 200 + Mongo `user_events` doc with `event="card_dwell"` and `metrics.dwell_ms = 22000` | P |
| i20   | Abandonment pattern *(re-scoped: aggregation over `user_events`)* | Valid | 2× `card_impression` for a session, no `card_click` / `tripbag_add` for that `session_id` | Mongo aggregation on `user_events` shows impressions > 0, clicks = 0, tripbag_add = 0 for the abandoned session | P |
| i21   | Dislike a recommendation *(re-scoped to `tripbag_remove` flow; was i22)* | Valid | seeded place added then removed | `DELETE /api/interactions/wishlist` returns 200 and `tripbag_items` row is deleted | P |
| i22   | User dislikes all tinder card options *(was i25)* | Valid | Recommendations still shown | Shows popular choices and builds recommendations from there. | |
| i23   | Handle ambiguous trips *(was i26)* | Valid | User only inputs some ideas/incompelete travel plan | System generates relevant suggestions without crashing | |
| i24   | Register new user *(was i27)* (`POST /api/auth/register`) | Valid | username, password, full_name, email, age=25, budget_limit=3 | 201 + user persisted in Postgres `users` (email lowercased, `price_sensitivity` set from `budget_limit`) | P |
| i25   | Register with duplicate username *(was i28)* (`POST /api/auth/register`) | Invalid | seeded user's username | 409 + `"Username already exists, try another!"` (UNIQUE constraint on `users.username`) | P |
| i26   | Register with missing fields *(was i29)* (`POST /api/auth/register`) | Invalid | empty username and password | 400 + `"Username and password required"` (short-circuited before DB) | P |

## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| i1    | @psyeh8 | @psyeh8 |
| i2    | @psyeh8 | @psyeh8 |
| i3    | @psyeh8 | @psyeh8 |
| i4    | @psyeh8 | @psybt4 | 
| i5    | @psyeh8 | @psybt4 | 
| i6    | @psyeh8 | @psybt4 | 
| i7    | @psyeh8 | @psybt4 | 
| i8    | @psyeh8 | @psybt4 | 
| i9    | @psyeh8 | @psybt4 | 
| i10   | @psyeh8 | @psybt4 | 
| i11   | @psyeh8 | @psybt4 | 
| i12   | @psyeh8 | @psybt4 | 
| i13   | @psyeh8 | @psybt4 | 
| i14   | @psyeh8 | @psybt4 | 
| i14b  | @psyeh8 | @psybt4 | 
| i15   | @psyeh8 | @psybt4 | 
| i16   | @psyeh8 | @psybt4 | 
| i17   | @psyeh8 | @psybt4 | 
| i18   | @psyeh8 | @psybt4 | 
| i19   | @psyeh8 | @psybt4 | 
| i20   | @psyeh8 | @psybt4 | 
| i21   | @psyeh8 | @psybt4 | 
| i22   | @psyeh8 | @psybt4 | 
| i23   | @psyeh8 | @psybt4 | 
| i24   | @psyeh8 | @psyeh8 |
| i25   | @psyeh8 | @psyeh8 |
| i26   | @psyeh8 | @psyeh8 |