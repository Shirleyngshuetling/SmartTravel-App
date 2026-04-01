# ML Service - Model Module Documentation

## Overview

The `model/` directory contains the full machine-learning pipeline for the SmartTravel recommendation service. It implements a **late-fusion ensemble** of two complementary models:

- **DeepFM** (preference/tag-matching tower): a deep factorisation machine that learns to match user preferences (onboarding tags, learned tags, cuisine preferences) to POI attributes.
- **XGBoost** (behavioural tower): a gradient-boosted tree model that exploits continuous behavioural signals (dwell times, CTRs, session patterns) that DeepFM is not designed to handle.

At inference time, both towers are run independently and their scores are fused by a configurable weight:

```
final_score = alpha * deepfm_score + (1 - alpha) * xgboost_score
```

All predicted scores are on a 1-5 scale, aligned with the feedback rating stored in `recommendation_logs`.

---

## Directory Structure

```
model/
  utils.py                  # Shared path constants, seed helper, chronological split
  xgboost_config.py         # Single source of truth for XGBoost feature lists
  xgboost_train.py          # XGBoost training script
  xgboost_predict.py        # XGBoost inference wrapper
  deepfm_train.py           # DeepFM training script
  deepfm_predict.py         # DeepFM inference wrapper (facade)
  deepfm_evaluate.py        # Standalone DeepFM evaluation
  deepfm_finetune.py        # DeepFM fine-tuning on new data
  ensemble_predict.py       # Late-fusion ensemble
  tune_alpha.py             # Alpha sweep using NDCG
  weighted_deepfm.py        # Custom WeightedDeepFM model class
  weighted_embedding.py     # Weighted VarLen pooling layers
  deepfm/
    model_loader.py         # Artifact loading and model construction
    feature_encoder.py      # Feature encoding for single and batch inference
    tag_matcher.py          # On-the-fly tag-matching feature computation
  training/
    paths.py                # Centralised file path constants
    config.py               # DeepFM hyperparameter dataclasses
    deepfm_common.py        # Shared training utilities (vocab, feature building)
  saved_models/             # Serialised model artifacts (not version-controlled)
```

---

## Shared Utilities (`utils.py`)

Provides global path resolution, reproducibility helpers, and the data-splitting strategy used across all training scripts.

### Path Constants

| Export | Value | Description |
|---|---|---|
| `ROOT` | `ml_service/` | Project root |
| `DATA_DIR` | `ml_service/data/` | Data directory |
| `MODEL_DIR` | `ml_service/model/` | Model directory |

---

### `seed_everything(seed: int = 42) -> None`

Sets random seeds across Python, NumPy, PyTorch (CPU and CUDA), and the `PYTHONHASHSEED` environment variable to ensure reproducible results.

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `seed` | `int` | `42` | Seed value applied to all RNG sources |

---

### `chronological_user_split(df, train_frac=0.8) -> tuple[DataFrame, DataFrame]`

Performs a per-user chronological train/tune split. For each user, interactions are sorted by `time_window` (coarse date bucket) and by the millisecond timestamp embedded in `rec_id`. The first `train_frac` of each user's interactions go to the training set; the remainder form the tuning set.

Users with fewer than 2 interactions are placed entirely in training (not enough signal to tune on).

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `df` | `pd.DataFrame` | required | Must contain `user_id`, `time_window`, `rec_id` columns |
| `train_frac` | `float` | `0.8` | Fraction of each user's interactions to use for training |

**Returns**

`tuple[pd.DataFrame, pd.DataFrame]` - `(train_df, tune_df)`

**Design note**: This prevents data leakage by ensuring the model never trains on interactions that occurred after held-out tuning interactions for the same user. It mirrors how a deployed model would behave - trained on historical data, evaluated on future interactions.

---

## XGBoost Feature Configuration (`xgboost_config.py`)

The single source of truth for all XGBoost feature names and the label column name. Both the training script and the alpha tuning script import from this module, so adding or removing a feature here propagates automatically.

### Feature Groups

| Group | Variable | Description |
|---|---|---|
| User-level behavioural | `USER_BEHAVIORAL_FEATURES` | 26 features from `feature_store` snapshot (dwell times, CTRs, session patterns, planning intensity, visit execution signals) |
| Per-category | `CATEGORY_FEATURES` | 7 features relative to the recommended POI's category (dwell, clicks, impressions, adds, removes, contradiction score, CTR) |
| Contextual time | `CONTEXT_FEATURES` | 2 cyclical encodings of the recommendation hour (`rec_hour_sin`, `rec_hour_cos`) |
| POI-level | `POI_FEATURES` | 2 features: `poi_popularity_score`, `global_poi_ctr` |

### Exports

| Export | Type | Description |
|---|---|---|
| `ALL_FEATURES` | `list[str]` | Ordered concatenation of all four groups (must match training order) |
| `LABEL_COL` | `str` | `"feedback_score"` |

---

## XGBoost Training (`xgboost_train.py`)

Trains an XGBoost regression model on behavioural features extracted from `recommendation_logs`. The trained model forms the behavioural tower of the late-fusion ensemble.

**Usage**

```bash
python -m model.xgboost_train
python -m model.xgboost_train --rebuild_data
python -m model.xgboost_train --n_estimators 500 --max_depth 6
```

**Input**

`data/processed/xgboost_training_data.csv` (produced by `data.build_xgboost_data`)

**Outputs**

| File | Description |
|---|---|
| `saved_models/xgboost_behavioral.json` | Trained model in XGBoost JSON format |
| `saved_models/xgboost_feature_names.pkl` | Ordered feature list for inference-time column alignment |
| `saved_models/xgboost_training_report.txt` | Human-readable metrics summary and feature importances |

---

### `load_data(csv_path, rebuild=False) -> pd.DataFrame`

Loads the XGBoost training CSV and returns the training split only (first 80% of each user's chronological interactions). The remaining 20% is reserved for alpha tuning.

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `csv_path` | `Path` | required | Path to the training CSV |
| `rebuild` | `bool` | `False` | If `True`, rebuild the CSV from MongoDB before loading |

**Returns** `pd.DataFrame` - Training rows only (first 80% per user, chronologically ordered)

**Raises** `FileNotFoundError` if the CSV does not exist and `rebuild=False`

---

### `preprocess(df) -> tuple[DataFrame, Series, list[str]]`

Cleans and prepares the feature matrix and labels. Ensures all expected feature columns exist (filling missing ones with 0), coerces all values to numeric, drops rows with missing labels, and fills remaining missing feature values with 0 (cold-start users have null behavioural data).

**Parameters**

| Parameter | Type | Description |
|---|---|---|
| `df` | `pd.DataFrame` | Raw training data |

**Returns** `(X, y, feature_names)` where `X` is the feature matrix, `y` is the label series (feedback scores 1-5), and `feature_names` is the ordered column list.

---

### `train_xgboost(X, y, feature_names, *, ...) -> tuple[XGBRegressor, dict]`

Trains an XGBoost regressor with early stopping. Splits the data randomly into train/validation sets, fits the model, evaluates on both splits, and logs the top 15 feature importances.

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `X` | `pd.DataFrame` | required | Feature matrix |
| `y` | `pd.Series` | required | Labels (feedback scores 1-5) |
| `feature_names` | `list[str]` | required | Ordered feature names (must match X columns) |
| `n_estimators` | `int` | `300` | Maximum number of boosting rounds |
| `max_depth` | `int` | `5` | Maximum tree depth |
| `learning_rate` | `float` | `0.05` | Step size shrinkage |
| `subsample` | `float` | `0.8` | Row subsample ratio per tree |
| `colsample_bytree` | `float` | `0.8` | Column subsample ratio per tree |
| `early_stopping_rounds` | `int` | `20` | Stop if validation RMSE does not improve for this many rounds |
| `test_size` | `float` | `0.2` | Fraction of data held out for validation |
| `seed` | `int` | `42` | Random seed |

**Returns** `(trained_model, metrics_dict)` where `metrics_dict` contains train/val RMSE, MAE, R2, best iteration, sample counts, and ranked feature importances.

---

### `save_model_artifacts(model, feature_names, metrics) -> None`

Persists the three training artifacts to `saved_models/`:

1. `xgboost_behavioral.json` - the model in XGBoost JSON format
2. `xgboost_feature_names.pkl` - the ordered feature list needed at inference time for column alignment
3. `xgboost_training_report.txt` - a human-readable text summary of metrics and feature importances

---

## XGBoost Inference (`xgboost_predict.py`)

Loads the trained model and feature list, accepts a user's behavioural snapshot and candidate POI metadata, and returns predicted feedback scores.

---

### `_extract_category_features(behavioral, poi_category, poi_tags="") -> dict[str, float]`

Looks up the user's historical interactions for the same category as the candidate POI and returns category-specific signals.

**Parameters**

| Parameter | Type | Description |
|---|---|---|
| `behavioral` | `dict` | User behavioural snapshot from `feature_store` |
| `poi_category` | `str` | Category of the candidate POI (e.g. `"museum"`, `"restaurant"`) |
| `poi_tags` | `str` | Pipe-separated POI tags used as a fallback key for contradiction lookup |

**Returns** `dict` with keys: `cat_avg_dwell_ms`, `cat_clicks`, `cat_impressions`, `cat_adds`, `cat_removes`, `cat_contradiction_score`, `cat_ctr`

---

### `_resolve_contradiction_score(behavioral, first_tag, raw_first_tag, adds, removes) -> float`

Resolves the contradiction score for a category, trying multiple key formats against the `contradiction_scores` dict in the behavioural snapshot. Falls back to `removes / adds` if no stored score is found.

**Returns** `float` in `[0.0, 1.0]`

---

### `_compute_fallback_contradiction(adds, removes) -> float`

Computes a simple contradiction score as `removes / adds`, clamped to `[0.0, 1.0]`. Returns `0.0` if `adds <= 0`.

---

### Class `XGBoostPredictor`

Inference wrapper for the trained XGBoost behavioural model. Loads artifacts on construction and exposes two public methods.

**Constructor** - Loads `xgboost_behavioral.json` and `xgboost_feature_names.pkl` from `saved_models/`. Raises `FileNotFoundError` if either is missing. Partitions the feature list into three groups: user-level, per-category, and POI-level keys, used when building feature rows.

#### `_build_feature_matrix(behavioral, candidates_df, poi_ctr_lookup=None) -> pd.DataFrame`

Internal method. Iterates over each candidate POI and constructs a feature vector by combining:

- User-level scalars directly from the `behavioral` dict
- Per-category features via `_extract_category_features`
- POI-level features from the candidate row, falling back to `poi_ctr_lookup`

Returns a DataFrame with columns in `self.feature_names` order, cast to `float32`.

**Parameters**

| Parameter | Type | Description |
|---|---|---|
| `behavioral` | `dict` | User behavioural snapshot |
| `candidates_df` | `pd.DataFrame` | Must contain `category` (or `poi_category`) and `popularity_score` (or `poi_popularity_score`) |
| `poi_ctr_lookup` | `dict`, optional | `{place_id: global_poi_ctr}` fallback |

---

#### `predict_candidates(behavioral, candidates_df, poi_ctr_lookup=None) -> np.ndarray`

Builds the feature matrix for all candidates and returns a predicted score for each, clipped to `[1.0, 5.0]`.

**Returns** `np.ndarray` of shape `(n_candidates,)` with scores in `[1.0, 5.0]`

---

#### `rank_candidates(behavioral, candidates_df, poi_ctr_lookup=None, top_k=50) -> list[dict]`

Scores all candidates and returns the top-k sorted by predicted score descending.

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `behavioral` | `dict` | required | User behavioural snapshot |
| `candidates_df` | `pd.DataFrame` | required | Candidate POIs |
| `poi_ctr_lookup` | `dict` | `None` | Fallback CTR lookup |
| `top_k` | `int` | `50` | Number of results to return |

**Returns** `list[dict]` each with `place_id` and `xgb_score`, sorted by `xgb_score` descending

---

## DeepFM Training (`deepfm_train.py`)

Trains a DeepFM regression model on the merged user-place-context dataset. The model learns to predict a feedback rating (1-5) from categorical, dense, and variable-length sequence features.

**Usage**

```bash
python -m model.deepfm_train
```

**Input**

`data/processed/user_feedback_place.csv` (produced by `data.build_deepfm_data` or `data.merge_user_place_context`)

**Outputs**

| File | Description |
|---|---|
| `saved_models/deepfm_smarttravel_multilabel.pth` | Trained PyTorch model weights |
| `saved_models/label_encoders_multilabel.pkl` | Fitted `LabelEncoder` instances for categorical features |
| `saved_models/dense_scaler_multilabel.pkl` | Fitted `StandardScaler` for dense features |
| `saved_models/model_config_multilabel.pkl` | Model configuration (feature names, vocab sizes, VarLen settings) |

---

### `train_multilabel(args) -> None`

Main training function. Executes the full pipeline:

1. Loads the dataset from CSV
2. Identifies feature types (sparse, VarLen, dense, binary) from column names
3. Cleans and validates data (coercion, missing value imputation)
4. Encodes categorical features with `LabelEncoder`
5. Applies an intelligent resampling strategy:
   - Keeps all high-signal ratings (>= 3.5)
   - Aggressively downsamples over-represented 2-star ratings (50% kept)
   - Oversamples rare high-signal ratings (4.5+)
6. Scales dense features with `StandardScaler`
7. Builds DeepFM `SparseFeat`, `DenseFeat`, and `VarLenSparseFeat` column definitions
8. Trains using `WeightedDeepFM` (if VarLen features present) or standard `DeepFM`
9. Applies early stopping based on validation loss
10. Saves all artifacts

**Parameters** (`argparse.Namespace` from CLI)

| Argument | Default | Description |
|---|---|---|
| `--data_path` | `None` | Override path to training CSV |
| `--embedding_dim` | `8` | Embedding dimension for sparse features |
| `--n_layers` | `2` | Number of DNN hidden layers |
| `--lr` | `0.000357` | Learning rate |
| `--batch_size` | `128` | Training batch size |
| `--max_epochs` | `500` | Maximum training epochs |
| `--patience` | `10` | Early stopping patience |
| `--dnn_dropout` | `0.0596` | Dropout rate |
| `--drop_match_features` | `True` | Whether to exclude engineered tag-match features from input |
| `--varlen_max_len` | `25` | Maximum sequence length for VarLen features |

---

## DeepFM Inference (`deepfm_predict.py`)

A thin facade over the `model.deepfm` subpackage. Delegates artifact loading to `ModelLoader` and feature preparation to `FeatureEncoder`.

### Class `DeepFMPredictor`

Loads the trained model artifacts and exposes three public methods for inference and debugging.

**Constructor** - Instantiates `ModelLoader` (loads config, encoders, scaler, and model weights) and `FeatureEncoder` (bound to the loader). The model is put into eval mode automatically.

---

#### `predict_score(row_dict) -> float`

Predicts a feedback score for a single (user, place) record.

**Parameters**

| Parameter | Type | Description |
|---|---|---|
| `row_dict` | `dict` | Flat dict of all feature values. Typical keys: `user_id`, `age`, `wants_*`, `osm_id`, `tag_*`, `cuisine_*`, `poi_popularity_score`, `weather_condition`, `hour`. Missing features are filled with sensible defaults. |

**Returns** `float` - Predicted rating clipped to `[1.0, 5.0]`. Returns `3.0` (neutral fallback) if the model output is non-finite.

---

#### `rank_candidates(user_info, candidates_df, context=None, top_k=5, compute_tag_matching=True) -> list[dict]`

Ranks candidate POIs for a user and returns the top-k results.

Pipeline:
1. Broadcasts `user_info` across all candidate rows into a single DataFrame
2. Merges in optional runtime `context` (weather, season, hour)
3. Computes tag-matching features on the fly if not already present
4. Encodes all features via `FeatureEncoder.encode_batch`
5. Runs batch prediction (batch size 512) and clips to `[1.0, 5.0]`
6. Returns top-k rows sorted by `prediction` descending

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `user_info` | `dict` | required | User attributes (must include `user_id`) |
| `candidates_df` | `pd.DataFrame` | required | Candidate POIs with tag and cuisine columns |
| `context` | `dict` | `None` | Runtime context applied to every candidate (e.g. `weather_condition`, `season`, `hour`) |
| `top_k` | `int` | `5` | Number of top results to return |
| `compute_tag_matching` | `bool` | `True` | If `True`, compute `tag_match_ratio` and `weighted_match_score` on the fly when absent |

**Returns** `list[dict]` with keys: `place_id`, `name`, `category`, `city`, `prediction`, and optionally `poi_tags`, `poi_cuisines`, `popularity_score`

---

#### `explain_prediction(user_info, place_info) -> dict`

Produces a compact debug explanation for a single prediction. Identifies which tags matched between user preferences and POI attributes.

**Parameters**

| Parameter | Type | Description |
|---|---|---|
| `user_info` | `dict` | User fields including `wants_*` flags or `travel_plan_onboarding_wants` |
| `place_info` | `dict` | POI attributes including `tag_*` flags or `poi_tags` |

**Returns** `dict` with: `place_name`, `category`, `predicted_rating`, `user_wants` (list, max 10), `place_tags` (list, max 10), `matching_tags`, `tag_match_ratio`

---

## DeepFM Evaluation (`deepfm_evaluate.py`)

Standalone evaluation script that loads the trained DeepFM model and computes test-set metrics.

### `evaluate_model() -> dict`

Runs the full 14-step evaluation pipeline: loads config and artifacts, preprocesses the dataset identically to training, splits into train/test (80/20, `random_state=42`), generates predictions, and reports metrics.

**Inputs** (loaded automatically from `saved_models/`):
- Model configuration, label encoders, dense scaler, model weights
- `data/processed/user_feedback_place.csv`

**Returns** `dict` with:

| Key | Type | Description |
|---|---|---|
| `mse` | `float` | Mean Squared Error on test set |
| `rmse` | `float` | Root Mean Squared Error |
| `mae` | `float` | Mean Absolute Error |
| `predictions` | `np.ndarray` | Predicted scores clipped to `[1.0, 5.0]` |
| `true_labels` | `np.ndarray` | Ground truth feedback ratings |
| `pred_stats` | `dict` | Summary stats (mean, std, min, max) for predictions |

Also writes a metrics log entry to `data/processed/metrics_log.csv` (appending to existing entries) and prints a model health check covering prediction variance, mean alignment, and MAE threshold warnings.

---

## DeepFM Fine-tuning (`deepfm_finetune.py`)

Loads a pre-trained DeepFM baseline and fine-tunes only the top DNN and linear output layers on new data while keeping the embedding dictionary frozen.

**Usage**

```bash
python -m model.deepfm_finetune
python -m model.deepfm_finetune --data_path data/processed/retrain_data.csv
```

**Input** `data/processed/retrain_data.csv` (or a custom path via `--data_path`)

**Strategy**:
- Embedding layers are frozen to preserve learned representations
- Only DNN layers and linear output are updated
- Per-sample weighting penalises high-rating prediction errors more heavily (5-star errors cost approximately 3-4x more than 2-star errors)
- Conservative hyperparameters (low learning rate, high regularisation)
- Same intelligent resampling as full training

---

### `compute_sample_weights(ratings) -> np.ndarray`

Computes per-sample loss weights using a linear ramp:

| Rating | Weight |
|---|---|
| 1.0 | 0.60 |
| 2.0 | 0.95 |
| 3.0 | 1.30 |
| 4.0 | 1.65 |
| 5.0 | 2.00 |

**Parameters** `ratings: np.ndarray` - Array of feedback rating values

**Returns** `np.ndarray` (float32) of per-sample weights

---

### Class `WeightedMSELoss(nn.Module)`

Custom MSE loss that accepts per-sample weights.

`forward(pred, target, weights) -> Tensor` - Computes `mean(weights * (pred - target)^2)`.

---

## Late-Fusion Ensemble (`ensemble_predict.py`)

Combines the DeepFM and XGBoost towers at the score level. This is the primary interface used by the recommendation API endpoint.

**Constants**

| Constant | Value | Description |
|---|---|---|
| `DEFAULT_ALPHA` | `0.85` | Default DeepFM weight (calibrated via alpha tuning) |
| `XGB_SCORE_FALLBACK` | `2.0` | Score assigned to POIs with no behavioural data; below the midpoint to avoid unearned promotion |

---

### Class `EnsemblePredictor`

**Constructor** `EnsemblePredictor(alpha=0.85)`

Loads both sub-predictors on construction. DeepFM is required; if XGBoost artifacts are missing the constructor raises `FileNotFoundError` rather than silently degrading (this is handled upstream in the service layer).

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `alpha` | `float` | `0.85` | DeepFM weight. Must be in `[0, 1]`. |

**Raises** `ValueError` if `alpha` is outside `[0, 1]`

---

#### `set_alpha(alpha) -> None`

Updates the fusion weight at runtime without reloading models. Useful for A/B testing or dynamic adjustment.

**Parameters** `alpha: float` - New DeepFM weight, must be in `[0, 1]`

---

#### `rank_candidates(user_info, candidates_df, behavioral, context=None, poi_ctr_lookup=None, top_k=50, compute_tag_matching=True) -> list[dict]`

Runs both towers and returns fused top-k results. This is the primary recommendation interface.

Pipeline:
1. Runs DeepFM over all candidates (requests all, not just top-k, so fusion has the full pool)
2. Runs XGBoost over all candidates
3. Fuses scores via `_fuse_scores`
4. Sorts by fused score descending and returns top-k

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `user_info` | `dict` | required | User attributes for DeepFM |
| `candidates_df` | `pd.DataFrame` | required | Candidate POIs |
| `behavioral` | `dict` | required | User behavioural snapshot for XGBoost |
| `context` | `dict` | `None` | Runtime context (weather, season, hour) |
| `poi_ctr_lookup` | `dict` | `None` | Fallback CTR lookup for XGBoost |
| `top_k` | `int` | `50` | Number of results to return |
| `compute_tag_matching` | `bool` | `True` | Whether DeepFM computes tag features on the fly |

**Returns** `list[dict]` sorted descending by `prediction`, each entry containing:

| Key | Description |
|---|---|
| `place_id` | POI identifier |
| `prediction` | Fused score clipped to `[1.0, 5.0]` |
| `deepfm_score` | Raw DeepFM predicted score |
| `xgb_score` | Raw XGBoost predicted score (or `XGB_SCORE_FALLBACK`) |
| `score` | Alias for `prediction` |
| `tag_match_ratio` | From DeepFM tower |
| `weighted_match_score` | From DeepFM tower |

---

### `_fuse_scores(deepfm_results, xgb_scores, alpha) -> list[dict]`

Internal function. For each candidate, computes `final = alpha * deepfm + (1 - alpha) * xgb`, using `XGB_SCORE_FALLBACK` for any POI absent from `xgb_scores`. Passes through tag-matching metadata from the DeepFM results unchanged.

---

## Alpha Tuning (`tune_alpha.py`)

Finds the optimal `alpha` for the late-fusion ensemble using **NDCG** (Normalised Discounted Cumulative Gain) as the optimisation criterion rather than raw prediction error. This rewards correct ranking of genuinely positive interactions rather than accurately predicting the modal label (2.0 = no interaction).

**Usage**

```bash
python -m model.tune_alpha
python -m model.tune_alpha --step 0.05 --top_k 10
```

**Relevance mapping**

| Feedback score | NDCG relevance | Interaction type |
|---|---|---|
| >= 4.5 | 3 (highest) | Tripbag add or navigate |
| 3.5 - 4.4 | 2 | Click with dwell |
| 2.5 - 3.4 | 1 | Impression with low dwell |
| <= 2.0 | 0 | Ignored or removed |

**Output** `data/processed/alpha_tuning_results.csv` with columns `alpha`, `mean_ndcg`, `n_users`

---

### `feedback_to_relevance(score) -> int`

Maps a continuous feedback score (1-5) to an integer NDCG relevance grade (0-3).

---

### `ndcg_at_k(relevances, k) -> float`

Computes NDCG@k for a single ranked list.

**Parameters** `relevances: np.ndarray` - Relevance grades in ranked order; `k: int` - Cutoff position

**Returns** `float` in `[0.0, 1.0]`; returns `0.0` if the ideal DCG is zero (all items irrelevant).

---

### `generate_xgboost_scores(df) -> np.ndarray`

Runs the trained XGBoost model directly on the feature columns already present in the CSV (no candidate metadata needed). Returns predictions clipped to `[1.0, 5.0]`.

---

### `generate_deepfm_scores(df) -> np.ndarray`

Runs `DeepFMPredictor.predict_score` row-by-row on the CSV. Maps `place_id` to `osm_id` as needed. Falls back to `3.0` on per-row errors.

---

### `sweep_alpha(deepfm_scores, xgb_scores, relevances, user_ids, *, ...) -> list[dict]`

Iterates over a range of alpha values, computes the per-user fused scores, ranks each user's items, and computes mean NDCG@k across users.

**Parameters**

| Parameter | Type | Default | Description |
|---|---|---|---|
| `deepfm_scores` | `np.ndarray` | required | Per-row DeepFM predictions |
| `xgb_scores` | `np.ndarray` | required | Per-row XGBoost predictions |
| `relevances` | `np.ndarray` | required | Per-row relevance grades (0-3) |
| `user_ids` | `np.ndarray` | required | Per-row user IDs for grouping |
| `alpha_min` | `float` | `0.0` | Start of sweep range |
| `alpha_max` | `float` | `1.0` | End of sweep range |
| `step` | `float` | `0.05` | Step size between alpha values |
| `top_k` | `int` | `10` | NDCG cutoff position |

**Returns** `list[dict]` each with `alpha`, `mean_ndcg`, `n_users`

Users with fewer than 2 items are excluded from the per-user NDCG computation (cannot rank a single item).

---

## Custom Architecture (`weighted_deepfm.py` / `weighted_embedding.py`)

### Motivation

Standard DeepFM treats all tokens in a variable-length feature (e.g. `learned_general_wants = ["museum", "cafe", "park"]`) with equal weight during mean pooling. However, the system stores confidence scores per tag (e.g. `[0.95, 0.15, 0.60]`). The custom `WeightedDeepFM` and `WeightedSequencePoolingLayer` preserve this signal.

---

### Class `WeightedSequencePoolingLayer(nn.Module)` (`weighted_embedding.py`)

Weighted mean or sum pooling for variable-length embedded sequences.

**Constructor** `WeightedSequencePoolingLayer(mode='mean')`

| Parameter | Options | Description |
|---|---|---|
| `mode` | `'mean'`, `'sum'` | Pooling mode. `'mean'` divides by the sum of weights. |

#### `forward(embeddings, weights, seq_mask=None) -> Tensor`

Applies weighted pooling.

**Parameters**

| Parameter | Type | Shape | Description |
|---|---|---|---|
| `embeddings` | `Tensor` | `(batch, max_len, emb_dim)` | Embedded token sequences |
| `weights` | `Tensor` | `(batch, max_len)` | Per-token preference strengths |
| `seq_mask` | `Tensor`, optional | `(batch, max_len)` | Boolean mask; `True` = padding (excluded from pooling) |

**Returns** `Tensor` of shape `(batch, emb_dim)`

For `'mean'` mode: `sum(emb_i * weight_i) / sum(weight_i)` (with epsilon denominator to avoid division by zero for all-padding sequences)

---

### `unweighted_mean_pool(embeddings, seq_mask=None) -> Tensor` (`weighted_embedding.py`)

Fallback mean pooling without weights. Used when no weight column is available.

---

### Class `WeightedDeepFM(DeepFM)` (`weighted_deepfm.py`)

Extends `deepctr_torch.models.DeepFM` to use `WeightedSequencePoolingLayer` for specified VarLen features.

**Constructor** `WeightedDeepFM(linear_feature_columns, dnn_feature_columns, varlen_feature_names, varlen_weight_map, **kwargs)`

| Parameter | Type | Description |
|---|---|---|
| `varlen_feature_names` | `list[str]` | VarLen fields that require pooling |
| `varlen_weight_map` | `dict[str, str]` | `{feature_name: weight_column_name}` for features that have explicit weights; features absent from this map use uniform weights |

**Design notes**:
- Overrides `input_from_feature_columns()` but not `forward()`. The parent `DeepFM.forward()` receives separate tensor lists shaped `(batch, 1, emb_dim)` and routes them to the factorisation machine correctly.
- Weight tensors are extracted from the flattened input tensor using `self.feature_index`, which is populated by deepctr-torch during `fit()`.
- Falls back to unweighted mean pooling if no weights are resolvable for a given field.
- `travel_plan_onboarding_wants` always uses uniform weights (all 1.0) even though it appears in `varlen_feature_names`.

---

## DeepFM Subpackage (`deepfm/`)

### `ModelLoader` (`deepfm/model_loader.py`)

Loads all model artifacts and constructs the DeepFM model. Extracted from `DeepFMPredictor.__init__` to keep the predictor focused on the public API.

**Constructor** - Loads and exposes as instance attributes:
- Model configuration from `model_config_multilabel.pkl`
- Label encoders from `label_encoders_multilabel.pkl`
- Dense scaler from `dense_scaler_multilabel.pkl`
- Model weights from `deepfm_smarttravel_multilabel.pth` (into either `WeightedDeepFM` or standard `DeepFM` depending on `has_varlen`)

Key attributes after construction: `embedding_dim`, `base_sparse_features`, `dense_features`, `vocab_sizes`, `feature_names`, `has_varlen`, `varlen_feature_defs`, `model`.

---

### `FeatureEncoder` (`deepfm/feature_encoder.py`)

Handles all feature preparation shared between `predict_score` and `rank_candidates`. Works with both single-row (dict) and batch (DataFrame) inputs.

#### `encode_single(row_dict) -> dict`

Encodes a single (user, place) dict into the model input format.

Steps: encode sparse features, handle binary features, fill missing dense features, coerce to numeric, apply dense scaler, apply match-feature weight scaling, build model input dict.

**Returns** `dict` ready for `model.predict()`

#### `encode_batch(model_features_df) -> tuple[pd.DataFrame, dict]`

Encodes a DataFrame of candidate rows into the model input format (same steps as `encode_single` but vectorised).

**Returns** `(transformed_df, model_input_dict)`

---

### `compute_tag_matching_features(df, loader) -> pd.DataFrame` (`deepfm/tag_matcher.py`)

Computes six tag-matching and preference-alignment features for all rows in a DataFrame. Supports both VarLen format (pipe-separated strings in `travel_plan_onboarding_wants` / `learned_general_wants`) and legacy binary format (`wants_*` / `tag_*` columns).

**Parameters**

| Parameter | Type | Description |
|---|---|---|
| `df` | `pd.DataFrame` | Must contain user preference columns and POI tag columns |
| `loader` | `ModelLoader` | Provides `has_varlen` and feature name lists |

**Returns** The input DataFrame extended with:

| Column | Description |
|---|---|
| `tag_overlap_count` | Number of overlapping tags between user wants and POI tags |
| `tag_match_ratio` | `overlap_count / max(len(user_wants), 1)` |
| `weighted_match_score` | Sum of weights for matched tags (VarLen) or raw count (binary) |
| `preference_alignment` | Alias for `tag_match_ratio` |
| `category_group_match` | Alias for `tag_overlap_count` |
| `is_preferred_category_group` | `1` if `tag_match_ratio > 0.3`, else `0` |

---

## Training Subpackage (`training/`)

### `paths.py` - Centralised Path Constants

All file paths used across training, fine-tuning, evaluation, and alpha tuning are defined here. Scripts import from this module rather than defining their own paths.

| Constant | Path | Description |
|---|---|---|
| `MODEL_DIR_SAVED` | `model/saved_models/` | Root for all serialised artifacts |
| `PROCESSED_DIR` | `data/processed/` | Root for processed CSV files |
| `MODEL_PATH` | `.../deepfm_smarttravel_multilabel.pth` | DeepFM PyTorch weights |
| `ENCODER_PATH` | `.../label_encoders_multilabel.pkl` | Label encoders |
| `SCALER_PATH` | `.../dense_scaler_multilabel.pkl` | Dense feature scaler |
| `CONFIG_PATH` | `.../model_config_multilabel.pkl` | Model configuration |
| `DEFAULT_CSV_PATH` | `.../user_feedback_place.csv` | DeepFM training data |
| `RETRAIN_CSV_PATH` | `.../retrain_data.csv` | Fine-tuning data |
| `METRICS_LOG_PATH` | `.../metrics_log.csv` | Evaluation metrics log |
| `XGBOOST_MODEL_PATH` | `.../xgboost_behavioral.json` | XGBoost model |
| `XGBOOST_FEATURE_NAMES_PATH` | `.../xgboost_feature_names.pkl` | XGBoost feature list |
| `XGBOOST_REPORT_PATH` | `.../xgboost_training_report.txt` | XGBoost training report |
| `XGBOOST_CSV_PATH` | `.../xgboost_training_data.csv` | XGBoost training data |
| `ALPHA_TUNING_RESULTS_PATH` | `.../alpha_tuning_results.csv` | Alpha sweep results |

---

### `config.py` - Hyperparameter Dataclasses

#### `DeepFMConfig`

Dataclass holding all tunable hyperparameters for DeepFM training. Defaults match the original `deepfm_train.py` CLI arguments.

Key fields:

| Field | Default | Description |
|---|---|---|
| `embedding_dim` | `8` | Embedding dimension for sparse features |
| `n_layers` | `2` | Number of DNN hidden layers |
| `lr` | `0.000357` | Learning rate |
| `dnn_dropout` | `0.0596` | DNN dropout rate |
| `batch_size` | `128` | Training batch size |
| `max_epochs` | `500` | Maximum epochs |
| `patience` | `10` | Early stopping patience (epochs without improvement) |
| `drop_match_features` | `True` | Exclude engineered tag-match features from model input |
| `match_feature_weight` | `0.35` | Scaling factor applied to match features when included |
| `varlen_max_len` | `25` | Maximum sequence length for VarLen features |

`dnn_hidden_units` is a computed property that builds the hidden-unit tuple from per-layer settings.

#### `FineTuneConfig`

Inherits from `DeepFMConfig` with more conservative defaults for fine-tuning: lower learning rate, higher regularisation, shorter patience.

---

## Saved Model Artifacts (`saved_models/`)

| File | Format | Produced by | Consumed by |
|---|---|---|---|
| `deepfm_smarttravel_multilabel.pth` | PyTorch state dict | `deepfm_train.py`, `deepfm_finetune.py` | `ModelLoader` |
| `label_encoders_multilabel.pkl` | Pickle dict of `LabelEncoder` | `deepfm_train.py`, `deepfm_finetune.py` | `FeatureEncoder` |
| `dense_scaler_multilabel.pkl` | Pickle `StandardScaler` | `deepfm_train.py`, `deepfm_finetune.py` | `FeatureEncoder` |
| `model_config_multilabel.pkl` | Pickle dict | `deepfm_train.py` | `ModelLoader` |
| `xgboost_behavioral.json` | XGBoost JSON | `xgboost_train.py` | `XGBoostPredictor` |
| `xgboost_feature_names.pkl` | Pickle list | `xgboost_train.py` | `XGBoostPredictor` |
| `xgboost_training_report.txt` | Plain text | `xgboost_train.py` | Human reference |