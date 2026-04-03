"""
SmartTravel - User & Travel Plan Generator with Swipe Card Simulation
----------------------------------------------------------------------
Generates users with global profiles and per-plan travel preferences.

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
    - travel_plan_onboarding_wants: pipe-separated tag names from swipe cards (per-plan, binary)
    - negative_wants: pipe-separated rejected tags (used by rating simulation, not a model feature)
    - explore_radius_km
    - is_null_plan: True for planless browsing entries

Learned preferences (learned_general_wants, learned_plan_wants) are computed
by generate_realistic_behavior.py from interaction data, not generated here.
"""

import sys
from pathlib import Path
from typing import Tuple

import pandas as pd

# Ensure project root is importable
BASE_DIR = Path(__file__).resolve().parents[2]
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from data.synthetic.shared.config import PROCESSED_DIR
from data.synthetic.users.user_generator import generate_users
from data.synthetic.users.plan_generator import generate_travel_plans


# ==========================================================
# Combined Generation (backward compatibility alias)
# ==========================================================
def generate_users_with_swipe_preferences(n: int = 10000) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """Generate both users and travel plans.

    Parameters
    ----------
    n : int
        Number of users to generate.

    Returns
    -------
    tuple
        (users_df, plans_df)
    """
    users_df = generate_users(n_users=n)
    plans_df = generate_travel_plans(users_df)
    return users_df, plans_df


# ==========================================================
# Entry Point
# ==========================================================
if __name__ == "__main__":
    users_df, plans_df = generate_users_with_swipe_preferences(n=10000)

    # Save users
    users_path = PROCESSED_DIR / "users.csv"
    users_df.to_csv(users_path, index=False)
    print(f"\n[SUCCESS] Saved users → {users_path}")

    # Save travel plans
    plans_path = PROCESSED_DIR / "travel_plans.csv"
    plans_df.to_csv(plans_path, index=False)
    print(f"[SUCCESS] Saved travel plans → {plans_path}")

    # Summary statistics
    print("\n" + "=" * 60)
    print("GENERATION SUMMARY")
    print("=" * 60)

    print(f"\nUsers: {len(users_df)}")
    print("  Global persona distribution:")
    for persona, count in users_df["global_persona"].value_counts().items():
        print(f"    {persona}: {count} ({count/len(users_df)*100:.1f}%)")

    print(f"\nTravel Plans: {len(plans_df)}")
    print(f"  Average plans per user: {len(plans_df) / len(users_df):.2f}")

    null_plans = plans_df["is_null_plan"].sum() if "is_null_plan" in plans_df.columns else 0
    print(f"  Null plans (planless browsing): {null_plans} ({null_plans/len(plans_df)*100:.1f}%)")

    users_with_null = plans_df[plans_df["is_null_plan"] == True]["user_id"].nunique()
    print(f"  Users with null plan: {users_with_null}/{len(users_df)} ({users_with_null/len(users_df)*100:.1f}%)")

    print("  Plan persona distribution:")
    for persona, count in plans_df["plan_persona"].value_counts().items():
        print(f"    {persona}: {count} ({count/len(plans_df)*100:.1f}%)")

    active_plans = plans_df[plans_df["is_null_plan"] == False]
    if len(active_plans) > 0:
        print("\n  Sample active travel plan:")
        sample = active_plans.iloc[0]
        print(f"    Plan ID: {sample['plan_id']}")
        print(f"    User: {sample['user_id']}")
        print(f"    Plan Persona: {sample['plan_persona']}")
        print(f"    Destination: {sample['destination_city']}")
        wants = sample['travel_plan_onboarding_wants'][:80] if sample['travel_plan_onboarding_wants'] else "(empty)"
        print(f"    Onboarding Wants: {wants}...")

    null_plan_samples = plans_df[plans_df["is_null_plan"] == True]
    if len(null_plan_samples) > 0:
        print("\n  Sample null plan (planless browsing):")
        sample = null_plan_samples.iloc[0]
        print(f"    Plan ID: {sample['plan_id']}")
        print(f"    User: {sample['user_id']}")
        print(f"    Is Null Plan: True")
        print(f"    Onboarding Wants: (empty — learned_general_wants computed from behavior)")
