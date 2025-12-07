"""uncertainty_estimator
=========================

Lightweight uncertainty estimator used by the recommendation pipeline.

This module provides heuristics to estimate per-prediction uncertainty
based on place data quality, user history sparsity, context reliability
and novelty of the feature combination. It also supports simple
calibration updates using observed outcomes.

Status tags
-----------
- [SUCCESS] Added estimator for runtime uncertainty scoring
- [INFO] Replace heuristics with Bayesian or ensemble methods for production
"""

from typing import Any, Dict, List

import numpy as np
from scipy import stats
from collections import defaultdict
import pandas as pd


class UncertaintyEstimator:
    """Estimate and track prediction uncertainty.

    The estimator uses several heuristic components that are blended to
    produce a total uncertainty score in [0, 1] and a derived confidence
    (1 - uncertainty). It keeps simple in-memory calibration bins to
    support post-hoc calibration analysis.
    """

    def __init__(self) -> None:
        # Track prediction errors by feature-signature
        self.error_history: Dict[str, List[float]] = defaultdict(list)

        # Calibration buckets keyed by qualitative confidence level
        self.calibration_bins: Dict[str, List[Dict[str, float]]] = {
            "very_high": [],  # Predicted confidence: 0.8-1.0
            "high": [],       # 0.6-0.8
            "medium": [],     # 0.4-0.6
            "low": []         # 0.0-0.4
        }
    
    def estimate_uncertainty(self, user_features, place_features, context, prediction):
        """
        Estimate uncertainty for a prediction.
        
        Returns:
            {
                "prediction": float,
                "confidence": float (0-1),
                "uncertainty": float (0-1),
                "confidence_level": str,
                "factors": list of uncertainty contributors
            }
        """
        uncertainty_factors: List[Dict[str, Any]] = []
        total_uncertainty = 0.0
        
        # Factor 1: Place data quality
        place_uncertainty = self._estimate_place_uncertainty(place_features)
        if place_uncertainty > 0.2:
            uncertainty_factors.append({
                "factor": "place_data_quality",
                "contribution": place_uncertainty,
                "reason": "Limited information about this place"
            })
        total_uncertainty += place_uncertainty * 0.3
        
        # Factor 2: User data sparsity
        user_uncertainty = self._estimate_user_uncertainty(user_features)
        if user_uncertainty > 0.2:
            uncertainty_factors.append({
                "factor": "user_data_sparsity",
                "contribution": user_uncertainty,
                "reason": "Limited interaction history for this user"
            })
        total_uncertainty += user_uncertainty * 0.2
        
        # Factor 3: Context reliability
        context_uncertainty = self._estimate_context_uncertainty(context)
        if context_uncertainty > 0.2:
            uncertainty_factors.append({
                "factor": "context_reliability",
                "contribution": context_uncertainty,
                "reason": "Context information may be uncertain"
            })
        total_uncertainty += context_uncertainty * 0.2
        
        # Factor 4: Feature combination novelty
        novelty_uncertainty = self._estimate_novelty_uncertainty(user_features, place_features, context)
        if novelty_uncertainty > 0.2:
            uncertainty_factors.append({
                "factor": "feature_novelty",
                "contribution": novelty_uncertainty,
                "reason": "This is an unusual combination of features"
            })
        total_uncertainty += novelty_uncertainty * 0.3
        
        # Clip to [0, 1]
        total_uncertainty = np.clip(total_uncertainty, 0.0, 1.0)
        confidence = 1.0 - total_uncertainty
        
        # Determine confidence level
        if confidence >= 0.8:
            confidence_level = "very_high"
        elif confidence >= 0.6:
            confidence_level = "high"
        elif confidence >= 0.4:
            confidence_level = "medium"
        else:
            confidence_level = "low"
        
        return {
            "prediction": prediction,
            "confidence": round(confidence, 3),
            "uncertainty": round(total_uncertainty, 3),
            "confidence_level": confidence_level,
            "uncertainty_factors": uncertainty_factors
        }
    
    def _estimate_place_uncertainty(self, place_features: Dict[str, Any]) -> float:
        """Estimate uncertainty contributed by place data quality.

        Heuristic rules:
        - Few or zero reviews → higher uncertainty
        - Missing essential fields (category, rating, price) → adds uncertainty
        """
        uncertainty: float = 0.0

        if not place_features:
            return 1.0

        # Review count heuristic
        review_count = int(place_features.get("review_count", 0) or 0)
        if review_count == 0:
            uncertainty += 0.5
        elif review_count < 10:
            uncertainty += 0.3
        elif review_count < 50:
            uncertainty += 0.1

        # Missing required features increase uncertainty
        required_features = ["category", "place_rating", "price_level"]
        missing = sum(1 for f in required_features if pd.isna(place_features.get(f)))
        uncertainty += missing * 0.15

        return min(1.0, float(uncertainty))
    
    def _estimate_user_uncertainty(self, user_features: Dict[str, Any]) -> float:
        """Estimate uncertainty from user profile sparsity.

        - No interactions → high uncertainty
        - Few interactions → medium uncertainty
        """
        uncertainty: float = 0.0
        if not user_features:
            return 1.0

        interaction_count = int(user_features.get("interaction_count", 0) or 0)
        if interaction_count == 0:
            uncertainty += 0.6
        elif interaction_count < 5:
            uncertainty += 0.4
        elif interaction_count < 20:
            uncertainty += 0.2

        return min(1.0, float(uncertainty))
    
    def _estimate_context_uncertainty(self, context: Dict[str, Any]) -> float:
        """Estimate uncertainty due to context data (weather, events, etc.)."""
        uncertainty: float = 0.0
        if not context:
            return 0.2

        # If forecasted/estimated context, add uncertainty
        if context.get("estimated", False):
            uncertainty += 0.3

        # Missing event data could indicate incomplete context
        if context.get("event_count", 0) == 0 and not context.get("event_data_unavailable"):
            uncertainty += 0.1

        return min(1.0, float(uncertainty))
    
    def _estimate_novelty_uncertainty(self, user_features: Dict[str, Any], place_features: Dict[str, Any], context: Dict[str, Any]) -> float:
        """Estimate uncertainty when the user/place/context signature is novel.

        If we have historical errors for the signature, use the std deviation
        to scale uncertainty; otherwise return a high default uncertainty.
        """
        persona = user_features.get("persona") if user_features else "unknown"
        category = place_features.get("category") if place_features else "unknown"
        signature = f"{persona}_{category}"

        if signature in self.error_history and len(self.error_history[signature]) > 10:
            errors = self.error_history[signature]
            error_std = float(np.std(errors))
            return min(0.5, error_std / 2.0)

        return 0.6
    
    def update_with_feedback(self, prediction_record: Dict[str, Any], actual_outcome: Dict[str, Any]) -> None:
        """Update internal error history and calibration bins with observed outcome.

        Parameters
        ----------
        prediction_record:
            Dict that should include keys: prediction, confidence, confidence_level,
            user_persona, place_category.
        actual_outcome:
            Dict that should include key `actual_rating`.
        """
        predicted = float(prediction_record.get("prediction", 0.0))
        confidence = float(prediction_record.get("confidence", 0.0))
        actual = float(actual_outcome.get("actual_rating", 0.0))

        error = abs(predicted - actual)

        signature = f"{prediction_record.get('user_persona', 'unknown')}_{prediction_record.get('place_category', 'unknown')}"
        self.error_history[signature].append(error)

        # Keep last 100 errors per signature
        if len(self.error_history[signature]) > 100:
            self.error_history[signature].pop(0)

        # Update calibration bins safely
        confidence_level = prediction_record.get("confidence_level", "medium")
        if confidence_level not in self.calibration_bins:
            self.calibration_bins[confidence_level] = []

        self.calibration_bins[confidence_level].append({
            "predicted_confidence": confidence,
            "actual_error": error,
        })

        # Keep last 500 per bin
        if len(self.calibration_bins[confidence_level]) > 500:
            self.calibration_bins[confidence_level].pop(0)
    
    def get_calibration_metrics(self) -> Dict[str, Dict[str, float]]:
        """Compute calibration summaries per confidence bucket.

        Returns a mapping from confidence level to sample_count, mean_confidence,
        mean_error and correlation between confidence and error.
        """
        metrics: Dict[str, Dict[str, float]] = {}

        for level, data in self.calibration_bins.items():
            if len(data) < 10:
                continue

            confidences = [float(d["predicted_confidence"]) for d in data]
            errors = [float(d["actual_error"]) for d in data]

            corr = 0.0
            if len(data) > 2:
                try:
                    corr = float(np.corrcoef(confidences, errors)[0, 1])
                except Exception:
                    corr = 0.0

            metrics[level] = {
                "sample_count": len(data),
                "mean_confidence": float(np.mean(confidences)),
                "mean_error": float(np.mean(errors)),
                "correlation": corr,
            }

        return metrics


# Initialize global estimator
uncertainty_estimator = UncertaintyEstimator()