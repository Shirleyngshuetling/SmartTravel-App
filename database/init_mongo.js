db = db.getSiblingDB('smarttravel');

// -----------------------------------------------------------------------------
// 1. user_events
// -----------------------------------------------------------------------------
db.createCollection("user_events");
db.user_events.createIndex({ user_id: 1, ts: -1 });
db.user_events.createIndex({ rec_id: 1 }); 
db.user_events.createIndex({ event: 1, ts: -1 });
db.user_events.createIndex({ entity_type: 1, entity_id: 1, ts: -1 });
db.user_events.createIndex({ ts: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

// -----------------------------------------------------------------------------
// 2. recommendation_logs
// -----------------------------------------------------------------------------
db.createCollection("recommendation_logs");
db.recommendation_logs.createIndex({ rec_id: 1 }, { unique: true });
db.recommendation_logs.createIndex({ user_id: 1, ts: -1 });
db.recommendation_logs.createIndex({ city_id: 1, travel_date: 1, ts: -1 });

// -----------------------------------------------------------------------------
// 3. feature_store
// -----------------------------------------------------------------------------
db.createCollection("feature_store");
db.feature_store.createIndex({ type: 1 });
db.feature_store.createIndex({ type: 1, updated_at: -1 });
db.feature_store.createIndex({ "features.category": 1 });

// -----------------------------------------------------------------------------
// 4. external_cache
// -----------------------------------------------------------------------------
db.createCollection("external_cache");
db.external_cache.createIndex(
    { kind: 1, city_id: 1, date: 1 },
    { unique: true }
);
db.external_cache.createIndex(
    { fetched_at: 1 },
    { expireAfterSeconds: 60 * 60 * 24 * 14 }
);

// -----------------------------------------------------------------------------
// 5. location_interactions
// -----------------------------------------------------------------------------
db.createCollection("location_interactions");
db.location_interactions.createIndex({ user_id: 1, ts: -1 });
db.location_interactions.createIndex({ dest_id: 1, ts: -1 });
db.location_interactions.createIndex({ city_id: 1, ts: -1 });
db.location_interactions.createIndex({ session_id: 1, ts: -1 });
db.location_interactions.createIndex({ rec_id: 1 });
db.location_interactions.createIndex(
    { ts: 1 },
    { expireAfterSeconds: 60 * 60 * 24 * 60 }
);
