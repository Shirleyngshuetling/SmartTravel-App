"""build_xgboost_data
====================

Exports behavioural training data from MongoDB ``recommendation_logs`` and
``user_events`` into a flat CSV suitable for XGBoost training.

This is a thin orchestrator.  All heavy lifting lives in sub-packages:
- ``data.xgboost.mongo_fetchers`` - MongoDB data fetching and label derivation

Usage::

    python -m data.build_xgboost_data
    python -m data.build_xgboost_data --output data/processed/custom.csv
    python -m data.build_xgboost_data --limit 1000
"""

import argparse
import logging
import sys
from pathlib import Path

import pandas as pd

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from data.shared.paths import XGBOOST_DEFAULT_OUTPUT
from data.xgboost.mongo_fetchers import build_xgboost_dataset

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def main(args=None):
    """Orchestrate the XGBoost training data build pipeline."""
    parser = argparse.ArgumentParser(
        description="Build XGBoost training data from MongoDB."
    )
    parser.add_argument(
        "--output", type=str, default=str(XGBOOST_DEFAULT_OUTPUT),
        help="Output CSV path (default: data/processed/xgboost_training_data.csv)",
    )
    parser.add_argument(
        "--limit", type=int, default=None,
        help="Limit the number of recommendation_logs to process",
    )
    args = parser.parse_args(args)

    logger.info("=" * 60)
    logger.info("BUILD XGBOOST TRAINING DATA")
    logger.info("=" * 60)

    output_path = Path(args.output)
    df = build_xgboost_dataset(
        output_path=str(output_path),
        limit=args.limit,
    )

    logger.info("\n" + "=" * 60)
    logger.info("XGBOOST DATA BUILD COMPLETE")
    logger.info("=" * 60)
    logger.info("Output: %s", output_path)
    logger.info("Total rows: %d", len(df))
    logger.info("Columns: %d", len(df.columns))
    logger.info(
        "Score distribution: mean=%.2f, std=%.2f",
        df["feedback_score"].mean(),
        df["feedback_score"].std(),
    )
    logger.info("=" * 60)


# Backward compatibility: expose build_xgboost_dataset at module level
__all__ = ["main", "build_xgboost_dataset"]

# Re-export for backward compatibility (pipeline_runner imports this)
from data.xgboost.mongo_fetchers import build_xgboost_dataset as _build
DEFAULT_OUTPUT = XGBOOST_DEFAULT_OUTPUT


if __name__ == "__main__":
    main()
