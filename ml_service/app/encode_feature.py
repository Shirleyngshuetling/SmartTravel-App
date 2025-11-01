"""
encode_features.py
Encodes categorical features from merged.csv into numeric form for FM training.
"""

import pandas as pd
from sklearn.preprocessing import LabelEncoder
import joblib
import os

# --- Paths ---
DATA_DIR = "data"
MODEL_DIR = "models"

MERGED_FILE = os.path.join(DATA_DIR, "merged.csv")
ENCODED_FILE = os.path.join(DATA_DIR, "fm_train.csv")
ENCODERS_FILE = os.path.join(MODEL_DIR, "encoders.pkl")

# --- Load merged dataset ---
print("📂 Loading merged dataset...")
df = pd.read_csv(MERGED_FILE)

# --- Columns to encode ---
label_cols = ["user_id", "item_id", "city_id", "condition_code", "hour"]

# --- Encode categorical features ---
encoders = {}
for col in label_cols:
    print(f"🔢 Encoding {col}...")
    le = LabelEncoder()
    df[col] = le.fit_transform(df[col].astype(str))
    encoders[col] = le

# --- Encode target ---
if "event_type" in df.columns:
    df["y"] = df["event_type"].map({
        "view": 1,
        "save": 2,
        "itinerary": 3
    }).fillna(1)
else:
    print("⚠️ event_type column not found, skipping target mapping")

# --- Save encoded dataset ---
os.makedirs(DATA_DIR, exist_ok=True)
df.to_csv(ENCODED_FILE, index=False)
print(f"✅ Encoded dataset saved to {ENCODED_FILE}")

# --- Save encoders for inference ---
os.makedirs(MODEL_DIR, exist_ok=True)
joblib.dump(encoders, ENCODERS_FILE)
print(f"✅ Encoders saved to {ENCODERS_FILE}")
