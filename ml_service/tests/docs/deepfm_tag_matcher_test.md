# ML Service - DeepFM Tag Matcher Test Plan

This document outlines the test plan for `tests/unit/test_deepfm_tag_matcher.py`, covering `model/deepfm/tag_matcher.py`.

## Module: `model/deepfm/tag_matcher.py`

### Overview
Tests engineered tag-matching feature computation across VarLen and legacy binary formats, including fallback behavior and zero-safe handling when user wants are absent.

### Plan
- A minimal loader stub controls `has_varlen` to exercise both computation branches.
- Inputs are compact DataFrames with controlled wants, tags, and cuisines.
- Assertions verify overlap counts, ratios, weighted scores, and preferred-category flags.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DTM-01 | `test_compute_tag_matching_varlen_counts_overlap` | `compute_tag_matching_features` | Verify overlap and ratio calculation in VarLen mode | Produces correct overlap count, ratio, weighted score, and preference flag |
| DTM-02 | `test_compute_tag_matching_varlen_falls_back_to_learned_wants` | `compute_tag_matching_features` | Verify fallback to learned wants when onboarding wants are empty | Uses fallback wants and computes non-zero match metrics |
| DTM-03 | `test_compute_tag_matching_binary_matches_tags_and_cuisines` | `compute_tag_matching_features` | Verify binary mode matches both `tag_*` and `cuisine_*` columns | Correctly counts matched binary preferences |
| DTM-04 | `test_compute_tag_matching_binary_no_wants_returns_zeros` | `compute_tag_matching_features` | Verify graceful zero outputs when no `wants_*` columns exist | Returns zero overlap, ratio, and weighted score |
