"""model.deepfm.tag_matcher - compute tag-matching features.

Extracted from ``DeepFMPredictor._compute_tag_matching_features``.
Supports both VarLen (pipe-separated strings) and legacy binary (wants_*/tag_*) formats.
"""

import pandas as pd
import numpy as np

from app.taxonomy import SEMANTIC_MAP, CUISINE_KEYWORDS
from model.deepfm.model_loader import ModelLoader


def compute_tag_matching_features(df: pd.DataFrame, loader: ModelLoader) -> pd.DataFrame:
    """Compute tag-matching and preference-alignment features for a batch of rows.

    Parameters
    ----------
    df : pd.DataFrame
        DataFrame containing user preferences and POI features.
    loader : ModelLoader
        Model configuration (has_varlen, etc.).

    Returns
    -------
    pd.DataFrame
        The input DataFrame extended with computed matching features:
        - tag_overlap_count
        - tag_match_ratio
        - weighted_match_score
        - preference_alignment
        - category_group_match
        - is_preferred_category_group
    """
    match_counts = []
    match_ratios = []
    weighted_scores = []

    # For tag matching: use travel_plan_onboarding_wants for active plans,
    # fall back to learned_general_wants for null plans
    wants_col = "travel_plan_onboarding_wants" if "travel_plan_onboarding_wants" in df.columns else "onboarding_wants"

    if loader.has_varlen and wants_col in df.columns:
        _compute_varlen_matches(df, wants_col, match_counts, match_ratios, weighted_scores)
    else:
        _compute_binary_matches(df, match_counts, match_ratios, weighted_scores)

    df["tag_overlap_count"] = match_counts
    df["tag_match_ratio"] = match_ratios
    df["weighted_match_score"] = weighted_scores
    df["preference_alignment"] = match_ratios
    df["category_group_match"] = match_counts
    df["is_preferred_category_group"] = (pd.Series(match_ratios) > 0.3).astype(int).values

    return df


def _compute_varlen_matches(df: pd.DataFrame, wants_col: str, match_counts, match_ratios, weighted_scores):
    """Compute matches using VarLen pipe-separated string format."""
    for _, row in df.iterrows():
        wants_str = str(row.get(wants_col, ""))

        # Fallback to learned_general_wants if onboarding wants is empty (null plan)
        if not wants_str or wants_str == "nan" or wants_str.strip() == "":
            wants_str = str(row.get("learned_general_wants", ""))

        if not wants_str or wants_str == "nan" or wants_str.strip() == "":
            match_counts.append(0)
            match_ratios.append(0.0)
            weighted_scores.append(0.0)
            continue

        wants_tags = [t.strip() for t in wants_str.split("|") if t.strip()]

        poi_tags_str = str(row.get("poi_tags", ""))
        poi_cuisines_str = str(row.get("poi_cuisines", ""))
        poi_tags = set(t.strip() for t in poi_tags_str.split("|") if t.strip()) if poi_tags_str and poi_tags_str != "nan" else set()
        poi_cuisines = set(t.strip() for t in poi_cuisines_str.split("|") if t.strip()) if poi_cuisines_str and poi_cuisines_str != "nan" else set()
        all_poi = poi_tags | poi_cuisines

        weighted_match = 0.0
        total_weight = 0.0
        count = 0

        for tag in wants_tags:
            w = 1.0  # Uniform weights for travel_plan_onboarding_wants
            total_weight += w
            matched = tag in all_poi
            if not matched and tag in SEMANTIC_MAP:
                matched = any(s in all_poi for s in SEMANTIC_MAP[tag])
            if matched:
                weighted_match += w
                count += 1

        ratio = weighted_match / total_weight if total_weight > 0 else 0.0

        match_counts.append(count)
        match_ratios.append(ratio)
        weighted_scores.append(weighted_match * ratio)


def _compute_binary_matches(df: pd.DataFrame, match_counts, match_ratios, weighted_scores):
    """Compute matches using legacy binary wants_*/tag_* format."""
    wants_cols = [col for col in df.columns if col.startswith("wants_")]
    tag_cols = [col for col in df.columns if col.startswith("tag_")]
    cuisine_cols = [col for col in df.columns if col.startswith("cuisine_")]

    if not wants_cols:
        df["tag_overlap_count"] = 0.0
        df["tag_match_ratio"] = 0.0
        df["weighted_match_score"] = 0.0
        df["preference_alignment"] = 0.0
        df["category_group_match"] = 0.0
        df["is_preferred_category_group"] = 0
        return

    for _, row in df.iterrows():
        matches = 0
        total_wants = 0
        for wants_col in wants_cols:
            if row.get(wants_col, 0) == 1:
                total_wants += 1
                tag_name = wants_col.replace("wants_", "")
                has_match = False
                tag_col = f"tag_{tag_name}"
                if tag_col in tag_cols and row.get(tag_col, 0) == 1:
                    has_match = True
                elif tag_name in CUISINE_KEYWORDS:
                    cuisine_col = f"cuisine_{tag_name}"
                    if cuisine_col in cuisine_cols and row.get(cuisine_col, 0) == 1:
                        has_match = True
                elif tag_name in SEMANTIC_MAP:
                    for category in SEMANTIC_MAP[tag_name]:
                        category_col = f"tag_{category}"
                        if category_col in tag_cols and row.get(category_col, 0) == 1:
                            has_match = True
                            break
                if has_match:
                    matches += 1
        total_wants = max(total_wants, 1)
        match_ratio = matches / total_wants
        match_counts.append(matches)
        match_ratios.append(match_ratio)
        weighted_scores.append(matches * match_ratio)
