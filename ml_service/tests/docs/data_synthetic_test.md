# ML Service - Data Synthetic Test Plan

This document outlines the test plan for tests/data/test_synthetic.py, covering data/synthetic/users/, data/synthetic/behavior/, data/synthetic/calibration/, and data/synthetic/shared/.

## Module: data/synthetic/users/user_generator.py

### Overview
Generates synthetic users with global personas. Key functions: generate_users, save_users.

### Plan
- User generation tested with controlled seed for reproducibility
- Persona attribute ranges verified against GLOBAL_PERSONAS definitions
- CSV save path tested for round-trip persistence

## Module: data/synthetic/users/plan_generator.py

### Overview
Generates travel plans with swipe card preferences. Key functions: generate_travel_plans, save_travel_plans.

### Plan
- Null plan ratio tested for correct proportion
- Active plan swipe card simulation tested for persona-consistent tags
- CSV save path tested for round-trip persistence

## Module: data/synthetic/shared/personas.py

### Overview
Defines GlobalPersona and PlanPersona dataclasses with predefined instances.

### Plan
- Persona definitions validated for correct attribute types and ranges

## Module: data/synthetic/behavior/poi_loader.py

### Overview
Loads POI dataset and computes tag match/quality scores. Key functions: load_poi_dataset, extract_poi_features, compute_tag_match_score, compute_poi_quality_score.

### Plan
- File-not-found error tested for missing POI dataset
- Successful CSV loading tested via explicit path
- Feature extraction tested for missing/empty osm_id handling and defaults
- Tag match scoring tested with positive/negative/semantic matches
- Quality score weighted combination tested

## Module: data/synthetic/behavior/feedback_generator.py

### Overview
Generates user-POI interaction feedback rows. Key functions: generate_feedback, save_feedback.

### Plan
- Feedback generation tested with controlled users/plans/POIs
- Null plan latent tastes tested
- Context (season, time, weather, distance) populated correctly
- CSV save path tested for round-trip persistence

## Module: data/synthetic/behavior/rating_simulator.py

### Overview
Simulates realistic user ratings combining tag matching, POI quality, context, and distance. Key functions: simulate_rating, compute_context_score.

### Plan
- Context score tested for season/time/weather boosts and penalties
- Rating simulation tested for clipping to [1.0, 5.0] range
- Distance penalty tested for monotonic decrease

## Module: data/synthetic/calibration/load_survey.py

### Overview
Loads survey calibration parameters from pickle file. Key functions: load_survey_weights, get_exploration_radius, get_tag_match_weight, get_negative_tag_penalty, get_weather_sensitivity, sample_dwell_time.

### Plan
- Missing file returns None gracefully
- Distribution sampling tested vs mean fallback
- Default values returned when survey data absent

## Module: data/synthetic/calibration/survey_processor.py

### Overview
Processes survey CSV responses into calibration parameters. Key functions: process_survey_responses, process_trip_style, process_exploration_radius, generate_default_calibration.

### Plan
- Response mapping functions tested with controlled Series inputs
- Default calibration generated when no survey data available

## Module: data/synthetic/calibration/calibrate_poi_statistics.py

### Overview
Builds POI calibration from OSM/Wikidata data. Key functions: calibrate_poi_statistics, build_rating_proxy, build_review_proxy, calibrate_category_popularity.

### Plan
- Rating/review proxy formulas tested with controlled POI DataFrames
- Missing file returns False gracefully

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DSY-01 | test_generate_users_assigns_personas | generate_users | Verify each user assigned a valid global persona | All global_persona values are keys in GLOBAL_PERSONAS |
| DSY-02 | test_generate_users_age_in_range | generate_users | Verify user ages fall within persona age ranges | Each user's age is within their persona's age_range |
| DSY-03 | test_generate_users_reproducible_with_seed | generate_users | Verify same seed produces identical output | Two calls with same seed return identical DataFrames |
| DSY-04 | test_generate_travel_plans_null_plan_ratio | generate_travel_plans | Verify null plan fraction matches configured ratio | Fraction of is_null_plan=True rows approximately equals null_plan_ratio |
| DSY-05 | test_generate_travel_plans_null_plan_empty_wants | generate_travel_plans | Verify null plans have empty onboarding wants | travel_plan_onboarding_wants is empty string for null plans |
| DSY-06 | test_generate_travel_plans_active_plan_has_tags | generate_travel_plans | Verify active plans have non-empty wants from swipe cards | travel_plan_onboarding_wants is non-empty for active plans |
| DSY-07 | test_compute_tag_match_score_positive_match | compute_tag_match_score | Verify matching tags yield positive score | Score > 0 when user wants overlap with POI tags |
| DSY-08 | test_compute_tag_match_score_negative_penalty | compute_tag_match_score | Verify negative tags reduce score | Score lower when POI has tags in negative_tags set |
| DSY-09 | test_compute_tag_match_score_semantic_partial | compute_tag_match_score | Verify semantic matches give partial credit (0.5) | Semantic match contributes 0.5 to positive_matches |
| DSY-10 | test_compute_poi_quality_score_weighted_combination | compute_poi_quality_score | Verify quality score uses correct weights | Score = 0.35*quality + 0.20*completeness + 0.25*popularity + 0.10*wiki + 0.10*views |
| DSY-11 | test_compute_context_score_seasonal_boost | compute_context_score | Verify season-appropriate POIs get boosted | Score > 1.0 when POI tags match seasonal boost set |
| DSY-12 | test_compute_context_score_weather_penalty | compute_context_score | Verify outdoor POIs penalized in bad weather | Score < 1.0 for outdoor POIs when weather is Rain |
| DSY-13 | test_simulate_rating_clipped_to_range | simulate_rating | Verify rating always in [1.0, 5.0] | Returned value >= 1.0 and <= 5.0 for any inputs |
| DSY-14 | test_simulate_rating_distance_penalty | simulate_rating | Verify rating decreases with distance | Rating at 0km > rating at max_distance_km (same other inputs) |
| DSY-15 | test_generate_feedback_null_plan_uses_latent_tastes | generate_feedback | Verify null plan users get wants from persona latent tastes | user_wants populated from GLOBAL_PERSONA_LATENT_TASTES for null plans |
| DSY-16 | test_load_survey_weights_missing_file | load_survey_weights | Verify missing pickle file returns None | Returns None without raising exception |
| DSY-17 | test_get_exploration_radius_samples_distribution | get_exploration_radius | Verify distribution sampling when present | Returns a value from the distribution list |
| DSY-18 | test_get_exploration_radius_falls_back_to_mean | get_exploration_radius | Verify mean used when no distribution | Returns mean value from survey config |
| DSY-19 | test_sample_dwell_time_uses_survey_distribution | sample_dwell_time | Verify dwell time sampled from survey ranges | Returns int within one of the configured time ranges |
| DSY-20 | test_sample_dwell_time_fallback_defaults | sample_dwell_time | Verify fallback defaults when no survey data | Returns int within default ranges (e.g., 20-60 for somewhat_interested) |
| DSY-21 | test_generate_default_calibration_has_all_keys | generate_default_calibration | Verify default calibration contains all required sections | Contains exploration_radius, dwell_time, tag_match_influence, etc. |
| DSY-22 | test_process_exploration_radius_maps_responses | process_exploration_radius | Verify text responses mapped to numeric km values | Returns dict with mean, std, distribution of km values |
| DSY-23 | test_build_rating_proxy_uses_osm_rating | build_rating_proxy | Verify raw OSM rating used when available | Returns raw rating value for POIs with rating column |
| DSY-24 | test_build_rating_proxy_fallback_formula | build_rating_proxy | Verify fallback formula when no OSM rating | Returns 3.0 + quality*1.7 + (popularity-0.5)*0.6 + wiki*0.15, clipped to [1.0, 5.0] |
| DSY-25 | test_calibrate_poi_statistics_missing_file | calibrate_poi_statistics | Verify missing POI dataset returns False | Returns False without raising exception |
| DSY-26 | test_plan_persona_tag_weights_valid | PLAN_PERSONAS | Verify all plan personas have valid tag weights | All weights in [0.0, 1.0]; explore_radius_km > 0 |
| DSY-27 | test_save_users_writes_csv | save_users | Verify generated users are saved and round-trip correctly to CSV | Saved CSV exists and preserves row count and columns |
| DSY-28 | test_save_travel_plans_writes_csv | save_travel_plans | Verify generated travel plans are saved and round-trip correctly to CSV | Saved CSV exists and preserves row count and columns |
| DSY-29 | test_save_feedback_writes_csv | save_feedback | Verify generated feedback rows are saved to CSV | Saved CSV exists and preserves row count and columns |
| DSY-30 | test_load_poi_dataset_reads_csv | load_poi_dataset | Verify POI CSV loads successfully from explicit path | Returns DataFrame with expected POI columns |
| DSY-31 | test_load_poi_dataset_missing_file_raises | load_poi_dataset | Verify missing POI dataset raises file-not-found | Raises FileNotFoundError with pipeline hint |
| DSY-32 | test_extract_poi_features_builds_lookup_and_skips_empty_osm_id | extract_poi_features | Verify POI feature lookup built and empty-string osm_id rows skipped | Returns lookup containing valid osm_id entries with extracted tags/cuisines |
| DSY-33 | test_extract_poi_features_defaults_missing_numeric_fields | extract_poi_features | Verify missing quality numeric fields fall back to defaults | popularity/destination_quality/osm_completeness/wiki fields default safely |
