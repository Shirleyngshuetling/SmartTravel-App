"""
SmartTravel - Tag Matching Feature Calculator 
---------------------------------------------------------
Computes features that measure how well a POI's tags match
a user's swipe preferences.

Key Output: Dense features for DeepFM's DNN layer.
"""

import pandas as pd
import numpy as np
import ast
from typing import Dict, Set, Any


def parse_tag_string(tag_str: Any) -> Set[str]:
    """Convert pipe-separated tag string to set."""
    if pd.isna(tag_str) or str(tag_str).strip() in ("", "nan", "None"):
        return set()
    return set(str(tag_str).split("|"))


# 🆕 NEW: Extract tags from binary tag_* columns (UPDATED for OSM tags)
def extract_tags_from_binary_columns(row: pd.Series, prefix: str = "tag_") -> Set[str]:
    """
    Extract tag names from binary tag_* columns in a DataFrame row.
    
    Args:
        row: pandas Series (one row from DataFrame)
        prefix: Column prefix to look for (default "tag_" for OSM tags)
        
    Returns:
        Set of tag names (without the "tag_" prefix) where value == 1
        
    Example:
        row = {"tag_cafe": 1, "tag_museum": 0, "tag_park": 1}
        → returns {"cafe", "park"}
    """
    tags = set()
    
    for col_name in row.index:
        if isinstance(col_name, str) and col_name.startswith(prefix):
            # Skip tag matching result columns
            if col_name in ["tag_overlap_count", "tag_match_ratio"]:
                continue
            try:
                # Check if the value is 1 (tag is present)
                if int(row[col_name]) == 1:
                    # Remove "tag_" prefix to get tag name
                    tag_name = col_name[len(prefix):]
                    tags.add(tag_name)
            except (ValueError, TypeError):
                # Skip if value can't be converted to int
                continue
    
    return tags


def parse_preference_strength(strength_str: Any) -> Dict[str, int]:
    """Convert JSON/string representation of preference strength to dict."""
    if pd.isna(strength_str) or str(strength_str).strip() in ("", "nan", "None", "{}"):
        return {}
    try:
        # Use ast.literal_eval for safe conversion from string to dict
        if isinstance(strength_str, str):
            # Handle JSON string format
            if strength_str.startswith("{"):
                return ast.literal_eval(strength_str)
        elif isinstance(strength_str, dict):
            return strength_str
        return {}
    except Exception:
        return {}


def compute_tag_match_features(
    user_swiped_tags: Any,
    user_negative_tags: Any,
    poi_tags: Any = None,  # 🆕 Make optional
    preference_strength_str: Any = None,
    poi_row: pd.Series = None,  # 🆕 NEW: Accept full row to extract binary columns
) -> Dict[str, float]:
    """
    Compute continuous tag matching features between user preferences and POI.
    
    Args:
        user_swiped_tags: User's liked tags (pipe-separated string)
        user_negative_tags: User's disliked tags (pipe-separated string)
        poi_tags: POI tags as pipe-separated string (legacy, optional)
        preference_strength_str: User preference strengths (dict or JSON string)
        poi_row: Full DataFrame row containing tag_* binary columns (NEW)
    
    Returns:
        Dictionary with dense features:
        - tag_overlap_count: Number of matching tags
        - tag_match_ratio: % of user preferences satisfied
        - has_negative_tag: Binary indicator
        - weighted_match_score: Preference-strength weighted
        - preference_alignment: Positive - negative signals
    """
    # 1. Parse inputs
    user_tags = parse_tag_string(user_swiped_tags)
    negative_tags = parse_tag_string(user_negative_tags)
    preference_strength = parse_preference_strength(preference_strength_str)
    
    # 🆕 Extract POI tags from binary columns if row is provided
    if poi_row is not None:
        poi_tag_set = extract_tags_from_binary_columns(poi_row)
    else:
        # Fallback to legacy types_list string
        poi_tag_set = parse_tag_string(poi_tags)
    
    # Handle empty cases
    if not user_tags and not poi_tag_set:
        return {
            "tag_overlap_count": 0.0,
            "tag_match_ratio": 0.0,
            "has_negative_tag": 0.0,
            "weighted_match_score": 0.0,
            "preference_alignment": 0.0,
        }
    
    # 2. Basic Overlap Metrics
    overlap = user_tags & poi_tag_set
    overlap_count = len(overlap)
    
    # Match ratio: what % of user's preferences does POI satisfy?
    match_ratio = overlap_count / len(user_tags) if user_tags else 0.0
    
    # 3. Negative Signal
    negative_overlap = negative_tags & poi_tag_set
    has_negative = 1.0 if len(negative_overlap) > 0 else 0.0
    negative_count = len(negative_overlap)
    
    # 4. Weighted Match Score (using preference strength)
    weighted_score = 0.0
    if preference_strength and overlap:
        # Sum the preference strengths for matching tags
        for tag in overlap:
            weighted_score += preference_strength.get(tag, 1)
        
        # Normalize by total preference strength
        total_strength = sum(preference_strength.values())
        weighted_score = weighted_score / total_strength if total_strength > 0 else 0.0
    else:
        weighted_score = match_ratio  # Fallback to unweighted
    
    # 5. Preference Alignment Score
    # Combines positive matches and penalizes negative matches
    alignment = weighted_score - (negative_count * 0.2)
    alignment = max(0.0, alignment)
    
    return {
        "tag_overlap_count": float(overlap_count),
        "tag_match_ratio": round(match_ratio, 4),
        "has_negative_tag": float(has_negative),
        "weighted_match_score": round(weighted_score, 4),
        "preference_alignment": round(alignment, 4),
    }


def compute_categorical_preference_match(
    user_persona: str,
    poi_category: str,
    poi_tags: Any = None,  # 🆕 Make optional
    poi_row: pd.Series = None,  # 🆕 NEW: Accept row for binary columns
) -> Dict[str, float]:
    """
    Compute higher-level category group matching based on persona.
    
    ✅ UPDATED: Now supports binary tag_* columns (OSM category tags)
    """
    # ✅ Define category groups matching your 8 swipe cards
    CATEGORY_GROUPS = {
        "chill_cafe": 
            ["cafe", "bakery", "library", "books", "casual_dining", "sweet"],

        "dining_nightlife": 
            ["restaurant", "bar", "nightlife", "social", "food", "dining",
            "pub", "quick_service", "fast_food", "takeaway"],

        "art_history": 
            ["museum", "art", "church", "historic", "cultural", "gallery",
            "place_of_worship", "monument", "memorial", "archaeological_site",
            "stately_home", "ruins", "manor", "townhall", "courthouse",
            "windmill", "dovecote", "folly", "locomotive", "ship", "aircraft",
            "tomb", "optical_telegraph", "technical_monument"],

        "entertainment": 
            ["entertainment", "cinema", "theatre", "nightclub", "social",
            "amusement_arcade", "aquarium", "casino", "theme_park"],

        "nature": 
            ["park", "outdoor", "nature", "recreation", "family", "garden", "scenic", "viewpoint"],

        "shopping": 
            ["shopping", "market", "mall", "marketplace"],

        "accommodation": 
            ["hotel", "accommodation", "wellness", "guest_house", "apartment", "room", "house"],

        "attractions": 
            ["attraction", "tourist_attraction", "point_of_interest", "zoo"],
    }
    
    # Persona to preferred card groups
    PERSONA_CATEGORIES = {
        "foodie_explorer": ["dining_nightlife", "chill_cafe"],
        "budget_tourist": ["nature", "art_history", "chill_cafe", "attractions"],
        "family_traveler": ["nature", "entertainment", "attractions"],
        "business_traveler": ["dining_nightlife", "accommodation"],
        "culture_enthusiast": ["art_history", "entertainment", "attractions"],
        "local_explorer": ["chill_cafe", "nature", "shopping", "dining_nightlife"],
    }
    
    preferred_groups = PERSONA_CATEGORIES.get(user_persona, [])
    
    # 🆕 Extract tags from binary columns if row provided
    if poi_row is not None:
        poi_tag_set = extract_tags_from_binary_columns(poi_row)
    else:
        # Fallback to legacy string parsing
        poi_tag_set = parse_tag_string(poi_tags)
    
    poi_category_lower = str(poi_category).lower()
    
    # Check which groups the POI belongs to
    poi_groups = []
    for group_name, group_tags in CATEGORY_GROUPS.items():
        if any(tag in poi_tag_set or tag in poi_category_lower for tag in group_tags):
            poi_groups.append(group_name)
    
    # Calculate match
    group_overlap = len(set(preferred_groups) & set(poi_groups))
    group_match_score = group_overlap / len(preferred_groups) if preferred_groups else 0.0
    
    return {
        "category_group_match": round(group_match_score, 4),
        "is_preferred_category_group": float(group_overlap > 0),
    }


# ============================================
# Batch processing function for DataFrames
# ============================================
def add_tag_matching_features_batch(df: pd.DataFrame) -> pd.DataFrame:
    """
    Compute tag matching features for entire DataFrame efficiently.
    
    Args:
        df: DataFrame with columns: swiped_tags, negative_tags, 
            tag_* binary columns (OSM categories), preference_strength, preference, category
    
    Returns:
        Original DataFrame with added matching feature columns
    """
    print("🔗 Computing tag matching features...")
    
    match_features = []
    for idx, row in df.iterrows():
        # 🆕 Pass the full row to extract binary is_* columns
        features = compute_tag_match_features(
            user_swiped_tags=row.get("swiped_tags", ""),
            user_negative_tags=row.get("negative_tags", ""),
            poi_tags=None,  # Not needed when poi_row is provided
            preference_strength_str=row.get("preference_strength", "{}"),
            poi_row=row  # ✅ Pass full row for binary column extraction
        )
        
        # 🆕 Category-level matching also uses binary columns
        features.update(compute_categorical_preference_match(
            user_persona=row.get("preference", ""),
            poi_category=row.get("category", ""),
            poi_tags=None,  # Not needed
            poi_row=row  # ✅ Pass full row
        ))
        
        match_features.append(features)
        
        if (idx + 1) % 5000 == 0:
            print(f"  Processed {idx + 1}/{len(df)} rows...")
    
    # Add to DataFrame
    match_df = pd.DataFrame(match_features)
    for col in match_df.columns:
        df[col] = match_df[col]
    
    print(f"✅ Added {len(match_df.columns)} matching features")
    print(f"\n📊 Tag matching statistics:")
    print(f"  • Avg tag overlap: {df['tag_overlap_count'].mean():.2f} tags")
    print(f"  • Avg match ratio: {df['tag_match_ratio'].mean():.1%}")
    print(f"  • POIs with negative tags: {df['has_negative_tag'].mean():.1%}")
    print(f"  • Avg preference alignment: {df['preference_alignment'].mean():.3f}")
    
    return df


# ============================================
# Testing
# ============================================
if __name__ == "__main__":
    # Test with binary columns (mimics real data)
    print("🧪 Testing with binary tag_* columns:\n")
    
    test_row = pd.Series({
        "place_id": "test_001",
        "place_name": "Cozy Cafe",
        "category": "cafe",
        "tag_cafe": 1,
        "tag_food": 1,
        "tag_outdoor": 1,
        "tag_restaurant": 0,
        "tag_museum": 0,
        "tag_nightlife": 0,
    })
    
    # User preferences
    user_swiped = "cafe|food|outdoor"
    user_negative = "nightlife|bar"
    pref_strength = {"cafe": 3, "food": 2, "outdoor": 1}
    
    print(f"User wants: {user_swiped}")
    print(f"User dislikes: {user_negative}")
    print(f"POI has (from binary columns): {extract_tags_from_binary_columns(test_row)}")
    
    features = compute_tag_match_features(
        user_swiped_tags=user_swiped,
        user_negative_tags=user_negative,
        poi_row=test_row,  # ✅ Pass row instead of types_list
        preference_strength_str=str(pref_strength)
    )
    
    print(f"\n📊 Matching Results:")
    for k, v in features.items():
        emoji = "✅" if v > 0.5 else "⚠️" if v > 0 else "❌"
        print(f"  {emoji} {k}: {v}")