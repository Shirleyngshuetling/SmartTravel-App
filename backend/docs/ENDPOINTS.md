# API Endpoints for Smart Travel App

Notes:
- This file reflects the currently mounted routes in `backend/src/index.js` and `backend/src/routes/*.js`.
- "Auth" means JWT middleware (`authenticateToken`) is required.

### Authentication

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| POST | /api/auth/register | No | Register a new user | JSON body includes username/password plus profile fields | 201 with created user payload |
| POST | /api/auth/login | No | Authenticate and receive JWT | JSON body: { username, password } | 200 with token + user |
| POST | /api/auth/reset-password | No | Reset password using reset token | JSON body: { resetToken, newPassword } | 200 success message |
| POST | /api/auth/update-email | Yes | Update email after password verification | JSON body: { userId, currentPassword, newEmail } | 200 success message |

### User Profile and Data

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | /api/user/profile | Yes | Get authenticated user's profile | JWT only | User profile object |
| PATCH | /api/user/profile | Yes | Update authenticated user's profile | JWT; JSON body with fields to update | Updated user profile object |
| GET | /api/user/export-data | Yes | Export authenticated user's personal data | JWT only | User data export payload |
| DELETE | /api/user/account | Yes | Delete authenticated user's account | JWT; JSON body: { password } | 200 success message |

### Feed and Recommendations

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | /api/feed/recommended | Yes | Get recommended POIs (query-driven) | Query: city (required), travel_date?, travel_end_date?, plan_id?, exclude_ids?, page_size? | { rec_id, context_used, category_list, recommendations } |
| POST | /api/feed/recommended | Yes | Get recommended POIs (body/query merge; preferred for large exclude lists) | Body/query: city (required), travel_date?, travel_end_date?, plan_id?, exclude_ids?, page_size? | { rec_id, context_used, category_list, recommendations } |
| POST | /api/feed/weather_alerts | Yes | Get weather-alert recommendations for date range | JSON body: { city, start_date, end_date, plan_id? } | ML weather-alert payload |

### Destination

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | /api/destination/details | No | Get destination details | Query: id | Destination object |
| GET | /api/destination/nearby | No | Get nearby destinations | Query: id | Nearby destination list |
| GET | /api/destination/similar | No | Get similar destinations | Query: id | Similar destination list |
| GET | /api/destination/also_saved | No | Get places commonly saved with destination | Query: id | { also_saved: [...] } |
| GET | /api/destination/search | No | Search destinations by keyword and city | Query: query, city | Search result list |
| GET | /api/destination/recommendation_score | Yes | Get DeepFM recommendation score for user/place | Query: place_id; user from JWT | Prediction payload from ML service |

### Interactions

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| POST | /api/interactions/wishlist | Yes | Add place to wishlist/tripbag | JSON body: { place_id } | { message } |
| DELETE | /api/interactions/wishlist | Yes | Remove place from wishlist/tripbag | JSON body: { place_id } | { message } |
| PUT | /api/interactions/event | Yes | Record analytics event document | JSON body includes user_id, session_id, event, page (+ optional fields) | { message: "Event recorded" } |

### Tripbag

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | /api/tripbag | Yes | Get user's tripbag items | Query: city_id?, city_name? | { user_id, city_id, count, items } |
| GET | /api/tripbag/:userId | Yes | Compatibility route for tripbag fetch | Query: city_id?, city_name? | { user_id, city_id, count, items } |
| POST | /api/tripbag | Yes | Add place to tripbag | JSON body: { place_id } | 201 with added item |
| DELETE | /api/tripbag/:placeId | Yes | Remove place from tripbag | Path: placeId | 200 with removed item/message |
| POST | /api/tripbag/smart_recommend | Yes | Get smart recommendations from saved places | JSON body: { saved_places, travel_date? } | ML recommendation payload |

### Travel Plan

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | /api/travelplan | Yes | Get plans for authenticated user | JWT (or query user_id fallback) | Travel plan list |
| GET | /api/travelplan/user/:userId | Yes | Get plans by user ID route | Path: userId (JWT still required) | Travel plan list |
| GET | /api/travelplan/:planId | Yes | Get one travel plan with schedule | Path: planId | Full travel plan object |
| POST | /api/travelplan | Yes | Create travel plan | JSON body includes plan_name, city/city_id, dates, entries | 201 created plan |
| PATCH | /api/travelplan/:planId | Yes | Update travel plan | Path: planId; JSON body with updates | Updated plan |
| DELETE | /api/travelplan/:planId | Yes | Delete travel plan | Path: planId | Deletion confirmation |
| PATCH | /api/travelplan/schedule/:scheduleId | Yes | Update schedule entry | Path: scheduleId; JSON body with updates | Updated schedule entry |
| DELETE | /api/travelplan/schedule/:scheduleId | Yes | Delete schedule entry | Path: scheduleId | Deletion confirmation |

### Visit Tracking

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| PATCH | /api/visit/complete/:scheduleId | Yes | Mark one schedule entry completed/reopened | Path: scheduleId; body is_completed? | Updated entry |
| POST | /api/visit/complete-batch | Yes | Mark multiple entries completed | JSON body: { schedule_ids: [...] } | { updated, entries } |
| GET | /api/visit/completion/:planId | Yes | Get completion summary for plan | Path: planId | Completion payload |
| PATCH | /api/visit/reopen/:planId | Yes | Reopen completed plan | Path: planId | Reset confirmation |
| POST | /api/visit/media-pin | Yes | Create media pin | JSON body includes plan_id and day_index | 201 created media pin |
| GET | /api/visit/media-pins/:planId | Yes | List media pins for plan | Path: planId | Media pin list |
| DELETE | /api/visit/media-pin/:pinId | Yes | Delete media pin | Path: pinId | { message } |

### AI Insights

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | /api/insights/:placeId | Yes | Get AI-generated place insights | Path: placeId; query: planId?, prediction? | Insights payload |
| POST | /api/insights/:placeId/feedback | Yes | Record user feedback for place | Path: placeId; body: preVisitInterest?, postVisitRating?, feedbackTags? | { success: true, message } |
| GET | /api/insights/:placeId/feedback | Yes | Get existing user feedback for place | Path: placeId | Feedback object or message |
| DELETE | /api/insights/:placeId/feedback/rating | Yes | Clear stored ratings for place | Path: placeId | { success: true, message } |

### Weather

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | /api/weather/current | No | Get city weather for a date (or today) | Query: city (required), date? | { city, date, weather, temperature } |
| GET | /api/weather/range | No | Get per-day weather over date range | Query: city, start_date, end_date | { city, start_date, end_date, days, min_temperature, max_temperature } |

### OTP and Password Recovery

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| POST | /api/otp/send_recovery_email | No | Backward-compatible OTP request alias | JSON body: identifier or recipient_email | OTP challenge response |
| POST | /api/otp/request-password-reset | No | Start OTP password reset challenge | JSON body: { identifier } | OTP challenge response |
| POST | /api/otp/verify-password-reset-otp | No | Verify OTP and return reset token | JSON body: { challengeId, otp } | Verification + reset token payload |

### Profile Image

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| POST | /api/profile-image/upload | No | Upload or replace user profile image | JSON body: { userId, image } | { message: "Profile image synced" } |
| GET | /api/profile-image/get/:userId | No | Fetch user's stored profile image | Path: userId | { image_data } or 404 |

### Proxy

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | /api/proxy/image | No | Proxy external image requests (Wikimedia-safe) | Query: url | Proxied image bytes |

### Health Check

| Method | Path | Auth | Description | Inputs | Outputs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| GET | / | No | Backend service health check | None | "Backend running!" |

### Notes about ML backend

The backend depends on ML service endpoints for recommendation and analytics pipelines, including feed recommendations, weather alerts, smart tripbag recommendations, feature aggregation triggers, and destination score lookups.