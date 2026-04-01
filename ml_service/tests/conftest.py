"""
Pytest Configuration and Shared Fixtures
=========================================

Shared fixtures and configuration for ml_service tests.
Focused on main.py API and predictor interface.
"""

import pytest
import pandas as pd
import numpy as np
from pathlib import Path
from unittest.mock import MagicMock
import importlib
import sys
import types

# Add project root to path
TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent
sys.path.insert(0, str(PROJECT_ROOT))


# ==========================================================
# SHARED FIXTURES
# ==========================================================


@pytest.fixture(scope="session")
def project_root():
    """Return project root directory."""
    return PROJECT_ROOT


@pytest.fixture
def sample_user_data():
    """Minimal sample user data for testing main.py loaders."""
    return pd.DataFrame({
        "user_id": ["u001", "u002", "u003"],
        "age": [25, 35, 45],
        "persona": ["culture_enthusiast", "foodie_explorer", "nature_lover"],
        "wants_museum": [1, 0, 0],
        "wants_cafe": [1, 1, 0],
        "wants_restaurant": [1, 1, 1],
    })


@pytest.fixture
def sample_place_data():
    """Minimal sample POI data for testing main.py loaders."""
    return pd.DataFrame({
        "osm_id": ["123", "456", "789"],
        "name": ["British Museum", "Hyde Park Cafe", "Tower Bridge"],
        "category": ["museum", "cafe", "attraction"],
        "tags": [["culture"], ["food"], ["tourism"]],
        "city": ["London", "London", "London"],
        "latitude": [51.5194, 51.5074, 51.5055],
        "longitude": [-0.1270, -0.1278, -0.0754],
        "popularity_score": [0.95, 0.70, 0.90],
        "tag_museum": [1, 0, 0],
        "tag_cafe": [0, 1, 0],
        "tag_attraction": [0, 0, 1],
    })


@pytest.fixture
def sample_context():
    """Sample context data for API requests."""
    return {
        "season": "spring",
        "weather_condition": "Clear",
        "temperature": 15.0,
        "time_of_day": "afternoon",
        "hour": 14,
    }


@pytest.fixture
def mock_predictor():
    """Mock DeepFM predictor for testing without loading actual model."""
    mock = MagicMock()
    mock.rank_candidates.return_value = [
        {
            "place_id": "123",
            "name": "British Museum",
            "category": "museum",
            "tags": ["culture"],
            "city": "London",
            "prediction": 4.5,
        },
        {
            "place_id": "456",
            "name": "Hyde Park Cafe",
            "category": "cafe",
            "tags": ["food"],
            "city": "London",
            "prediction": 4.2,
        },
    ]
    mock.predict_score.return_value = 4.3
    return mock


@pytest.fixture
def deepfm_import_stubs(monkeypatch):
    """Install lightweight module stubs for DeepFM unit tests.

    The production DeepFM modules import torch/deepctr at module import time.
    These stubs keep unit tests fast and deterministic in environments where
    heavy ML dependencies are unavailable.
    """

    class _StubModel:
        """Small prediction stub matching DeepFM interfaces used in tests."""

        def __init__(self, *args, **kwargs):
            self.args = args
            self.kwargs = kwargs
            self.state_dict_loaded = None

        def load_state_dict(self, state_dict):
            self.state_dict_loaded = state_dict

        def eval(self):
            return self

        def predict(self, model_input, batch_size=None):
            if not model_input:
                return np.array([3.0], dtype=np.float32)
            first_value = next(iter(model_input.values()))
            n_rows = len(first_value) if hasattr(first_value, "__len__") else 1
            return np.full(n_rows, 3.0, dtype=np.float32)

    class _SparseFeat:
        def __init__(self, name, vocabulary_size=None, embedding_dim=None):
            self.name = name
            self.vocabulary_size = vocabulary_size
            self.embedding_dim = embedding_dim

    class _DenseFeat:
        def __init__(self, name, dimension=1):
            self.name = name
            self.dimension = dimension

    class _VarLenSparseFeat:
        def __init__(self, sparsefeat, maxlen, combiner="mean"):
            self.sparsefeat = sparsefeat
            self.name = sparsefeat.name
            self.maxlen = maxlen
            self.combiner = combiner

    torch_stub = types.ModuleType("torch")
    torch_stub.load = lambda *args, **kwargs: {}
    torch_stub.manual_seed = lambda *_args, **_kwargs: None
    torch_stub.cuda = types.SimpleNamespace(
        is_available=lambda: False,
        manual_seed_all=lambda *_args, **_kwargs: None,
    )

    deepctr_pkg = types.ModuleType("deepctr_torch")
    deepctr_models = types.ModuleType("deepctr_torch.models")
    deepctr_inputs = types.ModuleType("deepctr_torch.inputs")
    deepctr_models.DeepFM = _StubModel
    deepctr_inputs.SparseFeat = _SparseFeat
    deepctr_inputs.DenseFeat = _DenseFeat
    deepctr_inputs.VarLenSparseFeat = _VarLenSparseFeat
    deepctr_pkg.models = deepctr_models
    deepctr_pkg.inputs = deepctr_inputs

    weighted_module = types.ModuleType("model.weighted_deepfm")

    class _WeightedDeepFM(_StubModel):
        pass

    weighted_module.WeightedDeepFM = _WeightedDeepFM

    monkeypatch.setitem(sys.modules, "torch", torch_stub)
    monkeypatch.setitem(sys.modules, "deepctr_torch", deepctr_pkg)
    monkeypatch.setitem(sys.modules, "deepctr_torch.models", deepctr_models)
    monkeypatch.setitem(sys.modules, "deepctr_torch.inputs", deepctr_inputs)
    monkeypatch.setitem(sys.modules, "model.weighted_deepfm", weighted_module)

    return {
        "DeepFM": _StubModel,
        "WeightedDeepFM": _WeightedDeepFM,
        "SparseFeat": _SparseFeat,
        "DenseFeat": _DenseFeat,
        "VarLenSparseFeat": _VarLenSparseFeat,
    }


@pytest.fixture
def import_deepfm_module(deepfm_import_stubs):
    """Return a helper for importing DeepFM modules with clean module state."""

    def _import(module_name: str, purge_prefixes=("model.deepfm", "model.deepfm_predict", "model.utils")):
        """Import module_name after purging related cached modules.

        Parameters
        ----------
        module_name : str
            Fully qualified module name to import.
        purge_prefixes : tuple[str, ...]
            Module prefixes removed from sys.modules before import so tests
            always exercise a fresh import path.

        Returns
        -------
        types.ModuleType
            The imported Python module.
        """
        for loaded_name in list(sys.modules):
            if loaded_name == module_name or any(loaded_name.startswith(prefix) for prefix in purge_prefixes):
                sys.modules.pop(loaded_name, None)
        return importlib.import_module(module_name)

    return _import


# ==========================================================
# PYTEST HOOKS
# ==========================================================


def pytest_configure(config):
    """Configure pytest with custom markers."""
    config.addinivalue_line("markers", "unit: Unit tests for individual functions")
    config.addinivalue_line("markers", "integration: Integration tests requiring external services")
    config.addinivalue_line("markers", "api: FastAPI endpoint tests")

