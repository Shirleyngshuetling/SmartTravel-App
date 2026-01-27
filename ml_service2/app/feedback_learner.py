"""feedback_learner
===================

Collect and learn from user feedback (implicit and explicit) to adapt
recommendations in real-time. The :class:`FeedbackLearner` maintains
lightweight in-memory statistics for feature combinations, per-user
preference profiles and global trends used to drive online adjustments
and retraining signals.

This component is intentionally simple and suitable for experimentation
and local testing. For production, persistent storage and regular
aggregation jobs should be used to maintain state.
"""

from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import numpy as np


class FeedbackLearner:
    """Online feedback aggregator and simple learner.

    Responsibilities:
    - Track per-feature prediction vs actual performance
    - Maintain per-user preference estimates for online personalization
    - Record lightweight global trends (popular_now)
    - Produce retrain signals when performance drifts
    """

    def __init__(self) -> None:
        # Track model performance per feature combination
        self.performance_tracker: Dict[str, Dict[str, List[float]]] = defaultdict(
            lambda: {"predictions": [], "actuals": [], "bookings": []}
        )

        # User-specific learning
        self.user_patterns: Dict[str, Dict[str, Any]] = defaultdict(
            lambda: {
                "category_preferences": defaultdict(float),
                "context_preferences": defaultdict(float),
                "booking_triggers": [],
            }
        )

        # Global trends
        self.global_trends: Dict[str, Any] = {
            "popular_now": defaultdict(int),
            "trending_categories": [],
            "seasonal_shifts": {},
        }
    
    def log_feedback(self, session_id: str, place_id: str, feedback_data: Dict[str, Any]) -> None:
        """Record implicit/explicit feedback and update learning artefacts.

        Parameters
        ----------
        session_id:
            Session identifier for traceability.
        place_id:
            The POI identifier being evaluated.
        feedback_data:
            Mapping expected to contain keys such as ``user_id``,
            ``predicted_rating``, optional ``implicit_rating`` / ``explicit_rating``,
            boolean flags for ``booked`` / ``bookmarked``, and ``context``.
        """
        user_id = feedback_data["user_id"]

        # Prefer explicit rating if present, otherwise fall back to implicit
        actual_rating = feedback_data.get("explicit_rating") or feedback_data.get("implicit_rating", 3.0)

        # Update performance tracker for the current feature signature
        signature = self._create_signature(feedback_data)
        self.performance_tracker[signature]["predictions"].append(feedback_data.get("predicted_rating", 0.0))
        self.performance_tracker[signature]["actuals"].append(actual_rating)
        self.performance_tracker[signature]["bookings"].append(1 if feedback_data.get("booked") else 0)

        # Update per-user patterns and global trends
        self._update_user_patterns(user_id, feedback_data, actual_rating)
        self._update_global_trends(feedback_data)

        # Update uncertainty estimator (external component); keep call-site
        # as-is so runtime behaviour is unchanged.
        uncertainty_estimator.update_with_feedback(
            prediction_record={
                "prediction": feedback_data.get("predicted_rating", 0.0),
                "confidence": feedback_data.get("confidence", 0.7),
                "confidence_level": feedback_data.get("confidence_level", "medium"),
                "user_persona": feedback_data.get("user_persona"),
                "place_category": feedback_data.get("place_category"),
            },
            actual_outcome={"actual_rating": actual_rating},
        )
    
    def _create_signature(self, feedback_data: Dict[str, Any]) -> str:
        """Create a compact signature string for the current feature set.

        The signature groups feedback by user persona, place category and
        time_of_day to allow localized performance tracking.
        """
        return f"{feedback_data.get('user_persona', 'unknown')}_{feedback_data.get('place_category', 'unknown')}_{feedback_data.get('context', {}).get('time_of_day', 'any')}"
    
    def _update_user_patterns(self, user_id: str, feedback_data: Dict[str, Any], actual_rating: float) -> None:
        """Update per-user preference and booking trigger records.

        Uses an exponential moving average style update for category and
        context preferences to keep the model adaptive to recent feedback.
        """
        patterns = self.user_patterns[user_id]

        # Update category preferences (EMA-like update)
        category = feedback_data.get("place_category", "unknown")
        current_pref = patterns["category_preferences"].get(category, 0.0)
        alpha = 0.3  # Learning rate
        updated_pref = (1 - alpha) * current_pref + alpha * float(actual_rating)
        patterns["category_preferences"][category] = updated_pref

        # Update context preferences keyed by category_weather_time
        context = feedback_data.get("context", {})
        weather = context.get("weather_condition", "unknown")
        time = context.get("time_of_day", "unknown")

        context_key = f"{category}_{weather}_{time}"
        current_context_pref = patterns["context_preferences"].get(context_key, 0.0)
        updated_context_pref = (1 - alpha) * current_context_pref + alpha * float(actual_rating)
        patterns["context_preferences"][context_key] = updated_context_pref

        # Track booking triggers for later similarity-based likelihoods
        if feedback_data.get("booked"):
            patterns["booking_triggers"].append({
                "category": category,
                "rating": actual_rating,
                "predicted_rating": feedback_data.get("predicted_rating", 0.0),
                "context": context,
                "timestamp": feedback_data.get("timestamp", datetime.now()),
            })

            # Keep last 50 bookings to bound memory
            if len(patterns["booking_triggers"]) > 50:
                patterns["booking_triggers"].pop(0)
    
    def _update_global_trends(self, feedback_data: Dict[str, Any]) -> None:
        """Maintain lightweight global popularity counters and decay.

        The decay here is a simple multiplicative decay; in production this
        should be handled by a scheduled job that aggregates time-windowed
        metrics.
        """
        category = feedback_data.get("place_category", "unknown")

        # Increment popularity if user booked/bookmarked
        if feedback_data.get("booked") or feedback_data.get("bookmarked"):
            self.global_trends["popular_now"][category] += 1

        # Apply small decay to all popular counters (keeps signals recent)
        for cat in list(self.global_trends["popular_now"].keys()):
            self.global_trends["popular_now"][cat] *= 0.99
    
    def get_user_adjusted_predictions(self, user_id: str, recommendations: List[Dict[str, Any]], context: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Apply lightweight online personalization to model predictions.

        Parameters
        ----------
        user_id:
            User identifier whose learned preferences should be applied.
        recommendations:
            List of dicts produced by model inference (must include ``prediction`` and ``category``).
        context:
            Current runtime context used to select context-pref key.

        Returns
        -------
        list
            Adjusted recommendation list sorted by the new prediction.
        """
        if user_id not in self.user_patterns:
            return recommendations  # No per-user data available yet

        patterns = self.user_patterns[user_id]
        adjusted: List[Dict[str, Any]] = []

        for rec in recommendations:
            category = rec.get("category", "unknown")

            # Learned signals
            learned_pref = patterns["category_preferences"].get(category, 0.0)
            weather = context.get("weather_condition", "unknown")
            time = context.get("time_of_day", "unknown")
            context_key = f"{category}_{weather}_{time}"
            context_pref = patterns["context_preferences"].get(context_key, 0.0)

            # Blend predictions: 70% model, 20% learned category pref, 10% context pref
            base_prediction = float(rec.get("prediction", 0.0))
            adjusted_prediction = base_prediction * 0.7 + float(learned_pref) * 0.2 + float(context_pref) * 0.1
            adjusted_prediction = float(np.clip(adjusted_prediction, 1.0, 5.0))

            adjusted.append({
                **rec,
                "original_prediction": base_prediction,
                "learned_adjustment": round(adjusted_prediction - base_prediction, 3),
                "prediction": round(adjusted_prediction, 2),
            })

        adjusted.sort(key=lambda x: x["prediction"], reverse=True)
        return adjusted
    
    def get_booking_likelihood(self, user_id: str, place_features: Dict[str, Any]) -> float:
        """Estimate the probability a user will book a given place.

        Uses user's past booking triggers to find similar historical
        bookings and produces a heuristic probability. Falls back to a
        conservative default when data is insufficient.
        """
        if user_id not in self.user_patterns:
            return 0.1  # Default low probability

        patterns = self.user_patterns[user_id]
        booking_triggers = patterns.get("booking_triggers", [])

        if len(booking_triggers) < 3:
            return 0.1  # Not enough personal data

        category = place_features.get("category")
        similar_bookings = [b for b in booking_triggers if b.get("category") == category]

        if not similar_bookings:
            return 0.1

        avg_rating_threshold = float(np.mean([b.get("rating", 0.0) for b in similar_bookings]))
        current_predicted = float(place_features.get("predicted_rating", 4.0))

        if current_predicted >= avg_rating_threshold:
            likelihood = 0.5 + (current_predicted - avg_rating_threshold) * 0.2
        else:
            likelihood = 0.2

        return float(np.clip(likelihood, 0.0, 1.0))
    
    def get_learning_insights(self, user_id: Optional[str] = None) -> Dict[str, Any]:
        """Return a summary of learned signals for a user or globally.

        Useful for debugging and building simple transparency UIs.
        """
        if user_id and user_id in self.user_patterns:
            patterns = self.user_patterns[user_id]
            top_categories = sorted(patterns["category_preferences"].items(), key=lambda x: x[1], reverse=True)[:5]

            return {
                "user_id": user_id,
                "top_categories": [{"category": cat, "preference_score": round(score, 2)} for cat, score in top_categories],
                "total_bookings": len(patterns.get("booking_triggers", [])),
                "context_patterns": len(patterns.get("context_preferences", {})),
            }

        # Global insights
        popular = sorted(self.global_trends["popular_now"].items(), key=lambda x: x[1], reverse=True)[:10]
        return {"trending_categories": [{"category": cat, "popularity": count} for cat, count in popular]}
    
    def trigger_model_retrain(self) -> bool:
        """Assess whether the model should be retrained based on MAE drift.

        Returns
        -------
        bool
            ``True`` if retraining should be scheduled, ``False`` otherwise.
        """
        recent_errors: List[float] = []

        for signature, data in self.performance_tracker.items():
            if len(data["predictions"]) < 10:
                continue

            recent_preds = data["predictions"][-100:]
            recent_actuals = data["actuals"][-100:]
            errors = [abs(p - a) for p, a in zip(recent_preds, recent_actuals)]
            recent_errors.extend(errors)

        if not recent_errors:
            return False

        recent_mae = float(np.mean(recent_errors))
        baseline_mae = 0.48  # Baseline from offline evaluation

        # Trigger retrain if performance degraded by more than 30%
        if recent_mae > baseline_mae * 1.3:
            # Use an INFO-style message (no informal emoji)
            print(f"[INFO] Model performance degraded: MAE {recent_mae:.3f} vs baseline {baseline_mae:.3f}")
            return True

        return False

# Initialize global feedback learner
feedback_learner = FeedbackLearner()