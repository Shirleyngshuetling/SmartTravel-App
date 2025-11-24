# app/uncertainty_estimator.py
"""
Estimate prediction uncertainty in real-time.
"""

import numpy as np
from scipy import stats
from collections import defaultdict

class UncertaintyEstimator:
    def __init__(self):
        # Track prediction errors by feature combinations
        self.error_history = defaultdict(list)
        
        # Calibration data
        self.calibration_bins = {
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
        uncertainty_factors = []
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
        novelty_uncertainty = self._estimate_novelty_uncertainty(
            user_features, place_features, context
        )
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
    
    def _estimate_place_uncertainty(self, place_features):
        """Estimate uncertainty from place data quality."""
        uncertainty = 0.0
        
        # Review count
        review_count = place_features.get("review_count", 0)
        if review_count == 0:
            uncertainty += 0.5
        elif review_count < 10:
            uncertainty += 0.3
        elif review_count < 50:
            uncertainty += 0.1
        
        # Missing features
        required_features = ["category", "place_rating", "price_level"]
        missing = sum(1 for f in required_features if pd.isna(place_features.get(f)))
        uncertainty += missing * 0.15
        
        return min(1.0, uncertainty)
    
    def _estimate_user_uncertainty(self, user_features):
        """Estimate uncertainty from user data."""
        uncertainty = 0.0
        
        # User history length
        interaction_count = user_features.get("interaction_count", 0)
        if interaction_count == 0:
            uncertainty += 0.6
        elif interaction_count < 5:
            uncertainty += 0.4
        elif interaction_count < 20:
            uncertainty += 0.2
        
        return min(1.0, uncertainty)
    
    def _estimate_context_uncertainty(self, context):
        """Estimate uncertainty from context."""
        uncertainty = 0.0
        
        # Weather forecast uncertainty increases with time
        # (if using future date)
        if context.get("estimated", False):
            uncertainty += 0.3
        
        # Event data completeness
        if context.get("event_count", 0) == 0 and not context.get("event_data_unavailable"):
            # Might be missing event data
            uncertainty += 0.1
        
        return min(1.0, uncertainty)
    
    def _estimate_novelty_uncertainty(self, user_features, place_features, context):
        """Estimate uncertainty from feature combination novelty."""
        # Create feature signature
        signature = f"{user_features.get('persona')}_{place_features.get('category')}"
        
        # Check if we've seen this combination
        if signature in self.error_history:
            errors = self.error_history[signature]
            if len(errors) > 10:
                # We have data on this combination
                # Uncertainty is based on historical error variance
                error_std = np.std(errors)
                return min(0.5, error_std / 2.0)  # Normalize
        
        # Novel combination - high uncertainty
        return 0.6
    
    def update_with_feedback(self, prediction_record, actual_outcome):
        """
        Update uncertainty estimates based on actual outcomes.
        Used for calibration.
        """
        predicted = prediction_record["prediction"]
        confidence = prediction_record["confidence"]
        actual = actual_outcome["actual_rating"]
        
        error = abs(predicted - actual)
        
        # Update error history
        signature = f"{prediction_record['user_persona']}_{prediction_record['place_category']}"
        self.error_history[signature].append(error)
        
        # Keep last 100 errors per signature
        if len(self.error_history[signature]) > 100:
            self.error_history[signature].pop(0)
        
        # Update calibration bins
        confidence_level = prediction_record["confidence_level"]
        self.calibration_bins[confidence_level].append({
            "predicted_confidence": confidence,
            "actual_error": error
        })
        
        # Keep last 500 per bin
        if len(self.calibration_bins[confidence_level]) > 500:
            self.calibration_bins[confidence_level].pop(0)
    
    def get_calibration_metrics(self):
        """
        Check if confidence estimates are well-calibrated.
        
        A well-calibrated model:
        - High confidence predictions have low errors
        - Low confidence predictions have high errors
        """
        metrics = {}
        
        for level, data in self.calibration_bins.items():
            if len(data) < 10:
                continue
            
            confidences = [d["predicted_confidence"] for d in data]
            errors = [d["actual_error"] for d in data]
            
            metrics[level] = {
                "sample_count": len(data),
                "mean_confidence": np.mean(confidences),
                "mean_error": np.mean(errors),
                "correlation": np.corrcoef(confidences, errors)[0, 1] if len(data) > 2 else 0
            }
        
        return metrics

# Initialize global estimator
uncertainty_estimator = UncertaintyEstimator()