"""generate_realistic_behavior
=============================

Generates structured synthetic user interactions for DeepFM model training.

This is a thin orchestrator.  All heavy lifting lives in sub-packages:
- ``data.synthetic.behavior.poi_loader`` — POI dataset loading and feature extraction
- ``data.synthetic.behavior.feedback_generator`` — Feedback row generation and CSV output
- ``data.synthetic.shared.config`` — Shared paths and constants

This module creates realistic user-POI interaction data by:
  - Using actual POI features from deepfm_training_dataset.csv
  - Matching user wants_* preferences with POI tag_* features
  - Incorporating POI quality signals in rating calculation
  - Applying context-aware scoring (weather, season, time of day, distance)

Output Files:
    feedback.csv: DeepFM training data containing user-POI interactions

Required Input Files:
    deepfm_training_dataset.csv: POI data with tag_* features
    users.csv: User data with global persona (from generate_users_with_swipes.py)
    travel_plans.csv: Per-plan preferences (from generate_users_with_swipes.py)

Usage::

    python -m data.synthetic.generate_realistic_behavior
    python -m data.synthetic.generate_realistic_behavior --n_interactions 10 30 --seed 123
"""

import argparse
import logging
import sys
from pathlib import Path

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import pandas as pd

from data.synthetic.behavior.poi_loader import load_poi_dataset, extract_poi_features
from data.synthetic.behavior.feedback_generator import generate_feedback, save_feedback
from data.synthetic.shared.config import PROCESSED_DIR, POI_DATASET, USER_DATASET, TRAVEL_PLANS_DATASET

logging.basicConfig(
    level=logging.INFO,
    format="[%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)


def main(args=None):
    """Orchestrate realistic behavior generation."""
    parser = argparse.ArgumentParser(
        description="Generate realistic synthetic user-POI interactions for DeepFM training."
    )
    parser.add_argument(
        "--n_interactions", type=int, nargs=2, default=[5, 20],
        help="Min and max interactions per plan (default: 5 20)",
    )
    parser.add_argument(
        "--seed", type=int, default=42,
        help="Random seed for reproducibility (default: 42)",
    )
    args = parser.parse_args(args)

    logger.info("=" * 60)
    logger.info("GENERATE REALISTIC USER BEHAVIOR")
    logger.info("=" * 60)

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    # Step 1: Load POI dataset
    logger.info("\n--- Step 1: Loading POI dataset ---")
    if not POI_DATASET.exists():
        logger.error("POI dataset not found at %s", POI_DATASET)
        logger.error("Run the data processing pipeline first.")
        return

    poi_df = load_poi_dataset(POI_DATASET)
    poi_features = extract_poi_features(poi_df)
    logger.info("Loaded features for %d POIs", len(poi_features))

    # Step 2: Load users and travel plans
    logger.info("\n--- Step 2: Loading users and travel plans ---")
    if not USER_DATASET.exists():
        logger.error("Users dataset not found at %s", USER_DATASET)
        logger.error("Run generate_users_with_swipes.py first.")
        return
    if not TRAVEL_PLANS_DATASET.exists():
        logger.error("Travel plans dataset not found at %s", TRAVEL_PLANS_DATASET)
        logger.error("Run generate_users_with_swipes.py first.")
        return

    users_df = pd.read_csv(USER_DATASET)
    plans_df = pd.read_csv(TRAVEL_PLANS_DATASET)
    logger.info("Loaded %d users and %d travel plans", len(users_df), len(plans_df))

    # Step 3: Generate feedback interactions
    logger.info("\n--- Step 3: Generating feedback interactions ---")
    feedback_df = generate_feedback(
        users_df=users_df,
        plans_df=plans_df,
        poi_features=poi_features,
        n_interactions_per_plan=tuple(args.n_interactions),
        seed=args.seed,
    )

    # Step 4: Save feedback CSV
    logger.info("\n--- Step 4: Saving feedback CSV ---")
    save_feedback(feedback_df)

    # Summary
    logger.info("\n" + "=" * 60)
    logger.info("BEHAVIOR GENERATION COMPLETE")
    logger.info("=" * 60)
    logger.info("POIs: %d", len(poi_features))
    logger.info("Users: %d", len(users_df))
    logger.info("Travel plans: %d", len(plans_df))
    logger.info("Feedback interactions: %d", len(feedback_df))
    logger.info("Avg rating: %.2f", feedback_df["feedback_rating"].mean())
    logger.info("Output: %s", PROCESSED_DIR)
    logger.info("=" * 60)


if __name__ == "__main__":
    main()
