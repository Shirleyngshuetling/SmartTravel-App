"""
SmartTravel – Model Utilities
-----------------------------
Defines global paths and reproducibility helpers.
Used across training, inference, and pipelines.
"""

from pathlib import Path
import numpy as np
import torch
import random
import os

# ==========================================================
# 1️⃣ Path Configuration
# ==========================================================
ROOT = Path(__file__).resolve().parents[1]  # → mlservice2/
DATA_DIR = ROOT / "data"
MODEL_DIR = ROOT / "model"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

# ==========================================================
# 2️⃣ Seed Utility for Reproducibility
# ==========================================================
def seed_everything(seed: int = 42):
    """Set random seeds for reproducible results."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)
