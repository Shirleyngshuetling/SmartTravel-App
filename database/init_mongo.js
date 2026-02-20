db = db.getSiblingDB('smarttravel');

// -----------------------------------------------------------------------------
// 1. user_events  (Explore-page clickstream & behaviour)
//
// Event types:
//   card_impression    – POI card entered viewport (≥50 % visible, ≥1 s)
//   card_dwell         – POI card left viewport   (carries dwell_ms)
//   card_click         – user tapped a POI card   (opens detail modal)
//   modal_dwell        – time spent in PlaceInsightsModal (carries dwell_ms)
//   marker_click       – user tapped a map marker
//   tripbag_add        – user added POI to Tripbag  (strong positive)
//   tripbag_remove     – user removed POI from Tripbag (abandonment)
//   filter_click       – user changed category filter
//   scroll_depth       – user reached a scroll milestone (25/50/75/90 %)
//   navigate_click     – user tapped "Navigate" on Roadmap (strong intent)
//   arrange_click      – user tapped "Arrange your map" in Tripbag
//   itinerary_add      – user assigned a place to a day in Roadmap
//   itinerary_remove   – user removed a place from a day in Roadmap
//   ai_sort_used       – user triggered AI auto-arrange or day optimize
//   manual_reorder     – user dragged a place to reorder in Roadmap
//   roadmap_dwell      – time spent on the Roadmap screen
//   feedback_submitted – user submitted a rating in PlaceInsightsModal
// -----------------------------------------------------------------------------
db.createCollection("user_events", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["ts", "user_id", "session_id", "event", "page"],
      properties: {
        ts:         { bsonType: "date" },
        user_id:    { bsonType: "string" },
        session_id: { bsonType: "string" },
        event: {
          bsonType: "string",
          enum: [
            "card_impression",
            "card_dwell",
            "card_click",
            "modal_dwell",
            "marker_click",
            "tripbag_add",
            "tripbag_remove",
            "filter_click",
            "scroll_depth",
            "navigate_click",
            "arrange_click",
            "itinerary_add",
            "itinerary_remove",
            "ai_sort_used",
            "manual_reorder",
            "roadmap_dwell",
            "feedback_submitted"
          ]
        },
        page: { bsonType: "string" },          // e.g. "explore", "tripbag", "roadmap"
        entity: {
          bsonType: "object",
          properties: {
            type:     { bsonType: "string" },   // "destination" | "filter" | "page"
            id:       { bsonType: "string" },   // place_id or filter name
            name:     { bsonType: "string" },   // human-readable label
            category: { bsonType: "string" }    // POI category
          }
        },
        ui: {
          bsonType: "object",
          properties: {
            surface:          { bsonType: "string" },          // section: "explore", "Attraction", "smart_recommendations"
            rank:             { bsonType: ["int", "double"] }, // position in list
            scroll_depth:     { bsonType: ["int", "double"] },   // 0-1 page scroll depth at event time
            card_visible_pct: { bsonType: ["double", "null"] } // 0-1 card visibility ratio (null for non-card events)
          }
        },
        metrics: {
          bsonType: "object",
          properties: {
            dwell_ms:      { bsonType: ["int", "double"] },  // card_dwell / modal_dwell / roadmap_dwell: time visible
            milestone:     { bsonType: "double" },            // scroll_depth: 0.25/0.5/0.75/0.9
            filter_from:   { bsonType: "string" },            // filter_click: previous filter
            filter_to:     { bsonType: "string" },            // filter_click: new filter
            rating:        { bsonType: ["int", "double"] },   // feedback_submitted: 1-5 star rating
            rating_type:   { bsonType: "string" },            // feedback_submitted: "pre_visit" | "post_visit"
            day_index:     { bsonType: ["int", "double"] },   // itinerary_add/remove/manual_reorder: which day
            from_index:    { bsonType: ["int", "double"] },   // manual_reorder: original position
            to_index:      { bsonType: ["int", "double"] },   // manual_reorder: new position
            place_ids:     { bsonType: "array" },             // arrange_click: selected place IDs
            sort_mode:     { bsonType: "string" },            // ai_sort_used: "auto_arrange" | "optimize_day"
            origin_id:     { bsonType: "string" },            // navigate_click: origin place ID
            destination_id:{ bsonType: "string" },            // navigate_click: destination place ID
            feedback_tags: { bsonType: "array" }              // feedback_submitted: selected tags
          }
        },
        device: {
          bsonType: "object",
          properties: {
            platform: { bsonType: "string" },
            model:    { bsonType: "string" },
            screen:   { bsonType: "object" }
          }
        }
      }
    }
  }
});

// --- Indexes ---
db.user_events.createIndex({ user_id: 1, ts: -1 });              // user timeline
db.user_events.createIndex({ session_id: 1, ts: 1 });            // session replay
db.user_events.createIndex({ event: 1, ts: -1 });                // aggregate by event type
db.user_events.createIndex({ "entity.id": 1, event: 1, ts: -1 });// per-POI analytics
db.user_events.createIndex({ page: 1, event: 1, ts: -1 });       // per-page breakdown
db.user_events.createIndex({ ts: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 }); // TTL 90 days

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
