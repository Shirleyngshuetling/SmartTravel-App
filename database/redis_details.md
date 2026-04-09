## Redis - Current Implementation

This document describes Redis usage that is currently implemented in the codebase.

Current scope:
- Password reset OTP challenge storage only.

Relevant code:
- [backend/src/clients/redisClient.js](../backend/src/clients/redisClient.js)
- [backend/src/services/otpService.js](../backend/src/services/otpService.js)

## Key Naming

OTP challenge keys use this format:

```css
password_reset:challenge:{challengeId}
```

Where:
- password_reset:challenge is the fixed prefix
- challengeId is a generated UUID for one OTP challenge

## Stored Value Shape

Each key stores a JSON string with this structure:

```json
{
  "userId": "123",
  "email": "user@example.com",
  "otpHash": "sha256_hash_value",
  "attempts": 0
}
```

Notes:
- The raw OTP is not stored.
- otpHash is SHA-256 of otp plus secret salt.

## TTL and Limits

- TTL comes from PASSWORD_RESET_OTP_TTL_SECONDS
- Default TTL is 600 seconds (10 minutes)
- Max verification attempts comes from PASSWORD_RESET_OTP_MAX_ATTEMPTS
- Default max attempts is 5

## Redis Operations Used

The OTP flow currently uses these Redis commands:
- setex
- get
- ttl
- del

## Runtime Flow

1. Request reset OTP
- Endpoint path: POST /api/otp/request-password-reset
- Service generates challengeId and OTP
- Service stores challenge session with setex and TTL

2. Verify OTP
- Endpoint path: POST /api/otp/verify-password-reset-otp
- Service loads session by challenge key with get
- On invalid OTP, attempts are incremented and value is re-saved with remaining ttl
- If attempts exceed limit, key is deleted

3. Successful verification
- Challenge key is deleted
- Password reset JWT token is issued

## Operational Checks

Use scan to inspect OTP keys:

```bash
SCAN 0 MATCH password_reset:challenge:* COUNT 100
```

Check one challenge TTL:

```bash
TTL password_reset:challenge:{challengeId}
```