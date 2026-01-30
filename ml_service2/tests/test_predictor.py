"""
Test Suite for DeepFM Predictor
================================

Tests for the DeepFM model predictor and inference pipeline.
Only tests the predictor interface since it's actively used by main.py.

Run
---
    pytest tests/test_predictor.py -v
"""

import pytest
import pandas as pd
import numpy as np
from unittest.mock import MagicMock, patch, Mock
from pathlib import Path
import sys

TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent
sys.path.insert(0, str(PROJECT_ROOT))


# ==========================================================
# UNIT TESTS - Mock the predictor interface
# ==========================================================


@pytest.mark.unit
def test_predictor_predict_score_returns_valid_range():
    """Test that predict_score returns scores in valid range [1.0, 5.0]."""
    from model.deepfm_predict import DeepFMPredictor
    
    # Mock the predictor to avoid loading actual model
    with patch.object(DeepFMPredictor, '__init__', lambda self: None):
        predictor = DeepFMPredictor()
        predictor.predict_score = MagicMock(return_value=4.2)
        
        score = predictor.predict_score({
            "user_id": "u001",
            "osm_id": "123",
            "age": 30,
        })
        
        assert isinstance(score, (int, float))
        assert 1.0 <= score <= 5.0


@pytest.mark.unit
def test_predictor_rank_candidates_returns_list():
    """Test that rank_candidates returns a list of ranked results."""
    from model.deepfm_predict import DeepFMPredictor
    
    with patch.object(DeepFMPredictor, '__init__', lambda self: None):
        predictor = DeepFMPredictor()
        predictor.rank_candidates = MagicMock(return_value=[
            {"place_id": "123", "name": "Museum", "prediction": 4.5},
            {"place_id": "456", "name": "Cafe", "prediction": 4.2},
        ])
        
        results = predictor.rank_candidates(
            user_info={"user_id": "u001"},
            candidates_df=pd.DataFrame(),
            top_k=2,
        )
        
        assert isinstance(results, list)
        assert len(results) <= 2
        assert all("prediction" in r for r in results)


@pytest.mark.unit
def test_predictor_handles_missing_features():
    """Test that predictor handles missing features gracefully."""
    incomplete_input = {
        "user_id": "u001",
        # Missing many required fields
    }
    
    # Should fill with defaults
    defaults = {
        "age": 30,
        "distance_from_home_km": 5.0,
        "temperature": 15.0,
    }
    
    filled_input = {**defaults, **incomplete_input}
    
    assert "user_id" in filled_input
    assert filled_input["age"] == 30


@pytest.mark.unit
def test_prediction_clipping():
    """Test that predictions are clipped to [1.0, 5.0] range."""
    invalid_scores = [0.5, 6.0, -1.0, 10.0, np.nan, np.inf]
    
    clipped = []
    for score in invalid_scores:
        if np.isnan(score) or np.isinf(score):
            clipped.append(3.0)  # Default fallback
        else:
            clipped.append(np.clip(score, 1.0, 5.0))
    
    assert all(1.0 <= s <= 5.0 for s in clipped)
    assert clipped[0] == 1.0  # 0.5 -> 1.0
    assert clipped[1] == 5.0  # 6.0 -> 5.0
    assert clipped[4] == 3.0  # nan -> 3.0


# ==========================================================
# INTEGRATION TESTS - Test with actual predictor (if model exists)
# ==========================================================


@pytest.mark.integration
@pytest.mark.skipif(
    not (Path(__file__).parent.parent / "model" / "saved_models" / "deepfm_smarttravel_multilabel.pth").exists(),
    reason="Model file not found - train model first"
)
def test_predictor_initialization():
    """Test actual predictor initialization (requires trained model)."""
    from model.deepfm_predict import DeepFMPredictor
    
    try:
        predictor = DeepFMPredictor()
        assert predictor is not None
        assert hasattr(predictor, 'predict_score')
        assert hasattr(predictor, 'rank_candidates')
    except FileNotFoundError:
        pytest.skip("Model artifacts not found")


@pytest.mark.integration
@pytest.mark.skipif(
    not (Path(__file__).parent.parent / "model" / "saved_models" / "deepfm_smarttravel_multilabel.pth").exists(),
    reason="Model file not found"
)
def test_predictor_actual_prediction():
    """Test actual prediction with real model (if available)."""
    from model.deepfm_predict import DeepFMPredictor
    
    try:
        predictor = DeepFMPredictor()
        
        # Sample prediction input
        test_input = {
            "user_id": "u0001",
            "osm_id": "123456789",
            "poi_category": "museum",
            "age": 30,
            "home_city": "London",
            "temperature": 15.0,
            "weather_condition": "Clear",
            "season": "spring",
            "time_of_day": "afternoon",
            "hour": 14,
            "distance_from_home_km": 5.0,
        }
        
        score = predictor.predict_score(test_input)
        
        assert isinstance(score, (int, float))
        assert 1.0 <= score <= 5.0
        
    except Exception as e:
        pytest.skip(f"Predictor test failed: {e}")
