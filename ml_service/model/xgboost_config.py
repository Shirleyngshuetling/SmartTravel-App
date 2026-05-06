"""XGBoost feature configuration.

Shared feature lists and label column name used by both the training
script (``xgboost_train.py``) and the alpha tuning script (``tune_alpha.py``).

This module is the single source of truth for XGBoost feature configuration.
If you add or remove a feature, update the relevant list here and both
scripts will pick up the change automatically.

Feature groups
--------------
- **USER_BEHAVIORAL_FEATURES**: Per-user signals from ``feature_store``
  (dwell times, CTRs, session patterns, planning intensity, etc.)
- **CATEGORY_FEATURES**: Per-category signals relative to the recommended
  POI's category (dwell, clicks, impressions, contradiction score, etc.)
- **CONTEXT_FEATURES**: Cyclical time encodings for the recommendation hour
- **POI_FEATURES**: Place-level signals (popularity, global CTR)
"""

# Behavioural features (user-level, from feature_store snapshot in rec logs)
USER_BEHAVIORAL_FEATURES = [
    "avg_dwell_ms",
    "avg_card_dwell_ms",
    "avg_modal_dwell_ms",
    "avg_roadmap_dwell_ms",
    "total_clicks",
    "total_impressions",
    "tripbag_retention_rate",
    "navigate_count",
    "manual_reorder_count",
    "ai_sort_count",
    "avg_session_duration_ms",
    "total_sessions",
    "ctr_7d",
    "last_modal_dwell_ms",
    "clicks_last_session",
    "user_age",
    "total_events",
    "navigate_rate",
    "planning_intensity_ratio",
    "ctr_last_session",
    # Visit execution features
    "total_pois_completed",
    "avg_completion_ratio",
    "total_visit_sessions",
    "total_media_pins",
    "total_pin_shares",
    "has_exported_calendar",
    "visit_navigate_click_count",
]

# Per-category features (relative to the recommended POI's category)
CATEGORY_FEATURES = [
    "cat_avg_dwell_ms",
    "cat_clicks",
    "cat_impressions",
    "cat_adds",
    "cat_removes",
    "cat_contradiction_score",
    "cat_ctr",
]

# Contextual time features (cyclical encoding of recommendation-time hour)
CONTEXT_FEATURES = [
    "rec_hour_sin",
    "rec_hour_cos",
]

# POI-level features
POI_FEATURES = [
    "poi_popularity_score",
    "global_poi_ctr",
]

# Combined ordered feature list (must match model training order)
ALL_FEATURES = USER_BEHAVIORAL_FEATURES + CATEGORY_FEATURES + CONTEXT_FEATURES + POI_FEATURES

# Label column name in the training CSV
LABEL_COL = "feedback_score"
