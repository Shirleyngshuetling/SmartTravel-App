# SmartTravel Secure Endpoints Documentation
This document is designed to outline the secure endpoints of SmartTravel for future challenges. This document also stores test plans and authentication. 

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

| Test ID | Test Name             | Purpose       | Expected Behaviour         | Pass/fail|
|---------|-----------------------|---------------|----------------------------|----------|
| T1a     |Register New User|Ensure new users can register correctly| 201 created and user stored in database with hashed password.||
| T2a     |Register Duplicate usernames|Ensure unique constraint on username is withheld|409 conflict, error 23505 returned.||
| T3a     |Register missing fields|Verify inputs|400 Bad Request as username or password is missing||
| T4a     |Login with valid credentials|Verify user can log in|200 OK returned and JWT also returned||
| T5a     |Login with wrong password |Ensure incorrect credentials are rejected|401 Unauthorised||
| T6a     |Login with wrong username|Ensure incorrect credentials are rejected|401 Unauthorised||
| T7a     |Access profile with token|Verify route is protected and works|200 OK and returns profile data||
| T8a     |Access profile without token|Ensure Unauthorised access is blocked|401 Unauthorised||
| T9a     |Token tampering|Verify that modified JWTs should fail|401 Unauthorised||
| T10a    |Access with expired token|Verify that the JWT expiry is valid|401 Unauthorised with token invalid/expired||
| T11a    |Update profile valid|Verify that the profile updates work with the valid data|200 OK and profile updated||
| T12a    |Update profile invalid|Verify the profile updates don't work with invalid data|400 Bad Request||
| T13a    |View wishlist with token|Verify wishlist retrieval works|200 OK and returns wishlist array||
| T14a    |View wishlist without token|Verify wishlist is protected and secured|401 Unauthorised||
| T15a    |Submit onboarding preferences|Verify onboarding saves preferences|200 OK and preferences saved||
| T16a    |Onboarding preferences without a token|Confirm the onboarding route is protected|401 Unauthorised||
| T17a    |SQL injection attempt|Verify protection from SQL injection|400 Bad Request and database should be unchanged||




