-- TEXT & PostGIS Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE cities (
    city_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    city_name VARCHAR(255) NOT NULL,
    country VARCHAR(255) NOT NULL,
    lat DECIMAL(10, 8),
    lon DECIMAL(11, 8),
    geom GEOGRAPHY(Point, 4326)
);

CREATE TABLE users (
    user_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(100) UNIQUE NOT NULL,
    full_name VARCHAR(255),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,

    age INTEGER,
    preference VARCHAR(50) 
        CHECK (preference IN (
            'culture_history',
            'foodie',
            'nature_outdoor',
            'entertainment',
            'shopper',
            'chill_relax'
        )),
    price_sensitivity INTEGER,          -- 1–5
    home_city VARCHAR(255),             -- for distance & context
    preferred_city_id TEXT REFERENCES cities(city_id),
    profile_image_url TEXT,
    signup_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE places_of_interest (
    place_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    city_id TEXT NOT NULL REFERENCES cities(city_id) ON DELETE CASCADE,
    place_name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(100),
    address TEXT,
    place_rating DECIMAL(3,2),
    price_level INTEGER,
    price_range VARCHAR(50),
    total_reviews INTEGER DEFAULT 0,
    image_urls TEXT[],
    photo_reference TEXT,
    typical_duration_minutes INTEGER,
    opening_hours JSONB,
    hotel_stars DECIMAL(3,1),
    tags TEXT[], 
    cuisine VARCHAR(100),
    lat DECIMAL(10, 8),
    lon DECIMAL(11, 8),
    geom GEOGRAPHY(Point, 4326),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE travel_plans (
    plan_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    plan_name VARCHAR(255),
    city_id TEXT REFERENCES cities(city_id),
    start_date DATE,
    end_date DATE,
    number_of_travelers INTEGER DEFAULT 1,
    budget_range VARCHAR(50),
    plan_status VARCHAR(50) DEFAULT 'planning',

    wants_chill_cafe BOOLEAN DEFAULT FALSE,
    wants_dining_nightlife BOOLEAN DEFAULT FALSE,
    wants_art_history BOOLEAN DEFAULT FALSE,
    wants_entertainment BOOLEAN DEFAULT FALSE,
    wants_nature BOOLEAN DEFAULT FALSE,
    wants_shopping BOOLEAN DEFAULT FALSE,
    wants_accommodation BOOLEAN DEFAULT FALSE,
    wants_attractions BOOLEAN DEFAULT FALSE,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE trip_days (
    day_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_id TEXT NOT NULL REFERENCES travel_plans(plan_id) ON DELETE CASCADE,
    day_number INTEGER NOT NULL,
    date DATE,
    UNIQUE(plan_id, day_number)
);

CREATE TABLE user_place_feedback (
    user_id TEXT REFERENCES users(user_id),
    place_id TEXT REFERENCES places_of_interest(place_id),

    total_clicks INTEGER DEFAULT 0,
    total_views INTEGER DEFAULT 0,
    total_dwell_seconds INTEGER DEFAULT 0,
    scroll_depth DECIMAL(4,2),

    last_interaction TIMESTAMPTZ,

    implicit_rating DECIMAL(3,2),    -- 1–5 rating used for DeepFM training

    PRIMARY KEY (user_id, place_id)
);

CREATE TABLE tripbag_items (
    tripbag_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    place_id TEXT NOT NULL REFERENCES places_of_interest(place_id) ON DELETE CASCADE,
    added_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    notes TEXT,
    user_rating INTEGER CHECK (user_rating BETWEEN 1 AND 5),
    is_removed BOOLEAN DEFAULT FALSE,
    removed_at TIMESTAMP WITH TIME ZONE,
    UNIQUE(user_id, place_id)
);

CREATE TABLE schedule_entries (
    schedule_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),

    day_id TEXT NOT NULL REFERENCES trip_days(day_id) ON DELETE CASCADE,

    -- Optional link to Tripbag (if the place came from wishlist)
    tripbag_id TEXT REFERENCES tripbag_items(tripbag_id) ON DELETE SET NULL,

    -- Direct place reference (supports non-tripbag additions)
    place_id TEXT REFERENCES places_of_interest(place_id) ON DELETE SET NULL,

    sequence_order INTEGER NOT NULL,
    scheduled_time TIME,
    estimated_duration_minutes INTEGER,

    transport_mode VARCHAR(50),
    transport_duration_minutes INTEGER,
    distance_km DECIMAL(10,2),

    notes TEXT,
    is_completed BOOLEAN DEFAULT FALSE,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE schedule_links (
    link_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    from_schedule_id TEXT NOT NULL REFERENCES schedule_entries(schedule_id) ON DELETE CASCADE,
    to_schedule_id TEXT NOT NULL REFERENCES schedule_entries(schedule_id) ON DELETE CASCADE,

    transport_mode VARCHAR(50),               -- walk, drive, bus, rail
    transport_duration_minutes INTEGER,
    distance_km DECIMAL(10, 2),
    route_polyline TEXT,                      -- optional (map path)

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE search_history (
    search_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    search_query VARCHAR(500) NOT NULL,
    search_filters JSONB,
    result_count INTEGER,
    searched_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE weather_context (
    weather_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    city_id TEXT NOT NULL REFERENCES cities(city_id),
    date DATE NOT NULL,
    condition VARCHAR(100),
    temp DECIMAL(5,2),
    humidity INTEGER,
    wind DECIMAL(5,2),
    provider VARCHAR(100),
    fetched_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE recommendations (
    rec_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    city_id TEXT REFERENCES cities(city_id),
    weather_id TEXT REFERENCES weather_context(weather_id),
    generated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    travel_date DATE,
    algorithm VARCHAR(100),
    session_id TEXT
);

CREATE TABLE recommendation_places (
    rec_id TEXT REFERENCES recommendations(rec_id) ON DELETE CASCADE,
    place_id TEXT REFERENCES places_of_interest(place_id) ON DELETE CASCADE,
    rank INTEGER,
    confidence_score DECIMAL(5,4),
    viewed BOOLEAN DEFAULT FALSE,
    clicked BOOLEAN DEFAULT FALSE,
    clicked_at TIMESTAMPTZ,
    dwell_time_seconds INTEGER,
    scroll_depth DECIMAL(4,2),
    impression_at TIMESTAMPTZ,
    feedback_score DECIMAL(3,2),
    PRIMARY KEY (rec_id, place_id)
);

CREATE TABLE local_events (
    event_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    city_id TEXT NOT NULL REFERENCES cities(city_id),
    event_name VARCHAR(255),
    category VARCHAR(100),
    start_date DATE,
    end_date DATE,
    event_rating DECIMAL(3,2),
    source VARCHAR(255),
    is_active BOOLEAN DEFAULT TRUE
);

-- Indexes
-- special data structures used to make data retrieval faster and more efficient, similar to an index in a book.
-- Instead of scanning every row, the database traverses the tree to jump directly to the data.

CREATE INDEX idx_poi_city ON places_of_interest(city_id);
CREATE INDEX idx_tripbag_plan ON tripbag_items(user_id);
CREATE INDEX idx_days_plan ON trip_days(plan_id);
CREATE INDEX idx_schedule_day ON schedule_entries(day_id);
CREATE INDEX idx_recommendations_user ON recommendations(user_id);
CREATE INDEX idx_weather_city_date ON weather_context(city_id, date);
CREATE INDEX idx_local_events_city ON local_events(city_id);

-- Auto-update `updated_at
-- Function to update 'updated_at' timestamp
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers to auto-update 'updated_at'
CREATE TRIGGER update_users_t
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER update_poi_t
BEFORE UPDATE ON places_of_interest
FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER update_plan_t
BEFORE UPDATE ON travel_plans
FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER update_schedule_t
BEFORE UPDATE ON schedule_entries
FOR EACH ROW EXECUTE FUNCTION update_timestamp();