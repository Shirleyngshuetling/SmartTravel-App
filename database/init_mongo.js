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
        plan_id:    { bsonType: ["string", "null"] },  // travel_plans.plan_id — null when exploring without a plan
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
            card_visible_pct: { bsonType: ["int", "double", "null"] } // 0-1 card visibility ratio (null for non-card events)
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
db.user_events.createIndex({ user_id: 1, plan_id: 1, ts: -1 });  // per-plan timeline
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
// 3. feature_store  (aggregated user features for DeepFM inference)
//
// Document types:
//   "user_features" – per-user behavioural aggregates computed from user_events
//                     where plan_id is null (general exploration without a plan).
//                     At inference time, main.py looks up the user's doc and
//                     overrides the wants_* flags + dwell_time_seconds in the
//                     user_info dict before calling rank_candidates().
//
//   "plan_features" – per-plan behavioural aggregates computed from user_events
//                     where plan_id matches a specific travel plan.  Each plan
//                     represents a distinct trip intent (e.g. "Tokyo Adventure"
//                     vs "Bali Relaxation") with its own learned preferences.
//                     At inference time, plan-level features take priority over
//                     user-level features when an active plan is selected.
//
// How features map to DeepFM:
//   preferred_categories  → fine-grained wants_* binary overrides (score > 0.5 → 1)
//                           Keys match the model's 71 wants_* features (e.g. pub, museum, cafe)
//                           e.g. preferred_categories.pub = 0.8 → wants_pub = 1
//   avg_dwell_ms / 1000   → dwell_time_seconds  (replaces default 120 s)
//   category_interactions → used by aggregation job to compute preferred_categories
//   feedback scores       → can feed into feedback_rating or retraining
//
// Architecture note:
//   Users.csv (synthetic) already has 71 expanded wants_* from swipe cards.
//   The 8 swipe cards (chill_cafe, dining_nightlife, etc.) are expanded into
//   fine-grained tags at user generation time via SWIPE_CARDS mapping.
//   feature_aggregator then REFINES individual tags based on real behaviour.
// -----------------------------------------------------------------------------
db.createCollection("feature_store", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["type", "user_id", "updated_at"],
      properties: {
        type:       { bsonType: "string", enum: ["user_features", "plan_features"] },
        user_id:    { bsonType: "string" },
        plan_id:    { bsonType: ["string", "null"] },  // null for user_features, plan UUID for plan_features
        updated_at: { bsonType: "date" },

        // ---- DeepFM-mapped features (used at inference time) ----
        preferred_categories: {
          bsonType: "object",
          description: "Fine-grained 0-1 scores keyed by wants_* feature name (e.g. pub, museum, cafe). Score > 0.5 sets wants_<name> = 1 at inference time. Sparse: only features with positive scores are stored.",
          additionalProperties: true
        },

        avg_dwell_ms: {
          bsonType: "double",
          description: "Average card+modal dwell in ms; / 1000 → dwell_time_seconds"
        },

        // ---- Raw interaction counts (input to aggregation formulas) ----
        category_interactions: {
          bsonType: "object",
          description: "Per-POI-category interaction stats { [category]: { clicks, dwell_total_ms, impressions, adds, removes } }",
          additionalProperties: true
        },

        avg_dwell_ms_by_category: {
          bsonType: "object",
          description: "Per-POI-category average dwell time in ms { [category]: double }",
          additionalProperties: true
        },

        // ---- Engagement metrics ----
        total_clicks:        { bsonType: ["int", "double"] },
        total_impressions:   { bsonType: ["int", "double"] },
        click_through_rate:  { bsonType: "double" },
        avg_card_dwell_ms:   { bsonType: "double" },
        avg_modal_dwell_ms:  { bsonType: "double" },

        // ---- Tripbag behaviour ----
        tripbag_add_count:    { bsonType: ["int", "double"] },
        tripbag_remove_count: { bsonType: ["int", "double"] },
        tripbag_retention_rate: { bsonType: "double" },  // (adds - removes) / adds

        // ---- Roadmap behaviour ----
        navigate_count:       { bsonType: ["int", "double"] },
        ai_sort_count:        { bsonType: ["int", "double"] },
        manual_reorder_count: { bsonType: ["int", "double"] },
        avg_roadmap_dwell_ms: { bsonType: "double" },

        // ---- Feedback signals ----
        avg_pre_visit_rating:  { bsonType: "double" },
        avg_post_visit_rating: { bsonType: "double" },
        feedback_count:        { bsonType: ["int", "double"] },

        // ---- Session-level ----
        total_sessions:          { bsonType: ["int", "double"] },
        avg_session_duration_ms: { bsonType: "double" },
        last_active_at:          { bsonType: "date" }
      }
    }
  }
});

// --- feature_store indexes ---
db.feature_store.createIndex({ type: 1, user_id: 1, plan_id: 1 }, { unique: true }); // primary lookup (user_features has plan_id=null, plan_features has plan_id=<uuid>)
db.feature_store.createIndex({ user_id: 1 });                            // fast user lookup
db.feature_store.createIndex({ user_id: 1, plan_id: 1 });               // per-plan lookup
db.feature_store.createIndex({ updated_at: -1 });                        // find stale docs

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

// -----------------------------------------------------------------------------
// 6. place_cooccurrence
//
// Stores a single document tracking which places are frequently saved
// together in tripbags across all users.  Computed by
// feature_aggregator.compute_place_cooccurrence() during aggregate_all_users().
//
// Document structure:
//   {
//     type: "place_cooccurrence",
//     updated_at: <date>,
//     cooccurrence: {
//       "<place_id>": { "<other_place_id>": <count>, ... },  // top-k per place
//       ...
//     }
//   }
//
// Used by /api/tripbag/also_added to recommend places that other users
// commonly save alongside the caller's tripbag items.
// -----------------------------------------------------------------------------
db.createCollection("place_cooccurrence");
db.place_cooccurrence.createIndex({ type: 1 }, { unique: true });
