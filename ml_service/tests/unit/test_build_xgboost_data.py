"""Unit tests for data.build_xgboost_data orchestrator."""

from __future__ import annotations

from pathlib import Path

import pandas as pd
import pytest

pytestmark = pytest.mark.unit


def test_main_passes_output_and_limit_to_builder(tmp_path, monkeypatch):
    """main() forwards CLI output and limit args to build_xgboost_dataset."""
    from data import build_xgboost_data as module

    out_path = tmp_path / "xgboost.csv"
    captured: dict[str, object] = {}

    def _fake_builder(*, output_path: str, limit: int | None):
        captured["output_path"] = output_path
        captured["limit"] = limit
        return pd.DataFrame({"feedback_score": [3.0, 4.0]})

    monkeypatch.setattr(module, "build_xgboost_dataset", _fake_builder)

    module.main(["--output", str(out_path), "--limit", "7"])

    assert captured["output_path"] == str(out_path)
    assert captured["limit"] == 7


def test_main_uses_default_output_when_not_provided(monkeypatch):
    """main() uses module default output path when --output is omitted."""
    from data import build_xgboost_data as module

    captured: dict[str, object] = {}

    def _fake_builder(*, output_path: str, limit: int | None):
        captured["output_path"] = output_path
        captured["limit"] = limit
        return pd.DataFrame({"feedback_score": [2.0]})

    monkeypatch.setattr(module, "build_xgboost_dataset", _fake_builder)

    module.main([])

    assert captured["output_path"] == str(module.XGBOOST_DEFAULT_OUTPUT)
    assert captured["limit"] is None


def test_main_handles_empty_feedback_score_dataframe(tmp_path, monkeypatch):
    """main() tolerates empty DataFrame as long as feedback_score column exists."""
    from data import build_xgboost_data as module

    out_path = tmp_path / "xgboost_empty.csv"

    def _fake_builder(*, output_path: str, limit: int | None):
        return pd.DataFrame({"feedback_score": []})

    monkeypatch.setattr(module, "build_xgboost_dataset", _fake_builder)

    module.main(["--output", str(out_path)])
