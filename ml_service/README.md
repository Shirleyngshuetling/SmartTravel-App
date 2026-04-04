# ML Service - SmartTravel DeepFM Model Pipeline

Comprehensive machine learning pipeline for training a DeepFM recommendation model on synthetic user-POI interactions with real POI data.

## Quick Start

```bash
cd ml_service

# Run the complete pipeline (all steps)
bash main_pipeline.sh

# Run with specific options
bash main_pipeline.sh --skip-fetch          # Skip POI data fetching (use existing data)
bash main_pipeline.sh --skip-training       # Skip model training (use existing model)
```

The pipeline orchestrates **13 steps** from data fetching -> synthetic data generation -> model training -> evaluation.

### Production Retraining (Real User Data)

Once the app is live and you have real user interactions, retrain models on production data:

```bash
cd ml_service

# Run the retraining pipeline
bash retraining_pipeline.sh

# Run with specific options
bash retraining_pipeline.sh --skip-build         # Skip data building (reuse existing)
bash retraining_pipeline.sh --skip-finetune      # Skip DeepFM fine-tuning
bash retraining_pipeline.sh --synthetic_ratio 0.5  # Mix 50% synthetic + real data
```

The retraining pipeline orchestrates **5 steps** from building data from production DBs -> training XGBoost -> fine-tuning DeepFM -> tuning alpha.

---

## Directory Structure

```
ml_service/
├── README.md                               # This file
├── main_pipeline.sh                        # Initial setup: synthetic data -> train models
├── retraining_pipeline.sh                  # Production retraining: real data -> fine-tune models
│
├── data/                                   # Data pipeline
│   ├── data_fetch/                         # Fetch POI and runtime data
│   │   ├── training/                       # Training data (OSM, Wikidata, Google Places)
│   │   └── runtime/                        # Runtime context (weather, events)
│   │
│   ├── synthetic/                          # Synthetic data generation
│   │   ├── README.md                       # Detailed documentation
│   │   ├── generate_users_with_swipes.py  # Generate users and travel plans
│   │   ├── generate_realistic_behavior.py # Generate user-POI feedback
│   │   ├── shared/                         # Personas, config, vocabulary
│   │   ├── users/                          # User & plan generation
│   │   ├── behavior/                       # Feedback & rating simulation
│   │   └── calibration/                    # POI & survey calibration
│   │
│   ├── processed/                          # Generated datasets (git-ignored)
│   │   ├── deepfm_training_dataset.csv     # POI data (input)
│   │   ├── users.csv                       # Synthetic users (generated)
│   │   ├── travel_plans.csv                # Synthetic travel plans (generated)
│   │   ├── feedback.csv                    # User-POI interactions (generated)
│   │   └── user_feedback_place.csv         # Merged training data (generated)
│   │
│   └── merge_user_place_context.py        # Merge users + feedback + POIs
│
├── model/                                  # ML model layer (training & inference)
│   ├── README.md                           # Detailed documentation (all 4 models)
│   ├── deepfm_train.py                     # Train DeepFM (preference tower)
│   ├── deepfm_predict.py                   # DeepFM inference
│   ├── xgboost_train.py                    # Train XGBoost (behavioral tower)
│   ├── xgboost_predict.py                  # XGBoost inference
│   ├── ensemble_predict.py                 # Late-fusion ensemble (both towers)
│   ├── weighted_deepfm.py                  # Custom weighted embedding architecture
│   ├── tune_alpha.py                       # Tune ensemble alpha weight
│   ├── deepfm_evaluate.py                  # Evaluate DeepFM performance
│   ├── saved_models/                       # Trained model artifacts (git-ignored)
│   └── tests/                              # Model tests
│
├── app/                                    # Application layer (production inference)
│   ├── README.md                           # Detailed documentation
│   ├── main.py                             # FastAPI application & endpoints
│   ├── config.py                           # Centralized configuration (47 parameters)
│   ├── taxonomy.py                         # POI types, tag vocabularies, mappings
│   ├── feature_aggregator.py              # Behavioral feature computation
│   ├── services/                           # Business logic layer
│   │   ├── recommendation_service.py      # Core ranking & boosting
│   │   ├── user_service.py                # User data loading
│   │   ├── place_service.py               # POI data access
│   │   ├── tripbag_service.py             # Saved-place recommendations
│   │   └── weather_alert_service.py       # Weather-aware recommendations
│   ├── feature_store/                      # Behavioral feature aggregation
│   │   ├── event_processor.py             # Event accumulation with time decay
│   │   ├── scoring.py                     # Evidence-based scoring functions
│   │   ├── document_builder.py            # Feature document assembly
│   │   ├── poi_stats.py                   # Global POI statistics
│   │   └── cooccurrence.py                # Place co-occurrence analysis
│   └── utils/                              # Utility functions
│       ├── context_builder.py             # Runtime context generation
│       └── response_formatter.py          # Output formatting & sanitization
│
└── tests/                                  # ML pipeline & app tests

```

---

## Pipeline Overview

### Two Pipelines: Initial Setup vs. Production Retraining

The ML service has **two distinct pipelines** for different scenarios:

#### 1. **main_pipeline.sh** - Initial Setup (Synthetic Data)

**When to use:** First time setting up the service, or when you don't have production data yet.

**What it does:**
- Fetches POI data from OSM/Wikidata/Google Places
- Generates synthetic users with realistic personas
- Generates synthetic user-POI interactions
- Trains DeepFM and XGBoost models from scratch
- Tunes ensemble alpha weight

**Prerequisites:**
- POI data source (OSM, Wikidata, Google Places API keys)
- No need for production user data

**Output:** Initial trained models ready for deployment

#### 2. **retraining_pipeline.sh** - Production Retraining (Real Data)

**When to use:** App is live, you have real user interactions, and want to retrain on production data.

**What it does:**
- Builds training data from PostgreSQL (user profiles, places) + MongoDB (user events, interactions)
- Trains XGBoost on behavioral signals (new model, independent)
- Fine-tunes DeepFM on new data (incremental, frozen embeddings)
- Tunes ensemble alpha weight using NDCG metric

**Prerequisites:**
- PostgreSQL with user profiles and place data
- MongoDB with user_events and recommendation_logs
- Existing trained baseline models (from main_pipeline.sh)
- Real user interaction data

**Output:** Updated models trained on real production data

### Which Pipeline to Use?

| Scenario | Use |
|----------|-----|
| Setting up ML service for first time | `main_pipeline.sh` |
| Don't have production data yet | `main_pipeline.sh` |
| App is live with real users | Start with `main_pipeline.sh`, then switch to `retraining_pipeline.sh` |
| Want to retrain on real user behavior | `retraining_pipeline.sh` |
| Periodic model updates (weekly/monthly) | `retraining_pipeline.sh` |
| Developing/debugging individual components | Individual scripts in `data/`, `model/` |

### Main Entry Point: `main_pipeline.sh`

The **`main_pipeline.sh`** script is the starting point. It orchestrates all steps in the correct order, handles dependencies, and provides clear feedback.

Although each subdirectory has its own scripts and documentation for running components individually, **you should use `main_pipeline.sh` for initial setup**. Individual scripts are useful for:
- Development and debugging
- Running specific steps in isolation
- Understanding individual component behavior

Once deployed, use **`retraining_pipeline.sh`** to keep models fresh with real data.

### 13-Step Pipeline

```
┌─────────────────────────────────────────────────────────────┐
│ Step 1-4: Data Fetching (from OSM, Wikidata, Google)        │
└─────────────────────────────────────────────────────────────┘
                            |
┌─────────────────────────────────────────────────────────────┐
│ Step 5-7: Calibration (POI stats, survey data)              │
└─────────────────────────────────────────────────────────────┘
                            |
┌─────────────────────────────────────────────────────────────┐
│ Step 8-9: Synthetic Data Generation (users, feedback)       │
└─────────────────────────────────────────────────────────────┘
                            |
┌─────────────────────────────────────────────────────────────┐
│ Step 10: Data Merging (users + feedback + POIs)             │
└─────────────────────────────────────────────────────────────┘
                            |
┌─────────────────────────────────────────────────────────────┐
│ Step 11-12: Model Training & Evaluation (DeepFM)            │
└─────────────────────────────────────────────────────────────┘
                            |
┌─────────────────────────────────────────────────────────────┐
│ Step 13: Runtime Context Fetching (weather, events)         │
└─────────────────────────────────────────────────────────────┘
```

---

## Component Documentation

Each subdirectory has detailed documentation:

### Data Pipeline

- **[data/synthetic/README.md](data/synthetic/README.md)** - Comprehensive guide to synthetic data generation
  - User generation with global personas
  - Travel plan generation with swipe card simulation
  - User-POI feedback generation with survey calibration
  - Customize personas, behaviors, and distributions

- **[data/data_fetch/](data/data_fetch/)** - Fetch POI data from external sources
  - Training data: OpenStreetMap, Wikidata, Google Places
  - Runtime data: weather forecasts, event calendars

### Model Layer

- **[model/README.md](model/README.md)** - Complete guide to all recommendation models
  - **DeepFM** (Preference Tower) - Matches user preferences to POI features using deep factorization machines
  - **XGBoost** (Behavioral Tower) - Scores based on user engagement signals (dwell time, CTR, session patterns)
  - **Weighted DeepFM** - Custom architecture for modeling varying preference strengths
  - **Ensemble Predictor** - Late-fusion combining both towers (85% DeepFM + 15% XGBoost)
  - Training procedures for all four models
  - Hyperparameter tuning and customization
  - Inference pipelines and production deployment
  - Model evaluation and alpha tuning

### Application Layer

- **[app/README.md](app/README.md)** - Production application layer documentation
  - **FastAPI endpoints** for recommendations (feed, tripbag, weather alerts, etc.)
  - **Recommendation services** (event boosting, Thompson sampling, ensemble ranking)
  - **User & place services** (loading preferences, POI data access)
  - **Behavioral feature aggregation** (learning from user clickstream)
  - **Feature store** (event processing, scoring, co-occurrence analysis)
  - **Model integration & inference** (how DeepFM + XGBoost are used in production)
  - **Configuration & tuning** (47 parameters for customization)
  - **Context building** (weather, season, time of day for inference)

### Testing

- **[tests/](tests/)** - Unit and integration tests for all components (data, models, app)

---

## Architecture Overview

The ml_service has **three main layers**:

### 1. Data Layer (Training)
```
Raw POI Data -> Synthetic Data Generation -> Merged Training Data
  (OSM/Wikidata)    (users, plans, feedback)    (user_feedback_place.csv)
```

**What happens:** The pipeline generates training data using synthetic users and realistic interactions based on POI features.

### 2. Model Layer (Training -> Inference)
```
Training Data -> DeepFM (Preference Tower) + XGBoost (Behavioral Tower) -> Ensemble
                └─ Model artifacts saved to model/saved_models/
```

**What happens:** Two complementary models are trained independently, then fused at inference time with configurable alpha weight (default 0.85 DeepFM, 0.15 XGBoost).

### 3. Application Layer (Production)
```
User Request -> Load Models + Features -> Run Ensemble -> Rank POIs -> HTTP Response
               (app/main.py)         (DeepFM+XGBoost)
               
               Additional logic:
               • Event boosting (active events -> POI tags)
               • Thompson sampling (exploration vs exploitation)
               • Behavioral feature aggregation (learning from clicks)
               • Context awareness (weather, season, time)
```

**What happens:** The trained models are loaded at startup and used to rank POIs in real-time for user requests. The app layer also aggregates user behavior to learn preferences over time.

### End-to-End Flow

```
┌───────────────────────────────────────────────────────────┐
│ TRAINING PHASE (main_pipeline.sh steps 1-12)              │
├───────────────────────────────────────────────────────────┤
│ 1. Fetch POI data (OSM, Wikidata, Google)                 │
│ 2. Generate synthetic users with personas                 │
│ 3. Generate realistic user-POI interactions               │
│ 4. Merge users + feedback + POIs                          │
│ 5. Train DeepFM (preference tower)                        │
│ 6. Train XGBoost (behavioral tower)                       │
│ 7. Tune alpha weight (NDCG optimization)                  │
└───────────────────────────────────────────────────────────┘
                           |
┌────────────────────────────────────────────────────────────┐
│ MODEL ARTIFACTS SAVED                                      │
├────────────────────────────────────────────────────────────┤
│ • model/saved_models/deepfm_smarttravel_multilabel.pth     │
│ • model/saved_models/xgboost_behavioral.json               │
│ • model/saved_models/label_encoders_multilabel.pkl         │
│ • model/saved_models/dense_scaler_multilabel.pkl           │
└────────────────────────────────────────────────────────────┘
                           |
┌───────────────────────────────────────────────────────────┐
│ PRODUCTION PHASE (app/main.py running)                    │
├───────────────────────────────────────────────────────────┤
│ 1. Load models at startup (DeepFM + XGBoost)              │
│ 2. Listen for recommendation requests                     │
│ 3. For each request:                                      │
│    - Load user preferences (PostgreSQL)                   │
│    - Load learned features (MongoDB feature_store)        │
│    - Load behavioral signals (MongoDB recommendation_logs)│
│    - Run DeepFM tower (preference matching)               │
│    - Run XGBoost tower (behavioral signals)               │
│    - Fuse scores (0.85 * DeepFM + 0.15 * XGBoost)         │
│    - Apply event boost, Thompson sampling                 │
│    - Return ranked top-K POIs                             │
│ 4. Continuously aggregate user behavior                   │
│    - Process clicks, bookmarks, visits                    │
│    - Compute learned wants_* preferences                  │
│    - Update MongoDB feature_store                         │
└───────────────────────────────────────────────────────────┘
```

### Where to Look for What

| Task | Location |
|------|----------|
| Generate synthetic training data | `data/synthetic/README.md` |
| Train models | `model/README.md` |
| Production recommendations | `app/README.md` |
| Configure models or app | `app/config.py` or `model/training/config.py` |
| Understand how models are used | `app/services/recommendation_service.py` |
| Add new recommendation logic | `app/services/*.py` |
| Customize user personas | `data/synthetic/shared/personas.py` |
| Adjust model hyperparameters | `model/training/config.py` or `model/xgboost_config.py` |

---

## Prerequisites

### Python & Dependencies

```bash
# Create virtual environment
python3 -m venv ../.venv
source ../.venv/bin/activate

# Install dependencies
pip install -r ../requirements.txt
```

### POI Data

You need a POI dataset in `data/processed/deepfm_training_dataset.csv` with columns:
```
poi_id, name, latitude, longitude, address,
tag_museum, tag_restaurant, tag_cafe, ... (tag_* for each POI type),
cuisine_italian, cuisine_chinese, ... (cuisine_* for each cuisine),
popularity_score, destination_quality, osm_completeness, ...
```

Options:
1. **Use `main_pipeline.sh` with data fetching** (steps 1-4) - Automatically fetches from OSM/Wikidata
2. **Provide your own** - Place CSV in `data/processed/deepfm_training_dataset.csv`

### API Keys (Optional)

For runtime data fetching (weather, events), configure:
- `OPENWEATHER_API_KEY` - OpenWeather API
- `WIKIDATA_API_KEY` - Wikidata API 

in the project root directory `.env` file (copy from `.env.template`)

---

## Usage Examples

### Example 1: Run Full Pipeline

```bash
cd ml_service
bash main_pipeline.sh
```

This runs all 13 steps and generates:
- `data/processed/users.csv` - 10,000 synthetic users
- `data/processed/travel_plans.csv` - ~15,000-25,000 travel plans
- `data/processed/feedback.csv` - ~150,000+ user-POI interactions
- `model/saved_models/deepfm_*.pth` - Trained DeepFM (preference tower) model
- `model/saved_models/xgboost_behavioral.json` - Trained XGBoost (behavioral tower) model
- `model/saved_models/*_encoders.pkl`, `*_scaler.pkl` - Feature preprocessing artifacts
- Both models automatically fused in ensemble with alpha=0.85 weight

### Example 2: Skip Data Fetching (Use Existing POI Data)

```bash
cd ml_service
bash main_pipeline.sh --skip-fetch
```

Useful if you already have POI data in `data/processed/deepfm_training_dataset.csv`.

### Example 3: Skip Training (Keep Existing Model)

```bash
cd ml_service
bash main_pipeline.sh --skip-training
```

Regenerates synthetic data but keeps the trained model.

### Example 4: Run Individual Components

While `main_pipeline.sh` is recommended, you can run individual steps:

```bash
cd ml_service

# Generate synthetic data only
python data/synthetic/generate_users_with_swipes.py
python data/synthetic/generate_realistic_behavior.py

# Train model only (assumes data already exists)
python model/deepfm_train.py

# Evaluate model
python model/deepfm_evaluate.py
```

See **[data/synthetic/README.md](data/synthetic/README.md)** and **[model/README.md](model/README.md)** for component-specific customization.

---

## Output Files

After running `main_pipeline.sh`, you'll have:

### Data Files (`data/processed/`)

| File | Purpose | Records |
|------|---------|---------|
| `deepfm_training_dataset.csv` | POI features (input) | ~10,000-50,000 POIs |
| `users.csv` | Synthetic users | 10,000 users |
| `travel_plans.csv` | Travel plans with preferences | ~15,000-25,000 plans |
| `feedback.csv` | User-POI interactions | ~150,000-250,000 interactions |
| `user_feedback_place.csv` | Merged training data | ~150,000-250,000 records |

### Model Files (`model/saved_models/`)

| File | Purpose |
|------|---------|
| **DeepFM (Preference Tower)** | |
| `deepfm_smarttravel_multilabel.pth` | Trained model weights |
| `label_encoders_multilabel.pkl` | Feature encoders for categorical features |
| `dense_scaler_multilabel.pkl` | Feature scaler for dense features |
| `model_config_multilabel.pkl` | Model architecture configuration |
| **XGBoost (Behavioral Tower)** | |
| `xgboost_behavioral.json` | Trained XGBoost booster model |
| `xgboost_feature_names.pkl` | Ordered list of behavioral features |
| **Ensemble** | |
| (Uses both DeepFM + XGBoost files above with configurable alpha weight) | |

---

## Customization

### Modify Synthetic Data Generation

See **[data/synthetic/README.md](data/synthetic/README.md)** for:
- Customizing user personas (demographics, behavior)
- Customizing plan personas (trip interests, exploration radius)
- Adjusting user preferences and booking rates
- Controlling null-plan probability
- Changing interaction counts per plan

### Modify Model Training

See **[model/README.md](model/README.md)** for:
- **DeepFM**: Adjusting architecture, hyperparameters, feature engineering
- **XGBoost**: Tuning tree depth, learning rate, number of estimators
- **Weighted Embeddings**: Customizing preference strength modeling
- **Ensemble**: Tuning alpha weight via NDCG optimization
- Fine-tuning on new data without full retraining

### Modify Data Fetching

See **[data/data_fetch/](data/data_fetch/)** for:
- Changing OSM query filters
- Adding new POI data sources
- Modifying feature extraction

---

## Troubleshooting

### "POI dataset not found at data/processed/deepfm_training_dataset.csv"

**Solution:** Run `bash main_pipeline.sh` (which includes data fetching) or provide your own POI data in `data/processed/deepfm_training_dataset.csv`.

### "No Python interpreter found"

**Solution:** Ensure Python 3.8+ is installed and either:
1. Activate a virtual environment: `source ../.venv/bin/activate`
2. Or have `python3` in your PATH

### Model training is slow

**Solution:** 
1. Reduce dataset size by editing `data/synthetic/generate_users_with_swipes.py` (change `n=10000`)
2. Use `--skip-fetch` to reuse existing POI data
3. Check GPU availability (model uses GPU if available)

### Different results on each run

**Solution:** Pipeline uses random seeds (seed=42 by default) for reproducibility. If you're getting different results, check:
1. POI data is stable (same `deepfm_training_dataset.csv`)
2. No code changes to persona definitions
3. Python/NumPy versions are consistent

---

## Development Workflow

### For Quick Iteration on Synthetic Data

```bash
cd ml_service

# Step 1: Generate users and plans (fast)
python data/synthetic/generate_users_with_swipes.py

# Step 2: Generate feedback (slower, but cached POI stats)
python data/synthetic/generate_realistic_behavior.py

# Step 3: Merge and train model
python data/merge_user_place_context.py
python model/deepfm_train.py
```

### For Tuning Model Hyperparameters

```bash
cd ml_service

# Retrain DeepFM (preference tower)
python model/deepfm_train.py

# Retrain XGBoost (behavioral tower)
python model/xgboost_train.py

# Tune ensemble alpha weight (NDCG-based optimization)
python model/tune_alpha.py --alpha_range 0.5 0.95 --step 0.05

# Evaluate both models
python model/deepfm_evaluate.py
```

### For Testing Data Generation

```bash
cd ml_service/data/synthetic

# Run individual component tests
pytest tests/ -v
```

---

## See Also

- **[model/README.md](model/README.md)** - Complete guide to all recommendation models (DeepFM, XGBoost, Weighted, Ensemble)
- **[app/README.md](app/README.md)** - Application layer documentation (how models are used in production)
- **[data/synthetic/README.md](data/synthetic/README.md)** - Detailed synthetic data generation guide
- **[app/taxonomy.py](app/taxonomy.py)** - POI types, tag vocabularies, city coordinates

