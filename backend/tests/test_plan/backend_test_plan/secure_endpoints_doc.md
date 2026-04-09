# SmartTravel Secure Endpoints Documentation

This document captures authentication/security assumptions and related test coverage.

- Created by Elizabeth Hickmott (psyeh8)

## Plan

- Password hashing: bcrypt with 10 salt rounds.
- Authentication: JWT tokens expire after 1 hour.
- Route protection: secure routes use `authenticateToken` middleware.
- SQL injection prevention: parameterized PostgreSQL queries.
- Unique constraints: duplicate username should surface PostgreSQL `23505` conflict handling.

## Secure Endpoints (Current Backend Routes)

| Endpoint | Method | Auth Required | Description |
|----------|--------|---------------|-------------|
| `/api/auth/register` | POST | No | Registers a new user |
| `/api/auth/login` | POST | No | Logs in user and returns JWT |
| `/api/auth/reset-password` | POST | No | Resets password via reset token |
| `/api/auth/update-email` | POST | Yes | Updates user email after password verification |
| `/api/user/profile` | GET | Yes | Returns authenticated user profile |
| `/api/user/profile` | PATCH | Yes | Updates authenticated user profile |
| `/api/user/export-data` | GET | Yes | Exports authenticated user's stored data |
| `/api/user/account` | DELETE | Yes | Deletes authenticated user account |

## Test Plan

| Test ID | Test Name | Purpose | Expected Behaviour | Pass (P) / fail (F) |
|---------|-----------|---------|--------------------|---------------------|
| T1a | Register new user | Ensure new users can register correctly | 201 Created and user stored with hashed password | P |
| T2a | Register duplicate usernames | Ensure unique username constraint is enforced | 409 Conflict (`23505` path) | P |
| T3a | Register missing fields | Verify required registration inputs | 400 Bad Request when username/password missing | P |
| T4a | Login with valid credentials | Verify user can log in | 200 OK and JWT returned | P |
| T5a | Login with wrong password | Ensure incorrect credentials are rejected | 401 Unauthorized | P |
| T6a | Login with wrong username | Ensure unknown usernames are rejected | 401 Unauthorized | P |
| T7a | Access with valid token | Verify middleware accepts valid JWT | 200 OK and decoded user payload | P |
| T8a | Access without token | Verify middleware blocks missing token | 401 Unauthorized (`Token missing`) | P |
| T9a | Token tampering | Verify modified JWTs fail | 401 Unauthorized (`Invalid token`) | P |
| T10a | Access with expired token | Verify JWT expiry enforcement | 401 Unauthorized (`Invalid token`) | P |
| T11a | User profile with valid token | Verify protected profile handler succeeds | 200 OK profile payload | P |
| T12a | User profile with invalid token | Verify protected profile handler rejects tampered JWT | 401 Unauthorized (`Invalid token`) | P |
| T13a | Wishlist handler with token (test harness) | Verify wishlist handler path works in controller harness | 200 OK and wishlist array | P |
| T14a | Wishlist handler without token (test harness) | Verify wishlist handler path is protected in controller harness | 401 Unauthorized (`Token missing`) | P |
| T15a | Onboarding handler with token (test harness) | Verify onboarding preference handler succeeds | 200 OK success message | P |
| T16a | Onboarding handler without token (test harness) | Verify onboarding handler protection in controller harness | 401 Unauthorized (`Token missing`) | P |
| T17a | SQL injection attempt | Verify login rejects SQL-injection-style payloads | 401 or 500, and no token issued | P |
| T18a | Login inactive account | Verify inactive users cannot authenticate | 403 Forbidden with deactivated-account message | P |
| T19a | Login auto-deactivates stale account | Verify stale active users are auto-deactivated on login attempt | 403 Forbidden with inactivity-threshold message | P |

Note:
- `T13a` to `T16a` are controller-level harness routes defined in `backend/tests/controllers/userController.test.js`.
- Those two paths (`/api/user/profile/wishlist`, `/api/user/onboarding`) are not currently mounted in `backend/src/routes/user.js`.

## Test Allocations

| Test ID | Who created item in test plan | Who is assigned |
|---------|-------------------------------|-----------------|
| T1a | @psyeh8 | @psyeh8 |
| T2a | @psyeh8 | @psyeh8 |
| T3a | @psyeh8 | @psyeh8 |
| T4a | @psyeh8 | @psyeh8 |
| T5a | @psyeh8 | @psyeh8 |
| T6a | @psyeh8 | @psyeh8 |
| T7a | @psyeh8 | @psyeh8 |
| T8a | @psyeh8 | @psyeh8 |
| T9a | @psyeh8 | @psyeh8 |
| T10a | @psyeh8 | @psyeh8 |
| T11a | @psyeh8 | @psyeh8 |
| T12a | @psyeh8 | @psyeh8 |
| T13a | @psyeh8 | @psyeh8 |
| T14a | @psyeh8 | @psyeh8 |
| T15a | @psyeh8 | @psyeh8 |
| T16a | @psyeh8 | @psyeh8 |
| T17a | @psyeh8 | @psyeh8 |
| T18a | @psyeh8 | @psyeh8 |
| T19a | @psyeh8 | @psyeh8 |
