"""merge_user_place_context
==========================

Merges multiple synthetic datasets to create comprehensive training data
for DeepFM:
  - Users (with swipe preferences and wants_* features)
  - Places (with multi-label semantic tags and tag_* features)
  - Feedback (realistic trip-based interactions)

This is a thin orchestrator.  All heavy lifting lives in sub-packages:
- ``data.merge.loaders`` - Dataset loading and format detection
- ``data.merge.merger`` - Merge logic and column standardization
- ``data.merge.feature_engineering`` - Tag matching and temporal features
- ``data.merge.validation`` - Missing value handling and quality checks
- ``data.merge.output`` - Column selection and CSV saving

Output:
    user_feedback_place.csv: Merged dataset with tag matching features
"""

import argparse
import logging
import sys
from pathlib import Path

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from data.shared.paths import PROCESSED_DIR
from data.merge.loaders import load_datasets, detect_feature_format, get_feature_columns
from data.merge.merger import merge_datasets, fix_boolean_columns
from data.merge.feature_engineering import (
    compute_tag_matching,
    add_temporal_features,
    add_distance_buckets,
    add_price_age_interaction,
)
from data.merge.validation import fill_missing_values, check_data_quality
from data.merge.output import select_features, save_dataset, print_summary

logging.basicConfig(
    level=logging.INFO,
    format="[%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)


def merge_enhanced_data() -> None:
    """Orchestrate the complete data merging pipeline.

    Steps:
    1. Load users, feedback, and places datasets
    2. Merge feedback with places (if needed) and users
    3. Fix boolean column types
    4. Detect feature format (VarLen vs legacy binary)
    5. Compute semantic tag matching features
    6. Engineer additional features (temporal, distance, interactions)
    7. Fill missing values
    8. Select final features and save CSV
    9. Print quality report
    """
    logger.info("=" * 60)
    logger.info("SMART TRAVEL - DEEPFM TRAINING DATA MERGER")
    logger.info("=" * 60)

    # Step 1: Load datasets
    users, feedback, places = load_datasets()

    # Step 2: Merge datasets
    merged = merge_datasets(users, feedback, places)

    # Step 3: Fix boolean columns
    merged = fix_boolean_columns(merged)

    # Step 4: Detect feature format
    fmt = detect_feature_format(merged)
    feat_cols = get_feature_columns(merged, fmt)
    logger.info("Feature format: %s", fmt)
    if fmt == "varlen":
        logger.info("  VarLen columns present: %d", len(feat_cols["varlen"]))
    else:
        logger.info(
            "  POI tags: %d | Cuisines: %d | Wants: %d",
            len(feat_cols["tag"]),
            len(feat_cols["cuisine"]),
            len(feat_cols["wants"]),
        )

    # Step 5: Compute tag matching features
    merged = compute_tag_matching(merged, fmt=fmt)

    # Step 6: Engineer additional features
    merged = add_temporal_features(merged)
    merged = add_distance_buckets(merged)
    merged = add_price_age_interaction(merged)

    # Step 7: Fill missing values
    merged = fill_missing_values(merged)

    # Step 8: Select final features and save
    final = select_features(merged, fmt=fmt)
    out_path = save_dataset(final)

    # Step 9: Quality report
    report = check_data_quality(final)
    print_summary(final, fmt=fmt)

    return final


if __name__ == "__main__":
    merge_enhanced_data()
