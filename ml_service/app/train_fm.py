"""
train_fm.py
Trains a Factorization Machine (FM) model using xLearn on encoded features.
"""

import xlearn as xl
import os

# --- Paths ---
DATA_DIR = "data"
MODEL_DIR = "models"
TRAIN_FILE = os.path.join(DATA_DIR, "fm_train.txt")
MODEL_FILE = os.path.join(MODEL_DIR, "fm_model.out")

# --- Check files ---
if not os.path.exists(TRAIN_FILE):
    raise FileNotFoundError(f"Training file not found: {TRAIN_FILE}")

os.makedirs(MODEL_DIR, exist_ok=True)

print("📂 Loading training data from:", TRAIN_FILE)

# --- Create FM model ---
fm_model = xl.create_fm()

# --- Set training data ---
fm_model.setTrain(TRAIN_FILE)

# (Optional) validation split
# fm_model.setValidate(VALID_FILE)

# --- Define training parameters ---
param = {
    "task": "reg",        # regression since 'y' is continuous feedback strength
    "lr": 0.05,           # learning rate
    "k": 16,              # latent factors dimension
    "epoch": 30,          # training iterations
    "opt": "adagrad",        # optimizer
    "metric": "rmse"      # metric to monitor
}

# --- Train and save model ---
print("🚀 Training FM model...")
fm_model.fit(param, MODEL_FILE)
print(f"✅ Model saved to {MODEL_FILE}")
