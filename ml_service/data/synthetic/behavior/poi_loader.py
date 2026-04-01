"""data.synthetic.behavior.poi_loader — Load POI dataset for behavior simulation.

Extracted from ``generate_realistic_behavior.py``.  Loads the POI training
dataset and provides utilities for extracting tag/cuisine features.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from app.taxonomy import SEMANTIC_MAP
from data.synthetic.shared.config import POI_DATASET, EARTH_RADIUS_KM

logger = logging.getLogger(__name__)


def load_poi_dataset(path: Path | None = None) -> pd.DataFrame:
    """Load the POI training dataset.

    Parameters
    ----------
    path : Path, optional
        Path to the CSV.  Defaults to ``POI_DATASET``.

    Returns
    -------
    pd.DataFrame
        POI dataset with tag_*, cuisine_*, and quality features.
    """
    path = path or POI_DATASET
    if not path.exists():
        raise FileNotFoundError(
            f"POI dataset not found at {path}. "
            "Run the data processing pipeline first."
        )
    df = pd.read_csv(path)
    logger.info("Loaded %d POIs from %s", len(df), path)
    return df


def extract_poi_features(df: pd.DataFrame) -> Dict[str, Dict[str, Any]]:
    """Extract POI features into a lookup dict keyed by osm_id.

    Parameters
    ----------
    df : pd.DataFrame
        POI dataset from ``load_poi_dataset()``.

    Returns
    -------
    dict
        ``{osm_id: {poi_tags: set, poi_cuisines: set, popularity, quality, ...}}``
    """
    features: Dict[str, Dict[str, Any]] = {}
    for _, row in df.iterrows():
        osm_id = str(row.get("osm_id", ""))
        if not osm_id:
            continue

        # Extract POI tags
        poi_tags: set[str] = set()
        for col in df.columns:
            if col.startswith("tag_") and row.get(col, 0) == 1:
                tag_name = col.replace("tag_", "")
                poi_tags.add(tag_name)

        # Extract cuisines
        poi_cuisines: set[str] = set()
        for col in df.columns:
            if col.startswith("cuisine_") and row.get(col, 0) == 1:
                poi_cuisines.add(col.replace("cuisine_", ""))

        features[osm_id] = {
            "poi_tags": poi_tags,
            "poi_cuisines": poi_cuisines,
            "popularity": float(row.get("popularity_score", 0.5)),
            "destination_quality": float(row.get("destination_quality", 0.0)),
            "osm_completeness": float(row.get("osm_completeness", 0.0)),
            "has_wikipedia": int(row.get("has_wikipedia", 0)),
            "wikipedia_pageviews": float(row.get("wikipedia_pageviews_log", 0.0)),
            "category": str(row.get("poi_category", "unknown")),
            "city": str(row.get("poi_city", "unknown")),
        }

    logger.info("Extracted features for %d POIs", len(features))
    return features


def compute_tag_match_score(
    user_wants: set[str],
    poi_tags: set[str],
    poi_cuisines: set[str],
    negative_tags: set[str] | None = None,
) -> float:
    """Compute tag match score between user wants and POI features.

    Parameters
    ----------
    user_wants : set[str]
        Tags the user wants (from onboarding or learned preferences).
    poi_tags : set[str]
        POI's semantic tags.
    poi_cuisines : set[str]
        POI's cuisine types.
    negative_tags : set[str], optional
        Tags the user explicitly rejected.

    Returns
    -------
    float
        Match score in [-1.0, 1.0].  Positive = good match, negative = bad match.
    """
    all_poi = poi_tags | poi_cuisines
    if not user_wants:
        return 0.0

    # Positive matches (including semantic matches)
    positive_matches = 0
    for tag in user_wants:
        if tag in all_poi:
            positive_matches += 1
        elif tag in SEMANTIC_MAP:
            if any(s in all_poi for s in SEMANTIC_MAP[tag]):
                positive_matches += 0.5  # Partial credit for semantic match

    # Negative matches (penalize POIs with rejected tags)
    negative_penalty = 0.0
    if negative_tags:
        for tag in negative_tags:
            if tag in all_poi:
                negative_penalty += 1.0

    # Normalize
    n_wants = max(len(user_wants), 1)
    match_ratio = positive_matches / n_wants
    penalty_ratio = negative_penalty / n_wants

    return max(-1.0, min(1.0, match_ratio - penalty_ratio))


def compute_poi_quality_score(poi_features: Dict[str, Any]) -> float:
    """Compute a quality score for a POI based on its metadata.

    Parameters
    ----------
    poi_features : dict
        POI feature dict from ``extract_poi_features()``.

    Returns
    -------
    float
        Quality score in [0.0, 1.0].
    """
    quality = poi_features.get("destination_quality", 0.0)
    completeness = poi_features.get("osm_completeness", 0.0)
    popularity = poi_features.get("popularity", 0.5)
    has_wiki = poi_features.get("has_wikipedia", 0)
    wiki_views = poi_features.get("wikipedia_pageviews", 0.0)

    # Weighted combination
    score = (
        0.35 * quality
        + 0.20 * completeness
        + 0.25 * popularity
        + 0.10 * has_wiki
        + 0.10 * min(wiki_views / 10.0, 1.0)  # Normalize pageviews
    )
    return max(0.0, min(1.0, score))
