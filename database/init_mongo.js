db = db.getSiblingDB('smarttravel');

// =============================================================================
// SMARTTRAVEL MONGODB SCHEMA v2.0
// =============================================================================
// This schema is designed to align with DeepFM model training features.
//
// Key design principles:
// 1. VarLen format for preferences (pipe-separated tags with weights)
// 2. Full model input capture for fine-tuning
// 3. Implicit feedback signals from behavior → explicit training labels
//
// DeepFM Feature Categories (from model/deepfm_train.py):
//   - Base categorical: preference, poi_category, time_of_day, weather_condition, season
//   - VarLen (user):    travel_plan_onboarding_wants (uniform weights),
//                       learned_general_wants/weights, learned_plan_wants/weights
//   - VarLen (POI):     poi_tags, poi_cuisines (with weights)
//   - Dense:            age, price_sensitivity, hour,
//                       event_count, event_rank, poi_popularity_score, etc.
// =============================================================================

// -----------------------------------------------------------------------------
// 1. user_events  (Explore-page clickstream & behaviour)
//
// Primary source for computing learned preferences and generating training data.
// Events carry POI tags/cuisines to enable direct feature extraction.
//
// Event types (ordered by implicit signal strength):
//   STRONG POSITIVE:
//     tripbag_add        – user added POI to Tripbag
//     itinerary_add      – user assigned POI to a day in Roadmap
//     navigate_click     – user tapped "Navigate" (strong intent to visit)
//     feedback_submitted – user submitted explicit rating (1-5 stars)
//
//   MODERATE POSITIVE:
//     card_click         – user tapped a POI card (opens detail modal)
//     marker_click       – user tapped a map marker
//     modal_dwell        – time spent reading PlaceInsightsModal
//
//   WEAK/PASSIVE:
//     card_impression    – POI card entered viewport (≥50% visible, ≥1s)
//     card_dwell         – POI card left viewport (passive viewing)
//
//   NEGATIVE:
//     tripbag_remove     – user removed POI from Tripbag (abandonment)
//     itinerary_remove   – user removed POI from Roadmap
//
//   CONTEXTUAL (no direct preference signal):
//     filter_click, scroll_depth, arrange_click, ai_sort_used, manual_reorder, roadmap_dwell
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

        // ---- Entity information (POI details for feature extraction) ----
        entity: {
          bsonType: "object",
          properties: {
            type:     { bsonType: "string" },   // "destination" | "filter" | "page"
            id:       { bsonType: "string" },   // place_id (osm_id)
            name:     { bsonType: "string" },   // human-readable label
            category: { bsonType: "string" },   // POI category (e.g. "museum", "pub")

            // --- NEW: POI features for direct model alignment ---
            // These enable training data generation without DB lookups
            poi_tags:       { bsonType: "string" },  // VarLen: "museum|historic|cultural"
            poi_cuisines:   { bsonType: "string" },  // VarLen: "italian|pizza"
            poi_popularity: { bsonType: ["int", "double"] },  // 0-1 popularity score (int32 or double)
            poi_city:       { bsonType: "string" }   // city name
          }
        },

        // ---- UI context ----
        ui: {
          bsonType: "object",
          properties: {
            surface:          { bsonType: "string" },          // section: "explore", "Attraction", "smart_recommendations"
            rank:             { bsonType: ["int", "double"] }, // position in list (for position bias modeling)
            scroll_depth:     { bsonType: ["int", "double"] },   // 0-1 page scroll depth at event time
            card_visible_pct: { bsonType: ["int", "double", "null"] }, // 0-1 card visibility ratio
            rec_id:           { bsonType: "string" }           // NEW: recommendation batch ID for attribution
          }
        },

        // ---- Event-specific metrics ----
        metrics: {
          bsonType: "object",
          properties: {
            dwell_ms:      { bsonType: ["int", "double"] },  // card_dwell / modal_dwell / roadmap_dwell
            milestone:     { bsonType: "double" },            // scroll_depth: 0.25/0.5/0.75/0.9
            filter_from:   { bsonType: "string" },            // filter_click: previous filter
            filter_to:     { bsonType: "string" },            // filter_click: new filter
            rating:        { bsonType: ["int", "double"] },   // feedback_submitted: 1-5 star rating
            rating_type:   { bsonType: "string" },            // feedback_submitted: "pre_visit" | "post_visit"
            day_index:     { bsonType: ["int", "double"] },   // itinerary_add/remove/manual_reorder
            from_index:    { bsonType: ["int", "double"] },   // manual_reorder: original position
            to_index:      { bsonType: ["int", "double"] },   // manual_reorder: new position
            place_ids:     { bsonType: "array" },             // arrange_click: selected place IDs
            sort_mode:     { bsonType: "string" },            // ai_sort_used: "auto_arrange" | "optimize_day"
            origin_id:     { bsonType: "string" },            // navigate_click: origin place ID
            destination_id:{ bsonType: "string" },            // navigate_click: destination place ID
            feedback_tags:        { bsonType: "array" },             // feedback_submitted: selected tags
          }
        },

        // ---- NEW: Context at event time (for training data) ----
        // These align with DeepFM context features
        context: {
          bsonType: "object",
          properties: {
            weather_condition: { bsonType: ["string", "null"] },  // "Clear", "Cloudy", "Rain", etc.
            temperature:       { bsonType: ["double", "null"] },  // Celsius
            season:            { bsonType: ["string", "null"] },  // "winter", "spring", "summer", "autumn"
            time_of_day:       { bsonType: ["string", "null"] },  // "morning", "afternoon", "evening"
            hour:              { bsonType: ["int", "double", "null"] }, // 0-23
            event_count:       { bsonType: ["int", "double", "null"] }, // local events happening
            event_rank:        { bsonType: ["int", "double", "null"] } // avg event rank
          }
        },

        // ---- Device info ----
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

// --- user_events indexes ---
db.user_events.createIndex({ user_id: 1, ts: -1 });              // user timeline
db.user_events.createIndex({ user_id: 1, plan_id: 1, ts: -1 });  // per-plan timeline
db.user_events.createIndex({ session_id: 1, ts: 1 });            // session replay
db.user_events.createIndex({ event: 1, ts: -1 });                // aggregate by event type
db.user_events.createIndex({ "entity.id": 1, event: 1, ts: -1 });// per-POI analytics
db.user_events.createIndex({ page: 1, event: 1, ts: -1 });       // per-page breakdown
db.user_events.createIndex({ "ui.rec_id": 1 });                  // recommendation attribution
db.user_events.createIndex({ ts: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 365 }); // TTL 365 days (extended for training)

// -----------------------------------------------------------------------------
// 2. recommendation_logs (ENHANCED for fine-tuning)
//
// Stores full model inputs and predictions for each recommendation batch.
// This enables:
//   - Fine-tuning: pair with user_events to create labeled training examples
//   - A/B testing: compare prediction vs actual engagement
//   - Model debugging: inspect what features drove each prediction
//
// Structure mirrors DeepFM input format from model/deepfm_predict.py
// -----------------------------------------------------------------------------
db.createCollection("recommendation_logs", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["rec_id", "ts", "user_id", "city"],
      properties: {
        rec_id:       { bsonType: "string" },
        ts:           { bsonType: "date" },
        user_id:      { bsonType: "string" },
        city:         { bsonType: "string" },
        travel_date:  { bsonType: "string" },
        plan_id:      { bsonType: ["string", "null"] },

        // ---- Algorithm metadata ----
        algo: {
          bsonType: "object",
          properties: {
            name:    { bsonType: "string" },   // "deepfm", "hybrid", etc.
            version: { bsonType: "string" }    // model version
          }
        },

        // ---- User features snapshot (DeepFM input) ----
        // These are the exact features passed to the model
        user_features: {
          bsonType: "object",
          additionalProperties: true,
          properties: {
            user_id:             { bsonType: "string" },
            age:                 { bsonType: ["int", "double"] },
            home_city:           { bsonType: ["string", "null"] },
            preference:          { bsonType: ["string", "null"] },      // travel_style
            price_sensitivity:   { bsonType: ["int", "double"] },

            // VarLen preference features (pipe-separated)
            travel_plan_onboarding_wants: { bsonType: ["string", "null"] },  // "museum|cafe|park" (swipe card prefs, uniform weights)
            learned_general_wants:   { bsonType: ["string", "null"] },       // from feature_store user_features
            learned_general_weights: { bsonType: ["string", "null"] },       // weights for learned_general_wants
            learned_plan_wants:      { bsonType: ["string", "null"] },       // from feature_store plan_features
            learned_plan_weights:    { bsonType: ["string", "null"] }        // weights for learned_plan_wants
          }
        },

        // ---- Behavioral features from feature_store (null on first rec / cold start) ----
        behavioral_features: {
          bsonType: ["object", "null"],
          additionalProperties: true,
          properties: {
            // Dwell signals
            avg_dwell_ms:             { bsonType: ["int", "double", "null"] },   // global average dwell (fast vs slow browser)
            avg_card_dwell_ms:        { bsonType: ["int", "double", "null"] },   // average pause on recommendation cards
            avg_modal_dwell_ms:       { bsonType: ["int", "double", "null"] },   // average time reading POI detail modal
            avg_roadmap_dwell_ms:     { bsonType: ["int", "double", "null"] },   // time spent organising trip timeline
            avg_dwell_ms_by_category: { bsonType: ["object", "null"], additionalProperties: true }, // { category: avg_ms }

            // Engagement signals
            click_through_rate:       { bsonType: ["int", "double", "null"] },   // total_clicks / total_impressions
            total_clicks:             { bsonType: ["int", "double", "null"] },
            total_impressions:        { bsonType: ["int", "double", "null"] },
            user_ctr_last_week:       { bsonType: ["int", "double", "null"] },   // CTR over the past 7 days
            user_click_count_session: { bsonType: ["int", "double", "null"] }, // clicks in most recent session
            last_modal_dwell_ms:      { bsonType: ["int", "double", "null"] },   // most recent modal dwell duration

            // Tripbag / commitment signals
            tripbag_retention_rate:   { bsonType: ["int", "double", "null"] },   // (adds - removes) / adds
            navigate_count:           { bsonType: ["int", "double", "null"] }, // strongest positive signal
            manual_reorder_count:     { bsonType: ["int", "double", "null"] }, // deep planning investment
            ai_sort_count:            { bsonType: ["int", "double", "null"] },

            // Category-level interactions
            category_interactions:    { bsonType: ["object", "null"], additionalProperties: true }, // { category: { clicks, impressions, adds, removes } }

            // Session signals
            avg_session_duration_ms:  { bsonType: ["int", "double", "null"] },   // glance vs deep-planning session
            total_sessions:           { bsonType: ["int", "double", "null"] }, // new vs power user

            // User demographics & time encoding
            user_age:                 { bsonType: ["int", "double", "null"] },
            hour_sin:                 { bsonType: ["int", "double", "null"] },   // cyclical hour: sin(2π·h/24)
            hour_cos:                 { bsonType: ["int", "double", "null"] },   // cyclical hour: cos(2π·h/24)

            // Derived engagement & planning features
            total_events:              { bsonType: ["int", "double", "null"] },   // total raw event count for the user
            navigate_rate:             { bsonType: ["int", "double", "null"] },   // navigate_count / total_events
            planning_intensity_ratio:  { bsonType: ["int", "double", "null"] },   // (manual_reorder + ai_sort) / net tripbag items
            user_session_ctr:          { bsonType: ["int", "double", "null"] }    // clicks / impressions in most recent session
          }
        },

        // ---- Context features snapshot (DeepFM input) ----
        context: {
          bsonType: "object",
          additionalProperties: true,
          properties: {
            season:            { bsonType: ["string", "null"] },
            hour:              { bsonType: ["int", "double", "null"] },
            time_of_day:       { bsonType: ["string", "null"] },
            weather_condition: { bsonType: ["string", "null"] },
            temperature:       { bsonType: ["double", "null"] },
            event_count:       { bsonType: ["int", "double", "null"] },
            event_rank:        { bsonType: ["int", "double", "null"] }
          }
        },

        // ---- Recommendation results ----
        items: {
          bsonType: "array",
          description: "Ranked POIs with predictions and features",
          items: {
            bsonType: "object",
            properties: {
              place_id:   { bsonType: "string" },   // osm_id
              rank:       { bsonType: ["int", "double"] },
              prediction: { bsonType: ["int", "double", "null"] },   // model output (1-5 scale)

              // POI features for training alignment
              poi_name:     { bsonType: "string" },
              poi_category: { bsonType: "string" },
              poi_city:     { bsonType: "string" },
              poi_tags:     { bsonType: "string" },     // VarLen: "museum|historic"
              poi_cuisines: { bsonType: "string" },     // VarLen: "italian|pizza"

              // POI quality features
              poi_popularity_score:    { bsonType: ["int", "double"] },
              poi_destination_quality: { bsonType: ["int", "double"] },
              poi_has_wikipedia:       { bsonType: ["int", "double"] },
              poi_is_destination:      { bsonType: ["int", "double"] },

              // Computed match features (for debugging)
              tag_match_ratio:       { bsonType: ["int", "double"] },
              weighted_match_score:  { bsonType: ["int", "double"] },

              // Global engagement signal from poi_behavioral_stats
              global_poi_ctr:        { bsonType: ["int", "double", "null"] }
            }
          }
        },

        // ---- Post-hoc engagement metrics (updated later) ----
        engagement: {
          bsonType: "object",
          description: "Filled by batch job pairing with user_events",
          properties: {
            items_clicked:    { bsonType: "array" },   // place_ids that received card_click
            items_added:      { bsonType: "array" },   // place_ids added to tripbag
            items_removed:    { bsonType: "array" },   // place_ids removed from tripbag
            items_navigated:  { bsonType: "array" },   // place_ids with navigate_click
            items_rated:      { bsonType: "array" },   // [{place_id, rating, rating_type}]
            total_dwell_ms:   { bsonType: "double" },  // sum of card/modal dwell
            ndcg_at_5:        { bsonType: "double" },  // computed NDCG@5
            ndcg_at_10:       { bsonType: "double" },  // computed NDCG@10
            computed_at:      { bsonType: "date" }
          }
        }
      }
    }
  }
});

// --- recommendation_logs indexes ---
db.recommendation_logs.createIndex({ rec_id: 1 }, { unique: true });
db.recommendation_logs.createIndex({ user_id: 1, ts: -1 });
db.recommendation_logs.createIndex({ city: 1, travel_date: 1, ts: -1 });
db.recommendation_logs.createIndex({ ts: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 365 }); // TTL 365 days

// -----------------------------------------------------------------------------
// 3. feature_store  (aggregated user features for DeepFM inference)
//
// REDESIGNED to align with DeepFM VarLen feature format.
//
// Document types:
//   "user_features" – per-user behavioural aggregates from user_events where
//                     plan_id is null (general exploration without a plan).
//
//   "plan_features" – per-plan behavioural aggregates from user_events for a
//                     specific travel plan.  Each plan represents distinct trip
//                     intent with its own learned preferences.
//
// At inference time:
//   1. main.py looks up BOTH user_features AND plan_features (if plan_id active)
//   2. user_features → learned_general_wants/weights (from null-plan browsing)
//   3. plan_features → learned_plan_wants/weights (from in-plan browsing)
//                     + travel_plan_onboarding_wants (from PostgreSQL swipe cards)
//
// Feature format matches DeepFM VarLen inputs (pipe-separated strings):
//   - learned_general_wants:  "museum|cafe|pub"     (from null-plan browsing)
//   - learned_general_weights: "0.92|0.85|0.70"     (strength scores 0-1)
//   - learned_plan_wants:     "museum|historic"      (from in-plan browsing)
//   - learned_plan_weights:   "0.88|0.75"            (strength scores 0-1)
// -----------------------------------------------------------------------------
db.createCollection("feature_store", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["type", "user_id", "updated_at"],
      properties: {
        type:       { bsonType: "string", enum: ["user_features", "plan_features"] },
        user_id:    { bsonType: "string" },
        plan_id:    { bsonType: ["string", "null"] },  // null for user_features
        updated_at: { bsonType: "date" },

        // =====================================================================
        // DeepFM VarLen features (direct model input format)
        // Field names differ by document type:
        //   user_features  → learned_general_wants / learned_general_weights
        //   plan_features  → learned_plan_wants / learned_plan_weights
        //                    + travel_plan_onboarding_wants (from PostgreSQL)
        // =====================================================================

        // user_features: learned from null-plan browsing (general exploration)
        learned_general_wants: {
          bsonType: "string",
          description: "VarLen: 'museum|cafe|pub' - learned from null-plan browsing"
        },
        learned_general_weights: {
          bsonType: "string",
          description: "VarLen: '0.92|0.85|0.70' - weights for learned_general_wants"
        },

        // plan_features: learned from in-plan browsing
        learned_plan_wants: {
          bsonType: "string",
          description: "VarLen: 'museum|historic' - learned from in-plan browsing"
        },
        learned_plan_weights: {
          bsonType: "string",
          description: "VarLen: '0.88|0.75' - weights for learned_plan_wants"
        },

        // plan_features: onboarding preferences from swipe cards (PostgreSQL)
        travel_plan_onboarding_wants: {
          bsonType: "string",
          description: "VarLen: 'museum|cafe|park' - from swipe cards (uniform weights)"
        },

        // =====================================================================
        // Dense features for clickstream tower (XGBoost ensemble)
        // These capture behavioral signals beyond preferences
        // =====================================================================

        avg_dwell_ms: {
          bsonType: "double",
          description: "Average card+modal dwell in ms"
        },

        // Raw interaction counts
        category_interactions: {
          bsonType: "object",
          description: "{ category: { clicks, dwell_total_ms, impressions, adds, removes } }",
          additionalProperties: true
        },

        avg_dwell_ms_by_category: {
          bsonType: "object",
          description: "{ category: avg_dwell_ms }",
          additionalProperties: true
        },

        // Engagement metrics
        total_clicks:        { bsonType: ["int", "double"] },
        total_impressions:   { bsonType: ["int", "double"] },
        click_through_rate:  { bsonType: "double" },
        avg_card_dwell_ms:   { bsonType: "double" },
        avg_modal_dwell_ms:  { bsonType: "double" },

        // Tripbag behaviour
        tripbag_add_count:    { bsonType: ["int", "double"] },
        tripbag_remove_count: { bsonType: ["int", "double"] },
        tripbag_retention_rate: { bsonType: "double" },  // (adds - removes) / adds

        // Roadmap behaviour
        navigate_count:       { bsonType: ["int", "double"] },
        ai_sort_count:        { bsonType: ["int", "double"] },
        manual_reorder_count: { bsonType: ["int", "double"] },
        avg_roadmap_dwell_ms: { bsonType: "double" },

        // Explicit feedback signals
        avg_pre_visit_rating:  { bsonType: "double" },
        avg_post_visit_rating: { bsonType: "double" },
        feedback_count:        { bsonType: ["int", "double"] },

        // Session-level
        total_sessions:          { bsonType: ["int", "double"] },
        avg_session_duration_ms: { bsonType: "double" },
        last_active_at:          { bsonType: "date" },
        first_active_at:         { bsonType: "date" },

        // New behavioural & contextual features
        user_ctr_last_week:        { bsonType: "double",          description: "Click-through rate over the past 7 days" },
        last_modal_dwell_ms:       { bsonType: "double",          description: "Most recent modal dwell duration from modal_dwell event" },
        avg_clicks_per_session:    { bsonType: "double",          description: "Average number of card clicks per session" },
        user_click_count_session:  { bsonType: ["int", "double"], description: "Card click count in the most recent session" },
        user_age:                  { bsonType: ["int", "double"], description: "User age at aggregation time (from recommendation_logs)" },
        hour_sin:                  { bsonType: "double",          description: "Cyclical hour encoding: sin(2\u03c0\u00b7h/24)" },
        hour_cos:                  { bsonType: "double",          description: "Cyclical hour encoding: cos(2\u03c0\u00b7h/24)" },

        // Derived engagement & planning features
        total_events:              { bsonType: ["int", "double"], description: "Total raw event count for the user" },
        navigate_rate:             { bsonType: "double",          description: "navigate_count / total_events" },
        planning_intensity_ratio:  { bsonType: "double",          description: "(manual_reorder_count + ai_sort_count) / net tripbag items" },
        user_session_ctr:          { bsonType: "double",          description: "Click-through rate in the most recent session" }
      }
    }
  }
});

// --- feature_store indexes ---
db.feature_store.createIndex({ type: 1, user_id: 1, plan_id: 1 }, { unique: true });
db.feature_store.createIndex({ user_id: 1 });
db.feature_store.createIndex({ user_id: 1, plan_id: 1 });
db.feature_store.createIndex({ updated_at: -1 });  // find stale docs

// -----------------------------------------------------------------------------
// 4. training_feedback  (labeled examples for fine-tuning)
//
// Each document represents a user-POI interaction that can be used as a
// training example for fine-tuning the DeepFM model.
//
// Label derivation from behavior:
//   - feedback_submitted with rating    → use rating directly (1-5)
//   - tripbag_add + navigate_click      → 5.0 (strongest positive)
//   - tripbag_add only                  → 4.5
//   - itinerary_add                     → 4.5
//   - card_click + high modal_dwell     → 4.0
//   - card_click only                   → 3.5
//   - card_impression + dwell < 2s      → 2.5 (weak negative)
//   - tripbag_remove                    → 1.5 (explicit negative)
//   - shown but no interaction          → 2.0 (implicit negative)
//
// Features are stored in EXACT DeepFM input format for seamless training.
// This collection is populated by a batch job that processes user_events
// and recommendation_logs.
// -----------------------------------------------------------------------------
db.createCollection("training_feedback", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["user_id", "place_id", "feedback_rating", "created_at"],
      properties: {
        // ---- Primary key ----
        user_id:   { bsonType: "string" },
        place_id:  { bsonType: "string" },   // osm_id

        // ---- Training label ----
        feedback_rating: {
          bsonType: "double",
          description: "Derived rating 1-5 for training. See label derivation above."
        },
        label_source: {
          bsonType: "string",
          enum: ["explicit_rating", "tripbag_navigate", "tripbag_add", "itinerary_add",
                 "click_high_dwell", "click_only", "impression_low_dwell",
                 "tripbag_remove", "no_interaction"],
          description: "How the label was derived"
        },

        // ---- Timestamps ----
        created_at:  { bsonType: "date" },
        event_ts:    { bsonType: "date" },    // when the interaction happened
        rec_id:      { bsonType: "string" },  // which recommendation batch (if any)

        // =====================================================================
        // User features (snapshot at interaction time)
        // =====================================================================
        user_id_enc:         { bsonType: "string" },   // encoded user_id
        age:                 { bsonType: ["int", "double"] },
        home_city:           { bsonType: "string" },
        preference:          { bsonType: "string" },
        price_sensitivity:   { bsonType: ["int", "double"] },

        // VarLen user preferences
        travel_plan_onboarding_wants: { bsonType: "string" },  // swipe card prefs (uniform weights)
        learned_general_wants:   { bsonType: "string" },       // from null-plan browsing
        learned_general_weights: { bsonType: "string" },
        learned_plan_wants:      { bsonType: "string" },       // from in-plan browsing
        learned_plan_weights:    { bsonType: "string" },

        // =====================================================================
        // POI features
        // =====================================================================
        osm_id:              { bsonType: "string" },
        poi_name:            { bsonType: "string" },
        poi_category:        { bsonType: "string" },
        poi_city:            { bsonType: "string" },

        // VarLen POI tags
        poi_tags:            { bsonType: "string" },
        poi_tag_weights:     { bsonType: "string" },
        poi_cuisines:        { bsonType: "string" },
        poi_cuisine_weights: { bsonType: "string" },

        // POI quality features
        poi_popularity_score:       { bsonType: "double" },
        poi_destination_quality:    { bsonType: "double" },
        poi_has_wikipedia:          { bsonType: ["int", "double"] },
        poi_wikipedia_pageviews_log: { bsonType: "double" },
        poi_osm_completeness:       { bsonType: "double" },
        poi_is_destination:         { bsonType: ["int", "double"] },

        // =====================================================================
        // Context features (at interaction time)
        // =====================================================================
        season:            { bsonType: "string" },
        hour:              { bsonType: ["int", "double"] },
        time_of_day:       { bsonType: "string" },
        weather_condition: { bsonType: "string" },
        temperature:       { bsonType: "double" },
        event_count:       { bsonType: ["int", "double"] },
        event_rank:        { bsonType: "double" },

        // =====================================================================
        // Interaction details (for debugging / label refinement)
        // =====================================================================
        interaction_details: {
          bsonType: "object",
          properties: {
            clicked:        { bsonType: "bool" },
            dwell_ms:       { bsonType: ["int", "double"] },
            modal_dwell_ms: { bsonType: ["int", "double"] },
            added_to_tripbag: { bsonType: "bool" },
            removed_from_tripbag: { bsonType: "bool" },
            navigated:      { bsonType: "bool" },
            explicit_rating: { bsonType: ["int", "double", "null"] },
            ui_rank:        { bsonType: ["int", "double"] }  // position when shown
          }
        }
      }
    }
  }
});

// --- training_feedback indexes ---
db.training_feedback.createIndex({ user_id: 1, place_id: 1 }, { unique: true });  // one example per user-place pair
db.training_feedback.createIndex({ created_at: -1 });
db.training_feedback.createIndex({ label_source: 1 });
db.training_feedback.createIndex({ feedback_rating: 1 });   // sample by rating bin
db.training_feedback.createIndex({ rec_id: 1 });            // attribution

// -----------------------------------------------------------------------------
// 5. external_cache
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
// 6. location_interactions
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
// 7. place_cooccurrence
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

// -----------------------------------------------------------------------------
// 8. poi_behavioral_stats
//
// Per-POI behavioral statistics aggregated across all users.
// Computed by feature_aggregator.compute_poi_behavioral_stats() during
// aggregate_all_users().
//
// Document structure:
//   {
//     place_id: "<osm_id>",
//     global_poi_ctr: 0.045,           // card_click / card_impression across all users
//     total_impressions: 1200,
//     total_clicks: 54,
//     updated_at: <date>
//   }
//
// Used at inference time to provide a global popularity/engagement signal
// per POI (complementary to poi_popularity_score from PostgreSQL).
// -----------------------------------------------------------------------------
db.createCollection("poi_behavioral_stats", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["place_id", "global_poi_ctr", "updated_at"],
      properties: {
        place_id:          { bsonType: "string" },
        global_poi_ctr:    { bsonType: "double",          description: "card_click / card_impression across all users" },
        total_impressions: { bsonType: ["int", "double"], description: "Total card_impression events for this POI" },
        total_clicks:      { bsonType: ["int", "double"], description: "Total card_click events for this POI" },
        updated_at:        { bsonType: "date" }
      }
    }
  }
});

// --- poi_behavioral_stats indexes ---
db.poi_behavioral_stats.createIndex({ place_id: 1 }, { unique: true });
db.poi_behavioral_stats.createIndex({ global_poi_ctr: -1 });  // lookup by engagement

