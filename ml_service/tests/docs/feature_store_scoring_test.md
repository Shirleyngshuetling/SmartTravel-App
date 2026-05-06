# ML Service - Feature Store Scoring Test Plan

This document outlines the test plan for `tests/unit/test_feature_store_scoring.py`, covering `app/feature_store/scoring.py`.

## Module: `app/feature_store/scoring.py`

### Overview
Pure scoring and decay helper functions used by `EventAccumulator` to produce per-category want scores. Key functions: `_safe_div`, `_time_decay`, `_beta_confidence`, `_apply_evidence_based_scoring`.

### Plan
- All functions are pure (no I/O, no external dependencies)
- Tests call functions directly with controlled inputs
- Constants from the module (`DECAY_HALF_LIFE_DAYS`, `HIGH_INTENT_THRESHOLD`) are used to derive expected values

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| FSS-01 | `test_safe_div_returns_default_for_zero_denominator` | `_safe_div` | Verify safe division returns default when denominator is zero | Returns `-1.0` (the specified default) |
| FSS-02 | `test_time_decay_half_life_and_boundary_values` | `_time_decay` | Verify decay is ~0.5 at one half-life; 1.0 for None or future timestamps | `_time_decay(half_life_ago, now)` ≈ `0.5`; `_time_decay(None, now)` = `1.0`; `_time_decay(future, now)` = `1.0` |
| FSS-03 | `test_beta_confidence_increases_with_more_observations` | `_beta_confidence` | Verify confidence is bounded [0,1] and increases with observation count | `0.0 ≤ low ≤ 1.0`; `0.0 ≤ high ≤ 1.0`; `high > low` |
| FSS-04 | `test_evidence_scoring_caps_high_score_without_hard_intent` | `_apply_evidence_based_scoring` | Verify score is capped at `HIGH_INTENT_THRESHOLD` when hard-intent ratio is too low | Returned score `≤ HIGH_INTENT_THRESHOLD` |
| FSS-05 | `test_evidence_scoring_penalizes_low_engagement_at_high_impressions` | `_apply_evidence_based_scoring` | Verify impression dampening applies: low-engagement score is lower than high-engagement score | `low_engagement_score < high_engagement_score` |
