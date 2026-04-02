"""Unit tests for DeepFM training entry guards."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
import sys

import pytest


pytest.importorskip("torch")
pytest.importorskip("deepctr_torch")
pytest.importorskip("seaborn")
pytest.importorskip("matplotlib")

TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from model import deepfm_train as dtrain


pytestmark = pytest.mark.unit


def build_train_args(data_path: str):
    """Build minimal args object for DeepFM train entry tests.

    Parameters
    ----------
    data_path : str
        CSV path passed into ``train_multilabel``.

    Returns
    -------
    types.SimpleNamespace
        Namespace containing the minimal required training arguments.
    """
    return SimpleNamespace(data_path=data_path)


@pytest.mark.unit
def test_train_multilabel_returns_when_input_csv_missing(tmp_path):
    """Verify train_multilabel returns early when input CSV is missing."""
    args = build_train_args(str(tmp_path / "missing.csv"))

    result = dtrain.train_multilabel(args)
    assert result is None
