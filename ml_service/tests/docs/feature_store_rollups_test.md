# ML Service - Feature Store Rollups Test Plan

This document outlines the test plan for `tests/unit/test_feature_store_rollups.py`, covering `app/feature_store/cooccurrence.py` and `app/feature_store/poi_stats.py`.

## Modules
- `app/feature_store/cooccurrence.py` — computes place co-occurrence counts across tripbag sessions and writes top-K neighbours per place
- `app/feature_store/poi_stats.py` — computes global click-through rate (CTR) per place and writes one document per place to `poi_behavioral_stats`

### Plan
- Both modules accept an optional `db` argument; tests pass a mock db dict directly to avoid patching `get_mongo_db` in most cases
- The `db=None` fallback test patches `get_mongo_db` to verify the default-load path
- `MagicMock` collections replace `user_events`, `place_cooccurrence`, and `poi_behavioral_stats`
- `aggregate` return values are set to drive the computation logic

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| FSR-01 | `test_compute_place_cooccurrence_counts_pairs_and_trims_top_k` | `compute_place_cooccurrence` | Verify pair counts are accumulated across sessions and trimmed to `top_k` | `p1` neighbours: `{p2: 2}`; `update_one` called once (top-1 per place); `upsert=True` |
| FSR-02 | `test_compute_place_cooccurrence_uses_default_db_when_missing_arg` | `compute_place_cooccurrence` | Verify db is loaded from `get_mongo_db()` when `db=None` | `get_mongo_db` called; empty aggregate returns `{}`; `update_one` still called (all-places doc) |
| FSR-03 | `test_compute_poi_behavioral_stats_writes_ctr_per_place` | `compute_poi_behavioral_stats` | Verify CTR is computed per place and one upsert written per place | Returns `2` (two places written); `p1` CTR = `0.3`; `p2` CTR = `0.0` (no impressions) |
