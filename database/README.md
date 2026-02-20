# Database Layer

Multi-database architecture for the SmartTravel platform using PostgreSQL (relational data), MongoDB (event logs), and Redis (caching).

## Architecture Overview

### PostgreSQL (Structured Data)
Stores core entities: users, cities, places of interest, travel plans, tripbag items, schedules, and feedback. Uses PostGIS extension for geospatial operations.

**Details:** See [database_design.md](./database_design.md)

### MongoDB (Event Logs)
Tracks user behavior and system events: clickstream data, recommendation logs, and interaction history.

**Details:** See [database_design.md](./database_design.md)

### Redis (Caching)
High-speed caching layer for recommendation results, session data, and frequently accessed queries.

**Details:** See [redis_details.md](./redis_details.md)

## Quick Start

This will automatically:
- Initialize PostgreSQL with schema from `init_postgres.sql`
- Initialize MongoDB collections from `init_mongo.js`
- Configure Redis with settings from `redis.conf`

### Manual Setup

If running databases locally without Docker:

#### 1. PostgreSQL Setup

```bash
# Create database
createdb smarttravel

# Run initialization script
psql -d smarttravel -f init_postgres.sql
```

#### 2. MongoDB Setup

```bash
# Start MongoDB and run init script
mongosh smarttravel < init_mongo.js
```

#### 3. Redis Setup

```bash
# Start Redis with custom config
redis-server redis.conf
```

## Initialization Scripts

| Script | Purpose | Used By |
|--------|---------|---------|
| `init_postgres.sql` | Creates PostgreSQL schema (tables, indexes, extensions) | Docker Compose, manual setup |
| `init_mongo.js` | Creates MongoDB collections with validation schemas | Docker Compose, manual setup |
| `redis.conf` | Redis configuration (memory limits, persistence, etc.) | Docker Compose, manual setup |

## Utility Scripts

### reset_database.sh

Resets and repopulates all databases:

```bash
./reset_database.sh
```

**⚠️ Warning:** This will delete all data and reinitialize databases.

### reset_and_populate.js

Node.js script for resetting MongoDB collections:

```bash
npm install
node reset_and_populate.js
```

### mongo_seed.js

Seeds MongoDB with sample data:

```bash
node mongo_seed.js
```

## Dataset Pipeline

For populating PostgreSQL with cities, users, and places of interest, use the dataset pipeline:

```bash
cd dataset_pipeline
pip install -r requirements.txt

# Run in order:
python seed_cities.py
python prepare_places_for_db.py
python insert_users.py
python insert_pois.py
```

**Details:** See [dataset_pipeline/README.md](./dataset_pipeline/README.md)

## Connection Configuration

### PostgreSQL

```env
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_DB=smarttravel
POSTGRES_USER=admin
POSTGRES_PASSWORD=admin
```

### MongoDB

```env
MONGO_URI=mongodb://localhost:27017
MONGO_DB_NAME=smarttravel
```

### Redis

```env
REDIS_HOST=localhost
REDIS_PORT=6379
```

## Database Schema

### Key PostgreSQL Tables

- **cities** - City metadata with geospatial data
- **users** - User accounts and preferences
- **places_of_interest** - POI dataset (attractions, restaurants, hotels)
- **travel_plans** - User trip configurations
- **trip_days** - Individual days within travel plans
- **tripbag_items** - Saved places (wishlist)
- **schedule_entries** - Scheduled itinerary items
- **user_place_feedback** - Interaction analytics

### Key MongoDB Collections

- **user_events** - Clickstream and interaction events
- **recommendation_logs** - ML recommendation history
- **interaction_logs** - User-place interaction records

### Redis Key Patterns

- `rcache:rec:{user_id}:{city}:{date}:{algo}:{ctx_hash}` - Recommendation cache
- Session and temporary data with TTL

## Documentation

- [database_design.md](./database_design.md) - Complete schema documentation for PostgreSQL and MongoDB
- [redis_details.md](./redis_details.md) - Redis key patterns and caching strategies
- [dataset_pipeline/README.md](./dataset_pipeline/README.md) - Data preparation and seeding guide
