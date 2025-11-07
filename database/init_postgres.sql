-- SmartTravel PostgreSQL schema

CREATE TABLE IF NOT EXISTS events (
    id SERIAL PRIMARY KEY,
    city VARCHAR(100),
    name VARCHAR(255),
    date DATE,
    time TIME,
    venue VARCHAR(255),
    category VARCHAR(100),
    url TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    preferences JSONB,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS interactions (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id),
    event_id INT REFERENCES events(id),
    action VARCHAR(50), -- click, view, save, etc.
    timestamp TIMESTAMP DEFAULT NOW()
);
