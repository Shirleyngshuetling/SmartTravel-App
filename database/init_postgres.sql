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

CREATE TABLE profile_images (
    user_id TEXT PRIMARY KEY,
    image_data TEXT,                    -- base64-encoded image data
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE users (
    user_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(100) UNIQUE NOT NULL,
    full_name VARCHAR(255),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,

    age INTEGER,
    price_sensitivity INTEGER,          -- 1–5
    home_city VARCHAR(255),             -- for distance & context

    profile_image_url TEXT REFERENCES profile_images(user_id) ON DELETE SET NULL,
    signup_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Now that users exists, add the FK from profile_images back to users
ALTER TABLE profile_images
    ADD CONSTRAINT fk_profile_images_user
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE;

CREATE TABLE places_of_interest (
    place_id TEXT PRIMARY KEY,
    google_id TEXT DEFAULT NULL,
    city_id TEXT NOT NULL REFERENCES cities(city_id) ON DELETE CASCADE,
    place_name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(100),
    category_type VARCHAR(100),
    popularity_score DECIMAL(4,3),
    image_urls TEXT,
    typical_duration_minutes INTEGER,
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

CREATE TABLE tripbag_items (
    tripbag_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    place_id TEXT NOT NULL REFERENCES places_of_interest(place_id) ON DELETE CASCADE,
    added_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    notes TEXT,
    user_rating INTEGER CHECK (user_rating BETWEEN 1 AND 5),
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

    notes TEXT,
    is_completed BOOLEAN DEFAULT FALSE,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE schedule_links (
    link_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    from_schedule_id TEXT NOT NULL REFERENCES schedule_entries(schedule_id) ON DELETE CASCADE,
    to_schedule_id TEXT NOT NULL REFERENCES schedule_entries(schedule_id) ON DELETE CASCADE,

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

-- AI Insights Cache Table - stores LLM-generated content to avoid regeneration
CREATE TABLE ai_insights_cache (
    cache_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    place_id TEXT NOT NULL REFERENCES places_of_interest(place_id) ON DELETE CASCADE,
    -- Context keys for cache invalidation
    context_hash TEXT NOT NULL,  -- Hash of: user_prefs + weather + nearby_pois + plan_context
    -- LLM-generated content
    dynamic_tags TEXT[],          -- ["Family Favorite", "Rainy Day Escape", "Hidden Gem"]
    short_description TEXT,       -- Why this place fits the user's plan
    pro_tips TEXT[],              -- Array of insider tips
    perfect_for TEXT[],           -- ["solo", "couple", "family", "rainy day"]
    perfect_pairings TEXT,        -- Suggested activity pairing
    must_do_move TEXT,            -- Single punchy recommendation
    crowd_vibe_guess TEXT,        -- Atmosphere prediction
    -- Heuristic-based data (computed, not LLM)
    walkability_score INTEGER,    -- 1-100 based on nearby POI density
    area_vibe TEXT,               -- "High Energy / Evening Spot", "Relaxed / Cultural"
    combine_with JSONB,           -- [{place_id, name, distance_m, walk_mins}]
    -- Explainability
    match_percentage INTEGER,     -- 0-100 vibe match score
    match_reasons TEXT[],         -- Bullet point reasons
    -- Metadata
    model_version TEXT,           -- Track which LLM version generated this
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP + INTERVAL '24 hours',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(place_id, context_hash)
);

-- User Place Interactions - Pre-visit interest and Post-visit feedback
CREATE TABLE user_place_interactions (
    interaction_id TEXT PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    place_id TEXT NOT NULL REFERENCES places_of_interest(place_id) ON DELETE CASCADE,
    -- Pre-visit feedback
    pre_visit_interest INTEGER CHECK (pre_visit_interest BETWEEN 1 AND 5),
    pre_visit_at TIMESTAMP WITH TIME ZONE,
    -- Post-visit feedback
    post_visit_rating INTEGER CHECK (post_visit_rating BETWEEN 1 AND 5),
    post_visit_at TIMESTAMP WITH TIME ZONE,
    -- Quick feedback tags
    feedback_tags TEXT[],         -- ["Too Expensive", "Perfect Vibe", "Too Crowded", "Hidden Gem"]
    feedback_notes TEXT,
    -- Tracking
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, place_id)
);

-- Indexes
-- special data structures used to make data retrieval faster and more efficient, similar to an index in a book.
-- Instead of scanning every row, the database traverses the tree to jump directly to the data.

CREATE INDEX idx_poi_city ON places_of_interest(city_id);
CREATE INDEX idx_tripbag_plan ON tripbag_items(user_id);
CREATE INDEX idx_days_plan ON trip_days(plan_id);
CREATE INDEX idx_schedule_day ON schedule_entries(day_id);
CREATE INDEX idx_ai_cache_place ON ai_insights_cache(place_id);
CREATE INDEX idx_ai_cache_expires ON ai_insights_cache(expires_at);
CREATE INDEX idx_user_interactions ON user_place_interactions(user_id, place_id);
CREATE INDEX idx_poi_location ON places_of_interest USING GIST(geom);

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

CREATE TRIGGER update_user_interactions_t
BEFORE UPDATE ON user_place_interactions
FOR EACH ROW EXECUTE FUNCTION update_timestamp();