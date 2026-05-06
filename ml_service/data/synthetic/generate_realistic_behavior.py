"""
SmartTravel - Realistic UK Travel Behavior Simulator
-----------------------------------------------------

Generates structured synthetic user interactions for DeepFM model training.

This module creates realistic user-POI interaction data by:
  - Using actual POI features from deepfm_training_dataset.csv
    (tag_*, cuisine_*, popularity_score, etc.)
  - Matching user wants_* preferences with POI tag_* features
  - Incorporating POI quality signals in rating calculation
    (destination_quality, osm_completeness, Wikipedia metrics)
  - Applying context-aware scoring (weather, season, time of day, distance)
  - Supporting optional survey calibration for realistic behavior patterns

Output Files:
    feedback.csv: DeepFM training data containing user-POI interactions

Required Input Files:
    deepfm_training_dataset.csv: POI data with tag_* features
    users.csv: User data with wants_* features (from generate_users_with_swipes.py)

Optional Input Files:
    poi_calibration.pkl: POI statistics calibration
    survey_calibration.pkl: User behavior calibration from survey responses
"""

import sys
from pathlib import Path

# Ensure project root is importable
BASE_DIR = Path(__file__).resolve().parents[2]
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from data.synthetic.behavior.feedback_generator import generate_realistic_behavior
from data.synthetic.shared.config import OUTPUT_FEEDBACK


# ==========================================================
# Entrypoint
# ==========================================================
if __name__ == "__main__":
    feedback_df = generate_realistic_behavior()

    print("\n[SUCCESS] DeepFM training data generation complete!")
    print(f"          Output: {OUTPUT_FEEDBACK}")
    print("\nNext Steps:")
    print("  1. Review feedback.csv for data quality")
    print("  2. Run merge: python data/merge_user_place_context.py")
    print("  3. Run DeepFM training: python model/deepfm_train.py")
    print("  4. Evaluate model performance")
    print("\n" + "=" * 70)
