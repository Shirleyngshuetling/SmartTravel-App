# SmartTravel Secure Endpoints Documentation
This document is designed to outline the secure endpoints of SmartTravel for future challenges. This document also stores test plans and authentication. 

## Plan:
- Password Hashing: Using bcrypt to use 10 salt rounds.
- Authentication: JSON web tokens will expire in 1 hour.
- Secure routes: any routes have authenticateToken in the middleware to secure it.
- SQL injection prevention: Parameteried queries with PostgreSQL.
- Unique Constraints: PostgreSQL will return error 23505 if there is a duplicate username to prevent issues further down the line. 

## Secure endpoints - as shown in user.js
| Endpoint               | Method | Auth Required | Description                              |
|------------------------|--------|---------------|------------------------------------------|
| `/auth/register`       | POST   | No          | Registers a new user                      |
| `/auth/login`          | POST   | No          | Logs in user and returns JWT                 |
| `api/user/profile`        | GET    | Yes         | Returns user profile data                 |
| `api/user/profile`        | PATCH    | Yes         | Updates and modifies the logged-in profile data          |
| ` /api/user/profile/wishlist`    | GET    | Yes         | Returns the logged-in user's wishlist               |
| `/api/user/onboarding`     | POST    | Yes         | Initial tinder style preference submission  |

