"""generate_users_with_swipes
============================

Generates users with global profiles and per-plan travel preferences.

This is a thin orchestrator.  All heavy lifting lives in sub-packages:
- ``data.synthetic.users.user_generator`` — User generation with personas
- ``data.synthetic.users.plan_generator`` — Travel plan generation with swipe cards
- ``data.synthetic.shared.config`` — Shared paths and constants
- ``data.synthetic.shared.personas`` — Persona definitions

ARCHITECTURE:
  - Users have GLOBAL traits (demographics, behavior patterns)
  - Travel plans have PLAN-SPECIFIC interests (travel_plan_onboarding_wants)
  - Null plans represent planless browsing (no swipe cards)

Output Files:
  users.csv:
    - user_id, global_persona, age, home_city, price_sensitivity
    - trip_frequency, card_swipe_enthusiasm, booking_rate

  travel_plans.csv:
    - plan_id, user_id, plan_persona, destination_city
    - travel_plan_onboarding_wants: pipe-separated tag names from swipe cards
    - negative_wants: pipe-separated rejected tags
    - explore_radius_km
    - is_null_plan: True for planless browsing entries

Usage::

    python -m data.synthetic.generate_users_with_swipes
    python -m data.synthetic.generate_users_with_swipes --n_users 500 --seed 123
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

from data.synthetic.users.user_generator import generate_users, save_users
from data.synthetic.users.plan_generator import generate_travel_plans, save_travel_plans
from data.synthetic.shared.config import PROCESSED_DIR

logging.basicConfig(
    level=logging.INFO,
    format="[%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)


def main(args=None):
    """Orchestrate user and travel plan generation."""
    parser = argparse.ArgumentParser(
        description="Generate synthetic users and travel plans with swipe card preferences."
    )
    parser.add_argument(
        "--n_users", type=int, default=1000,
        help="Number of users to generate (default: 1000)",
    )
    parser.add_argument(
        "--plans_per_user", type=int, nargs=2, default=[1, 3],
        help="Min and max plans per user (default: 1 3)",
    )
    parser.add_argument(
        "--null_plan_ratio", type=float, default=0.2,
        help="Fraction of plans that are null/planless (default: 0.2)",
    )
    parser.add_argument(
        "--seed", type=int, default=42,
        help="Random seed for reproducibility (default: 42)",
    )
    args = parser.parse_args(args)

    logger.info("=" * 60)
    logger.info("GENERATE USERS AND TRAVEL PLANS")
    logger.info("=" * 60)

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    # Step 1: Generate users
    logger.info("\n--- Step 1: Generating %d users ---", args.n_users)
    users_df = generate_users(n_users=args.n_users, seed=args.seed)
    save_users(users_df)
    logger.info("Saved users.csv (%d rows)", len(users_df))

    # Step 2: Generate travel plans
    logger.info("\n--- Step 2: Generating travel plans ---")
    plans_df = generate_travel_plans(
        users_df=users_df,
        plans_per_user=tuple(args.plans_per_user),
        null_plan_ratio=args.null_plan_ratio,
        seed=args.seed,
    )
    save_travel_plans(plans_df)
    logger.info("Saved travel_plans.csv (%d rows)", len(plans_df))

    # Summary
    n_null = plans_df["is_null_plan"].sum()
    n_active = len(plans_df) - n_null
    logger.info("\n" + "=" * 60)
    logger.info("GENERATION COMPLETE")
    logger.info("=" * 60)
    logger.info("Users: %d", len(users_df))
    logger.info("Travel plans: %d (%d active, %d null)", len(plans_df), n_active, n_null)
    logger.info("Output: %s", PROCESSED_DIR)
    logger.info("=" * 60)


if __name__ == "__main__":
    main()
