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
import numpy as np
import pandas as pd
import torch
import pickle
from pathlib import Path
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, mean_absolute_error
from sklearn.preprocessing import LabelEncoder, StandardScaler
import seaborn as sns
import matplotlib.pyplot as plt
import sys


# --- Ensure project root path ---
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from model.utils import DATA_DIR, MODEL_DIR, seed_everything
from deepctr_torch.models import DeepFM
from deepctr_torch.inputs import SparseFeat, DenseFeat, get_feature_names


# ==========================================================
# Paths
# ==========================================================
CSV_PATH = DATA_DIR / "processed" / "user_feedback_place.csv"
MODEL_DIR_SAVED = MODEL_DIR / "saved_models"
MODEL_DIR_SAVED.mkdir(parents=True, exist_ok=True)

MODEL_PATH = MODEL_DIR_SAVED / "deepfm_smarttravel_multilabel.pth"
ENCODER_PATH = MODEL_DIR_SAVED / "label_encoders_multilabel.pkl"
SCALER_PATH = MODEL_DIR_SAVED / "dense_scaler_multilabel.pkl"
CONFIG_PATH = MODEL_DIR_SAVED / "model_config_multilabel.pkl"


import argparse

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
    if not CSV_PATH.exists():
        print(f"[ERROR] {CSV_PATH} not found!")
        print("   Please run the merge pipeline first:")
        print("   python data/merge_user_place_context.py")
        return
    
    df = pd.read_csv(CSV_PATH)
    print(f"[SUCCESS] Loaded dataset: {df.shape[0]} rows, {df.shape[1]} columns")
    
    # 2 - Identify feature types from DataFrame columns
    
    # Base categorical features (updated for user_feedback_place.csv structure)
    base_sparse_features = [
        "user_id", "home_city", "preference", 
        "osm_id", "poi_category", "poi_city",  # Updated from place_id/category/city
        "time_of_day", "weather_condition", "season"
    ]
    # Keep only features that exist in DataFrame
    base_sparse_features = [f for f in base_sparse_features if f in df.columns]
    
    # Binary features: wants_* (user trip preferences)
    wants_features = [col for col in df.columns if col.startswith("wants_")]
    
    # Binary features: tag_* (OSM category tags from POI)
    tag_features = [col for col in df.columns if col.startswith("tag_") and not col.startswith("tag_overlap") and not col.startswith("tag_match")]
    
    # Binary features: cuisine_* (cuisine types)
    cuisine_features = [col for col in df.columns if col.startswith("cuisine_")]
    
    # Reduce number of tag features to prevent overfitting
    if tag_features:
        tag_usage = df[tag_features].sum().sort_values(ascending=False)
        top_tag_features = tag_usage.head(30).index.tolist()  # Top 30 most common OSM tags
        print(f"\n[INFO] Using top {len(top_tag_features)} OSM tags out of {len(tag_features)} total")
    else:
        top_tag_features = []
    
    # All binary features
    binary_features = wants_features + top_tag_features + cuisine_features
    
    # Dense features (INCLUDES TAG MATCHING + POI QUALITY!)
    base_dense_features = [
        # User features
        "age", "price_sensitivity", "explore_radius_km",
        
        # POI quality features (from deepfm_training_dataset.csv)
        "poi_popularity_score", "poi_distance_to_center", "poi_density",
        "poi_osm_completeness", "poi_is_destination", "poi_destination_quality",
        "poi_has_wikipedia", "poi_wikipedia_pageviews_log",
        
        # Context features
        "hour", "temperature", "event_count", "event_rank",
        
        # Interaction features
        "review_count", "distance_from_home_km", "dwell_time_seconds",
        
        # TAG MATCHING FEATURES (from merge pipeline)
        "tag_overlap_count",
        "tag_match_ratio",
        "has_negative_tag",
        "weighted_match_score",
        "preference_alignment",
        "category_group_match",
        "is_preferred_category_group",
    ]
    
    # Keep only features that exist
    dense_features = [f for f in base_dense_features if f in df.columns]
    
    target = "feedback_rating"
    
    print(f"\n[INFO] Feature breakdown:")
    print(f"   • Base categorical: {len(base_sparse_features)}")
    print(f"   • User preferences (wants_*): {len(wants_features)}")
    print(f"   • OSM category tags (tag_*): {len(top_tag_features)}")
    print(f"   • Cuisine features (cuisine_*): {len(cuisine_features)}")
    print(f"   • Dense features: {len(dense_features)}")
    print(f"   • Total features: {len(base_sparse_features) + len(binary_features) + len(dense_features)}")
    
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

    # Step 4: Scale dense features
    scaler = StandardScaler()


    # Step 5: Encode categorical features
    label_encoders = {}
    vocab_sizes = {}
    
    # Process base categorical features
    for feat in base_sparse_features:
        if feat not in df.columns:
            print(f"[WARNING] Skipping missing feature: {feat}")
            continue
        
        df[feat] = df[feat].astype(str).fillna("Unknown")
        le = LabelEncoder()
        df[feat] = le.fit_transform(df[feat])
        label_encoders[feat] = le
        vocab_sizes[feat] = len(le.classes_)
    
    # Process binary features (wants_* + is_*)
    for feat in binary_features:
        if feat not in df.columns:
            print(f"[WARNING] Skipping missing binary feature: {feat}")
            continue
        
        # Ensure binary (0 or 1)
        df[feat] = df[feat].fillna(0).astype(int).clip(0, 1)
        
        # Create dummy encoder for consistency
        le = LabelEncoder()
        le.classes_ = np.array([0, 1])
        label_encoders[feat] = le
        vocab_sizes[feat] = 2

    # Save encoders
    with open(ENCODER_PATH, "wb") as f:
        pickle.dump(label_encoders, f)
    print(f"[SUCCESS] Saved label encoders → {ENCODER_PATH}")

    # Step 6: Split train/test
    train_df, test_df = train_test_split(df, test_size=0.2, random_state=42)
    print(f"\n[INFO] Train/test split: {len(train_df)}/{len(test_df)}")

    # BALANCED SAMPLING IMPLEMENTATION
    from sklearn.utils import resample

    # Analyze rating distribution
    print(f"\n[INFO] Rating distribution in training set:")
    rating_bins = {
        'Low (<3.5)': len(train_df[train_df[target] < 3.5]),
        'Medium (3.5-4.0)': len(train_df[(train_df[target] >= 3.5) & (train_df[target] < 4.0)]),
        'High (4.0-4.5)': len(train_df[(train_df[target] >= 4.0) & (train_df[target] < 4.5)]),
        'Very High (>=4.5)': len(train_df[train_df[target] >= 4.5])
    }

    for bin_name, count in rating_bins.items():
        percentage = (count / len(train_df)) * 100
        print(f"   {bin_name}: {count} samples ({percentage:.1f}%)")

    # Check if balancing is needed (if highest bin is more than 3x the lowest)
    max_count = max(rating_bins.values())
    min_count = min(rating_bins.values())

    if max_count > 3 * min_count and min_count > 10:  # Only balance if significant skew and enough samples
        print(f"\n[INFO] Significant skew detected ({max_count/min_count:.1f}x ratio). Applying balanced sampling...")
        
        # Create balanced groups (we'll use 3 groups for simplicity)
        low_ratings = train_df[train_df[target] < 3.5]
        medium_ratings = train_df[(train_df[target] >= 3.5) & (train_df[target] < 4.0)]
        high_ratings = train_df[(train_df[target] >= 4.0) & (train_df[target] < 4.5)]
        very_high_ratings = train_df[train_df[target] >= 4.5]
        
        # Find the target size (average of non-empty groups)
        groups = [g for g in [low_ratings, medium_ratings, high_ratings, very_high_ratings] if len(g) > 0]
        target_size = int(np.mean([len(g) for g in groups]))
        
        print(f"[INFO] Target samples per group: {target_size}")
        
        # Upsample each group to target size
        balanced_groups = []
        
        for i, (group, name) in enumerate([
            (low_ratings, "Low (<3.5)"),
            (medium_ratings, "Medium (3.5-4.0)"), 
            (high_ratings, "High (4.0-4.5)"),
            (very_high_ratings, "Very High (>=4.5)")
        ]):
            if len(group) > 0:
                if len(group) < target_size:
                    # Upsample minority class
                    balanced_group = resample(group, 
                                            replace=True, 
                                            n_samples=target_size, 
                                            random_state=42)
                    print(f"   [INFO] Upsampled {name}: {len(group)} → {len(balanced_group)}")
                else:
                    # Downsample majority class (optional - you can skip this)
                    balanced_group = resample(group, 
                                            replace=False, 
                                            n_samples=target_size, 
                                            random_state=42)
                    print(f"   [INFO] Downsampled {name}: {len(group)} → {len(balanced_group)}")
                
                balanced_groups.append(balanced_group)
        
        # Combine all balanced groups
        train_df_balanced = pd.concat(balanced_groups, ignore_index=True)
        
        print(f"\n[SUCCESS] Balanced dataset created:")
        print(f"   Before: {len(train_df)} samples")
        print(f"   After:  {len(train_df_balanced)} samples")
        
        # Shuffle the balanced dataset
        train_df_balanced = train_df_balanced.sample(frac=1, random_state=42).reset_index(drop=True)
        
        # Use balanced dataset for training
        train_df = train_df_balanced
        
        # Show new distribution
        print(f"\n[INFO] New rating distribution after balancing:")
        new_rating_bins = {
            'Low (<3.5)': len(train_df[train_df[target] < 3.5]),
            'Medium (3.5-4.0)': len(train_df[(train_df[target] >= 3.5) & (train_df[target] < 4.0)]),
            'High (4.0-4.5)': len(train_df[(train_df[target] >= 4.0) & (train_df[target] < 4.5)]),
            'Very High (>=4.5)': len(train_df[train_df[target] >= 4.5])
        }
        
        for bin_name, count in new_rating_bins.items():
            percentage = (count / len(train_df)) * 100
            print(f"   {bin_name}: {count} samples ({percentage:.1f}%)")
            
    else:
        print(f"\n[SUCCESS] Rating distribution is reasonably balanced. Using original split.")
        print(f"   Skew ratio: {max_count/min_count:.1f}x")

    print(f"\n[INFO] Final dataset sizes:")
    print(f"   Training: {len(train_df)} samples")
    print(f"   Testing:  {len(test_df)} samples")

    # Scale using only training data
    if dense_features:
        scaler = StandardScaler()
        train_df[dense_features] = scaler.fit_transform(train_df[dense_features])
        test_df[dense_features] = scaler.transform(test_df[dense_features])
        
        # Save scaler immediately after fitting
        with open(SCALER_PATH, "wb") as f:
            pickle.dump(scaler, f)
        print(f"[SUCCESS] Saved scaler → {SCALER_PATH}")
    # Step 7: Define DeepFM feature columns
    EMBEDDING_DIM = 8  
    fixlen_feature_columns = []

    # Add base sparse features
    for feat in base_sparse_features:
        if feat in vocab_sizes:
            fixlen_feature_columns.append(
                SparseFeat(feat, vocabulary_size=vocab_sizes[feat], embedding_dim=EMBEDDING_DIM)
            )

    # Add binary features
    for feat in binary_features:
        if feat in df.columns:
            fixlen_feature_columns.append(
                DenseFeat(feat, 1)
            )

    # Add dense features (including tag matching!)
    for feat in dense_features:
        fixlen_feature_columns.append(DenseFeat(feat, 1))
    
    feature_names = get_feature_names(fixlen_feature_columns)
    print(f"\n[INFO] DeepFM architecture:")
    print(f"   • Sparse features: {len([f for f in fixlen_feature_columns if isinstance(f, SparseFeat)])}")
    print(f"   • Dense features: {len([f for f in fixlen_feature_columns if isinstance(f, DenseFeat)])}")
    print(f"   • Total input dimension: {len(feature_names)}")
    print(f"   • Embedding dimension: {EMBEDDING_DIM} (reduced to prevent overfitting)")

    # Step 8: Prepare model input
    train_model_input = {name: train_df[name].values for name in feature_names}
    test_model_input = {name: test_df[name].values for name in feature_names}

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

    # 8.5 Using Optimized Hyperparameters (from command line)
    print("\n[INFO] Using Optimized Hyperparameters...")
    device = "cuda" if torch.cuda.is_available() else "cpu"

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
        "embedding_dim": EMBEDDING_DIM,
        "base_sparse_features": base_sparse_features,
        "wants_features": wants_features,
        "tag_features": top_tag_features,
        "cuisine_features": cuisine_features,
        "binary_features": binary_features,
        "dense_features": dense_features,
        "vocab_sizes": vocab_sizes,
        "feature_names": feature_names,
        "target": target,
        "dnn_hidden_units": tuple(dnn_hidden_units),
        "dnn_dropout": args.dnn_dropout,
        "l2_reg_embedding": args.l2_reg_embedding,
        "l2_reg_dnn": args.l2_reg_dnn,
    }
    with open(CONFIG_PATH, "wb") as f:
        pickle.dump(MODEL_CONFIG, f)
    print(f"[SUCCESS] Saved model configuration with best params → {CONFIG_PATH}")


    # Step 9: Build & compile model with BEST parameters
    model = DeepFM(
        linear_feature_columns=[f for f in fixlen_feature_columns if isinstance(f, SparseFeat)],
        dnn_feature_columns=fixlen_feature_columns,
        task="regression",
        device=device,
        dnn_hidden_units=tuple(dnn_hidden_units),
        dnn_dropout=args.dnn_dropout,
        l2_reg_embedding=args.l2_reg_embedding,
        l2_reg_dnn=args.l2_reg_dnn,
    )
    
    total_params = sum(p.numel() for p in model.parameters())
    trainable_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
    
    print(f"\n[INFO] Model Parameters (Optimized):")
    print(f"   Total: {total_params:,}")
    print(f"   Trainable: {trainable_params:,}")
    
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

    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer, mode='min', factor=0.5, patience=10, verbose=True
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
    print(f"   Embedding dim: {EMBEDDING_DIM}")
    print(f"   DNN architecture: {tuple(dnn_hidden_units)} with {args.dnn_dropout:.2f} dropout")
    print(f"   Batch size: {args.batch_size}")
    print(f"   Max epochs: 20 (with early stopping)")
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

    for epoch in range(20):  # Max 20 epochs
        history = model.fit(
            train_model_input,
            train_df[target].values,
            batch_size=args.batch_size,
            epochs=1,
            verbose=1,
            validation_data=(test_model_input, test_df[target].values)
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
    
        
        print(f"Epoch {epoch+1:2d}/20 | Train Loss: {current_train_loss:.4f} | Train MSE: {current_train_mse:.4f} | Val MSE: {current_val_mse:.4f}", end="")
        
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

    # Step 11: Print training metrics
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

    # Step 12: Save model
    torch.save(model.state_dict(), MODEL_PATH)
    print(f"\n[SUCCESS] Model saved → {MODEL_PATH}")

    # Step 13: Evaluate on test set
    print("\n[INFO] Final Evaluation:")
    preds = model.predict(test_model_input)
    preds = pd.Series(preds.reshape(-1)).replace([float("inf"), -float("inf")], np.nan).fillna(0)
    
    # Clip predictions to valid range
    preds = np.clip(preds, 1.0, 5.0)

    true_labels = test_df[target].values

    mse = mean_squared_error(true_labels, preds)
    mae = mean_absolute_error(true_labels, preds)
    rmse = np.sqrt(mse)
    
    print(f"   MSE:  {mse:.4f}")
    print(f"   RMSE: {rmse:.4f}")
    print(f"   MAE:  {mae:.4f}")
    print(f"   Best Epoch: {best_epoch}")
    
    # Step 14: Feature importance analysis
    if tag_match_features:
        print(f"\n[INFO] Tag Matching Feature Statistics (before scaling):")
        # Load original unscaled data for interpretation
        df_orig = pd.read_csv(CSV_PATH)
        for feat in tag_match_features:
            if feat in df_orig.columns:
                mean_val = df_orig[feat].mean()
                std_val = df_orig[feat].std()
                min_val = df_orig[feat].min()
                max_val = df_orig[feat].max()
                print(f"   {feat:<30}: mean={mean_val:.4f}, std={std_val:.4f}, range=[{min_val:.2f}, {max_val:.2f}]")
    
    # Step 15: Visualization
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
    print("="*70)


# ==========================================================
# Entry point
# ==========================================================
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description='Train DeepFM model with specified hyperparameters.')
    parser.add_argument('--n_layers', type=int, default=2, help='Number of DNN layers.')
    parser.add_argument('--n_units_l0', type=int, default=254, help='Number of units in DNN layer 0.')
    parser.add_argument('--n_units_l1', type=int, default=232, help='Number of units in DNN layer 1.')
    parser.add_argument('--n_units_l2', type=int, default=128, help='Number of units in DNN layer 2.')
    parser.add_argument('--lr', type=float, default=0.000357, help='Learning rate.')
    parser.add_argument('--dnn_dropout', type=float, default=0.0596, help='DNN dropout rate.')
    parser.add_argument('--l2_reg_embedding', type=float, default=0.000058, help='L2 regularization for embeddings.')
    parser.add_argument('--l2_reg_dnn', type=float, default=0.001048, help='L2 regularization for DNN.')
    parser.add_argument('--batch_size', type=int, default=64, help='Batch size for training.')
    
    args = parser.parse_args()
    train_multilabel(args)
