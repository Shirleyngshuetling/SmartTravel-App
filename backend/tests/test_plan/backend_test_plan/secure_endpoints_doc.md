# SmartTravel Secure Endpoints Documentation
This document is designed to outline the secure endpoints of SmartTravel for future challenges. This document also stores test plans and authentication. 
- Created by Elizabeth Hickmott (psyeh8)
- 
## Plan:
- Password Hashing: Using bcrypt to use 10 salt rounds.
- Authentication: JSON web tokens will expire in 1 hour.
- Secure routes: any routes have authenticateToken in the middleware to secure it.
- SQL injection prevention: Parameterised queries with PostgreSQL.
- Unique Constraints: PostgreSQL will return error 23505 if there is a duplicate username to prevent issues further down the line. 

## Secure endpoints - as shown in user.js
| Endpoint               | Method | Auth Required | Description                              |
|------------------------|--------|---------------|------------------------------------------|
| `/auth/register`       | POST   | No          | Registers a new user                      |
| `/auth/login`          | POST   | No          | Logs in user and returns JWT                 |
| `api/user/profile`        | GET    | Yes         | Returns user profile data                 |
| `api/user/profile`        | PATCH    | Yes         | Updates and modifies the logged-in profile data          |
| `/api/user/profile/wishlist`    | GET    | Yes         | Returns the logged-in user's wishlist               |
| `/api/user/onboarding`     | POST    | Yes         | Initial tinder style preference submission  |

## Test Plan

| Test ID | Test Name             | Purpose       | Expected Behaviour         | Pass (P) /fail (F) |
|---------|-----------------------|---------------|----------------------------|-------------------|
| T1a     |Register New User|Ensure new users can register correctly| 201 created and user stored in database with hashed password.| P                 |
| T2a     |Register Duplicate usernames|Ensure unique constraint on username is withheld|409 conflict, error 23505 returned.| P                 |
| T3a     |Register missing fields|Verify inputs|400 Bad Request as username or password is missing| P                 |
| T4a     |Login with valid credentials|Verify user can log in|200 OK returned and JWT also returned| P                 |
| T5a     |Login with wrong password |Ensure incorrect credentials are rejected|401 Unauthorised| P                 |
| T6a     |Login with wrong username|Ensure incorrect credentials are rejected|401 Unauthorised| P                 |
| T7a     |Access profile with token|Verify route is protected and works|200 OK and returns profile data| P                 |
| T8a     |Access profile without token|Ensure Unauthorised access is blocked|401 Unauthorised| P                 |
| T9a     |Token tampering|Verify that modified JWTs should fail|401 Unauthorised| P                 |
| T10a    |Access with expired token|Verify that the JWT expiry is valid|401 Unauthorised with token invalid/expired| P                 |

// Tests T11–T16 can be implemented via userController.js 
// All relevant user controllers (getUserProfileHandler, updateUserProfileHandler, getUserWishlistHandler, and submitOnboardingPreferencesHandler) 
// are connected to active Express routes. These endpoints are accessible via /api/user/profile, /api/user/profile/wishlist, and /api/user/onboarding, 
// and are protected via the authenticateToken middleware. Therefore, the API behaviour can be tested end-to-end using Supertest.

| Test ID | Test Name             | Purpose       | Expected Behaviour         | Pass (P) /fail (F) |
|---------|-----------------------|---------------|----------------------------|--------------------|
| T11a    |Update profile valid|Verify that the profile updates work with the valid data|200 OK and profile updated| P                  |
| T12a    |Update profile invalid|Verify the profile updates don't work with invalid data|400 Bad Request| P                  |
| T13a    |View wishlist with token|Verify wishlist retrieval works|200 OK and returns wishlist array| P                  |
| T14a    |View wishlist without token|Verify wishlist is protected and secured|401 Unauthorised| P                  |
| T15a    |Submit onboarding preferences|Verify onboarding saves preferences|200 OK and preferences saved| P                  |
| T16a    |Onboarding preferences without a token|Confirm the onboarding route is protected|401 Unauthorised| P                  |
| T17a    |SQL injection attempt|Verify protection from SQL injection|400 Bad Request and database should be unchanged| P                  |
| T18a    |Login inactive account|Verify inactive users cannot authenticate|403 Forbidden and account deactivated message returned| P                  |
| T19a    |Login auto-deactivates stale account|Verify stale active users are auto-deactivated on login attempt|403 Forbidden with inactivity-threshold message| P                  |




## Test allocations:
| Test id|Who created item in test plan|Who is assigned|
| ------|-----------------------------|---------------|
| T1a    | @psyeh8 | @psyeh8 |
| T2a    | @psyeh8 | @psyeh8 |
| T3a    | @psyeh8 | @psyeh8 |
| T4a    | @psyeh8 | @psyeh8 | 
| T5a    | @psyeh8 | @psyeh8 | 
| T6a    | @psyeh8 | @psyeh8 | 
| T7a   | @psyeh8 | @psyeh8 | 
| T8a    | @psyeh8 | @psyeh8 | 
| T9a    | @psyeh8 | @psyeh8 | 
| T10a   | @psyeh8 | @psyeh8 | 
| T11a   | @psyeh8 | @psyeh8 | 
| T12a   | @psyeh8 | @psyeh8 | 
| T13a   | @psyeh8 | @psyeh8 | 
| T14a   | @psyeh8 | @psyeh8 | 
| T18a   | @psyeh8 | @psyeh8 | 
| T15a   | @psyeh8 | @psyeh8 | 
| T16a   | @psyeh8 | @psyeh8 | 
| T17a   | @psyeh8 | @psyeh8 | 
| T19a   | @psyeh8 | @psyeh8 | 
