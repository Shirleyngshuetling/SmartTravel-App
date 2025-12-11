"""
Pytest Configuration and Shared Fixtures
=========================================

Shared fixtures and configuration for ml_service2 tests.
Focused on main.py API and predictor interface.
"""

import pytest
import pandas as pd
import numpy as np
from pathlib import Path
from unittest.mock import MagicMock
import sys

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
        "home_city": ["London", "Manchester", "Edinburgh"],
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
        "category_type": ["culture", "food", "tourism"],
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
            "category_type": "culture",
            "city": "London",
            "prediction": 4.5,
        },
        {
            "place_id": "456",
            "name": "Hyde Park Cafe",
            "category": "cafe",
            "category_type": "food",
            "city": "London",
            "prediction": 4.2,
        },
    ]
    mock.predict_score.return_value = 4.3
    return mock


# ==========================================================
# PYTEST HOOKS
# ==========================================================


def pytest_configure(config):
    """Configure pytest with custom markers."""
    config.addinivalue_line("markers", "unit: Unit tests for individual functions")
    config.addinivalue_line("markers", "integration: Integration tests requiring external services")
    config.addinivalue_line("markers", "api: FastAPI endpoint tests")

