# ML Service - Training Merge Overpass Wikidata Test Plan

This document outlines the test plan for tests/unit/test_training_merge_overpass_wikidata.py, covering data/data_fetch/training/merge_overpass_wikidata.py.

## Module: data/data_fetch/training/merge_overpass_wikidata.py

### Overview
Merges Overpass and Wikidata datasets, enriches missing address metadata, and computes training-ready features such as distance to city center, POI density, OSM completeness, cuisine/tag binaries, destination quality, and popularity score.

### Plan
- Helper functions tested with deterministic fixtures and numeric bounds
- Feature engineering tested with small DataFrame inputs
- Network enrichment paths tested via mocked requests/time
- merge_datasets orchestrator tested with mocked CSV inputs

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| TMW-01 | test_clean_osm_tag_splits_and_filters_suspicious_values | clean_osm_tag | Verify semicolon splitting and suspicious tag filtering | Returns only informative normalized tags |
| TMW-02 | test_haversine_distance_same_point_is_zero | haversine_distance | Verify identical coordinates have zero distance | Returns near-zero km value |
| TMW-03 | test_calculate_distance_to_city_center_unknown_city_returns_nan | calculate_distance_to_city_center | Verify unknown city handling | Returns NaN when city center is unavailable |
| TMW-04 | test_calculate_osm_completeness_partial_fields | calculate_osm_completeness | Verify completeness score reflects populated fields | Returns expected proportion between 0 and 1 |
| TMW-05 | test_create_cuisine_features_marks_expected_columns | create_cuisine_features | Verify cuisine binary feature generation | Matching cuisine_* columns set to 1, others 0 |
| TMW-06 | test_create_osm_category_tag_features_from_tags_and_legacy_fields | create_osm_category_tag_features | Verify tag feature extraction from tags and legacy fields | Creates expected tag_* indicators |
| TMW-07 | test_calculate_poi_density_cluster_higher_than_outlier | calculate_poi_density | Verify density captures local clustering | Cluster points have higher density than outlier |
| TMW-08 | test_is_destination_attraction_true_for_destination_tag | is_destination_attraction | Verify destination category tag heuristic | Returns True for destination-style tags |
| TMW-09 | test_is_destination_attraction_false_for_regular_cafe | is_destination_attraction | Verify non-destination POI stays false | Returns False for ordinary cafe case |
| TMW-10 | test_calculate_destination_quality_zero_for_non_destination | calculate_destination_quality | Verify non-destination quality guard branch | Returns 0.0 when is_destination_attraction is false |
| TMW-11 | test_calculate_popularity_score_clipped_to_unit_range | calculate_popularity_score | Verify clipping and bounds in popularity score | Final score remains within [0.0, 1.0] |
| TMW-12 | test_enrich_poi_with_nominatim_updates_missing_address | enrich_poi_with_nominatim | Verify reverse geocode success path updates missing fields | addr_city/postcode/country filled and sleep path executed |
| TMW-13 | test_enrich_missing_addresses_applies_enrichment_function | enrich_missing_addresses | Verify missing-address rows are enriched | Rows missing address fields are updated |
| TMW-14 | test_merge_datasets_smoke_with_mocked_inputs | merge_datasets | Verify orchestrator builds engineered output on tiny fixtures | Returns non-empty frame with expected engineered columns and unnamed rows removed |
