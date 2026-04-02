"""Integration smoke tests for DeepFM predictor."""

from __future__ import annotations

import os
from pathlib import Path
import sys

import pytest


pytest.importorskip("torch")
pytest.importorskip("deepctr_torch")


TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

MODEL_PATH = PROJECT_ROOT / "model" / "saved_models" / "deepfm_smarttravel_multilabel.pth"


def _env_truthy(name: str) -> bool:
    """Return True when an environment variable contains a truthy value."""
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


def _should_run_deepfm_integration() -> bool:
    """Return whether integration tests should run on this machine."""
    if "RUN_DEEPFM_INTEGRATION" in os.environ:
        return _env_truthy("RUN_DEEPFM_INTEGRATION")

    # In GitLab CI Linux runners, run integration tests by default.
    is_gitlab_ci = _env_truthy("GITLAB_CI") or _env_truthy("CI")
    return is_gitlab_ci and sys.platform.startswith("linux")


RUN_DEEPFM_INTEGRATION = _should_run_deepfm_integration()
UNSAFE_DEEPFM_RUNTIME = sys.platform == "darwin" and sys.version_info >= (3, 12)


def _should_skip_deepfm_integration() -> tuple[bool, str]:
    """Return skip status for real-model DeepFM integration tests."""
    if not MODEL_PATH.exists():
        return True, "Model file not found."
    if not RUN_DEEPFM_INTEGRATION:
        return True, "Set RUN_DEEPFM_INTEGRATION=1 to run DeepFM integration tests locally."
    if UNSAFE_DEEPFM_RUNTIME:
        return True, "Skipped on macOS Python 3.12+ due deepctr runtime instability."
    return False, ""


@pytest.mark.integration
@pytest.mark.skipif(
    _should_skip_deepfm_integration()[0],
    reason=_should_skip_deepfm_integration()[1],
)
def test_predictor_initialization():
    """Verify DeepFMPredictor initializes with model artifacts."""
    from model.deepfm_predict import DeepFMPredictor

    predictor = DeepFMPredictor()

    assert predictor is not None
    assert hasattr(predictor, "predict_score")
    assert hasattr(predictor, "rank_candidates")


@pytest.mark.integration
@pytest.mark.skipif(
    _should_skip_deepfm_integration()[0],
    reason=_should_skip_deepfm_integration()[1],
)
def test_predictor_actual_prediction():
    """Verify DeepFMPredictor returns a valid score for sample input."""
    from model.deepfm_predict import DeepFMPredictor

    predictor = DeepFMPredictor()

    score = predictor.predict_score(
        {
            "user_id": "u0001",
            "osm_id": "123456789",
            "poi_category": "museum",
            "age": 30,
            "temperature": 15.0,
            "weather_condition": "Clear",
            "season": "spring",
            "time_of_day": "afternoon",
            "hour": 14,
        }
    )

    assert isinstance(score, (int, float))
    assert 1.0 <= score <= 5.0
