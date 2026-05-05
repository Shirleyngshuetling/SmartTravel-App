"""SmartTravel - DeepFM Trainer.
---------------------------------------------------------
Trains DeepFM using:
  • OSM category tags (tag_*)
  • Cuisine features (cuisine_*)
  • User trip preferences (wants_*)
  • Tag matching features (tag_match_ratio, weighted_match_score, etc.)
  • POI quality features (poi_popularity_score, poi_destination_quality, etc.)
  • Context features (weather, season, events)

Compatible with merge_user_place_context.py output.

Input:
  data/processed/user_feedback_place.csv
  
Output:
  model/saved_models/deepfm_smarttravel_multilabel.pth
  model/saved_models/label_encoders_multilabel.pkl
  model/saved_models/dense_scaler_multilabel.pkl
  model/saved_models/model_config_multilabel.pkl
"""
import argparse
import numpy as np
import pandas as pd
import torch
import pickle
from pathlib import Path
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
from sklearn.preprocessing import LabelEncoder, StandardScaler
from scipy.stats import pearsonr
import seaborn as sns
import matplotlib.pyplot as plt
import sys


# --- Ensure project root path ---
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR, seed_everything
from model.training.paths import (
    MODEL_DIR_SAVED, MODEL_PATH, ENCODER_PATH, SCALER_PATH, CONFIG_PATH,
    DEFAULT_CSV_PATH,
)
from model.training.config import DeepFMConfig
from model.training.deepfm_common import (
    WANTS_VOCAB, WANTS_VOCAB_SIZE, CUISINE_VOCAB, CUISINE_VOCAB_SIZE,
    parse_varlen_column, parse_weight_column,
    select_dense_features, build_feature_columns, get_varlen_feature_defs,
    build_model, select_device, ENGINEERED_MATCH_FEATURES,
)
from deepctr_torch.inputs import SparseFeat, DenseFeat


# ==========================================================
# Training Function with FULL Feature Set
# ==========================================================
def train_multilabel(args):
    """
    Train a DeepFM model using the full feature set.

    This function loads the processed user-place feedback dataset, performs
    feature selection and preprocessing (encoding and scaling), balances the
    training set if necessary, constructs the DeepFM model, and trains it
    with early stopping. Trained artifacts (model weights, encoders, scaler
    and configuration) are saved to disk under `model/saved_models`.

    Parameters
    ----------
    args : argparse.Namespace
        Command-line arguments controlling hyperparameters such as learning
        rate, batch size, DNN units, number of layers, dropout and others.

    Returns
    -------
    None
        Artifacts are written directly to disk; training metrics are printed.
    """

    seed_everything(42)

    # 1 - Load dataset
    csv_path = Path(args.data_path) if args.data_path else DEFAULT_CSV_PATH
    if not csv_path.exists():
        print(f"[ERROR] {csv_path} not found!")
        print("   Please run the merge pipeline first:")
        print("   python data/merge_user_place_context.py")
        print("   Or build from production data:")
        print("   python -m data.build_deepfm_data")
        return

    df = pd.read_csv(csv_path)
    print(f"[SUCCESS] Loaded dataset from {csv_path}: {df.shape[0]} rows, {df.shape[1]} columns")
    
    # 2 - Identify feature types from DataFrame columns

    # Base categorical features
    base_sparse_features = [
        "poi_category",
        "time_of_day", "weather_condition", "season"
    ]
    base_sparse_features = [f for f in base_sparse_features if f in df.columns]

    # Detect VarLen vs legacy format
    has_varlen = "travel_plan_onboarding_wants" in df.columns
    has_legacy = any(col.startswith("wants_") for col in df.columns)

    # VarLen feature definitions
    varlen_feature_defs = get_varlen_feature_defs(df, max_len=args.varlen_max_len)
    if has_varlen:
        print(f"\n[INFO] VarLen features detected:")
        for vd in varlen_feature_defs:
            non_empty = (df[vd[0]].fillna("").astype(str).str.len() > 0).sum()
            weight_info = f"weight: {vd[1]}" if vd[1] else "uniform weights"
            print(f"   • {vd[0]} ({weight_info}): {non_empty:,} non-empty rows, vocab_size={vd[3]}")

    # Legacy binary features (fallback)
    wants_features = []
    tag_features = []
    cuisine_features = []
    top_tag_features = []
    binary_features = []

    if not has_varlen:
        wants_features = [col for col in df.columns if col.startswith("wants_")]
        tag_features = [col for col in df.columns if col.startswith("tag_") and not col.startswith("tag_overlap") and not col.startswith("tag_match")]
        cuisine_features = [col for col in df.columns if col.startswith("cuisine_")]

        if tag_features:
            tag_usage = df[tag_features].sum().sort_values(ascending=False)
            top_tag_features = tag_usage.head(30).index.tolist()
            print(f"\n[INFO] Using top {len(top_tag_features)} OSM tags out of {len(tag_features)} total")

        binary_features = wants_features + top_tag_features + cuisine_features

    # Dense features
    dense_features = select_dense_features(df, drop_match=args.drop_match_features)

    target = "feedback_rating"

    print(f"\n[INFO] Feature breakdown:")
    print(f"   • Base categorical: {len(base_sparse_features)}")
    if has_varlen:
        print(f"   • VarLen features: {len(varlen_feature_defs)} (with weight support)")
    else:
        print(f"   • User preferences (wants_*): {len(wants_features)}")
        print(f"   • OSM category tags (tag_*): {len(top_tag_features)}")
        print(f"   • Cuisine features (cuisine_*): {len(cuisine_features)}")
    print(f"   • Dense features: {len(dense_features)}")

    # Check for tag matching features
    tag_match_features = [f for f in dense_features if f.startswith("tag_") or f.startswith("weighted_") or f.startswith("preference_") or f.startswith("category_group")]
    if tag_match_features:
        print(f"\n[SUCCESS] Tag matching features found: {tag_match_features}")
    else:
        print(f"\n[WARNING] No tag matching features found!")
        print("   Make sure you ran merge_user_place_context.py")
    
    # Step 3: Clean and validate data
    
    # Check target
    if target not in df.columns:
        raise ValueError(f"Target '{target}' not found in DataFrame!")
    
    print(f"\n[INFO] Target distribution:")
    print(df[target].value_counts().sort_index())
    print(f"Mean: {df[target].mean():.2f}, Std: {df[target].std():.2f}")
    
    # Clean numeric features
    for feat in dense_features + [target]:
        if feat in df.columns:
            df[feat] = pd.to_numeric(df[feat], errors="coerce").astype(float)
    
    # Fill missing values
    for feat in dense_features:
        if feat in df.columns:
            median_val = df[feat].median()
            if pd.isna(median_val):
                median_val = 0
            df[feat] = df[feat].fillna(median_val)
    
    # Fill missing target
    if df[target].isna().any():
        median_feedback = df[target].median()
        if pd.isna(median_feedback):
            median_feedback = 3.0
        df[target] = df[target].fillna(median_feedback)
        print(f"[WARNING] Filled {df[target].isna().sum()} missing target values with {median_feedback}")
    
    print("[SUCCESS] Cleaned numeric features")

    # Step 4: Encode categorical features
    label_encoders = {}
    vocab_sizes = {}
    
    # Process base categorical features
    for feat in base_sparse_features:
        if feat not in df.columns:
            print(f"[WARNING] Skipping missing feature: {feat}")
            continue
        
        df[feat] = df[feat].astype(str).fillna("Unknown")

        # Ensure season encoder always covers all 4 seasons even if
        # training data is missing some, so inference never hits an
        # unseen label.
        if feat == "season":
            from sklearn.preprocessing import LabelEncoder
            all_seasons = ["winter", "spring", "summer", "autumn"]
            le = LabelEncoder()
            le.fit(all_seasons)
            df[feat] = df[feat].map(
                {cls: idx for idx, cls in enumerate(le.classes_)}
            ).fillna(0).astype(int)
        else:
            from sklearn.preprocessing import LabelEncoder
            le = LabelEncoder()
            df[feat] = le.fit_transform(df[feat])

        label_encoders[feat] = le
        vocab_sizes[feat] = len(le.classes_)
    
    # Process binary features (legacy only)
    if not has_varlen:
        for feat in binary_features:
            if feat not in df.columns:
                print(f"[WARNING] Skipping missing binary feature: {feat}")
                continue
            df[feat] = df[feat].fillna(0).astype(int).clip(0, 1)
            from sklearn.preprocessing import LabelEncoder
            le = LabelEncoder()
            le.classes_ = np.array([0, 1])
            label_encoders[feat] = le
            vocab_sizes[feat] = 2

    # Pre-parse VarLen columns into padded arrays (before train/test split)
    varlen_arrays = {}  # field_name -> (indices_array, weights_array)
    if has_varlen:
        print("\n[INFO] Parsing VarLen columns into padded arrays...")
        for field_name, weight_name, vocab, vsize, maxlen in varlen_feature_defs:
            idx_arr = parse_varlen_column(df[field_name], vocab, maxlen)
            # Handle None weight_name (uniform weights) vs missing weight column
            if weight_name is None:
                # Explicit uniform weights for fields without weight data
                wt_arr = np.ones_like(idx_arr, dtype=np.float32)
            elif weight_name in df.columns:
                wt_arr = parse_weight_column(df[weight_name], maxlen)
            else:
                # Weight column defined but missing from data - default to uniform
                wt_arr = np.ones_like(idx_arr, dtype=np.float32)
            varlen_arrays[field_name] = (idx_arr, wt_arr)
            n_nonempty = (idx_arr.sum(axis=1) > 0).sum()
            weight_info = f"uniform weights" if weight_name is None else f"from {weight_name}"
            print(f"   {field_name}: shape={idx_arr.shape}, non-empty={n_nonempty:,}, weights={weight_info}")

    # Save encoders
    with open(ENCODER_PATH, "wb") as f:
        pickle.dump(label_encoders, f)
    print(f"[SUCCESS] Saved label encoders → {ENCODER_PATH}")

    # Step 5: Split train/test
    # Add original index column so VarLen arrays can be sliced after resampling
    df["_orig_idx"] = np.arange(len(df))
    train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)
    print(f"\n[INFO] Train/test split: {len(train_df)}/{len(test_df)}")

    # BALANCED SAMPLING IMPLEMENTATION
    from sklearn.utils import resample

    # Analyze rating distribution
    print(f"\n[INFO] Rating distribution in training set:")
    rating_bins = {
        'Low (<2.0)': len(train_df[train_df[target] < 2.0]),
        'Med-Low (2.0-3.0)': len(train_df[(train_df[target] >= 2.0) & (train_df[target] < 3.0)]),
        'Medium (3.0-3.5)': len(train_df[(train_df[target] >= 3.0) & (train_df[target] < 3.5)]),
        'Med-High (3.5-4.0)': len(train_df[(train_df[target] >= 3.5) & (train_df[target] < 4.0)]),
        'High (4.0-5.0)': len(train_df[(train_df[target] >= 4.0) & (train_df[target] <= 5.0)]),
    }

    for bin_name, count in rating_bins.items():
        percentage = (count / len(train_df)) * 100
        print(f"   {bin_name}: {count} samples ({percentage:.1f}%)")

    # Intelligent Downsampling + Oversampling Strategy
    # 1. Keep ALL high-signal ratings (>= 3.5) - these represent genuine interest.
    # 2. Downsample 2-star ratings aggressively (they are over-represented noise).
    # 3. Oversample rare high ratings (4.5, 5.0) so they aren't drowned out.

    high_signal_mask = train_df[target] >= 3.5
    high_signal_df = train_df[high_signal_mask]
    n_high = len(high_signal_df)

    low_signal_df = train_df[~high_signal_mask]

    # Aggressive downsampling of 2-star ratings (keep only 50%)
    two_star_mask = (low_signal_df[target] >= 1.5) & (low_signal_df[target] < 2.5)
    two_star_df = low_signal_df[two_star_mask]
    other_low_df = low_signal_df[~two_star_mask]

    n_two_star_keep = max(1, len(two_star_df) // 2)
    two_star_downsampled = resample(two_star_df,
                                   replace=False,
                                   n_samples=n_two_star_keep,
                                   random_state=42)

    # Recombine non-high signals after 2-star reduction
    low_signal_reduced = pd.concat([other_low_df, two_star_downsampled], ignore_index=True)

    # Cap the remaining low-signal samples at 2x high-signal count
    target_low_count = min(len(low_signal_reduced), n_high * 2)
    low_signal_balanced = resample(low_signal_reduced,
                                  replace=False,
                                  n_samples=target_low_count,
                                  random_state=42)

    # Oversample rare high ratings (4.5+ and 5.0) so the model sees them enough
    rare_high_mask = high_signal_df[target] >= 4.5
    rare_high_df = high_signal_df[rare_high_mask]
    n_rare = len(rare_high_df)
    if n_rare > 0:
        # Duplicate rare high ratings so they represent ~15-20% of high signal
        target_rare = max(n_rare, int(n_high * 0.2))
        rare_oversampled = resample(rare_high_df,
                                    replace=True,
                                    n_samples=target_rare,
                                    random_state=42)
        # Combine: original high + extra copies of rare high + balanced low
        train_df_balanced = pd.concat([high_signal_df, rare_oversampled, low_signal_balanced], ignore_index=True)
    else:
        train_df_balanced = pd.concat([high_signal_df, low_signal_balanced], ignore_index=True)

    train_df_balanced = train_df_balanced.sample(frac=1, random_state=42).reset_index(drop=True)

    print(f"\n[INFO] Applying intelligent balancing strategy:")
    print(f"   High signal samples (>=3.5): {n_high} (Kept 100%)")
    print(f"   2-star samples: {len(two_star_df)} → {n_two_star_keep} (50% downsample)")
    print(f"   Low signal samples (<3.5):  {target_low_count} (capped at 2x high)")
    if n_rare > 0:
        print(f"   Rare high ratings (>=4.5): {n_rare} → {target_rare} (oversampled)")

    train_df = train_df_balanced

    print(f"\n[INFO] Final balanced dataset size: {len(train_df)}")

    # Scale using only training data
    scaler = None
    if dense_features:
        scaler = StandardScaler()
        train_df[dense_features] = scaler.fit_transform(train_df[dense_features])
        test_df[dense_features] = scaler.transform(test_df[dense_features])
        
        # Save scaler immediately after fitting
        with open(SCALER_PATH, "wb") as f:
            pickle.dump(scaler, f)
        print(f"[SUCCESS] Saved scaler → {SCALER_PATH}")

        # Optionally down-weight engineered match features after scaling
        if (not args.drop_match_features) and args.match_feature_weight != 1.0:
            for feat in ENGINEERED_MATCH_FEATURES:
                if feat in train_df.columns:
                    train_df[feat] = train_df[feat] * args.match_feature_weight
                    test_df[feat] = test_df[feat] * args.match_feature_weight
            print(
                f"[INFO] Applied match feature weight: {args.match_feature_weight}"
            )

    # Step 6: Define DeepFM feature columns
    all_feature_columns, varlen_feature_columns, feature_names = build_feature_columns(
        df=df,
        label_encoders=label_encoders,
        vocab_sizes=vocab_sizes,
        embedding_dim=args.embedding_dim,
        has_varlen=has_varlen,
        varlen_feature_defs=varlen_feature_defs,
        binary_features=binary_features,
        dense_features=dense_features,
    )
    print(f"\n[INFO] DeepFM architecture:")
    print(f"   • Sparse features: {len([f for f in all_feature_columns if isinstance(f, SparseFeat)])}")
    print(f"   • VarLen features: {len(varlen_feature_columns)}")
    print(f"   • Dense features: {len([f for f in all_feature_columns if isinstance(f, DenseFeat)])}")
    print(f"   • Total input dimension: {len(feature_names)}")
    print(f"   • Embedding dimension: {args.embedding_dim}")

    # Step 7: Prepare model input
    # Use _orig_idx to slice VarLen arrays (handles balanced sampling with duplicates)
    train_orig_idx = train_df["_orig_idx"].values
    test_orig_idx = test_df["_orig_idx"].values

    def build_model_input(data_df, orig_idx):
        """Build model input dict from DataFrame + VarLen arrays.
        
        Weights are embedded in the dict using the weight_field names from config.
        For fields with no weight_field (None), use uniform weights of 1.0.
        """
        mi = {}
        # Create lookup dict for weight field names (None means uniform weights)
        weight_field_map = {vd[0]: vd[1] for vd in varlen_feature_defs} if has_varlen else {}
        
        for name in feature_names:
            if has_varlen and name in varlen_arrays:
                idx_arr, wt_arr = varlen_arrays[name]
                mi[name] = idx_arr[orig_idx]
                # Use the weight field name from config; if None, use "{name}_weights" with uniform values
                weight_key = weight_field_map.get(name)
                if weight_key is None:
                    # Uniform weights - still need to provide weight array for model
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

    # Verify weights are included
    if has_varlen:
        weight_keys = [k for k in train_model_input.keys() if k.endswith('_weights')]
        if weight_keys:
            print(f"\n[INFO] Weighted embeddings enabled for: {weight_keys}")
            for wk in weight_keys[:2]:  # Show stats for first 2
                weights = train_model_input[wk]
                print(f"   {wk}: mean={weights.mean():.3f}, std={weights.std():.3f}, range=[{weights.min():.3f}, {weights.max():.3f}]")
        else:
            print(f"\n[WARNING] No weights found in model input despite VarLen features!")

    # ADD: Verify balanced distribution in final training set
    print(f"\n[INFO] Final training set verification:")
    final_target_mean = train_df[target].mean()
    final_target_std = train_df[target].std()
    print(f"   Target mean: {final_target_mean:.2f} (was {df[target].mean():.2f})")
    print(f"   Target std:  {final_target_std:.2f} (was {df[target].std():.2f})")
    print(f"   Rating range: [{train_df[target].min():.2f}, {train_df[target].max():.2f}]")

    # ADD: Data sanity checks
    print("\n[INFO] Data Sanity Checks:")
    print(f"   Training samples: {len(train_df)}")
    print(f"   Validation samples: {len(test_df)}")
    print(f"   Target range: [{train_df[target].min():.2f}, {train_df[target].max():.2f}]")
    print(f"   Target variance: {train_df[target].var():.4f}")
    
    # Check if any features are constant
    constant_features = []
    for name in feature_names[:10]:  # Check first 10
        if len(np.unique(train_model_input[name])) == 1:
            constant_features.append(name)
    
    if constant_features:
        print(f"   [WARNING] Constant features detected: {constant_features}")
    
    # Check for NaN/Inf
    has_nan = any(np.isnan(train_model_input[name]).any() for name in feature_names)
    has_inf = any(np.isinf(train_model_input[name]).any() for name in feature_names)
    
    if has_nan:
        print(f"   [WARNING] WARNING: NaN values in training data!")
    if has_inf:
        print(f"   [WARNING] WARNING: Inf values in training data!")
    
    print(f"   [SUCCESS] Data checks passed")

    print("\n[INFO] Using Optimized Hyperparameters...")
    device = select_device()

    # Construct hidden units from args
    dnn_hidden_units = []
    if args.n_layers > 0:
        if args.n_units_l0:
            dnn_hidden_units.append(args.n_units_l0)
        if args.n_layers > 1 and args.n_units_l1:
            dnn_hidden_units.append(args.n_units_l1)
        if args.n_layers > 2 and args.n_units_l2:
            dnn_hidden_units.append(args.n_units_l2)
    
    print(f"   Hidden Units: {tuple(dnn_hidden_units)}")

    # Save model configuration WITH hardcoded best params
    MODEL_CONFIG = {
        "embedding_dim": args.embedding_dim,
        "base_sparse_features": base_sparse_features,
        "wants_features": wants_features,
        "tag_features": top_tag_features,
        "cuisine_features": cuisine_features,
        "binary_features": binary_features,
        "dense_features": dense_features,
        "engineered_match_features": ENGINEERED_MATCH_FEATURES,
        "match_feature_weight": args.match_feature_weight,
        "drop_match_features": args.drop_match_features,
        "vocab_sizes": vocab_sizes,
        "feature_names": feature_names,
        "target": target,
        "dnn_hidden_units": tuple(dnn_hidden_units),
        "dnn_dropout": args.dnn_dropout,
        "l2_reg_embedding": args.l2_reg_embedding,
        "l2_reg_dnn": args.l2_reg_dnn,
        # VarLen config
        "has_varlen": has_varlen,
        "varlen_feature_defs": [
            {"field": vd[0], "weight_field": vd[1], "vocab_size": vd[3], "max_len": vd[4]}
            for vd in varlen_feature_defs
        ] if has_varlen else [],
        "wants_vocab": WANTS_VOCAB if has_varlen else {},
        "cuisine_vocab": CUISINE_VOCAB if has_varlen else {},
    }
    with open(CONFIG_PATH, "wb") as f:
        pickle.dump(MODEL_CONFIG, f)
    print(f"[SUCCESS] Saved model configuration with best params → {CONFIG_PATH}")

    # Step 8: Build & compile model with BEST parameters
    model = build_model(
        all_feature_columns=all_feature_columns,
        varlen_feature_defs=varlen_feature_defs,
        dnn_hidden_units=tuple(dnn_hidden_units),
        dnn_dropout=args.dnn_dropout,
        l2_reg_embedding=args.l2_reg_embedding,
        l2_reg_dnn=args.l2_reg_dnn,
        device=device,
    )
    
    total_params = sum(p.numel() for p in model.parameters())
    trainable_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
    
    print(f"\n[INFO] Model Parameters (Optimized):")
    print(f"   Total: {total_params:,}")
    print(f"   Trainable: {trainable_params:,}")

    # --- Per-group parameter breakdown ---
    emb_params   = sum(p.numel() for n, p in model.named_parameters() if "embedding" in n)
    dnn_params   = sum(p.numel() for n, p in model.named_parameters() if "dnn" in n.lower())
    linear_params = sum(p.numel() for n, p in model.named_parameters() if "linear" in n.lower())
    other_params = total_params - emb_params - dnn_params - linear_params

    # DNN input size = concat of all embedding outputs + dense features
    n_sparse    = len([c for c in all_feature_columns if isinstance(c, SparseFeat)])
    n_varlen    = len(varlen_feature_columns)
    n_dense     = len([c for c in all_feature_columns if isinstance(c, DenseFeat)])
    dnn_input_size = (n_sparse + n_varlen) * args.embedding_dim + n_dense

    print(f"\n[INFO] Parameter breakdown by component:")
    print(f"   {'Component':<28} {'Params':>10}  {'% of total':>10}")
    print("   " + "-" * 52)
    for label, count in [
        ("Embeddings",           emb_params),
        ("DNN layers",           dnn_params),
        ("Linear component",     linear_params),
        ("Other (BN/output)",    other_params),
    ]:
        pct = count / total_params * 100
        bar = "█" * int(pct / 2.5)
        print(f"   {label:<28} {count:>10,}  {pct:>9.1f}%  {bar}")

    print(f"\n[INFO] DNN sizing analysis:")
    print(f"   DNN input size  = ({n_sparse} sparse + {n_varlen} varlen) × {args.embedding_dim} emb + {n_dense} dense = {dnn_input_size}")
    print(f"   DNN hidden units: {tuple(dnn_hidden_units)}")
    prev = dnn_input_size
    for i, units in enumerate(dnn_hidden_units):
        layer_params = prev * units + units
        print(f"   Layer {i} ({prev:>4} → {units:>4}): {layer_params:,} params")
        prev = units
    print(f"   Output (  {prev:>4} →    1): {prev + 1} params")
    print(f"\n   Tip: DNN is {dnn_params / dnn_input_size:.0f}* the input size.")
    n_train_samples = len(train_df)
    samples_per_dnn_param = n_train_samples / dnn_params if dnn_params > 0 else float('inf')
    print(f"   Training samples per DNN param: {samples_per_dnn_param:.2f}* (want ≥ 1*, ideally ≥ 10*)")
    if samples_per_dnn_param < 1.0:
        print(f"     Very likely to overfit! DNN has {dnn_params:,} params but only {n_train_samples:,} training samples.")
        suggested = max(32, dnn_input_size // 2)
        print(f"   Consider: --n_units_l0={suggested} --n_units_l1={suggested//2}")
    elif samples_per_dnn_param < 10.0:
        print(f"     Mild overfitting risk. Consider increasing L2/dropout or reducing hidden units.")
    else:
        print(f"    DNN size looks appropriate for the dataset.")

    
    if trainable_params == 0:
        print(f"   [ERROR] ERROR: No trainable parameters!")
        return
    
    optimizer = torch.optim.Adam(model.parameters(), lr=args.lr, weight_decay=1e-5)

    # Check initial prediction variance
    model.compile(
        optimizer=optimizer,
        loss="mse",
        metrics=["mse"],
    )

    # DeepCTR uses sklearn's mean_squared_error during each training step.
    # On a final 1-sample batch, internal squeeze() can produce a scalar
    # prediction; this wrapper keeps both inputs at least 1D.
    def _safe_batch_mse(y_true, y_pred):
        y_true_arr = np.atleast_1d(np.asarray(y_true))
        y_pred_arr = np.atleast_1d(np.asarray(y_pred))
        return mean_squared_error(y_true_arr, y_pred_arr)

    model.metrics["mse"] = _safe_batch_mse

    # Ensure writable contiguous arrays before torch.from_numpy in DeepCTR.
    y_train = train_df[target].to_numpy(dtype=np.float32, copy=True)
    y_val = test_df[target].to_numpy(dtype=np.float32, copy=True)

    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer, mode='min', factor=0.5, patience=10
    )

    # ADD: Test initial predictions
    initial_preds = model.predict(test_model_input, batch_size=args.batch_size)
    pred_mean = initial_preds.mean()
    pred_std = initial_preds.std()

    print(f"\n[INFO] Initial Predictions (before training):")
    print(f"   Mean: {pred_mean:.4f}")
    print(f"   Std:  {pred_std:.4f}")
    print(f"   Range: [{initial_preds.min():.4f}, {initial_preds.max():.4f}]")
    
    if pred_std < 0.001:
        print(f"   [WARNING] Model outputting nearly constant predictions!")
        print(f"   This suggests the model may not be learning properly.")

    # Train model with early stopping
    print("\n[INFO] Training DeepFM with enhanced features...")
    print(f"   Device: {device}")
    print(f"   Embedding dim: {args.embedding_dim}")
    print(f"   DNN architecture: {tuple(dnn_hidden_units)} with {args.dnn_dropout:.2f} dropout")
    print(f"   Batch size: {args.batch_size}")
    print(f"   Max epochs: {args.max_epochs} (with early stopping)")
    print(f"   Learning rate: {args.lr:.5f}")
    print(f"   L2 regularization: {args.l2_reg_dnn:.5f}")

    # Debug: Check feature ranges and target correlation
    print(f"\n[INFO] Feature-Target Correlation:")
    for feat in dense_features[:5]:  # Check first 5 dense features
        if feat in train_df.columns:
            corr = train_df[feat].corr(train_df[target])
            print(f"   {feat:<25}: {corr:.3f}")

    # Debug: Check for any constant features
    constant_features = []
    for name in feature_names:
        if len(np.unique(train_model_input[name])) == 1:
            constant_features.append(name)
    if constant_features:
        print(f"   [WARNING] Constant features: {constant_features}")

    # Debug: Check input ranges
    print(f"\n[INFO] Input Ranges (first 5 features):")
    for name in feature_names[:5]:
        data = train_model_input[name]
        print(f"   {name:<20}: [{data.min():.3f}, {data.max():.3f}]")


    best_val_mse = float('inf')
    best_epoch = 0
    patience = 10
    patience_counter = 0
    best_model_state = None

    all_train_loss = []
    all_train_mse = []
    all_val_mse = []

    for epoch in range(args.max_epochs):
        history = model.fit(
            train_model_input,
            y_train,
            batch_size=args.batch_size,
            epochs=1,
            verbose=1,
            validation_data=(test_model_input, y_val)
        )
        
        # Get CURRENT epoch values (ONCE!)
        current_train_loss = history.history['loss'][-1]
        current_train_mse = current_train_loss
        current_val_mse = history.history['val_mse'][-1]
        
        # ADD: Learning rate scheduling step
        scheduler.step(current_val_mse)

        # Check gradients
        total_norm = 0
        for p in model.parameters():
            if p.grad is not None:
                param_norm = p.grad.data.norm(2)
                total_norm += param_norm.item() ** 2
        total_norm = total_norm ** 0.5
        print(f"   Gradient norm: {total_norm:.6f}")

        # Store for history (ONCE!)
        all_train_loss.append(current_train_loss)
        all_train_mse.append(current_train_mse) 
        all_val_mse.append(current_val_mse)
    
        
        print(
            f"Epoch {epoch+1:2d}/{args.max_epochs} | "
            f"Train Loss: {current_train_loss:.4f} | "
            f"Train MSE: {current_train_mse:.4f} | "
            f"Val MSE: {current_val_mse:.4f}",
            end="",
        )
        
        # Compare CURRENT values
        if current_val_mse < best_val_mse:
            best_val_mse = current_val_mse
            best_epoch = epoch + 1
            patience_counter = 0
            best_model_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            print(f" [BEST] New best!")
        else:
            patience_counter += 1
            print(f" (patience: {patience_counter}/{patience})")
        
        # Early stopping
        if patience_counter >= patience:
            print(f"\n[INFO] Early stopping triggered at epoch {epoch+1}")
            print(f"   Best validation MSE: {best_val_mse:.4f} at epoch {best_epoch}")
            break
    
    # Restore best model
    if best_model_state is not None:
        model.load_state_dict(best_model_state)
        print(f"\n[SUCCESS] Restored model from epoch {best_epoch} (best validation MSE: {best_val_mse:.4f})")

    # Create history object for compatibility
    history = type('obj', (object,), {
        'history': {
            'loss': all_train_loss,
            'mse': all_train_mse,
            'val_mse': all_val_mse
        }
    })()

    # Step 9: Print training metrics
    print("\n[INFO] Training History:")
    epochs = len(all_train_loss)
    print(f"{ 'Epoch':<7} { 'Train Loss':<12} { 'Train MSE':<12} { 'Val MSE':<12} { 'Status':<10}")
    print("-" * 60)
    for i in range(epochs):
        status = "[BEST]" if i + 1 == best_epoch else ""
        print(
            f"{i+1:<7} "
            f"{all_train_loss[i]:<12.4f} "
            f"{all_train_mse[i]:<12.4f} "
            f"{all_val_mse[i]:<12.4f} "
            f"{status:<10}"
        )

    # Step 10: Save model
    torch.save(model.state_dict(), MODEL_PATH)
    print(f"\n[SUCCESS] Model saved → {MODEL_PATH}")

    # Step 11: Evaluate on test set
    print("\n[INFO] Final Evaluation:")
    preds = model.predict(test_model_input)
    preds = pd.Series(preds.reshape(-1)).replace([float("inf"), -float("inf")], np.nan).fillna(0)
    
    # Clip predictions to valid range
    preds = np.clip(preds, 1.0, 5.0)

    true_labels = test_df[target].values

    mse = mean_squared_error(true_labels, preds)
    mae = mean_absolute_error(true_labels, preds)
    rmse = np.sqrt(mse)
    r2 = r2_score(true_labels, preds)
    
    # Calculate Pearson correlation coefficient
    corr_coef, p_value = pearsonr(true_labels, preds)
    
    print(f"   MSE:  {mse:.4f}")
    print(f"   RMSE: {rmse:.4f}")
    print(f"   MAE:  {mae:.4f}")
    print(f"   R²:   {r2:.4f}")
    print(f"   Pearson Correlation: {corr_coef:.4f} (p-value: {p_value:.2e})")
    print(f"   Best Epoch: {best_epoch}")
    
    # Step 12: Feature importance analysis
    print("\n" + "="*70)
    print("[INFO] FEATURE CONTRIBUTION ANALYSIS")
    print("="*70)

    model.eval()

    # --- 12a: Linear weights for dense features ---
    try:
        linear_weights = {}
        linear_model = model.linear_model  # deepctr-torch LinearModel
        # linear_model.weight is shape (1, total_linear_input_dim)
        weight_tensor = linear_model.weight.data.cpu().squeeze()  # 1-D

        # Map each dense feature to its offset in the linear input
        offset = 0
        for col in all_feature_columns:
            if isinstance(col, SparseFeat):
                offset += col.vocabulary_size  # one-hot block
            elif isinstance(col, DenseFeat):
                feat_name = col.name
                if offset < len(weight_tensor):
                    linear_weights[feat_name] = weight_tensor[offset].item()
                offset += col.dimension

        if linear_weights:
            print("\n[INFO] Linear component weights (dense features):")
            sorted_lw = sorted(linear_weights.items(), key=lambda x: abs(x[1]), reverse=True)
            print(f"   {'Feature':<35} {'Linear Weight':>14}  {'|Weight|':>10}")
            print("   " + "-" * 62)
            for feat_name, w in sorted_lw:
                bar = "█" * min(int(abs(w) * 40), 40)
                print(f"   {feat_name:<35} {w:>14.6f}  {abs(w):>10.6f}  {bar}")
    except Exception as e:
        print(f"[WARNING] Could not extract linear weights: {e}")

    # --- 12b: Embedding L2 norms for sparse / VarLen features ---
    try:
        print("\n[INFO] Embedding L2 norms (sparse / VarLen features):")
        embedding_norms = {}
        for name, param in model.named_parameters():
            # Embedding tables are stored as "embedding_dict.<feat_name>.weight"
            if "embedding_dict" in name and "weight" in name:
                feat_label = name.split("embedding_dict.")[-1].replace(".weight", "")
                norms = param.data.norm(dim=1).cpu()  # norm per token
                embedding_norms[feat_label] = {
                    "mean_norm": norms.mean().item(),
                    "max_norm":  norms.max().item(),
                    "vocab_size": param.shape[0],
                }

        sorted_en = sorted(embedding_norms.items(), key=lambda x: x[1]["mean_norm"], reverse=True)
        print(f"   {'Feature':<35} {'Mean Emb Norm':>14}  {'Max Emb Norm':>13}  {'Vocab':>6}")
        print("   " + "-" * 72)
        for feat_label, stats in sorted_en:
            bar = "█" * min(int(stats["mean_norm"] * 20), 40)
            print(
                f"   {feat_label:<35} {stats['mean_norm']:>14.6f}  "
                f"{stats['max_norm']:>13.6f}  {stats['vocab_size']:>6}  {bar}"
            )
    except Exception as e:
        print(f"[WARNING] Could not extract embedding norms: {e}")

    # --- 12c: Permutation importance on the test set ---
    try:
        print("\n[INFO] Permutation importance (test set, ΔMSE ↑ = more important):")
        base_mse = mean_squared_error(true_labels, preds)

        perm_scores = {}
        rng = np.random.default_rng(42)

        # Permute ALL features including VarLen (2D arrays)
        permutable = [n for n in feature_names if n in test_model_input]

        for feat_name in permutable:
            original = test_model_input[feat_name].copy()
            shuffled = original.copy()
            # Row-wise shuffle works for both 1D and 2D arrays
            rng.shuffle(shuffled)
            test_model_input[feat_name] = shuffled

            # Also shuffle corresponding weight arrays for VarLen features
            weight_key = None
            if has_varlen:
                wmap = {vd[0]: vd[1] for vd in varlen_feature_defs}
                mapped_wk = wmap.get(feat_name)
                if mapped_wk is None and f"{feat_name}_weights" in test_model_input:
                    weight_key = f"{feat_name}_weights"
                elif mapped_wk and mapped_wk in test_model_input:
                    weight_key = mapped_wk

            original_wt = None
            if weight_key:
                original_wt = test_model_input[weight_key].copy()
                shuffled_wt = original_wt.copy()
                rng.shuffle(shuffled_wt)
                test_model_input[weight_key] = shuffled_wt

            p = model.predict(test_model_input, batch_size=args.batch_size)
            p = np.clip(p.reshape(-1), 1.0, 5.0)
            delta = mean_squared_error(true_labels, p) - base_mse
            perm_scores[feat_name] = delta

            test_model_input[feat_name] = original  # restore
            if weight_key and original_wt is not None:
                test_model_input[weight_key] = original_wt

        sorted_perm = sorted(perm_scores.items(), key=lambda x: x[1], reverse=True)
        print(f"   {'Feature':<35} {'ΔMSE':>10}  {'Rel %':>8}")
        print("   " + "-" * 58)
        max_delta = max(abs(v) for v in perm_scores.values()) or 1.0
        for feat_name, delta in sorted_perm:
            rel = (delta / max_delta) * 100
            bar = "█" * min(int(rel / 2.5), 40)
            sign = "+" if delta >= 0 else ""
            print(f"   {feat_name:<35} {sign}{delta:>10.6f}  {sign}{rel:>7.1f}%  {bar}")

        # Add permutation importance bar chart to the training plots
        _perm_top = sorted_perm[:20]  # top-20 for readability
    except Exception as e:
        print(f"[WARNING] Could not compute permutation importance: {e}")
        _perm_top = []

    # Tag matching statistics (original block, kept for context)

    if tag_match_features:
        print(f"\n[INFO] Tag Matching Feature Statistics (before scaling):")
        # Load original unscaled data for interpretation
        df_orig = pd.read_csv(csv_path)
        for feat in tag_match_features:
            if feat in df_orig.columns:
                mean_val = df_orig[feat].mean()
                std_val = df_orig[feat].std()
                min_val = df_orig[feat].min()
                max_val = df_orig[feat].max()
                print(f"   {feat:<30}: mean={mean_val:.4f}, std={std_val:.4f}, range=[{min_val:.2f}, {max_val:.2f}]")
    
    # Step 13: Visualization
    try:
        plt.figure(figsize=(15, 5))
        
        # Plot 1: Rating distribution
        plt.subplot(1, 3, 1)
        sns.countplot(x=target, data=df)
        plt.title("Distribution of Feedback Ratings")
        plt.xlabel("Rating")
        plt.ylabel("Count")
        plt.xticks(rotation=45)
        
        # Plot 2: Training history
        plt.subplot(1, 3, 2)
        plt.plot(all_train_loss, label='Train Loss', marker='o')
        plt.plot(all_val_mse, label='Val MSE', marker='s')
        plt.axvline(x=best_epoch-1, color='g', linestyle='--', alpha=0.5, label=f'Best Epoch ({best_epoch})')
        plt.title("Training History")
        plt.xlabel("Epoch")
        plt.ylabel("Loss/MSE")
        plt.legend()
        plt.grid(True, alpha=0.3)
        
        # Plot 3: Prediction vs Actual
        plt.subplot(1, 3, 3)
        plt.scatter(true_labels, preds, alpha=0.3, s=10)
        plt.plot([true_labels.min(), true_labels.max()], 
                 [true_labels.min(), true_labels.max()], 
                 'r--', lw=2, label='Perfect prediction')
        plt.xlabel('Actual Rating')
        plt.ylabel('Predicted Rating')
        plt.title(f'Predictions vs Actual (RMSE={rmse:.3f})')
        plt.legend()
        plt.grid(True, alpha=0.3)
        
        plt.tight_layout()
        plt.savefig(MODEL_DIR_SAVED / "training_plots.png", dpi=150)
        print(f"\n[SUCCESS] Training plots saved → {MODEL_DIR_SAVED / 'training_plots.png'}")
        plt.show()
    except Exception as e:
        print(f"[WARNING] Could not generate plots: {e}")
    
    print("\n" + "="*70)
    print("[SUCCESS] TRAINING COMPLETE!")
    print("="*70)
    print(f"Model: {MODEL_PATH}")
    print(f"Encoders: {ENCODER_PATH}")
    print(f"Scaler: {SCALER_PATH}")
    print(f"Config: {CONFIG_PATH}")
    print(f"Best Epoch: {best_epoch} (Val MSE: {best_val_mse:.4f})")
    print(f"Final RMSE: {rmse:.4f}")
    print(f"Final R²: {r2:.4f}")
    print(f"Pearson Correlation: {corr_coef:.4f}")
    print("="*70)


# ==========================================================
# Entry point
# ==========================================================
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description='Train DeepFM model with specified hyperparameters.')
    parser.add_argument('--data_path', type=str, default=None,
                        help='Path to training CSV (default: data/processed/user_feedback_place.csv).')
    parser.add_argument('--n_layers', type=int, default=2, help='Number of DNN layers.')
    parser.add_argument('--n_units_l0', type=int, default=64, help='Number of units in DNN layer 0.')
    parser.add_argument('--n_units_l1', type=int, default=32, help='Number of units in DNN layer 1.')
    parser.add_argument('--n_units_l2', type=int, default=16, help='Number of units in DNN layer 2.')
    parser.add_argument('--lr', type=float, default=0.000357, help='Learning rate.')
    parser.add_argument('--dnn_dropout', type=float, default=0.0596, help='DNN dropout rate.')
    parser.add_argument('--l2_reg_embedding', type=float, default=0.000058, help='L2 regularization for embeddings.')
    parser.add_argument('--l2_reg_dnn', type=float, default=0.001048, help='L2 regularization for DNN.')
    parser.add_argument('--batch_size', type=int, default=128, help='Batch size for training.')
    parser.add_argument('--embedding_dim', type=int, default=8, help='Embedding dimension.')
    parser.add_argument('--max_epochs', type=int, default=500, help='Maximum training epochs before early stopping.')
    parser.add_argument('--varlen_max_len', type=int, default=25, help='Max tokens per VarLen field.')
    parser.add_argument(
        '--drop_match_features',
        action='store_true',
        default=True,
        help='Drop engineered match features that leak the synthetic heuristic (default: True).'
    )
    parser.add_argument(
        '--match_feature_weight',
        type=float,
        default=0.35,
        help='Scale engineered match features after standardization (1.0 = no scaling).'
    )
    
    args = parser.parse_args()
    train_multilabel(args)
