# Environment Variables Reference

This document provides a comprehensive guide to all environment variables used in the SmartTravel application.

## Database Configuration

### `PG_URI`
**Purpose**: PostgreSQL database connection string

**Format**: `postgres://username:password@host:port/database`

**Default**: `postgres://admin:admin@postgres:5432/smarttravel`

**Impact**: Required for all PostgreSQL operations including:
- User authentication and session management
- Itinerary storage and retrieval
- Place bookmarks and preferences
- Trip planning data

**Why it's needed**: The primary relational database for structured data. Without this, user accounts, trips, and core app features cannot function.

---

### `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`
**Purpose**: Separate PostgreSQL connection credentials (used in Docker setup)

**Default**: `admin`, `admin`, `smarttravel`

**Impact**: Used by Docker Compose to initialize the PostgreSQL container. These must match the credentials in `PG_URI`.

**Why it's needed**: Allows Docker containers to establish database connections during initialization.

---

### `MONGO_URI`
**Purpose**: MongoDB connection string

**Format**: `mongodb://host:port`

**Default**: `mongodb://mongo:27017`

**Impact**: Controls access to MongoDB for:
- User analytics events (events collection)
- Recommendation logs
- Session tracking
- Feature aggregation data

**Why it's needed**: Stores unstructured data like user interactions and analytics. Without it, analytics tracking and ML feature storage will fail.

---

### `REDIS_HOST`, `REDIS_PORT`
**Purpose**: Redis server address for caching and distributed data

**Defaults**: `redis`, `6379`

**Impact**: Used for:
- Password reset OTP caching
- Rate limiting
- Session state management
- Temporary data storage

**Why it's needed**: Provides high-performance caching. Without Redis, password reset flows may become slower or fail.

---

## Authentication & Security

### `JWT_SECRET`
**Purpose**: Secret key for signing JWT tokens

**Format**: Strong random string (generate with `openssl rand -hex 32`)

**Default**: `securesecret` (testing only - **never use in production**)

**Impact**: Used for:
- User session tokens
- API authentication
- Authorization claims

**Why it's needed**: Critical security feature. If compromised, all user sessions can be forged.

---

### `RESET_PASSWORD_TOKEN_SECRET`
**Purpose**: Secret key for signing password reset tokens

**Format**: Strong unique secret string

**Default**: `replace-with-unique-strong-secret`

**Impact**: Used to sign password reset links. Separate from JWT_SECRET for security isolation.

**Why it's needed**: Ensures password reset links cannot be forged. Use a different secret than JWT_SECRET.

**Security Note**: Generate with `openssl rand -hex 32`

---

### `OTP_HASH_SECRET`
**Purpose**: Secret for hashing OTP codes

**Format**: Strong unique secret string

**Default**: `replace-with-another-unique-strong-secret`

**Impact**: Used to hash one-time passwords before storing in Redis.

**Why it's needed**: Protects OTP values in storage. Even if Redis is compromised, OTPs remain protected.

**Security Note**: Generate with `openssl rand -hex 32`

---

### `RESET_PASSWORD_TOKEN_TTL`
**Purpose**: Time-to-live for password reset tokens

**Format**: Duration string (e.g., `15m`, `1h`, `2d`)

**Default**: `15m`

**Impact**: Controls how long password reset links remain valid.

**Why it's needed**: Security best practice - short-lived tokens reduce window for token interception.

---

### `PASSWORD_RESET_OTP_TTL_SECONDS`
**Purpose**: How long OTP codes are valid

**Format**: Integer (seconds)

**Default**: `600` (10 minutes)

**Impact**: Determines OTP expiration time in Redis cache.

**Why it's needed**: Limits exposure if OTP is intercepted or leaked.

---

### `PASSWORD_RESET_OTP_MAX_ATTEMPTS`
**Purpose**: Maximum failed OTP verification attempts

**Format**: Integer

**Default**: `5`

**Impact**: Locks OTP after consecutive failures to prevent brute-force attacks.

**Why it's needed**: Security mitigation against OTP guessing attacks.

---

### `SALT_ROUNDS`
**Purpose**: Cost factor for bcrypt password hashing

**Format**: Integer (typically 8-12)

**Default**: `10`

**Impact**: Higher values = more secure but slower password hashing.

**Why it's needed**: Protects user passwords in the database. Higher values抵御 password cracking attempts but increase login latency.

---

## API Endpoints & Services

### `BACKEND_URL`
**Purpose**: URL of the backend API server

**Format**: `http://host:port`

**Default**: `http://localhost:5001`

**Impact**: Determines where the frontend sends all API requests.

**Why it's needed**: Frontend needs to know where to communicate with the backend. Change this when deploying to production.

---

### `ML_SERVICE_URL`
**Purpose**: URL of the ML recommendation service

**Format**: `http://host:port`

**Default**: `http://localhost:8000`

**Impact**: Controls which ML service receives recommendation requests.

**Why it's needed**: Enables personalized recommendations. Without it, fallback to rule-based or mock recommendations.

---

### `GOOGLE_PLACES_BASE_URL`
**Purpose**: Base URL for Google Places API

**Format**: `https://places.googleapis.com` or localhost for local proxy

**Default**: `https://places.googleapis.com`

**Impact**: Determines whether to use Google's production API or local mock service.

**Why it's needed**: Allows switching between production Google Places API and local testing endpoints.

---

## API Keys (Optional but Recommended)

### `OPENWEATHER_API_KEY`
**Purpose**: API key for OpenWeather service

**Format**: Your OpenWeather API key string

**Default**: *(empty)*

**Impact**: 
- **Set**: Enables real-time weather data for destinations
- **Not set**: Weather information will be unavailable or use mock data

**Why it's needed**: Provides accurate weather forecasts for travel planning.

---

### `GEOPIFY_API_KEY`
**Purpose**: API key for GeoPiy geocoding service

**Format**: Your GeoPiy API key string

**Default**: *(empty)*

**Impact**:
- **Set**: Enables geocoding (address → coordinates) and reverse geocoding
- **Not set**: Geocoding features may be limited or unavailable

**Why it's needed**: Converts addresses to coordinates for map features and location-based recommendations.

---

### `GOOGLE_PLACES_API_KEY`
**Purpose**: API key for Google Places API

**Format**: Your Google Places API key string

**Default**: *(empty)*

**Impact**:
- **Set**: Enables rich place details, photos, reviews
- **Not set**: Falls back to PostgreSQL data only (see `ENABLE_GOOGLE_API`)

**Why it's needed**: Provides enrichments like photos, ratings, and detailed place information.

---

### `TICKETMASTER_API_KEY`
**Purpose**: API key for Ticketmaster Events API

**Format**: Your Ticketmaster API key string

**Default**: *(empty)*

**Impact**:
- **Set**: Enables event search and ticket information
- **Not set**: Events feature will use mock or limited data

**Why it's needed**: Adds concerts, shows, and events to itinerary suggestions.

---

### `PREDICTHQ_API_KEY`
**Purpose**: API key for PredictHQ events and attractions API

**Format**: Your PredictHQ API key string

**Default**: *(empty)*

**Impact**:
- **Set**: Enables PredictHQ's demand forecasting and events data
- **Not set**: Relies on other data sources

**Why it's needed**: Provides demand prediction and popular attraction data.

---

## Google API Configuration

### `ENABLE_GOOGLE_API`
**Purpose**: Toggle Google Places API enrichment

**Format**: `true` or `false`

**Default**: `false`

**Impact**:
- **`true`**: Makes Google Places API calls for place details, photos, ratings
- **`false`**: Falls back to PostgreSQL data only (no API calls)

**Why it's needed**: 
- **Testing/Development**: Set to `false` to avoid API costs
- **Production**: Set to `true` for enriched place data
- Controls whether API calls are made (costs money)

---

## ML & AI Configuration

### `OLLAMA_MODEL`
**Purpose**: AI model name for generating insights

**Format**: Model identifier (e.g., `llama3.2:1b`)

**Default**: `llama3.2:1b`

**Impact**: Determines which AI model generates travel insights and recommendations.

**Why it's needed**: Powers AI-generated trip advice and personalized content.

---

### `OLLAMA_URL`
**Purpose**: URL of Ollama AI service

**Format**: `http://host:port`

**Default**: `http://ollama:11434`

**Impact**: Specifies where to send AI requests.

**Why it's needed**: Enables local AI inference without external API costs.

---

## Email Configuration

### `MY_EMAIL`
**Purpose**: Sender email address for OTP and notifications

**Format**: Valid email address

**Default**: `nottscsteam12@gmail.com`

**Impact**: Email address that appears as sender for:
- Password reset OTP emails
- Account notifications

**Why it's needed**: Required for email-based authentication flows.

---

### `MY_PASSWORD`
**Purpose**: Password for sender email account

**Format**: Email account password or app-specific password

**Default**: *(placeholder)*

**Impact**: Authentication for sending emails via SMTP.

**Why it's needed**: Required to authenticate with email provider (Gmail, etc.).

**Security Note**: For Gmail, use an App Password (not your main password). Generate at https://myaccount.google.com/apppasswords

---

## Logging Configuration

### `LOG_LEVEL`
**Purpose**: Controls verbosity of application logs

**Format**: One of `error`, `warn`, `info`, `verbose`, `debug`, `silly`

**Default**: `info`

**Impact**:
- `error`: Only critical errors
- `warn`: Errors + warnings
- `info`: Normal operational messages (recommended for production)
- `verbose`: Detailed operational info
- `debug`: Debug-level messages (development)
- `silly`: All possible logs (development only)

**Why it's needed**: Controls log output for debugging and monitoring.

---

## Frontend Testing Mode

### `TEST_MODE_FRONTEND`
**Purpose**: Enable mock data instead of real backend API calls

**Format**: `true` or `false`

**Default**: `true` (testing mode)

**Impact**:
- **`true`**: Frontend uses mock recommendation data (no backend API calls)
- **`false`**: Frontend fetches real data from `BACKEND_URL`

**Why it's needed**:
- **Development**: Test UI without backend running
- **Testing**: Reproducible test scenarios
- **Note**: Analytics events are **always sent** to `/api/interactions/event` regardless of this setting

**Important distinction**: This only controls recommendation data source, NOT analytics collection.

---

## ML Pipeline Configuration

### `AGGREGATION_INTERVAL_MINUTES`
**Purpose**: How often ML feature aggregation runs

**Format**: Integer (minutes)

**Default**: `20`

**Impact**: Controls frequency of:
- Feature store updates
- User preference model updates
- Recommendation model retraining data

**Why it's needed**: Keeping features fresh improves recommendation quality.

**Use case**: 
- **Development**: Set higher value (e.g., `1440` for daily) to reduce Compute costs
- **Production**: Keep at `20` for timely recommendations

---

### `TRAINING_INTERVAL_MINUTES`
**Purpose**: How often ML model training runs

**Format**: Integer (minutes)

**Default**: `60`

**Impact**: Controls frequency of:
- Recommendation model retraining
- Feature importance updates
- Model performance improvements

**Why it's needed**: Regular training ensures recommendations stay relevant to user behavior.

**Use case**: 
- **Development**: Set higher value (e.g., `1440` for daily) to reduce Compute costs
- **Production**: Keep at `60` for regular model updates

---

## Quick Start Guide

### Development Environment
```bash
# Minimal required variables
PG_URI=postgres://admin:admin@localhost:5432/smarttravel
MONGO_URI=mongodb://localhost:27017
REDIS_HOST=localhost
REDIS_PORT=6379
BACKEND_URL=http://localhost:5001
ML_SERVICE_URL=http://localhost:8000
ENABLE_GOOGLE_API=false
TEST_MODE_FRONTEND=true
```

### Production Environment
```bash
# Generate strong secrets
# openssl rand -hex 32
# openssl rand -hex 32
# openssl rand -hex 32

PG_URI=postgres://user:password@prod-db:5432/smarttravel
MONGO_URI=mongodb://prod-mongo:27017
REDIS_HOST=prod-redis
REDIS_PORT=6379
JWT_SECRET=<generate-string>
RESET_PASSWORD_TOKEN_SECRET=<generate-string>
OTP_HASH_SECRET=<generate-string>
ENABLE_GOOGLE_API=true
TEST_MODE_FRONTEND=false
```

### API Keys Configuration
```bash
# Optional but recommended for full features
OPENWEATHER_API_KEY=your-openweather-key
GEOPIFY_API_KEY=your-geopiy-key
GOOGLE_PLACES_API_KEY=your-google-places-key
TICKETMASTER_API_KEY=your-ticketmaster-key
PREDICTHQ_API_KEY=your-predicthq-key
```

### Email Configuration (for password reset)
```bash
# For Gmail, use an App Password
# Visit: https://myaccount.google.com/apppasswords
MY_EMAIL=your-email@gmail.com
MY_PASSWORD=your-app-specific-password
```