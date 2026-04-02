# ML Service - Data Shared Test Plan

This document outlines the test plan for tests/data/test_shared.py, covering data/shared/tag_matching.py and data/shared/label_derivation.py.

## Module: data/shared/tag_matching.py

### Overview
Computes tag matching features between user wants and POI tags/cuisines, including semantic matching via SEMANTIC_MAP. Key functions: _safe_str, compute_tag_match_features.

### Plan
- All functions are pure (no I/O)
- Tests call functions directly with controlled row dicts
- Uses SEMANTIC_MAP from app.taxonomy for semantic match scenarios

## Module: data/shared/label_derivation.py

### Overview
Derives training labels (1.5-5.0 scale) from user event streams, resolving conflicting signals by recency/final state. Key functions: normalize_plan_id, determine_season, determine_time_of_day, derive_label_from_events, _best_context.

### Plan
- Pure functions tested directly with mock event dicts
- Label priority chain tested: explicit rating > completion > skipped > tripbag/itinerary state > engagement > no interaction
- Timestamp-based recency resolution tested for conflicting signals

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DS-01 | test_safe_str_returns_empty_for_none | _safe_str | Verify None returns empty string | Returns empty string |
| DS-02 | test_safe_str_returns_empty_for_nan | _safe_str | Verify float('nan') returns empty string | Returns empty string |
| DS-03 | test_safe_str_returns_empty_for_nan_string | _safe_str | Verify string nan returns empty string | Returns empty string |
| DS-04 | test_safe_str_returns_string_for_normal_value | _safe_str | Verify normal string is returned as-is | Returns the input string |
| DS-05 | test_compute_tag_match_exact_matches | compute_tag_match_features | Verify exact tag matches are counted correctly | tag_overlap_count = number of matching tags; tag_match_ratio > 0 |
| DS-06 | test_compute_tag_match_semantic_matches | compute_tag_match_features | Verify semantic matches via SEMANTIC_MAP are counted | tag_overlap_count includes semantically matched tags |
| DS-07 | test_compute_tag_match_no_wants | compute_tag_match_features | Verify empty wants returns all zeros | All returned values are 0 |
| DS-08 | test_compute_tag_match_falls_back_to_learned_wants | compute_tag_match_features | Verify learned_general_wants used when travel_plan_onboarding_wants empty | Uses learned_general_wants for matching |
| DS-09 | test_derive_label_explicit_rating_priority | derive_label_from_events | Verify explicit rating takes highest priority | Returns (rating, explicit_rating, ...) from feedback_submitted event |
| DS-10 | test_derive_label_completion_over_skipped | derive_label_from_events | Verify poi_completed wins over visit_day_end_early when more recent | Returns poi_completed label (4.8 or higher) |
| DS-11 | test_derive_label_skipped_overrides_stale_positive | derive_label_from_events | Verify visit_skipped overrides older tripbag_add | Returns visit_skipped label (1.8) |
| DS-12 | test_derive_label_tripbag_removed_final | derive_label_from_events | Verify final tripbag removal overrides older add | Returns tripbag_remove label (1.5) |
| DS-13 | test_derive_label_no_interaction_default | derive_label_from_events | Verify default when only impression exists | Returns no_interaction label (2.0) |
| DS-14 | test_derive_label_click_high_dwell | derive_label_from_events | Verify click + modal dwell > 10s yields high dwell label | Returns click_high_dwell label (3.5) |
| DS-15 | test_derive_label_itinerary_state_resolution | derive_label_from_events | Verify itinerary add/remove state resolved by recency | Active itinerary returns itinerary_add (4.0); removed returns itinerary_remove (1.6) |
| DS-16 | test_normalize_plan_id_handles_none_and_empty | normalize_plan_id | Verify None and empty string normalize to empty string | Returns empty string for both inputs |
| DS-17 | test_determine_season_all_months | determine_season | Verify all 12 months map to correct season | Dec-Feb=winter, Mar-May=spring, Jun-Aug=summer, Sep-Nov=autumn |
| DS-18 | test_determine_time_of_day_boundaries | determine_time_of_day | Verify hour maps to correct time period | 0-11=morning, 12-16=afternoon, 17-23=evening |
| DS-19 | test_best_context_uses_weather_event | _best_context | Verify context with weather_condition is preferred over fallback | Returns context dict with actual weather data |
| DS-20 | test_best_context_fallback_derives_season | _best_context | Verify fallback derives season from timestamp | Returns context with season derived from event timestamp, defaults for weather |
