CREATE TABLE users (
  user_id SERIAL PRIMARY KEY,
  user_name TEXT,
  email TEXT UNIQUE,
  signup_date TIMESTAMPTZ DEFAULT now(),
  avg_click_rate FLOAT
  preferred_city_id INT REFERENCES cities(city_id)  ON DELETE SET NULL
);

CREATE TABLE cities (
  city_id SERIAL PRIMARY KEY,
  city_name TEXT NOT NULL,
  country TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lon DOUBLE PRECISION,
  geom GEOGRAPHY(Point,4326) -- need POSTGIS
);

CREATE TABLE places (
  place_id SERIAL PRIMARY KEY,
  city_id INT REFERENCES cities(city_id) ON DELETE CASCADE,
  place_name TEXT,
  category TEXT,
  place_rating FLOAT,
  price_level INT,
  lat DOUBLE PRECISION,
  lon DOUBLE PRECISION,
  geom GEOGRAPHY(Point,4326)
);

CREATE TABLE weather_context (
  weather_id SERIAL PRIMARY KEY,
  city_id INT REFERENCES cities(city_id) ON DELETE CASCADE,
  date DATE,
  condition TEXT,
  temp REAL,
  humidity REAL,
  wind REAL,
  provider TEXT,
  fetched_at TIMESTAMPTZ DEFAULT now()
);
-- This lets you ask:

-- SELECT city, AVG(temp) AS avg_temp, COUNT(*) AS samples
-- FROM weather_context
-- WHERE condition = 'Clear'
-- GROUP BY city;

-- or
-- “Which weather conditions corresponded to highest click_rate?”



-- for frontend event sections
-- local event data for machine learning feedback loop
-- Once the event ends, mark as is_active = FALSE
CREATE TABLE local_events (
  event_id SERIAL PRIMARY KEY,
  city_id INT REFERENCES cities(city_id) ON DELETE CASCADE,
  name TEXT,
  category TEXT,
  start_date DATE,
  end_date DATE,
  event_rating FLOAT,
  source TEXT,
  is_active BOOLEAN DEFAULT TRUE
);




-- This table will be kept indefinitely (or roll into monthly aggregates)
CREATE TABLE recommendations (
  rec_id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(user_id) ON DELETE CASCADE,
  city_id INT REFERENCES cities(city_id) ON DELETE SET NULL,
  weather_id INT REFERENCES weather_context(weather_id) ON DELETE SET NULL,
  generated_at TIMESTAMPTZ DEFAULT now(),
  travel_date DATE,
  algorithm TEXT,               -- e.g. 'deepfm', 'fallback_osm'
);

CREATE TABLE recommendations_places (
  rec_id INT REFERENCES recommendations(rec_id) ON DELETE CASCADE,
  place_id INT REFERENCES places(place_id) ON DELETE CASCADE,
  rank INT,                     -- model order (1..5)
  confidence_score FLOAT,       -- confidence or similarity score
  clicked BOOLEAN DEFAULT FALSE,
  clicked_at TIMESTAMPTZ,
  feedback_score FLOAT          -- for explicit rating (e.g. “liked”, “booked”).
  PRIMARY KEY (rec_id, place_id)
);


-- 1️⃣ User requests recommendations → ML fetches live weather/events via API.
-- 2️⃣ System caches (Redis) → then writes a snapshot to weather_context and local_events.
-- 3️⃣ ML ranks destinations → logs a recommendations record referencing those context rows.
-- 4️⃣ Later (weekly) → ML training joins clicks with past weather/events.
-- 5️⃣ Historical data grows → you get richer seasonal patterns (e.g., summer vs winter trends).