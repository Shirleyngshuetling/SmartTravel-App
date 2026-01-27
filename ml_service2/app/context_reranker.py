"""Context-aware reranking utilities for SmartTravel.

This module provides a lightweight, explainable reranker that adjusts
DeepFM recommendation scores using simple context signals (weather,
time of day, temperature, event density) and recent user preferences.

The implementation favors interpretability and small computational
overhead; it is intended as a transparent layer on top of the
model's predictions. For production usage this can be replaced or
augmented with learned adjustments or an A/B tuned policy.
"""

from datetime import datetime
from typing import Any, Dict, List, Optional

import numpy as np


class ContextAwareReranker:
    """Apply context and preference-based adjustments to recommendation lists.

    The class returns adjusted scores alongside reasons to support a
    lightweight explanation UI.
    """

    def __init__(self) -> None:
        # Context boost factors (example rules; can be tuned or learned)
        self.context_rules: Dict[str, Any] = {
            "weather": {
                "Rain": {
                    "boost": ["museum", "gallery", "cafe", "restaurant", "theater", "shopping"],
                    "penalize": ["park", "zoo", "outdoor", "beach"],
                },
                "Snow": {
                    "boost": ["museum", "cafe", "spa"],
                    "penalize": ["outdoor", "beach"],
                },
                "Clear": {
                    "boost": ["park", "outdoor", "beach"],
                    "penalize": [],
                },
            },
            "time_of_day": {
                "morning": {
                    "boost": ["cafe", "bakery", "breakfast"],
                    "penalize": ["bar", "nightclub"],
                },
                "afternoon": {
                    "boost": ["museum", "park", "attraction"],
                    "penalize": [],
                },
                "evening": {
                    "boost": ["restaurant", "bar", "theater"],
                    "penalize": [],
                },
            },
        }

    def rerank(
        self,
        recommendations: List[Dict[str, Any]],
        context: Dict[str, Any],
        user_preferences: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        """Rerank recommendations using context and optional user prefs.

        Parameters
        ----------
        recommendations:
            List of recommendation dicts produced by the model. Each must
            contain at least ``prediction`` (float) and optionally ``category``.
        context:
            Runtime context containing keys such as ``weather_condition``,
            ``time_of_day``, ``temperature`` and ``event_count``.
        user_preferences:
            Optional signals like ``recently_viewed_categories`` or
            ``bookmarked_categories`` used to increase personalization.

        Returns
        -------
        list
            The input list augmented with keys: ``base_prediction``,
            ``context_boost``, ``user_boost``, ``final_score``, and
            ``reranking_reason``, sorted by ``final_score`` descending.
        """
        reranked: List[Dict[str, Any]] = []

        for rec in recommendations:
            # Base model score (guard and cast)
            base_score = float(rec.get("prediction", 0.0))

            # Context-driven adjustment
            context_boost = float(self._calculate_context_boost(rec, context))

            # User-driven small adjustment
            user_boost = 0.0
            if user_preferences:
                user_boost = float(self._calculate_user_boost(rec, user_preferences))

            # Weighted aggregation: 60% model, 30% context influence, 10% user signal
            final_score = base_score * 0.6 + (base_score + context_boost) * 0.3 + user_boost * 0.1

            # Clip to a sensible range for downstream UI (1.0 - 5.0)
            final_score = float(np.clip(final_score, 1.0, 5.0))

            reranked.append(
                {
                    **rec,
                    "base_prediction": base_score,
                    "context_boost": context_boost,
                    "user_boost": user_boost,
                    "final_score": round(final_score, 2),
                    "reranking_reason": self._get_reranking_reason(context_boost, user_boost),
                }
            )

        # Return sorted by final score
        reranked.sort(key=lambda x: x["final_score"], reverse=True)
        return reranked

    def _calculate_context_boost(self, recommendation: Dict[str, Any], context: Dict[str, Any]) -> float:
        """Compute a context-derived boost (positive) or penalty (negative).

        Checks weather, time of day, temperature and event density.
        """
        boost = 0.0
        category = str(recommendation.get("category", "")).lower()

        # Weather rules
        weather = context.get("weather_condition", "Clear")
        weather_rules = self.context_rules.get("weather", {}).get(weather, {})
        if weather_rules:
            if any(cat in category for cat in weather_rules.get("boost", [])):
                boost += 0.5
            if any(cat in category for cat in weather_rules.get("penalize", [])):
                boost -= 0.8

        # Time of day
        tod = context.get("time_of_day", "afternoon")
        tod_rules = self.context_rules.get("time_of_day", {}).get(tod, {})
        if tod_rules:
            if any(cat in category for cat in tod_rules.get("boost", [])):
                boost += 0.4
            if any(cat in category for cat in tod_rules.get("penalize", [])):
                boost -= 1.0

        # Temperature effects
        temp = context.get("temperature", 15)
        try:
            temp_val = float(temp)
        except Exception:
            temp_val = 15.0

        if temp_val < 5:  # Cold
            if any(x in category for x in ["cafe", "restaurant", "indoor"]):
                boost += 0.3
        elif temp_val > 25:  # Hot
            if any(x in category for x in ["park", "pool", "beach"]):
                boost += 0.3

        # Event density nuance
        event_count = int(context.get("event_count", 0))
        if event_count > 50:  # Busy
            if "restaurant" in category:
                boost -= 0.3  # Harder to get table
            elif "park" in category:
                boost += 0.2  # Good for people watching

        return boost

    def _calculate_user_boost(self, recommendation: Dict[str, Any], user_preferences: Dict[str, Any]) -> float:
        """Compute a small personalization boost based on recent user actions.

        Supported keys in ``user_preferences``:
        - ``recently_viewed_categories``: list of category strings
        - ``bookmarked_categories``: list of category strings
        """
        boost = 0.0
        category = recommendation.get("category", "")

        if not isinstance(user_preferences, dict):
            return boost

        recently = user_preferences.get("recently_viewed_categories", [])
        if category in recently:
            boost += 0.3

        bookmarked = user_preferences.get("bookmarked_categories", [])
        if category in bookmarked:
            boost += 0.5

        return boost

    def _get_reranking_reason(self, context_boost: float, user_boost: float) -> str:
        """Return a human-readable reason for the reranking decision."""
        reasons: List[str] = []

        if context_boost > 0.3:
            reasons.append("Perfect timing for current conditions")
        elif context_boost < -0.3:
            reasons.append("Not ideal given current conditions")

        if user_boost > 0.3:
            reasons.append("Matches your recent interests")

        return " • ".join(reasons) if reasons else "Standard ranking"

    def apply_diversity_boost(self, recommendations: List[Dict[str, Any]], diversity_weight: float = 0.2) -> List[Dict[str, Any]]:
        """Penalize repeated categories to improve diversity in top results.

        The function reduces ``final_score`` for categories seen more than
        three times near the top, encouraging variety.
        """
        diversified: List[Dict[str, Any]] = []

        for rec in recommendations:
            category = rec.get("category", "unknown")
            category_count = sum(1 for r in diversified if r.get("category") == category)

            if category_count >= 3:
                diversity_penalty = -0.5 * diversity_weight
                rec["final_score"] = rec.get("final_score", 0.0) + diversity_penalty
                rec["diversity_adjusted"] = True

            diversified.append(rec)

        diversified.sort(key=lambda x: x.get("final_score", 0.0), reverse=True)
        return diversified


# Initialize global reranker
context_reranker = ContextAwareReranker()