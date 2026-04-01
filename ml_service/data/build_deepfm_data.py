"""build_deepfm_data
===================

Builds DeepFM training data from production databases (MongoDB + PostgreSQL).

This is a thin orchestrator.  All heavy lifting lives in sub-packages:
- ``data.deepfm.postgres_fetchers`` - PostgreSQL data fetching
- ``data.deepfm.mongo_fetchers`` - MongoDB data fetching
- ``data.deepfm.row_assembly`` - Row construction
- ``data.deepfm.synthetic_merge`` - Synthetic data merging
- ``data.shared.label_derivation`` - Label scoring logic
- ``data.shared.tag_matching`` - Tag match computation

Usage::

    python -m data.build_deepfm_data
    python -m data.build_deepfm_data --synthetic_ratio 0.5
    python -m data.build_deepfm_data --output data/processed/custom.csv
"""

import argparse
import logging
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from database.db_connect import get_mongo_db
from model.utils import DATA_DIR
from data.shared.paths import DEEPFM_DEFAULT_OUTPUT, DEEPFM_SYNTHETIC_PATH
from data.shared.label_derivation import (
    derive_label_from_events,
    normalize_plan_id,
    LABEL_SCORES,
)
from data.shared.tag_matching import compute_tag_match_features
from data.deepfm.postgres_fetchers import (
    fetch_postgres_users,
    fetch_postgres_places,
    fetch_explicit_ratings,
    fetch_plan_onboarding_wants,
    load_poi_quality_lookup,
)
from data.deepfm.mongo_fetchers import (
    fetch_feature_store_snapshot,
    fetch_all_user_events_by_place,
    fetch_shown_not_interacted,
)
from data.deepfm.row_assembly import build_row, CSV_COLUMNS
from data.deepfm.synthetic_merge import merge_with_synthetic

logging.basicConfig(
    level=logging.INFO,
    format="[%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)


def main(args=None):
    """Orchestrate the DeepFM training data build pipeline."""
    parser = argparse.ArgumentParser(
        description="Build DeepFM training data from production databases."
    )
    parser.add_argument(
        "--output", type=str, default=str(DEEPFM_DEFAULT_OUTPUT),
        help="Output CSV path (default: data/processed/retrain_data.csv)",
    )
    parser.add_argument(
        "--synthetic_ratio", type=float, default=0.0,
        help="Ratio of synthetic rows to mix in (0=none, 1.0=equal amount)",
    )
    parser.add_argument(
        "--limit_users", type=int, default=None,
        help="Process only first N users (for testing)",
    )
    args = parser.parse_args(args)

    logger.info("=" * 70)
    logger.info("BUILD TRAINING DATA FROM PRODUCTION DATABASES")
    logger.info("=" * 70)

    db = get_mongo_db()

    # ------------------------------------------------------------------
    # Step 1: Load PostgreSQL lookup tables
    # ------------------------------------------------------------------
    logger.info("\n--- Step 1: Loading PostgreSQL lookup tables ---")
    postgres_users = fetch_postgres_users()
    postgres_places = fetch_postgres_places()
    explicit_ratings = fetch_explicit_ratings()
    plan_onboarding = fetch_plan_onboarding_wants()
    poi_quality = load_poi_quality_lookup()

    # ------------------------------------------------------------------
    # Step 2: Load MongoDB lookup tables
    # ------------------------------------------------------------------
    logger.info("\n--- Step 2: Loading MongoDB lookup tables ---")
    feature_store = fetch_feature_store_snapshot(db)

    # ------------------------------------------------------------------
    # Step 3: Fetch and group all user_events by (user_id, place_id, plan_id)
    # ------------------------------------------------------------------
    logger.info("\n--- Step 3: Fetching user_events ---")
    event_groups = fetch_all_user_events_by_place(db)

    if not event_groups and not explicit_ratings:
        logger.warning(
            "No user events or explicit ratings found. "
            "Cannot build training data from production databases yet."
        )
        return

    # Optionally limit users for testing
    user_whitelist: Optional[Set[str]] = None
    if args.limit_users:
        all_user_ids = list(postgres_users.keys())
        user_whitelist = set(all_user_ids[: args.limit_users])
        logger.info("Limiting to %d users for testing", len(user_whitelist))

    # ------------------------------------------------------------------
    # Step 4: Derive labels and build rows
    # ------------------------------------------------------------------
    logger.info("\n--- Step 4: Deriving labels and assembling rows ---")
    rows: List[Dict[str, Any]] = []
    interacted_pairs: Set[Tuple[str, str, str]] = set()
    label_counts: Dict[str, int] = defaultdict(int)

    plan_contexts: Dict[Tuple[str, str], Set[str]] = defaultdict(set)
    for uid, pid, plan_id in event_groups.keys():
        plan_contexts[(uid, pid)].add(plan_id)

    for (uid, pid, plan_id), group in event_groups.items():
        if user_whitelist and uid not in user_whitelist:
            continue

        user_prof = postgres_users.get(uid)
        if user_prof is None:
            continue  # unknown user

        # Resolve POI data: PostgreSQL first, fall back to event entity
        poi_data = postgres_places.get(pid)
        if poi_data is None:
            meta = group.get("poi_meta", {})
            poi_data = {
                "poi_name": meta.get("name", "Unknown"),
                "poi_category": meta.get("category", "unknown"),
                "poi_city": meta.get("poi_city", "unknown"),
                "poi_popularity_score": meta.get("poi_popularity", 0.5),
                "poi_tags": meta.get("poi_tags", ""),
                "poi_tag_weights": "",
                "poi_cuisines": meta.get("poi_cuisines", ""),
                "poi_cuisine_weights": "",
            }

        plan_id = normalize_plan_id(group.get("plan_id"))

        # Explicit ratings without plan_id should not overwrite conflicting
        # multi-plan behaviours for the same user+POI.
        if (uid, pid) in explicit_ratings and len(plan_contexts[(uid, pid)]) == 1:
            label_info = explicit_ratings[(uid, pid)]
            from data.shared.label_derivation import _best_context
            context = _best_context(group["events"])
            interaction_details: Dict[str, Any] = {}
        else:
            rating, source, interaction_details, context = derive_label_from_events(
                group["events"],
                place_id=pid,
            )
            label_info = {"feedback_rating": rating, "label_source": source}

        interacted_pairs.add((uid, pid, plan_id))
        label_counts[label_info["label_source"]] += 1

        # Get event timestamp from most recent event
        event_ts = None
        for ev in reversed(group["events"]):
            if ev.get("ts"):
                event_ts = ev["ts"]
                break

        row = build_row(
            user_id=uid,
            place_id=pid,
            plan_id=plan_id,
            user_prof=user_prof,
            poi_data=poi_data,
            poi_quality=poi_quality,
            plan_onboarding=plan_onboarding,
            feature_store=feature_store,
            label_info=label_info,
            context=context,
            event_ts=event_ts,
        )
        if row:
            rows.append(row)

    # Also process explicit ratings not covered by events
    for (uid, pid), rating_info in explicit_ratings.items():
        if (uid, pid, "") in interacted_pairs:
            continue  # already handled by null-plan events
        if user_whitelist and uid not in user_whitelist:
            continue

        user_prof = postgres_users.get(uid)
        if user_prof is None:
            continue

        poi_data = postgres_places.get(pid)
        if poi_data is None:
            continue  # can't build row without POI data for ratings-only

        interacted_pairs.add((uid, pid, ""))
        label_counts[rating_info["label_source"]] += 1

        row = build_row(
            user_id=uid,
            place_id=pid,
            plan_id="",
            user_prof=user_prof,
            poi_data=poi_data,
            poi_quality=poi_quality,
            plan_onboarding=plan_onboarding,
            feature_store=feature_store,
            label_info=rating_info,
            context={},  # no event context for ratings-only
        )
        if row:
            rows.append(row)

    # ------------------------------------------------------------------
    # Step 5: Mine implicit negatives from recommendation_logs
    # ------------------------------------------------------------------
    logger.info("\n--- Step 5: Mining implicit negatives ---")
    negatives = fetch_shown_not_interacted(db, interacted_pairs)

    for neg in negatives:
        uid = neg["user_id"]
        pid = neg["place_id"]
        plan_id = normalize_plan_id(neg.get("plan_id"))

        if user_whitelist and uid not in user_whitelist:
            continue

        user_prof = postgres_users.get(uid)
        if user_prof is None:
            continue

        # POI data: PostgreSQL first, fall back to rec_log snapshot
        poi_data = postgres_places.get(pid)
        if poi_data is None:
            meta = neg.get("poi_meta", {})
            poi_data = {
                "poi_name": meta.get("poi_name", "Unknown"),
                "poi_category": meta.get("poi_category", "unknown"),
                "poi_city": meta.get("poi_city", "unknown"),
                "poi_popularity_score": meta.get("poi_popularity", 0.5),
                "poi_tags": meta.get("poi_tags", ""),
                "poi_tag_weights": "",
                "poi_cuisines": meta.get("poi_cuisines", ""),
                "poi_cuisine_weights": "",
            }

        label_info = {
            "feedback_rating": neg["feedback_rating"],
            "label_source": neg["label_source"],
        }
        label_counts["no_interaction"] += 1

        row = build_row(
            user_id=uid,
            place_id=pid,
            plan_id=plan_id,
            user_prof=user_prof,
            poi_data=poi_data,
            poi_quality=poi_quality,
            plan_onboarding=plan_onboarding,
            feature_store=feature_store,
            label_info=label_info,
            context=neg.get("context", {}),
            event_ts=neg.get("event_ts"),
        )
        if row:
            rows.append(row)

    # ------------------------------------------------------------------
    # Summary
    # ------------------------------------------------------------------
    logger.info("\n--- Label distribution ---")
    for source, count in sorted(label_counts.items(), key=lambda x: -x[1]):
        logger.info("  %-25s %d rows", source, count)
    logger.info("  %-25s %d rows", "TOTAL", len(rows))

    if not rows:
        logger.warning("No training rows produced. Exiting.")
        return

    # ------------------------------------------------------------------
    # Step 6: Build DataFrame and save CSV
    # ------------------------------------------------------------------
    logger.info("\n--- Step 6: Building CSV ---")

    real_df = pd.DataFrame(rows)

    # Ensure all required columns exist
    for col in CSV_COLUMNS:
        if col not in real_df.columns:
            real_df[col] = ""

    # Fill NaN for string columns
    str_cols = [
        "plan_id",
        "poi_name", "poi_category", "poi_city",
        "season", "time_of_day", "weather_condition", "timestamp",
        "travel_plan_onboarding_wants",
        "learned_general_wants", "learned_general_weights",
        "learned_plan_wants", "learned_plan_weights",
        "poi_tags", "poi_tag_weights", "poi_cuisines", "poi_cuisine_weights",
    ]
    for col in str_cols:
        if col in real_df.columns:
            real_df[col] = real_df[col].fillna("")

    # Reorder to match expected column order
    real_df = real_df[CSV_COLUMNS]

    # ------------------------------------------------------------------
    # Step 7: Optionally merge with synthetic data
    # ------------------------------------------------------------------
    real_df["is_synthetic"] = 0

    if args.synthetic_ratio > 0:
        logger.info("--- Step 7: Merging with synthetic data ---")
        real_df = merge_with_synthetic(real_df, synthetic_ratio=args.synthetic_ratio)

    real_df = real_df.drop_duplicates(subset=["user_id", "osm_id", "plan_id"], keep="first")

    # ------------------------------------------------------------------
    # Step 8: Save
    # ------------------------------------------------------------------
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    real_df.to_csv(output_path, index=False)

    logger.info("\n" + "=" * 70)
    logger.info("TRAINING DATA BUILD COMPLETE")
    logger.info("=" * 70)
    logger.info("Output: %s", output_path)
    logger.info("Total rows: %d", len(real_df))
    logger.info("Columns: %d", len(real_df.columns))
    logger.info(
        "Rating distribution: mean=%.2f, std=%.2f",
        real_df["feedback_rating"].mean(),
        real_df["feedback_rating"].std(),
    )
    logger.info("=" * 70)


if __name__ == "__main__":
    main()
