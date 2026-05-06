# ML Service Models

Comprehensive guide to the four models in the SmartTravel recommendation system: **DeepFM**, **XGBoost**, **Weighted DeepFM**, and the **Ensemble**.

---

## Overview

The recommendation system uses a **late-fusion ensemble** combining two complementary towers:

```
┌─────────────────────────────────────────────────────────────────┐
│ User-POI Features (tags, preferences, context)                  │
└──────────────────────┬──────────────────────────────────────────┘
                       │
        ┌──────────────┴──────────────┐
        |                             |
   ┌────────────┐                   ┌─────────┐
   │ DeepFM     │                   │ XGBoost │
   │ Tower 1    │                   │ Tower 2 │
   │ (Tags &    │                   │(Behavior│
   │Preferences)|                   │Signals) │
   └────┬───────┘                   └────┬────┘
        │                                │
        └──────────────┬─────────────────┘
                       |
        final_score = 0.85 * deepfm + 0.15 * xgboost
                       |
              Ranked Recommendations
```

**Key Insight**: 
- **DeepFM** (0.85 weight) - Matches user preferences to POI features (tags, cuisine, onboarding)
- **XGBoost** (0.15 weight) - Captures behavioral signals (dwell time, CTR, engagement patterns)
- Together they provide both preference-based and behavior-based recommendations

---

## Model 1: DeepFM (Preference Tower)

### Purpose

DeepFM learns to match **user preferences** to **POI features**. It's designed for categorical/sparse features:
- User `wants_*` features (onboarding preferences, learned preferences)
- POI `tag_*` features (museum, restaurant, cafe, etc.)
- POI `cuisine_*` features (italian, chinese, vegetarian, etc.)
- Feature engineering outputs (tag_match_ratio, weighted_match_score, etc.)

### Architecture

```
Input Features (sparse + dense)
  |
┌─────────────────────────────────┐
│  Linear Factorization Machine   │ <- First-order interactions
│  (field-aware with FM)          │
└────────────┬────────────────────┘
             │
             ├────────────────────────────────┐
             |                                |
   ┌──────────────────┐        ┌──────────────────────┐
   │  FM Part (DNN)   │        │   Deep Part (DNN)    │
   │  Hidden Units    │        │   Deep Layers (3-4)  │
   │  (128, 64, 32)   │        │   with Dropout       │
   └────────┬─────────┘        └──────────┬───────────┘
            │                             │
            └──────────────┬──────────────┘
                           |
                     Output (1-5 score)
```

### Key Components

#### Input Features

**Sparse Features** (embeddings):
- `travel_plan_onboarding_wants` - User's swipe card preferences (8 values)
- `learned_general_wants` - User's learned preferences from behavior (~20-30 values)
- `learned_plan_wants` - Plan-specific learned preferences (~10-20 values)
- POI tags: `tag_museum`, `tag_restaurant`, `tag_cafe`, ... (30 tags)
- POI cuisine: `cuisine_italian`, `cuisine_chinese`, ... (20+ cuisines)

**Dense Features** (no embedding):
- `tag_match_ratio` - % of user wants that match POI tags
- `weighted_match_score` - Weighted preference-tag match
- `poi_popularity_score` - POI quality metric (0-100)
- `poi_destination_quality` - Destination quality index
- `osm_completeness` - Data completeness score
- `user_age` - User age (continuous)
- `user_price_sensitivity` - Price preference (1-5)

#### Custom Architecture: WeightedDeepFM

The standard DeepFM treats all tags in a multi-hot field equally. Our **WeightedDeepFM** extends this:

```python
# Standard DeepFM pooling:
embedding = mean([museum_emb, cafe_emb, restaurant_emb])  # Equal weight

# WeightedDeepFM pooling:
embedding = weighted_mean(
    [museum_emb, cafe_emb, restaurant_emb],
    weights=[0.95, 0.15, 0.05]  # Strength of each preference
)
```

**Files:**
- [weighted_deepfm.py](weighted_deepfm.py) - Custom WeightedDeepFM class
- [weighted_embedding.py](weighted_embedding.py) - Weighted VarLen pooling layers

### Training

**Script:** [deepfm_train.py](deepfm_train.py)

```bash
cd ml_service
python deepfm_train.py
```

**Hyperparameters** (configurable in [training/config.py](training/config.py)):
- Learning rate: `1e-3`
- Batch size: `256`
- DNN hidden units: `(128, 64, 32)`
- Dropout: `0.5`
- Epochs: `50` with early stopping

**Input Data:**
- `data/processed/user_feedback_place.csv` - Merged user, feedback, and POI data
- Auto-split: 80% train, 20% validation

**Output Artifacts:**
```
model/saved_models/
├── deepfm_smarttravel_multilabel.pth      # Model weights
├── label_encoders_multilabel.pkl          # Feature encoders
├── dense_scaler_multilabel.pkl            # Feature scaler
└── model_config_multilabel.pkl            # Architecture config
```

### Inference

**Script:** [deepfm_predict.py](deepfm_predict.py)

```python
from model.deepfm_predict import DeepFMPredictor

predictor = DeepFMPredictor()
scores = predictor.predict_batch(candidates_df, context_features)
# Returns: array of scores (1-5 scale) for each POI
```

**Inference Process:**
1. Load trained model, encoders, scaler
2. For each user-POI pair:
   - Encode categorical features
   - Scale dense features
   - Feed through model
   - Output score (1.0-5.0)

**Performance:**
- Batch inference for 10,000 POIs: ~100-200ms (GPU)
- Single POI inference: ~1-2ms

---

## Model 2: XGBoost (Behavioral Tower)

### Purpose

XGBoost learns to predict scores from **user behavioral signals** that DeepFM cannot model:
- Dwell time on POI details
- Click-through rate (CTR) for category
- Session engagement patterns
- Planning intensity (how many plans the user creates)
- Return rate (user visits same POI type repeatedly)

### Architecture

Gradient-boosted decision trees:
```
Input: Behavioral features
  |
[Tree 1] Split on dwell_time_sec
  ├─ High dwell -> positive leaf
  └─ Low dwell -> negative leaf
  |
[Tree 2] Split on user_ctr_avg
  ├─ High CTR -> positive leaf
  └─ Low CTR -> negative leaf
  |
... (500+ trees) ...
  |
Score = sum of all tree outputs
```

### Key Components

#### Input Features

**Behavioral Features** (from recommendation logs / MongoDB):
- `user_dwell_time_sec` - Avg seconds user spends on POI details
- `category_ctr_pct` - User's CTR for the POI's category
- `user_ctr_avg` - User's overall CTR across all categories
- `user_session_engagement` - Engagement level in session
- `user_planning_intensity` - How often user creates plans
- `user_return_rate_pct` - % of re-visits to same category
- `poi_category_age_affinity` - How well category matches user age
- `poi_category_price_affinity` - How well category matches price sensitivity
- `engagement_variance` - Variability in engagement

**No sparse features** - XGBoost works with continuous signals only.

#### Feature Configuration

**Single source of truth:** [xgboost_config.py](xgboost_config.py)

```python
ALL_FEATURES = [
    'user_dwell_time_sec',
    'category_ctr_pct',
    'user_ctr_avg',
    # ... more features
]
LABEL_COL = 'feedback_score'
```

Both training and alpha tuning scripts import from this config, so adding/removing features propagates automatically.

### Training

**Script:** [xgboost_train.py](xgboost_train.py)

```bash
cd ml_service
python xgboost_train.py
```

**Hyperparameters:**
- `n_estimators`: `500` (number of trees)
- `max_depth`: `5`
- `learning_rate`: `0.1`
- `subsample`: `0.8`
- `colsample_bytree`: `0.8`

**Input Data:**
- `data/processed/xgboost_training_data.csv` - Behavioral features extracted from recommendation logs
- Auto-split: 80% train (chronological per-user), 20% validation

**Output Artifacts:**
```
model/saved_models/
├── xgboost_behavioral.json            # Model booster
└── xgboost_feature_names.pkl          # Ordered feature list
```

### Inference

**Script:** [xgboost_predict.py](xgboost_predict.py)

```python
from model.xgboost_predict import XGBoostPredictor

predictor = XGBoostPredictor()
scores = predictor.predict_batch(behavioral_df)
# Returns: array of scores (1-5 scale) for each POI
```

**Performance:**
- Batch inference for 10,000 POIs: ~50-100ms
- Single POI inference: ~0.5-1ms (very fast)

---

## Model 3: Weighted Embedding Enhancement

### Purpose

Improve DeepFM's ability to model varying preference strengths within a user's preference list.

### Problem Solved

Standard multi-hot embeddings treat all tags equally:
```
user wants = ["museum", "cafe", "restaurant"]
embeddings = [museum_emb, cafe_emb, restaurant_emb]
pooled = mean(embeddings)  # All weighted equally
```

But user preferences have different strengths:
```
user_learned_wants = ["museum", "cafe", "restaurant"]
user_learned_weights = [0.95, 0.15, 0.05]  # Different strengths!
```

### Solution

**WeightedDeepFM** pools embeddings by preference strength:

```python
weighted_emb = (museum_emb * 0.95 + cafe_emb * 0.15 + restaurant_emb * 0.05) / (0.95 + 0.15 + 0.05)
```

### Implementation Details

**Files:**
- [weighted_deepfm.py](weighted_deepfm.py) - Main model class
- [weighted_embedding.py](weighted_embedding.py) - Custom pooling layers

**Key Features:**
1. **Automatic Weight Resolution** - Looks for columns like `{feature}_weights`
2. **FM Compatibility** - Returns embeddings in correct shape for FM interactions
3. **Graceful Fallback** - Uses unweighted pooling if weights not provided
4. **Semantic Mapping** - Understands variations like `learned_general_wants` - `learned_general_weights`

**Training Integration:**
- Used automatically by [deepfm_train.py](deepfm_train.py)
- No separate training required
- Weights come from behavioral aggregation (MongoDB `feature_store`)

---

## Model 4: Ensemble Predictor

### Purpose

Combine DeepFM and XGBoost scores into a single recommendation score.

### Architecture

**Late-Fusion Ensemble** (not early-fusion):

```
final_score = alpha * deepfm_score + (1 - alpha) * xgboost_score
```

**Why late-fusion?**
1. **Independent updates** - Retrain one model without retraining the other
2. **Graceful degradation** - If XGBoost fails, DeepFM still works
3. **Per-tower interpretability** - Debug which tower is influencing recommendations
4. **Flexible weighting** - Adjust `alpha` without retraining

### Configuration

**Default weights:**
- `alpha = 0.85` - DeepFM gets 85% weight
- `1 - alpha = 0.15` - XGBoost gets 15% weight

**Tuning:** Use [tune_alpha.py](tune_alpha.py) to find optimal alpha using NDCG metric.

```bash
python tune_alpha.py --alpha_range 0.5 0.95 --step 0.05
# Outputs: optimal alpha for your dataset
```

### Implementation

**Script:** [ensemble_predict.py](ensemble_predict.py)

```python
from model.ensemble_predict import EnsemblePredictor

ensemble = EnsemblePredictor(alpha=0.85)
results = ensemble.rank_candidates(
    user_info=user_dict,
    candidates_df=candidates,
    behavioral=behavioral_features,
    context=context_dict
)
# Returns: ranked POIs with DeepFM + XGBoost scores + final score
```

### Class: EnsemblePredictor

```python
class EnsemblePredictor:
    def __init__(self, alpha: float = 0.85):
        """Load both sub-predictors."""
        
    def rank_candidates(self, user_info, candidates_df, 
                       behavioral, context) -> pd.DataFrame:
        """Run both towers and fuse results.
        
        Returns: DataFrame with columns:
          - poi_id
          - deepfm_score (1-5)
          - xgboost_score (1-5, or fallback 2.0)
          - final_score (1-5)
          - rank
        """
```

### XGBoost Score Fallback

If a POI has no behavioral data (user hasn't interacted), XGBoost score defaults to:
```python
XGB_SCORE_FALLBACK = 2.0  # Below midpoint (3.0)
```

This prevents cold-start POIs from getting inflated scores.

---

## Training Pipeline

### Full Training (from scratch)

```bash
cd ml_service

# Step 1: Generate/prepare data (in main pipeline)
bash main_pipeline.sh --skip-training

# Step 2: Train DeepFM
python deepfm_train.py

# Step 3: Train XGBoost
python xgboost_train.py

# Step 4: Tune ensemble alpha (optional)
python tune_alpha.py

# Step 5: Evaluate both models
python deepfm_evaluate.py
```

### Fine-tuning

If you have new user feedback, fine-tune DeepFM without full retraining:

```bash
python deepfm_finetune.py --data data/processed/new_feedback.csv --epochs 5
```

---

## Inference Pipeline

### In the Application

The [app/](../app/) layer loads the ensemble at startup and uses it for all recommendations.

```python
# In app/main.py
from model.ensemble_predict import EnsemblePredictor

predictor = EnsemblePredictor(alpha=0.85)  # Global singleton

@app.post("/api/feed/recommended")
async def get_recommendations(request: RecommendationRequest):
    # Load user preferences
    user = load_user(request.user_id)
    
    # Get candidate POIs
    candidates = prepare_candidates(request.location, request.city)
    
    # Get behavioral signals
    behavioral = load_behavioral_features(request.user_id)
    
    # Rank with ensemble
    ranked = predictor.rank_candidates(
        user, candidates, behavioral, context
    )
    
    return format_response(ranked[:10])
```

### Single POI Inference

For A/B testing or debugging:

```python
from model.deepfm_predict import DeepFMPredictor
from model.xgboost_predict import XGBoostPredictor

deepfm = DeepFMPredictor()
xgb = XGBoostPredictor()

# DeepFM score (preference match)
df_score = deepfm.predict_single(user_features, poi_features)

# XGBoost score (behavioral signal)
xgb_score = xgb.predict_single(behavioral_features)

# Ensemble score
final = 0.85 * df_score + 0.15 * xgb_score
```

---

## Customization & Tuning

### Adjust DeepFM Architecture

Edit [training/config.py](training/config.py):

```python
@dataclass
class DeepFMConfig:
    learning_rate: float = 1e-3          # <- Adjust for convergence speed
    batch_size: int = 256                # <- Adjust for memory
    dnn_hidden_units: tuple = (128, 64, 32)  # <- Add/remove layers
    dropout_rate: float = 0.5            # <- Regularization
    epochs: int = 50                     # <- Training time
```

Then retrain:
```bash
python deepfm_train.py
```

### Adjust XGBoost Hyperparameters

Edit [xgboost_train.py](xgboost_train.py):

```python
params = {
    'n_estimators': 500,          # <- More trees = slower but better
    'max_depth': 5,               # <- Deeper = more complex
    'learning_rate': 0.1,         # <- Lower = slower but more stable
    'subsample': 0.8,             # <- Row sampling
    'colsample_bytree': 0.8,      # <- Column sampling
}
```

Then retrain:
```bash
python xgboost_train.py
```

### Adjust Ensemble Weight

Change alpha in [app/config.py](../app/config.py):

```python
DEFAULT_ALPHA = 0.85  # <- Change to favor XGBoost (lower) or DeepFM (higher)
```

Or tune automatically:
```bash
python tune_alpha.py --alpha_range 0.5 0.95 --step 0.05
```

### Add/Remove Features

**For DeepFM:**
1. Add column to training data CSV
2. Update feature list in [training/deepfm_common.py](training/deepfm_common.py)
3. Retrain: `python deepfm_train.py`

**For XGBoost:**
1. Add column to `xgboost_training_data.csv`
2. Update `ALL_FEATURES` in [xgboost_config.py](xgboost_config.py)
3. Retrain: `python xgboost_train.py`

---

## Model Evaluation

### DeepFM Evaluation

```bash
python deepfm_evaluate.py
```

Generates:
- RMSE (regression error)
- MAE (mean absolute error)
- R² score
- Correlation with ground truth
- Prediction distribution plots

### Alpha Tuning (NDCG-based)

```bash
python tune_alpha.py --alpha_range 0.5 0.95 --step 0.05
```

Tests each alpha on validation data, returns alpha with best NDCG@10.

### Cross-Model Comparison

```bash
# DeepFM-only scores
python deepfm_evaluate.py --save_scores deepfm_scores.pkl

# XGBoost-only scores
python xgboost_train.py --save_scores xgboost_scores.pkl

# Compare RMSE, correlation, ranking quality
python -c "
import pickle
with open('deepfm_scores.pkl') as f: df = pickle.load(f)
with open('xgboost_scores.pkl') as f: xgb = pickle.load(f)
print(f'DeepFM RMSE: {df[\"rmse\"]}')
print(f'XGBoost RMSE: {xgb[\"rmse\"]}')
print(f'Correlation: {df[\"scores\"].corr(xgb[\"scores\"])}')
"
```

---

## Model Versioning & Deployment

### Artifact Organization

```
model/saved_models/
├── deepfm_smarttravel_multilabel.pth        # v1
├── deepfm_smarttravel_multilabel.v2.pth     # v2 after retraining
├── label_encoders_multilabel.pkl            # Encoders (same for all DeepFM versions)
├── xgboost_behavioral.json                  # Latest XGBoost
├── xgboost_behavioral.v2.json               # Previous version
└── xgboost_feature_names.pkl                # Feature list
```

### Loading Specific Model Versions

```python
from model.deepfm.model_loader import load_model

# Load latest
model = load_model()

# Load specific version
model = load_model(version="v2")
```

### Backward Compatibility

- Feature encoders + scalers must match model version
- If you retrain DeepFM, also regenerate encoders: `python deepfm_train.py --overwrite_encoders`
- XGBoost is independent and can be upgraded without affecting DeepFM

---

## Troubleshooting

### Model Training Issues

| Problem | Cause | Solution |
|---------|-------|----------|
| CUDA out of memory | Batch size too large | Reduce `batch_size` in config |
| Poor RMSE | Underfitting | Add DNN layers, increase epochs |
| Val loss increases | Overfitting | Increase dropout, reduce batch size |
| Features not used | Encoding issue | Check [deepfm_common.py](training/deepfm_common.py) for missing features |

### Inference Issues

| Problem | Cause | Solution |
|---------|-------|----------|
| Model file not found | Path mismatch | Check [training/paths.py](training/paths.py) |
| Feature count mismatch | Data schema changed | Ensure input CSV has same columns as training |
| Score out of range (not 1-5) | Scaler missing | Regenerate `dense_scaler_multilabel.pkl` |
| Ensemble falls back to DeepFM | XGBoost file missing | Run `python xgboost_train.py` |

---

## See Also

- **[../README.md](../README.md)** - Main ML service documentation
- **[../app/README.md](../app/README.md)** - Application layer (where models are used)
- **[../data/synthetic/README.md](../data/synthetic/README.md)** - Synthetic data generation
- **[training/config.py](training/config.py)** - DeepFM hyperparameters
- **[xgboost_config.py](xgboost_config.py)** - XGBoost feature definitions

