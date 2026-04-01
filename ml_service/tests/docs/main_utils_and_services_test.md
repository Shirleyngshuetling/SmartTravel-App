# ML Service - Main Utils and Services Test Plan

This document outlines the test plan for `tests/unit/test_main_utils_and_services.py`, covering utility and service helpers defined in `app/main.py`.

## Module: `app/main.py` (utility and service helpers)

### Overview
Standalone helper functions used by the API request handlers: DataFrame sanitization, season/time-of-day detection, result deduplication, swipe preference expansion, onboarding plan building, learned feature loading, event boosting, Thompson resampling, and weather alert label generation.

### Plan
- Functions are called directly with controlled DataFrames and dicts
- Mongo feature store is patched where required (`apply_learned_features`)
- No HTTP calls or file I/O are made in these tests

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| MAIN-01 | `test_sanitize_df` | `sanitize_df` | Verify null values and bad types are removed/replaced | Returns a clean DataFrame with no problematic values |
| MAIN-02 | `test_determine_season` | `determine_season` | Verify season is derived correctly from month | Returns correct season string for each month |
| MAIN-03 | `test_determine_time_of_day` | `determine_time_of_day` | Verify hour-of-day is bucketed into the correct time band | Returns correct time-of-day label for given hour |
| MAIN-04 | `test_dedupe_ranked_results_preserves_first_seen_order` | `dedupe_ranked_results` | Verify deduplication keeps first occurrence and preserves rank order | Duplicate place IDs removed; first-seen order maintained |
| MAIN-05 | `test_expand_swipe_preferences_builds_fine_grained_flags` | `expand_swipe_preferences` | Verify coarse swipe categories expand to binary feature flags | Output dict contains correct fine-grained flags set to 1 |
| MAIN-06 | `test_expand_swipe_preferences_noop_when_already_expanded` | `expand_swipe_preferences` | Verify no double-expansion when flags already present | Output identical to input; no flags overwritten |
| MAIN-07 | `test_build_travel_plan_onboarding_wants_varlen_from_binary_flags` | `build_travel_plan_onboarding` | Verify onboarding binary flags produce a varlen want-list | Returns pipe-separated want string matching set flags |
| MAIN-08 | `test_apply_learned_features_sets_empty_when_no_feature_store_docs` | `apply_learned_features` | Verify empty string features returned when feature store has no docs | Learned want fields are empty strings |
| MAIN-09 | `test_apply_learned_features_combines_general_and_plan_docs` | `apply_learned_features` | Verify general and plan docs are merged correctly | Returned features combine both general and plan-level learned wants |
| MAIN-10 | `test_load_user_for_recommendation_sets_default_wants_without_plan` | `load_user_for_recommendation` | Verify defaults applied when user has no travel plan | User row has default want flags set |
| MAIN-11 | `test_load_user_for_recommendation_merges_plan_preferences` | `load_user_for_recommendation` | Verify plan preferences merged into user row | User row contains plan preference values |
| MAIN-12 | `test_apply_event_boost_applies_category_weight_and_resorts` | `apply_event_boost` | Verify event boost re-weights candidates by category and re-sorts | Boosted candidates appear higher in the output ranking |
| MAIN-13 | `test_thompson_resample_blends_prediction_and_affinity` | `thompson_resample` | Verify Thompson sampling blends prediction score and affinity | Output scores differ from raw predictions; ordering reflects blended values |
| MAIN-14 | `test_get_weather_alert_label_uses_template_for_significant_weather` | `get_weather_alert_label` | Verify alert label template applied for significant weather condition | Returns non-empty label string matching expected template |
