"""data.shared.tag_matching - compute tag matching features.

Extracted from ``build_deepfm_data.py`` so that both the data builder
and the model training code use the same tag matching logic.
"""

from __future__ import annotations

import math
from typing import Any, Dict

from app.taxonomy import SEMANTIC_MAP


def _safe_str(value: object) -> str:
    """Return *value* as a string, treating ``NaN`` / ``None`` as empty."""
    if value is None:
        return ""
    if isinstance(value, float) and math.isnan(value):
        return ""
    s = str(value)
    return "" if s == "nan" else s

def compute_tag_match_features(row: Dict[str, Any]) -> Dict[str, Any]:
    """Compute tag matching features for a single row.

    Compares user wants tags (from ``travel_plan_onboarding_wants`` or
    ``learned_general_wants``) against POI tags and cuisines, including
    semantic matching via ``SEMANTIC_MAP``.

    Parameters
    ----------
    row : dict
        Must contain at least one of:
        - ``travel_plan_onboarding_wants`` (pipe-separated tags)
        - ``learned_general_wants`` (pipe-separated tags)
        And:
        - ``poi_tags`` (pipe-separated tags)
        - ``poi_cuisines`` (pipe-separated cuisines)

    Returns
    -------
    dict
        ``{tag_overlap_count, tag_match_ratio, weighted_match_score,
        preference_alignment, category_group_match, is_preferred_category_group}``
    """
    wants_str = _safe_str(row.get("travel_plan_onboarding_wants"))
    if not wants_str:
        wants_str = _safe_str(row.get("learned_general_wants"))

    if not wants_str:
        return {
            "tag_overlap_count": 0,
            "tag_match_ratio": 0.0,
            "weighted_match_score": 0.0,
            "preference_alignment": 0.0,
            "category_group_match": 0,
            "is_preferred_category_group": 0,
        }

    wants_tags = [t.strip() for t in wants_str.split("|") if t.strip()]
    poi_tags = set(
        t.strip()
        for t in _safe_str(row.get("poi_tags")).split("|")
        if t.strip()
    )
    poi_cuisines = set(
        t.strip()
        for t in _safe_str(row.get("poi_cuisines")).split("|")
        if t.strip()
    )
    all_poi = poi_tags | poi_cuisines

    weighted_match = 0.0
    total_weight = 0.0
    match_count = 0

    for tag in wants_tags:
        w = 1.0  # Uniform weights for onboarding/learned wants
        total_weight += w
        matched = tag in all_poi
        if not matched and tag in SEMANTIC_MAP:
            matched = any(s in all_poi for s in SEMANTIC_MAP[tag])
        if matched:
            weighted_match += w
            match_count += 1

    ratio = weighted_match / total_weight if total_weight > 0 else 0.0
    return {
        "tag_overlap_count": match_count,
        "tag_match_ratio": ratio,
        "weighted_match_score": weighted_match * ratio,
        "preference_alignment": ratio,
        "category_group_match": match_count,
        "is_preferred_category_group": int(ratio > 0.3),
    }
