# Data Calibration

Calibrate synthetic data distributions to match real-world patterns.

## Overview

This module ensures synthetic data follows realistic distributions rather than uniform or simplistic patterns. Calibration involves:

1. **POI Statistics** — Feature distributions from real POI data
2. **Survey Data** — Validation against user behavior surveys
3. **Distribution Matching** — Adjust synthetic generation to match observed patterns

## [calibrate_poi_statistics.py](calibrate_poi_statistics.py)

Compute and cache POI feature statistics.

### Main Purpose

Analyze the real POI dataset to extract:
- Feature frequency distributions (how common are tags?)
- Feature correlations (which tags appear together?)
- Quality signal distributions
- Geographic patterns

This enables realistic synthetic POI usage patterns.

### Usage

```bash
python -m data.synthetic.calibration.calibrate_poi_statistics
```

Outputs:
- `poi_calibration.pkl` — Cached statistics used by feedback generation

### Implementation Notes

- Called once during data pipeline setup
- Results cached in `poi_calibration.pkl` for fast reuse
- Automatically loaded by feedback generator

## [load_survey.py](load_survey.py)

Load reference survey data for validation.

### Purpose

Load real user behavior surveys or similar reference datasets to:
- Validate that synthetic behavior patterns are realistic
- Compare synthetic rating distributions to real ratings
- Ensure booking rates, trip frequencies match observed data

### Key Functions

```python
from data.synthetic.calibration.load_survey import load_survey_data

survey_data = load_survey_data()
# Returns: DataFrame with reference user behaviors
```

## [survey_processor.py](survey_processor.py)

Process and analyze survey responses.

### Purpose

Extract insights from survey data:
- Booking rate statistics by user segment
- Preferred POI categories
- Price sensitivity distributions
- Trip frequency patterns

Used to validate that synthetic personas match real behavior.

### Example

```python
from data.synthetic.calibration.survey_processor import process_survey

stats = process_survey()
# Returns: {
#   "booking_rate_by_age": {...},
#   "top_poi_categories": [...],
#   "price_sensitivity": {...},
# }
```

## Cached Statistics

### poi_calibration.pkl

Pre-computed POI statistics including:
- Feature frequency (% of POIs with museum tag, etc.)
- Feature correlations (museum + art correlation, etc.)
- Quality metrics (average rating, booking rate by POI type)

**Used by:** `feedback_generator.py` to weight interactions realistically

### survey_calibration.pkl

Pre-computed survey statistics including:
- User booking rates by persona
- Trip frequency distributions
- Price sensitivity patterns
- Rating distributions

**Used by:** Validation and comparison against synthetic data

## Workflow

```
Real POI Data (deepfm_training_dataset.csv)
         ↓
[calibrate_poi_statistics.py]
         ↓
   poi_calibration.pkl (cached)
         ↓
[feedback_generator.py] uses calibration
         ↓
   Realistic synthetic feedback.csv
```

## Updating Calibration

When POI data changes:

```bash
# Recompute POI statistics
python -m data.synthetic.calibration.calibrate_poi_statistics

# Regenerate synthetic data with new calibration
python -m data.synthetic.generate_realistic_behavior --seed 42
```

## Integration Points

Calibration is used automatically by:
1. [../behavior/feedback_generator.py](../behavior/feedback_generator.py) — Uses POI statistics for rating simulation
2. Data validation pipeline — Compares synthetic vs. survey statistics

## Customization

To adjust calibration:

1. **Load survey data** — Place CSV/JSON in `data/processed/` or define in `load_survey.py`
2. **Adjust statistics** — Edit `calibrate_poi_statistics.py` to weight features differently
3. **Recompute calibration** — Run the calibration script
4. **Regenerate data** — Synthetic data automatically uses new calibration

## See Also

- [../behavior/feedback_generator.py](../behavior/feedback_generator.py) — Uses calibration for feedback generation
- [../shared/config.py](../shared/config.py) — Calibration directory paths
