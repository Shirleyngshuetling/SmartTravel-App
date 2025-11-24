# app/dwell_time_learner.py
"""
Learn from dwell time patterns to improve recommendations.
"""

import numpy as np
from collections import defaultdict

class DwellTimeLearner:
    def __init__(self):
        # Track dwell time statistics per feature
        self.dwell_stats = defaultdict(lambda: {
            "samples": [],
            "mean": 0,
            "std": 0
        })
        
        # Track dwell time → outcome relationships
        self.dwell_outcome_correlations = {
            "bookmark": [],  # (dwell_time, did_bookmark)
            "book": []       # (dwell_time, did_book)
        }
    
    def log_dwell_time(self, session_id, place_id, dwell_seconds, features, outcome=None):
        """
        Log dwell time with features and eventual outcome.
        
        Args:
            features: dict with place features (category, rating, etc.)
            outcome: "bookmark", "book", "nothing"
        """
        # Update category-level statistics
        category = features.get("category", "unknown")
        self.dwell_stats[f"category_{category}"]["samples"].append(dwell_seconds)
        
        # Update rating-level statistics
        rating = features.get("rating", 0)
        rating_bucket = int(rating)
        self.dwell_stats[f"rating_{rating_bucket}"]["samples"].append(dwell_seconds)
        
        # Track dwell → outcome correlation
        if outcome:
            did_bookmark = 1 if outcome == "bookmark" else 0
            did_book = 1 if outcome == "book" else 0
            
            self.dwell_outcome_correlations["bookmark"].append((dwell_seconds, did_bookmark))
            self.dwell_outcome_correlations["book"].append((dwell_seconds, did_book))
            
            # Keep last 1000 samples
            if len(self.dwell_outcome_correlations["bookmark"]) > 1000:
                self.dwell_outcome_correlations["bookmark"].pop(0)
            if len(self.dwell_outcome_correlations["book"]) > 1000:
                self.dwell_outcome_correlations["book"].pop(0)
    
    def update_statistics(self):
        """Recalculate statistics from collected samples."""
        for key, data in self.dwell_stats.items():
            if len(data["samples"]) > 10:
                data["mean"] = np.mean(data["samples"])
                data["std"] = np.std(data["samples"])
                
                # Keep only recent samples
                if len(data["samples"]) > 500:
                    data["samples"] = data["samples"][-500:]
    
    def get_expected_dwell_time(self, features):
        """
        Get expected dwell time for a place based on learned patterns.
        """
        category = features.get("category", "unknown")
        rating = int(features.get("rating", 3))
        
        # Get category baseline
        category_stats = self.dwell_stats.get(f"category_{category}")
        if category_stats and category_stats["mean"] > 0:
            expected_dwell = category_stats["mean"]
        else:
            expected_dwell = 45  # Default
        
        # Adjust for rating
        rating_stats = self.dwell_stats.get(f"rating_{rating}")
        if rating_stats and rating_stats["mean"] > 0:
            expected_dwell = (expected_dwell + rating_stats["mean"]) / 2
        
        return expected_dwell
    
    def predict_outcome_probability(self, dwell_seconds, outcome_type="book"):
        """
        Predict probability of outcome based on dwell time.
        
        Uses learned correlations between dwell time and outcomes.
        """
        correlations = self.dwell_outcome_correlations.get(outcome_type, [])
        
        if len(correlations) < 50:
            # Not enough data, use heuristics
            if outcome_type == "book":
                # Bookings typically need longer dwell
                if dwell_seconds < 30:
                    return 0.05
                elif dwell_seconds < 60:
                    return 0.15
                elif dwell_seconds < 120:
                    return 0.30
                else:
                    return 0.50
            else:  # bookmark
                if dwell_seconds < 20:
                    return 0.05
                elif dwell_seconds < 60:
                    return 0.25
                else:
                    return 0.40
        
        # Use learned data
        # Find similar dwell times
        dwells, outcomes = zip(*correlations)
        dwells = np.array(dwells)
        outcomes = np.array(outcomes)
        
        # Get outcomes for similar dwell times (±20 seconds)
        similar_mask = np.abs(dwells - dwell_seconds) < 20
        
        if similar_mask.sum() > 0:
            probability = outcomes[similar_mask].mean()
        else:
            # Fallback to overall probability
            probability = outcomes.mean()
        
        return probability
    
    def get_engagement_score(self, dwell_seconds, features):
        """
        Calculate engagement score comparing actual vs expected dwell.
        
        Score > 1.0 means higher engagement than expected.
        Score < 1.0 means lower engagement than expected.
        """
        expected = self.get_expected_dwell_time(features)
        
        if expected == 0:
            return 1.0
        
        engagement_ratio = dwell_seconds / expected
        
        # Clip to reasonable range
        return np.clip(engagement_ratio, 0.1, 3.0)

# Initialize global learner
dwell_time_learner = DwellTimeLearner()