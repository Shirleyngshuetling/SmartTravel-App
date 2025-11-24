# app/context_reranker.py
"""
Rerank recommendations based on real-time context.
"""

from datetime import datetime
import numpy as np

class ContextAwareReranker:
    def __init__(self):
        # Context boost factors (learned from data or expert rules)
        self.context_rules = {
            "weather": {
                "Rain": {
                    "boost": ["museum", "gallery", "cafe", "restaurant", "theater", "shopping"],
                    "penalize": ["park", "zoo", "outdoor", "beach"]
                },
                "Snow": {
                    "boost": ["museum", "cafe", "spa"],
                    "penalize": ["outdoor", "beach"]
                },
                "Clear": {
                    "boost": ["park", "outdoor", "beach"],
                    "penalize": []
                }
            },
            "time_of_day": {
                "morning": {
                    "boost": ["cafe", "bakery", "breakfast"],
                    "penalize": ["bar", "nightclub"]
                },
                "afternoon": {
                    "boost": ["museum", "park", "attraction"],
                    "penalize": []
                },
                "evening": {
                    "boost": ["restaurant", "bar", "theater"],
                    "penalize": []
                }
            }
        }
    
    def rerank(self, recommendations, context, user_preferences=None):
        """
        Rerank recommendations based on context.
        
        Args:
            recommendations: List of {place_id, prediction, ...}
            context: Current context dict
            user_preferences: Optional user-specific preferences
        
        Returns:
            Reranked list with adjusted scores
        """
        reranked = []
        
        for rec in recommendations:
            # Start with model prediction
            base_score = rec["prediction"]
            
            # Apply context adjustments
            context_boost = self._calculate_context_boost(rec, context)
            
            # Apply user preference adjustments (if available)
            user_boost = 0.0
            if user_preferences:
                user_boost = self._calculate_user_boost(rec, user_preferences)
            
            # Calculate final score
            # Weighted combination: 60% model, 30% context, 10% user boost
            final_score = (
                base_score * 0.6 +
                (base_score + context_boost) * 0.3 +
                user_boost * 0.1
            )
            
            # Clip to [1, 5]
            final_score = np.clip(final_score, 1.0, 5.0)
            
            reranked.append({
                **rec,
                "base_prediction": base_score,
                "context_boost": context_boost,
                "user_boost": user_boost,
                "final_score": round(final_score, 2),
                "reranking_reason": self._get_reranking_reason(context_boost, user_boost)
            })
        
        # Sort by final score
        reranked.sort(key=lambda x: x["final_score"], reverse=True)
        
        return reranked
    
    def _calculate_context_boost(self, recommendation, context):
        """Calculate boost/penalty based on context."""
        boost = 0.0
        category = str(recommendation.get("category", "")).lower()
        
        # Weather boost
        weather = context.get("weather_condition", "Clear")
        if weather in self.context_rules["weather"]:
            rules = self.context_rules["weather"][weather]
            
            if any(cat in category for cat in rules["boost"]):
                boost += 0.5
            if any(cat in category for cat in rules["penalize"]):
                boost -= 0.8
        
        # Time of day boost
        time_of_day = context.get("time_of_day", "afternoon")
        if time_of_day in self.context_rules["time_of_day"]:
            rules = self.context_rules["time_of_day"][time_of_day]
            
            if any(cat in category for cat in rules["boost"]):
                boost += 0.4
            if any(cat in category for cat in rules["penalize"]):
                boost -= 1.0
        
        # Temperature boost
        temp = context.get("temperature", 15)
        if temp < 5:  # Cold
            if any(x in category for x in ["cafe", "restaurant", "indoor"]):
                boost += 0.3
        elif temp > 25:  # Hot
            if any(x in category for x in ["park", "pool", "beach"]):
                boost += 0.3
        
        # Event density
        event_count = context.get("event_count", 0)
        if event_count > 50:  # Busy
            if "restaurant" in category:
                boost -= 0.3  # Harder to get table
            elif "park" in category:
                boost += 0.2  # Good for people watching
        
        return boost
    
    def _calculate_user_boost(self, recommendation, user_preferences):
        """Calculate boost based on real-time user preferences."""
        boost = 0.0
        
        # Recent interaction patterns
        if "recently_viewed_categories" in user_preferences:
            category = recommendation.get("category", "")
            if category in user_preferences["recently_viewed_categories"]:
                boost += 0.3
        
        # Bookmarked similar items
        if "bookmarked_categories" in user_preferences:
            category = recommendation.get("category", "")
            if category in user_preferences["bookmarked_categories"]:
                boost += 0.5
        
        return boost
    
    def _get_reranking_reason(self, context_boost, user_boost):
        """Generate human-readable reranking reason."""
        reasons = []
        
        if context_boost > 0.3:
            reasons.append("Perfect timing for current conditions")
        elif context_boost < -0.3:
            reasons.append("Not ideal given current conditions")
        
        if user_boost > 0.3:
            reasons.append("Matches your recent interests")
        
        return " • ".join(reasons) if reasons else "Standard ranking"
    
    def apply_diversity_boost(self, recommendations, diversity_weight=0.2):
        """
        Boost diversity to avoid showing too many similar items.
        """
        seen_categories = set()
        diversified = []
        
        for rec in recommendations:
            category = rec.get("category", "unknown")
            
            # Penalize if we've seen too many of this category
            category_count = sum(1 for r in diversified if r.get("category") == category)
            
            if category_count >= 3:  # Max 3 of same category in top results
                diversity_penalty = -0.5 * diversity_weight
                rec["final_score"] += diversity_penalty
                rec["diversity_adjusted"] = True
            
            diversified.append(rec)
        
        # Re-sort after diversity adjustment
        diversified.sort(key=lambda x: x["final_score"], reverse=True)
        
        return diversified

# Initialize global reranker
context_reranker = ContextAwareReranker()