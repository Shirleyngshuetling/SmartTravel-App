"""SmartTravel - DeepFM Fine-tuner.
---------------------------------------------------------
Loads a pre-trained DeepFM baseline and fine-tunes ONLY the
top DNN layers on new (real-user) data while keeping learned
embeddings frozen.

Strategy:
  • Freeze embedding_dict (preserve learned representations)
  • Train only DNN + linear output layers
  • Sample weighting: penalise errors on high ratings more
    (5-star misses hurt 3x more than 2-star misses)
  • Conservative hyperparameters (low LR, high regularization)
  • Intelligent downsampling + oversampling for rare signals

Input:
  data/processed/retrain_data.csv  (or --data_path)
  model/saved_models/deepfm_smarttravel_multilabel.pth  (baseline)

Output:
  model/saved_models/deepfm_smarttravel_multilabel.pth  (updated)
  model/saved_models/label_encoders_multilabel.pkl      (updated)
  model/saved_models/dense_scaler_multilabel.pkl        (updated)
  model/saved_models/model_config_multilabel.pkl        (preserved)
"""
import argparse
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import pickle
from pathlib import Path
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
from sklearn.preprocessing import LabelEncoder, StandardScaler
from sklearn.utils import resample
from scipy.stats import pearsonr
import sys

# --- Ensure project root path ---
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR, seed_everything
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, VarLenSparseFeat, get_feature_names
from model.weighted_deepfm import WeightedDeepFM
from app.taxonomy import ALL_WANTS_TAGS, CUISINE_KEYWORDS

# Stable vocabularies (must match deepfm_train.py)
WANTS_VOCAB = {tag: idx + 1 for idx, tag in enumerate(sorted(ALL_WANTS_TAGS))}
WANTS_VOCAB_SIZE = len(WANTS_VOCAB) + 1

CUISINE_VOCAB = {tag: idx + 1 for idx, tag in enumerate(sorted(CUISINE_KEYWORDS))}
CUISINE_VOCAB_SIZE = len(CUISINE_VOCAB) + 1

# ==========================================================
# Paths
# ==========================================================
MODEL_DIR_SAVED = MODEL_DIR / "saved_models"
MODEL_PATH = MODEL_DIR_SAVED / "deepfm_smarttravel_multilabel.pth"
ENCODER_PATH = MODEL_DIR_SAVED / "label_encoders_multilabel.pkl"
SCALER_PATH = MODEL_DIR_SAVED / "dense_scaler_multilabel.pkl"
CONFIG_PATH = MODEL_DIR_SAVED / "model_config_multilabel.pkl"

DEFAULT_DATA_PATH = DATA_DIR / "processed" / "retrain_data.csv"


# ==========================================================
# Helpers (same as deepfm_train.py)
# ==========================================================
def parse_varlen_column(series: pd.Series, vocab: dict, max_len: int) -> np.ndarray:
    """Parse pipe-separated tag strings into padded integer index arrays."""
    result = np.zeros((len(series), max_len), dtype=np.int64)
    for i, val in enumerate(series.fillna("")):
        val = str(val)
        if not val or val == "nan":
            continue
        tags = val.split("|")
        for j, tag in enumerate(tags[:max_len]):
            tag = tag.strip()
            if tag in vocab:
                result[i, j] = vocab[tag]
    return result


def parse_weight_column(series: pd.Series, max_len: int) -> np.ndarray:
    """Parse pipe-separated weight strings into padded float arrays."""
    result = np.zeros((len(series), max_len), dtype=np.float32)
    for i, val in enumerate(series.fillna("")):
        val = str(val)
        if not val or val == "nan":
            continue
        parts = val.split("|")
        for j, w in enumerate(parts[:max_len]):
            w = w.strip()
            if w:
                try:
                    result[i, j] = float(w)
                except ValueError:
                    pass
    return result


def compute_sample_weights(ratings: np.ndarray) -> np.ndarray:
    """Compute per-sample weights so high-rating errors cost more.

    Weighting scheme (linear ramp):
        rating 1.0 → weight 0.5
        rating 2.0 → weight 0.75
        rating 3.0 → weight 1.0
        rating 4.0 → weight 1.5
        rating 5.0 → weight 2.0

    A 5-star prediction error is penalised ~3-4x more than a 2-star error.
    """
    weights = 0.25 + 0.35 * ratings
    return weights.astype(np.float32)


# ==========================================================
# Weighted MSE Loss
# ==========================================================
class WeightedMSELoss(nn.Module):
    """MSE loss that accepts per-sample weights."""

    def forward(self, pred, target, weight=None):
        loss = (pred.squeeze() - target.squeeze()) ** 2
        if weight is not None:
            loss = loss * weight.squeeze()
        return loss.mean()


# ==========================================================
# Fine-tuning Function
# ==========================================================
def finetune(args):
    """Fine-tune a pre-trained DeepFM on new data with frozen embeddings."""

    seed_everything(42)

    # ------------------------------------------------------------------
    # 1. Load baseline model configuration
    # ------------------------------------------------------------------
    if not CONFIG_PATH.exists():
        raise FileNotFoundError(
            f"[ERROR] Model config not found at {CONFIG_PATH}\n"
            f"        Train a baseline first with deepfm_train.py"
        )

    with open(CONFIG_PATH, "rb") as f:
        config = pickle.load(f)

    print("\n" + "=" * 70)
    print("DeepFM FINE-TUNING (frozen embeddings, sample-weighted)")
    print("=" * 70)

    EMBEDDING_DIM = config["embedding_dim"]
    base_sparse_features = config["base_sparse_features"]
    dense_features = config["dense_features"]
    binary_features = config.get("binary_features", [])
    feature_names = config["feature_names"]
    target = config["target"]
    has_varlen = config.get("has_varlen", False)
    varlen_feature_defs_cfg = config.get("varlen_feature_defs", [])
    engineered_match_features = config.get("engineered_match_features", [])
    drop_match_features = config.get("drop_match_features", False)
    match_feature_weight = config.get("match_feature_weight", 1.0)
    vocab_sizes = config["vocab_sizes"]

    # Rebuild varlen_feature_defs tuples from config dicts
    varlen_feature_defs = []
    if has_varlen:
        for vd in varlen_feature_defs_cfg:
            field = vd["field"]
            weight_field = vd.get("weight_field")
            vsize = vd["vocab_size"]
            maxlen = vd["max_len"]
            vocab = CUISINE_VOCAB if field == "poi_cuisines" else WANTS_VOCAB
            varlen_feature_defs.append((field, weight_field, vocab, vsize, maxlen))

    print(f"[INFO] Baseline config loaded:")
    print(f"       Sparse features: {len(base_sparse_features)}")
    print(f"       Dense features: {len(dense_features)}")
    print(f"       VarLen features: {len(varlen_feature_defs)}")
    print(f"       Embedding dim: {EMBEDDING_DIM}")

    # ------------------------------------------------------------------
    # 2. Load fine-tuning dataset
    # ------------------------------------------------------------------
    csv_path = Path(args.data_path) if args.data_path else DEFAULT_DATA_PATH
    if not csv_path.exists():
        print(f"[ERROR] {csv_path} not found!")
        print("   Please build training data first:")
        print("   python -m data.build_deepfm_data")
        return

    df = pd.read_csv(csv_path)
    print(f"\n[INFO] Loaded fine-tuning data: {df.shape[0]} rows, {df.shape[1]} columns from {csv_path}")

    if target not in df.columns:
        raise ValueError(f"Target '{target}' not found in DataFrame!")

    # ------------------------------------------------------------------
    # 3. Clean and validate
    # ------------------------------------------------------------------
    for feat in dense_features + [target]:
        if feat in df.columns:
            df[feat] = pd.to_numeric(df[feat], errors="coerce").astype(float)

    for feat in dense_features:
        if feat in df.columns:
            median_val = df[feat].median()
            if pd.isna(median_val):
                median_val = 0
            df[feat] = df[feat].fillna(median_val)

    if df[target].isna().any():
        median_feedback = df[target].median()
        if pd.isna(median_feedback):
            median_feedback = 3.0
        df[target] = df[target].fillna(median_feedback)

    print(f"\n[INFO] Target distribution:")
    print(df[target].value_counts().sort_index())
    print(f"Mean: {df[target].mean():.2f}, Std: {df[target].std():.2f}")

    # ------------------------------------------------------------------
    # 4. Encode categorical features (reuse baseline encoders + extend)
    # ------------------------------------------------------------------
    if ENCODER_PATH.exists():
        with open(ENCODER_PATH, "rb") as f:
            label_encoders = pickle.load(f)
        print(f"[INFO] Loaded {len(label_encoders)} baseline label encoders")
    else:
        label_encoders = {}

    for feat in base_sparse_features:
        if feat not in df.columns:
            continue
        df[feat] = df[feat].astype(str).fillna("Unknown")
        if feat in label_encoders:
            le = label_encoders[feat]
            known = set(le.classes_)
            new_classes = [c for c in df[feat].unique() if c not in known]
            if new_classes:
                le.classes_ = np.concatenate([le.classes_, new_classes])
                le.classes_.sort()
                print(f"[INFO] Extended encoder for '{feat}' with {len(new_classes)} new classes")
            # Always sync vocab_sizes with actual encoder size (config may be stale
            # from initial training if encoder was extended in a previous finetune)
            vocab_sizes[feat] = len(le.classes_)
            df[feat] = df[feat].map(
                lambda x, _le=le: _le.transform([x])[0] if x in _le.classes_ else 0
            )
        else:
            le = LabelEncoder()
            df[feat] = le.fit_transform(df[feat])
            label_encoders[feat] = le
            vocab_sizes[feat] = len(le.classes_)

    if not has_varlen:
        for feat in binary_features:
            if feat not in df.columns:
                df[feat] = 0
            df[feat] = df[feat].fillna(0).astype(int).clip(0, 1)

    # Pre-parse VarLen columns
    varlen_arrays = {}
    if has_varlen:
        for field_name, weight_name, vocab, vsize, maxlen in varlen_feature_defs:
            if field_name not in df.columns:
                df[field_name] = ""
            idx_arr = parse_varlen_column(df[field_name], vocab, maxlen)
            if weight_name is None:
                wt_arr = np.ones_like(idx_arr, dtype=np.float32)
            elif weight_name in df.columns:
                wt_arr = parse_weight_column(df[weight_name], maxlen)
            else:
                wt_arr = np.ones_like(idx_arr, dtype=np.float32)
            varlen_arrays[field_name] = (idx_arr, wt_arr)

    # Save updated encoders
    with open(ENCODER_PATH, "wb") as f:
        pickle.dump(label_encoders, f)
    print(f"[INFO] Saved updated label encoders → {ENCODER_PATH}")

    # ------------------------------------------------------------------
    # 5. Train/test split (stratified by real vs synthetic)
    # ------------------------------------------------------------------
    df["_orig_idx"] = np.arange(len(df))

    has_synthetic = "is_synthetic" in df.columns and (df["is_synthetic"] == 1).any()

    if has_synthetic:
        real_data = df[df["is_synthetic"] == 0]
        synth_data = df[df["is_synthetic"] == 1]

        real_train, real_test = train_test_split(real_data, test_size=0.2, random_state=42)
        synth_train, synth_test = train_test_split(synth_data, test_size=0.2, random_state=42)

        train_df = pd.concat([real_train, synth_train], ignore_index=True).sample(
            frac=1, random_state=42
        ).reset_index(drop=True)
        test_df = pd.concat([real_test, synth_test], ignore_index=True)

        print(f"\n[INFO] Train/test split (real + synthetic):")
        print(f"   Real:      {len(real_train)} train / {len(real_test)} test")
        print(f"   Synthetic: {len(synth_train)} train / {len(synth_test)} test")
        print(f"   Combined:  {len(train_df)} train / {len(test_df)} test")
    else:
        train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)
        print(f"\n[INFO] Train/test split (real only): {len(train_df)}/{len(test_df)}")

    # ------------------------------------------------------------------
    # 6. Intelligent downsampling + oversampling
    # ------------------------------------------------------------------
    print(f"\n[INFO] Rating distribution in training set:")
    rating_bins = {
        'Low (<2.0)': len(train_df[train_df[target] < 2.0]),
        '2-star (2.0-2.5)': len(train_df[(train_df[target] >= 2.0) & (train_df[target] < 2.5)]),
        'Med (2.5-3.5)': len(train_df[(train_df[target] >= 2.5) & (train_df[target] < 3.5)]),
        'Med-High (3.5-4.0)': len(train_df[(train_df[target] >= 3.5) & (train_df[target] < 4.0)]),
        'High (4.0-4.5)': len(train_df[(train_df[target] >= 4.0) & (train_df[target] < 4.5)]),
        'Very High (4.5-5.0)': len(train_df[(train_df[target] >= 4.5) & (train_df[target] <= 5.0)]),
    }
    for bin_name, count in rating_bins.items():
        pct = (count / len(train_df)) * 100
        print(f"   {bin_name}: {count} ({pct:.1f}%)")

    high_signal_mask = train_df[target] >= 3.5
    high_signal_df = train_df[high_signal_mask]
    n_high = len(high_signal_df)

    low_signal_df = train_df[~high_signal_mask]

    # Aggressively downsample 2-star ratings (keep 50%)
    two_star_mask = (low_signal_df[target] >= 1.5) & (low_signal_df[target] < 2.5)
    two_star_df = low_signal_df[two_star_mask]
    other_low_df = low_signal_df[~two_star_mask]

    n_two_star_keep = max(1, len(two_star_df) // 2)
    if len(two_star_df) > 0:
        two_star_downsampled = resample(two_star_df, replace=False,
                                       n_samples=n_two_star_keep, random_state=42)
    else:
        two_star_downsampled = two_star_df

    low_signal_reduced = pd.concat([other_low_df, two_star_downsampled], ignore_index=True)
    target_low_count = min(len(low_signal_reduced), n_high * 2)
    low_signal_balanced = resample(low_signal_reduced, replace=False,
                                  n_samples=target_low_count, random_state=42)

    # Oversample rare high ratings (4.5+)
    rare_high_mask = high_signal_df[target] >= 4.5
    rare_high_df = high_signal_df[rare_high_mask]
    n_rare = len(rare_high_df)

    if n_rare > 0:
        target_rare = max(n_rare, int(n_high * 0.2))
        rare_oversampled = resample(rare_high_df, replace=True,
                                    n_samples=target_rare, random_state=42)
        train_df_balanced = pd.concat([high_signal_df, rare_oversampled, low_signal_balanced], ignore_index=True)
    else:
        train_df_balanced = pd.concat([high_signal_df, low_signal_balanced], ignore_index=True)

    train_df_balanced = train_df_balanced.sample(frac=1, random_state=42).reset_index(drop=True)

    print(f"\n[INFO] Intelligent balancing:")
    print(f"   High signal (>=3.5): {n_high} (kept 100%)")
    print(f"   2-star downsample: {len(two_star_df)} → {n_two_star_keep}")
    print(f"   Low signal (<3.5): {target_low_count} (capped at 2x high)")
    if n_rare > 0:
        print(f"   Rare high (>=4.5): {n_rare} → {target_rare} (oversampled)")

    train_df = train_df_balanced
    print(f"   Final training size: {len(train_df)}")

    # Print mean and std of feedback_rating split by real vs synthetic after balancing
    if "is_synthetic" in train_df.columns:
        _real_sub = train_df[train_df["is_synthetic"] == 0][target]
        print(f"\n[INFO] feedback_rating after balancing (real, n={len(_real_sub)}):")
        print(f"   mean={_real_sub.mean():.4f}  std={_real_sub.std():.4f}")
        if (train_df["is_synthetic"] == 1).any():
            _synth_sub = train_df[train_df["is_synthetic"] == 1][target]
            print(f"\n[INFO] feedback_rating after balancing (synthetic, n={len(_synth_sub)}):")
            print(f"   mean={_synth_sub.mean():.4f}  std={_synth_sub.std():.4f}")
    else:
        print(f"\n[INFO] feedback_rating after balancing (n={len(train_df)}):")
        print(f"   mean={train_df[target].mean():.4f}  std={train_df[target].std():.4f}")

    # ------------------------------------------------------------------
    # 7. Scale dense features
    # ------------------------------------------------------------------
    if dense_features:
        scaler = StandardScaler()
        train_df[dense_features] = scaler.fit_transform(train_df[dense_features])
        test_df[dense_features] = scaler.transform(test_df[dense_features])

        with open(SCALER_PATH, "wb") as f:
            pickle.dump(scaler, f)
        print(f"[INFO] Saved updated scaler → {SCALER_PATH}")

        if match_feature_weight != 1.0 and not drop_match_features:
            for feat in engineered_match_features:
                if feat in train_df.columns:
                    train_df[feat] = train_df[feat] * match_feature_weight
                    test_df[feat] = test_df[feat] * match_feature_weight

    # ------------------------------------------------------------------
    # 8. Build feature columns (must match baseline architecture)
    # ------------------------------------------------------------------
    fixlen_feature_columns = []
    varlen_feature_columns = []

    for feat in base_sparse_features:
        if feat in vocab_sizes:
            fixlen_feature_columns.append(
                SparseFeat(feat, vocabulary_size=vocab_sizes[feat], embedding_dim=EMBEDDING_DIM)
            )

    if has_varlen:
        for field_name, weight_name, vocab, vsize, maxlen in varlen_feature_defs:
            varlen_feature_columns.append(
                VarLenSparseFeat(
                    SparseFeat(field_name, vocabulary_size=vsize, embedding_dim=EMBEDDING_DIM),
                    maxlen=maxlen,
                    combiner="mean",
                )
            )
    else:
        for feat in binary_features:
            if feat in df.columns:
                fixlen_feature_columns.append(DenseFeat(feat, 1))

    for feat in dense_features:
        fixlen_feature_columns.append(DenseFeat(feat, 1))

    all_feature_columns = fixlen_feature_columns + varlen_feature_columns

    # ------------------------------------------------------------------
    # 9. Build model input
    # ------------------------------------------------------------------
    train_orig_idx = train_df["_orig_idx"].values
    test_orig_idx = test_df["_orig_idx"].values

    weight_field_map = {vd[0]: vd[1] for vd in varlen_feature_defs} if has_varlen else {}

    def build_model_input(data_df, orig_idx):
        mi = {}
        for name in feature_names:
            if has_varlen and name in varlen_arrays:
                idx_arr, wt_arr = varlen_arrays[name]
                mi[name] = idx_arr[orig_idx]
                weight_key = weight_field_map.get(name)
                if weight_key is None:
                    weight_key = f"{name}_weights"
                mi[weight_key] = wt_arr[orig_idx]
            elif name == "_orig_idx":
                continue
            elif name in data_df.columns:
                mi[name] = data_df[name].values
            else:
                mi[name] = np.zeros(len(data_df), dtype=np.float32)
        return mi

    train_model_input = build_model_input(train_df, train_orig_idx)
    test_model_input = build_model_input(test_df, test_orig_idx)

    # ------------------------------------------------------------------
    # 10. Compute sample weights (rating-proportional)
    # ------------------------------------------------------------------
    train_sample_weights = compute_sample_weights(train_df[target].values)

    print(f"\n[INFO] Sample weights:")
    for rating in sorted(train_df[target].unique()):
        w = compute_sample_weights(np.array([rating]))[0]
        print(f"   Rating {rating:.1f} → weight {w:.2f}")

    # ------------------------------------------------------------------
    # 11. Reconstruct model and load baseline weights
    # ------------------------------------------------------------------
    def _cuda_capable():
        if not torch.cuda.is_available():
            return False
        major, _ = torch.cuda.get_device_capability(0)
        return major >= 7
    device = "cuda" if _cuda_capable() else "cpu"

    varlen_names = [v.name for v in varlen_feature_columns] if has_varlen else []
    varlen_weight_map = {vd[0]: vd[1] for vd in varlen_feature_defs} if has_varlen else {}

    dnn_hidden_units = config.get("dnn_hidden_units", (256, 128))

    if has_varlen and varlen_names:
        model = WeightedDeepFM(
            linear_feature_columns=all_feature_columns,
            dnn_feature_columns=all_feature_columns,
            varlen_feature_names=varlen_names,
            varlen_weight_map=varlen_weight_map,
            task="regression",
            device=device,
            dnn_hidden_units=dnn_hidden_units,
            dnn_dropout=args.dnn_dropout,
            l2_reg_embedding=args.l2_reg_embedding,
            l2_reg_dnn=args.l2_reg_dnn,
        )
    else:
        model = DeepFM(
            linear_feature_columns=all_feature_columns,
            dnn_feature_columns=all_feature_columns,
            task="regression",
            device=device,
            dnn_hidden_units=dnn_hidden_units,
            dnn_dropout=args.dnn_dropout,
            l2_reg_embedding=args.l2_reg_embedding,
            l2_reg_dnn=args.l2_reg_dnn,
        )

    # Load baseline weights (with size-mismatch handling for extended vocabs)
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"[ERROR] Baseline model not found at {MODEL_PATH}")

    checkpoint = torch.load(MODEL_PATH, map_location=device)
    model_state = model.state_dict()

    mismatched = []
    for key in list(checkpoint.keys()):
        if key in model_state:
            if checkpoint[key].shape != model_state[key].shape:
                old_shape = checkpoint[key].shape
                new_shape = model_state[key].shape
                mismatched.append((key, old_shape, new_shape))
                # Copy the overlapping rows from checkpoint into the
                # (randomly initialised) model tensor
                min_rows = min(old_shape[0], new_shape[0])
                if len(old_shape) == 2:
                    min_cols = min(old_shape[1], new_shape[1])
                    model_state[key][:min_rows, :min_cols] = checkpoint[key][:min_rows, :min_cols]
                else:
                    model_state[key][:min_rows] = checkpoint[key][:min_rows]
            else:
                # Exact match — copy checkpoint weight into model_state
                model_state[key] = checkpoint[key]

    if mismatched:
        print(f"\n[INFO] Handled {len(mismatched)} size-mismatched parameters (extended vocabs):")
        for key, old_s, new_s in mismatched:
            print(f"   {key}: {list(old_s)} → {list(new_s)} (old rows copied, new rows randomly initialised)")

    # Load the merged state dict (patched mismatches + compatible weights)
    model.load_state_dict(model_state, strict=False)
    print(f"\n[INFO] Loaded baseline weights from {MODEL_PATH}")

    # ------------------------------------------------------------------
    # 12. Freeze embedding layers
    # ------------------------------------------------------------------
    frozen_count = 0
    trainable_count = 0

    for name, param in model.named_parameters():
        if "embedding_dict" in name:
            param.requires_grad = False
            frozen_count += param.numel()
        else:
            trainable_count += param.numel()

    total_params = frozen_count + trainable_count
    print(f"\n[INFO] Parameter freeze summary:")
    print(f"   Frozen (embeddings):  {frozen_count:,} ({frozen_count / total_params * 100:.1f}%)")
    print(f"   Trainable (DNN/etc): {trainable_count:,} ({trainable_count / total_params * 100:.1f}%)")

    # Verify freeze
    frozen_names = [n for n, p in model.named_parameters() if not p.requires_grad]
    trainable_names = [n for n, p in model.named_parameters() if p.requires_grad]
    print(f"   Frozen layers: {len(frozen_names)}")
    print(f"   Trainable layers: {len(trainable_names)}")
    for n in trainable_names[:10]:
        print(f"     ✓ {n}")
    if len(trainable_names) > 10:
        print(f"     ... and {len(trainable_names) - 10} more")

    # ------------------------------------------------------------------
    # 13. Compile with conservative hyperparameters
    # ------------------------------------------------------------------
    # Only pass trainable params to the optimizer
    trainable_params = [p for p in model.parameters() if p.requires_grad]
    optimizer = torch.optim.Adam(trainable_params, lr=args.lr, weight_decay=args.weight_decay)

    weighted_loss = WeightedMSELoss()
    model.compile(optimizer=optimizer, loss="mse", metrics=["mse"])

    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer, mode="min", factor=0.5, patience=5
    )

    print(f"\n[INFO] Fine-tuning hyperparameters (conservative):")
    print(f"   Learning rate: {args.lr:.6f} (low for incremental updates)")
    print(f"   Weight decay: {args.weight_decay:.6f}")
    print(f"   L2 embedding reg: {args.l2_reg_embedding:.6f}")
    print(f"   L2 DNN reg: {args.l2_reg_dnn:.6f} (high to prevent overfit)")
    print(f"   DNN dropout: {args.dnn_dropout:.2f}")
    print(f"   Batch size: {args.batch_size}")
    print(f"   Max epochs: {args.max_epochs}")
    print(f"   Patience: {args.patience}")

    # ------------------------------------------------------------------
    # 14. Custom training loop with sample weights
    # ------------------------------------------------------------------
    print(f"\n[INFO] Starting fine-tuning with sample-weighted loss...")

    # Pre-build the full concatenated training tensor (same as deepctr-torch internals)
    # model.feature_index maps feature names → (start, end) column slices
    train_arrays = [train_model_input[feat] for feat in model.feature_index]
    for i in range(len(train_arrays)):
        if len(train_arrays[i].shape) == 1:
            train_arrays[i] = np.expand_dims(train_arrays[i], axis=1)
    train_tensor = torch.from_numpy(
        np.concatenate(train_arrays, axis=-1).astype(np.float32)
    ).to(device)

    train_target = train_df[target].values.astype(np.float32)
    test_target = test_df[target].values.astype(np.float32)
    train_weights_tensor = torch.from_numpy(train_sample_weights).to(device)
    train_target_tensor = torch.from_numpy(train_target).to(device)

    best_val_mse = float("inf")
    best_epoch = 0
    patience_counter = 0
    best_model_state = None

    all_train_loss = []
    all_val_mse = []

    n_samples = len(train_df)
    n_batches = (n_samples + args.batch_size - 1) // args.batch_size

    for epoch in range(args.max_epochs):
        model.train()
        # Re-freeze embeddings each epoch (safety)
        for name, param in model.named_parameters():
            if "embedding_dict" in name:
                param.requires_grad = False

        epoch_loss = 0.0
        # Shuffle training data
        perm = torch.randperm(n_samples, device=device)

        for batch_idx in range(n_batches):
            start = batch_idx * args.batch_size
            end = min(start + args.batch_size, n_samples)
            idx = perm[start:end]

            x = train_tensor[idx]
            y = train_target_tensor[idx]
            w = train_weights_tensor[idx]

            optimizer.zero_grad()
            pred = model(x).squeeze()
            loss = weighted_loss(pred, y, w)
            loss.backward()

            # Gradient clipping for stability
            torch.nn.utils.clip_grad_norm_(trainable_params, max_norm=1.0)
            optimizer.step()

            epoch_loss += loss.item() * len(idx)

        avg_train_loss = epoch_loss / n_samples

        # Validation
        model.eval()
        with torch.no_grad():
            val_preds = model.predict(test_model_input, batch_size=args.batch_size)
            val_preds = np.clip(val_preds.ravel(), 1.0, 5.0)
            val_mse = mean_squared_error(test_target, val_preds)

        scheduler.step(val_mse)
        current_lr = optimizer.param_groups[0]["lr"]

        all_train_loss.append(avg_train_loss)
        all_val_mse.append(val_mse)

        status = ""
        if val_mse < best_val_mse:
            best_val_mse = val_mse
            best_epoch = epoch + 1
            patience_counter = 0
            best_model_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            status = " [BEST]"
        else:
            patience_counter += 1
            status = f" (patience: {patience_counter}/{args.patience})"

        print(
            f"Epoch {epoch + 1:3d}/{args.max_epochs} | "
            f"Train Loss: {avg_train_loss:.4f} | "
            f"Val MSE: {val_mse:.4f} | "
            f"LR: {current_lr:.6f}{status}"
        )

        if patience_counter >= args.patience:
            print(f"\n[INFO] Early stopping at epoch {epoch + 1}")
            break

    # Restore best model
    if best_model_state is not None:
        model.load_state_dict(best_model_state)
        print(f"\n[INFO] Restored best model from epoch {best_epoch} (Val MSE: {best_val_mse:.4f})")

    # ------------------------------------------------------------------
    # 15. Final evaluation
    # ------------------------------------------------------------------
    model.eval()
    preds = model.predict(test_model_input, batch_size=args.batch_size)
    preds = np.clip(preds.ravel(), 1.0, 5.0)
    preds = np.nan_to_num(preds, nan=3.0, posinf=5.0, neginf=1.0)

    true_labels = test_target

    def _eval_metrics(y_true, y_pred, label=""):
        """Print evaluation metrics for a subset."""
        if len(y_true) == 0:
            print(f"   {label}: no samples")
            return {}
        _mse = mean_squared_error(y_true, y_pred)
        _mae = mean_absolute_error(y_true, y_pred)
        _rmse = np.sqrt(_mse)
        _ss_res = np.sum((y_true - y_pred) ** 2)
        _ss_tot = np.sum((y_true - np.mean(y_true)) ** 2)
        _r2 = r2_score(y_true, y_pred) if len(y_true) > 1 else float("nan")
        _corr, _pval = pearsonr(y_true, y_pred) if len(y_true) > 2 else (float("nan"), float("nan"))
        prefix = f"   {label} " if label else "   "
        print(f"{prefix}MSE:  {_mse:.4f}")
        print(f"{prefix}RMSE: {_rmse:.4f}")
        print(f"{prefix}MAE:  {_mae:.4f}")
        print(f"{prefix}SS_res: {_ss_res:.4f}")
        print(f"{prefix}SS_tot: {_ss_tot:.4f}")
        print(f"{prefix}R² (1 - SS_res/SS_tot): {_r2:.4f}")
        print(f"{prefix}Pearson Correlation: {_corr:.4f} (p={_pval:.2e})")
        return {"mse": _mse, "rmse": _rmse, "mae": _mae, "r2": _r2, "corr": _corr}

    print(f"\n[INFO] Final Evaluation (combined):")
    combined_metrics = _eval_metrics(true_labels, preds)

    # Per-source evaluation
    if has_synthetic:
        test_is_synthetic = test_df["is_synthetic"].values
        real_mask = test_is_synthetic == 0
        synth_mask = test_is_synthetic == 1

        print(f"\n[INFO] Real Data Evaluation (n={real_mask.sum()}):")
        _eval_metrics(true_labels[real_mask], preds[real_mask], label="[Real]")

        print(f"\n[INFO] Synthetic Data Evaluation (n={synth_mask.sum()}):")
        _eval_metrics(true_labels[synth_mask], preds[synth_mask], label="[Synth]")

    # Per-rating-bin accuracy
    print(f"\n[INFO] Per-rating-bin RMSE:")
    for low, high, label in [(1.0, 2.5, "Low (1-2.5)"), (2.5, 3.5, "Mid (2.5-3.5)"),
                              (3.5, 4.5, "High (3.5-4.5)"), (4.5, 5.01, "Very High (4.5-5)")]:
        mask = (true_labels >= low) & (true_labels < high)
        if mask.sum() > 0:
            bin_rmse = np.sqrt(mean_squared_error(true_labels[mask], preds[mask]))
            print(f"   {label}: RMSE={bin_rmse:.4f} (n={mask.sum()})")

    # ------------------------------------------------------------------
    # 16. Save fine-tuned model
    # ------------------------------------------------------------------
    torch.save(model.state_dict(), MODEL_PATH)
    print(f"\n[SUCCESS] Fine-tuned model saved → {MODEL_PATH}")

    print("\n" + "=" * 70)
    print("[SUCCESS] FINE-TUNING COMPLETE!")
    print("=" * 70)
    print(f"Model: {MODEL_PATH}")
    print(f"Best Epoch: {best_epoch} (Val MSE: {best_val_mse:.4f})")
    print(f"Final RMSE: {combined_metrics.get('rmse', 0):.4f}")
    print(f"Final R²:   {combined_metrics.get('r2', 0):.4f}")
    print(f"Frozen params: {frozen_count:,} | Trained params: {trainable_count:,}")
    print("=" * 70)


# ==========================================================
# Entry point
# ==========================================================
if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Fine-tune DeepFM with frozen embeddings and sample weighting."
    )
    parser.add_argument("--data_path", type=str, default=None,
                        help="Path to fine-tuning CSV (default: data/processed/retrain_data.csv).")
    # Conservative hyperparameters for incremental fine-tuning
    parser.add_argument("--lr", type=float, default=5e-5,
                        help="Learning rate (default: 5e-5, ~7x lower than baseline).")
    parser.add_argument("--weight_decay", type=float, default=1e-4,
                        help="Adam weight decay (default: 1e-4).")
    parser.add_argument("--dnn_dropout", type=float, default=0.15,
                        help="DNN dropout (default: 0.15, higher than baseline ~0.06).")
    parser.add_argument("--l2_reg_embedding", type=float, default=1e-4,
                        help="L2 reg for embeddings (default: 1e-4, ~2x baseline).")
    parser.add_argument("--l2_reg_dnn", type=float, default=5e-3,
                        help="L2 reg for DNN (default: 5e-3, ~5x baseline).")
    parser.add_argument("--batch_size", type=int, default=32,
                        help="Batch size (default: 32, smaller for stability).")
    parser.add_argument("--max_epochs", type=int, default=100,
                        help="Maximum epochs (default: 100).")
    parser.add_argument("--patience", type=int, default=15,
                        help="Early stopping patience (default: 15).")

    args = parser.parse_args()
    finetune(args)
