"""Unit tests for DeepFM fine-tuning entry guards."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
import pickle
import sys

import pytest


pytest.importorskip("torch")
pytest.importorskip("deepctr_torch")
pytest.importorskip("seaborn")
pytest.importorskip("matplotlib")

TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from model import deepfm_finetune as dfinetune


pytestmark = pytest.mark.unit


REQUIRED_CONFIG_KEYS = {
    "embedding_dim": 8,
    "base_sparse_features": [],
    "dense_features": [],
    "binary_features": [],
    "feature_names": [],
    "target": "feedback_rating",
    "has_varlen": False,
    "varlen_feature_defs": [],
    "engineered_match_features": [],
    "drop_match_features": False,
    "match_feature_weight": 1.0,
    "vocab_sizes": {},
}


def build_finetune_args(data_path: str):
    """Build minimal args namespace for finetune entry tests.

    Parameters
    ----------
    data_path : str
        CSV path passed to ``finetune``.

    Returns
    -------
    types.SimpleNamespace
        Namespace containing required fine-tuning arguments.
    """
    return SimpleNamespace(
        data_path=data_path,
        lr=5e-5,
        weight_decay=1e-4,
        dnn_dropout=0.15,
        l2_reg_embedding=1e-4,
        l2_reg_dnn=5e-3,
        batch_size=32,
        max_epochs=1,
        patience=1,
    )


@pytest.mark.unit
def test_finetune_raises_when_config_is_missing(tmp_path, monkeypatch):
    """Verify finetune raises FileNotFoundError when baseline config is missing."""
    monkeypatch.setattr(dfinetune, "CONFIG_PATH", tmp_path / "missing_config.pkl")

    with pytest.raises(FileNotFoundError):
        dfinetune.finetune(build_finetune_args(str(tmp_path / "missing.csv")))


@pytest.mark.unit
def test_finetune_returns_when_data_csv_missing(tmp_path, monkeypatch):
    """Verify finetune returns early when requested data CSV does not exist."""
    config_path = tmp_path / "config.pkl"
    with open(config_path, "wb") as f:
        pickle.dump(REQUIRED_CONFIG_KEYS, f)

    monkeypatch.setattr(dfinetune, "CONFIG_PATH", config_path)

    result = dfinetune.finetune(build_finetune_args(str(tmp_path / "missing.csv")))

    assert result is None
