import pandas as pd
import numpy as np

INPUT = "data/fm_train.csv"
OUTPUT = "data/fm_train.txt"

print("📂 Loading", INPUT)
df = pd.read_csv(INPUT)

# Determine label column
label_col = "y"
if label_col not in df.columns:
    raise ValueError("❌ 'y' column not found in dataset. Run encode_features.py first!")

# Select feature columns
feature_cols = [c for c in df.columns if c != label_col]

print("🔄 Converting to libFFM format...")

with open(OUTPUT, "w") as f:
    for _, row in df.iterrows():
        label = row[label_col]
        features = []
        for i, col in enumerate(feature_cols):
            val = row[col]

            # Skip non-numeric or NaN values
            if pd.isna(val):
                continue
            if isinstance(val, str) and not val.isnumeric():
                continue

            # Safe cast to int or float
            try:
                val_num = int(float(val))
            except ValueError:
                continue

            features.append(f"{i}:{val_num}")

        f.write(f"{int(label)} " + " ".join(features) + "\n")

print(f"✅ Saved libFFM file to {OUTPUT}")
