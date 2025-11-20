# app/feedback_learner.py
"""
Learn from user feedback and booking outcomes to improve recommendations.
"""

from collections import defaultdict
from datetime import datetime, timedelta
import numpy as np

class FeedbackLearner:
    def __init__(self):
        # Track model performance per feature combination
        self.performance_tracker = defaultdict(lambda: {
            "predictions": [],
            "actuals": [],
            "bookings": []
        })
        
        # User-specific learning
        self.user_patterns = defaultdict(lambda: {
            "category_preferences": defaultdict(float),
            "context_preferences": defaultdict(float),
            "booking_triggers": []
        })
        
        # Global trends
        self.global_trends = {
            "popular_now": defaultdict(int),
            "trending_categories": [],
            "seasonal_shifts": {}
        }
    
    def log_feedback(self, session_id, place_id, feedback_data):
        """
        Log user feedback (implicit or explicit).
        
        Args:
            feedback_data: {
                "user_id": str,
                "predicted_rating": float,
                "implicit_rating": float,  # From dwell time, etc.
                "explicit_rating": float,  # If user rated
                "booked": bool,
                "bookmarked": bool,
                "context": dict,
                "timestamp": datetime
            }
        """
        user_id = feedback_data["user_id"]
        
        # Use explicit rating if available, else implicit
        actual_rating = (
            feedback_data.get("explicit_rating") or 
            feedback_data.get("implicit_rating", 3.0)
        )
        
        # Update performance tracker
        signature = self._create_signature(feedback_data)
        self.performance_tracker[signature]["predictions"].append(
            feedback_data["predicted_rating"]
        )
        self.performance_tracker[signature]["actuals"].append(actual_rating)
        self.performance_tracker[signature]["bookings"].append(
            1 if feedback_data.get("booked") else 0
        )
        
        # Update user patterns
        self._update_user_patterns(user_id, feedback_data, actual_rating)
        
        # Update global trends
        self._update_global_trends(feedback_data)
        
        # Update uncertainty estimator
        uncertainty_estimator.update_with_feedback(
            prediction_record={
                "prediction": feedback_data["predicted_rating"],
                "confidence": feedback_data.get("confidence", 0.7),
                "confidence_level": feedback_data.get("confidence_level", "medium"),
                "user_persona": feedback_data.get("user_persona"),
                "place_category": feedback_data.get("place_category")
            },
            actual_outcome={
                "actual_rating": actual_rating
            }
        )
    
    def _create_signature(self, feedback_data):
        """Create unique signature for feature combination."""
        return (
            f"{feedback_data.get('user_persona', 'unknown')}_"
            f"{feedback_data.get('place_category', 'unknown')}_"
            f"{feedback_data['context'].get('time_of_day', 'any')}"
        )
    
    def _update_user_patterns(self, user_id, feedback_data, actual_rating):
        """Update user-specific preference patterns."""
        patterns = self.user_patterns[user_id]
        
        # Update category preferences
        category = feedback_data.get("place_category", "unknown")
        
        # Weighted update: recent feedback matters more
        current_pref = patterns["category_preferences"][category]
        alpha = 0.3  # Learning rate
        updated_pref = (1 - alpha) * current_pref + alpha * actual_rating
        patterns["category_preferences"][category] = updated_pref
        
        # Update context preferences
        context = feedback_data["context"]
        weather = context.get("weather_condition", "unknown")
        time = context.get("time_of_day", "unknown")
        
        context_key = f"{category}_{weather}_{time}"
        current_context_pref = patterns["context_preferences"][context_key]
        updated_context_pref = (1 - alpha) * current_context_pref + alpha * actual_rating
        patterns["context_preferences"][context_key] = updated_context_pref
        
        # Track booking triggers
        if feedback_data.get("booked"):
            patterns["booking_triggers"].append({
                "category": category,
                "rating": actual_rating,
                "predicted_rating": feedback_data["predicted_rating"],
                "context": context,
                "timestamp": feedback_data["timestamp"]
            })
            
            # Keep last 50 bookings
            if len(patterns["booking_triggers"]) > 50:
                patterns["booking_triggers"].pop(0)
    
    def _update_global_trends(self, feedback_data):
        """Update global popularity trends."""
        category = feedback_data.get("place_category", "unknown")
        
        # Track popular categories
        if feedback_data.get("booked") or feedback_data.get("bookmarked"):
            self.global_trends["popular_now"][category] += 1
        
        # Decay old popularity
        # (This would run periodically in production)
        for cat in self.global_trends["popular_now"]:
            self.global_trends["popular_now"][cat] *= 0.99
    
    def get_user_adjusted_predictions(self, user_id, recommendations, context):
        """
        Adjust predictions based on learned user patterns.
        
        This is ONLINE LEARNING - adjusting in real-time without retraining.
        """
        if user_id not in self.user_patterns:
            return recommendations  # No data yet
        
        patterns = self.user_patterns[user_id]
        adjusted = []
        
        for rec in recommendations:
            category = rec.get("category", "unknown")
            
            # Get learned category preference
            learned_pref = patterns["category_preferences"].get(category, 0)
            
            # Get learned context preference
            weather = context.get("weather_condition", "unknown")
            time = context.get("time_of_day", "unknown")
            context_key = f"{category}_{weather}_{time}"
            context_pref = patterns["context_preferences"].get(context_key, 0)
            
            # Adjust prediction
            base_prediction = rec["prediction"]
            
            # Weighted adjustment
            # 70% model, 20% learned category pref, 10% learned context pref
            adjusted_prediction = (
                base_prediction * 0.7 +
                learned_pref * 0.2 +
                context_pref * 0.1
            )
            
            adjusted_prediction = np.clip(adjusted_prediction, 1.0, 5.0)
            
            adjusted.append({
                **rec,
                "original_prediction": base_prediction,
                "learned_adjustment": adjusted_prediction - base_prediction,
                "prediction": round(adjusted_prediction, 2)
            })
        
        # Re-sort by adjusted predictions
        adjusted.sort(key=lambda x: x["prediction"], reverse=True)
        
        return adjusted
    
    def get_booking_likelihood(self, user_id, place_features):
        """
        Predict likelihood of booking based on historical patterns.
        """
        if user_id not in self.user_patterns:
            return 0.1  # Default probability
        
        patterns = self.user_patterns[user_id]
        booking_triggers = patterns["booking_triggers"]
        
        if len(booking_triggers) < 3:
            return 0.1  # Not enough data
        
        # Find similar past bookings
        category = place_features.get("category")
        similar_bookings = [
            b for b in booking_triggers 
            if b["category"] == category
        ]
        
        if not similar_bookings:
            return 0.1
        
        # Look at ratings of similar bookings
        avg_rating_threshold = np.mean([b["rating"] for b in similar_bookings])
        
        # Current predicted rating
        current_predicted = place_features.get("predicted_rating", 4.0)
        
        # Likelihood increases if prediction exceeds historical threshold
        if current_predicted >= avg_rating_threshold:
            likelihood = 0.5 + (current_predicted - avg_rating_threshold) * 0.2
        else:
            likelihood = 0.2
        
        return np.clip(likelihood, 0.0, 1.0)
    
    def get_learning_insights(self, user_id=None):
        """
        Get insights about what the system has learned.
        Useful for debugging and user transparency.
        """
        if user_id and user_id in self.user_patterns:
            patterns = self.user_patterns[user_id]
            
            # Top preferences
            top_categories = sorted(
                patterns["category_preferences"].items(),
                key=lambda x: x[1],
                reverse=True
            )[:5]
            
            return {
                "user_id": user_id,
                "top_categories": [
                    {"category": cat, "preference_score": round(score, 2)}
                    for cat, score in top_categories
                ],
                "total_bookings": len(patterns["booking_triggers"]),
                "context_patterns": len(patterns["context_preferences"])
            }
        else:
            # Global insights
            popular = sorted(
                self.global_trends["popular_now"].items(),
                key=lambda x: x[1],
                reverse=True
            )[:10]
            
            return {
                "trending_categories": [
                    {"category": cat, "popularity": count}
                    for cat, count in popular
                ]
            }
    
    def trigger_model_retrain(self):
        """
        Check if model should be retrained based on performance drift.
        
        Returns: bool indicating if retrain is needed
        """
        # Calculate recent vs baseline performance
        recent_errors = []
        
        for signature, data in self.performance_tracker.items():
            if len(data["predictions"]) < 10:
                continue
            
            # Last 100 predictions
            recent_preds = data["predictions"][-100:]
            recent_actuals = data["actuals"][-100:]
            
            errors = [abs(p - a) for p, a in zip(recent_preds, recent_actuals)]
            recent_errors.extend(errors)
        
        if not recent_errors:
            return False
        
        recent_mae = np.mean(recent_errors)
        
        # Compare to baseline (from model training)
        baseline_mae = 0.48  # From evaluation
        
        # Trigger retrain if performance degraded by >30%
        if recent_mae > baseline_mae * 1.3:
            print(f"⚠️ Model performance degraded: MAE {recent_mae:.3f} vs baseline {baseline_mae:.3f}")
            return True
        
        return False

# Initialize global feedback learner
feedback_learner = FeedbackLearner()