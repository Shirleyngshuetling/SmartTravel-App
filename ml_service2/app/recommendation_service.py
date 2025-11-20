# app/recommendation_service.py
"""
Complete recommendation service with all advanced features.
"""

class AdvancedRecommendationService:
    def __init__(self):
        self.predictor = DeepFMPredictor()
        self.monitor = model_monitor
        self.clickstream = clickstream_analyzer
        self.dwell_learner = dwell_time_learner
        self.abandonment = abandonment_detector
        self.uncertainty = uncertainty_estimator
        self.reranker = context_reranker
        self.feedback = feedback_learner
    
    def get_recommendations(self, request):
        """
        Main recommendation endpoint with all features.
        
        Flow:
        1. Get base predictions from model
        2. Estimate uncertainty
        3. Apply user-specific learning
        4. Rerank by context
        5. Add diversity
        6. Monitor predictions
        7. Check abandonment risk
        """
        user_id = request["user_id"]
        city = request["city"]
        trip_prefs = request.get("trip_preferences", {})
        context = request.get("context") or get_current_context(city)
        session_id = request.get("session_id")
        
        # 1. Load candidates
        candidates = load_places(city)
        user_info = load_user(user_id)
        
        # 2. Get base predictions
        if trip_prefs:
            base_recs = self.predictor.rank_candidates_trip(
                user_info, candidates, trip_prefs, context, top_k=50
            )
        else:
            base_recs = self.predictor.rank_candidates_general(
                user_info, candidates, top_k=50
            )
        
        # 3. Add uncertainty estimates
        for rec in base_recs:
            uncertainty_data = self.uncertainty.estimate_uncertainty(
                user_info, rec, context, rec["prediction"]
            )
            rec.update(uncertainty_data)
        
        # 4. Apply learned user patterns (online learning)
        user_adjusted = self.feedback.get_user_adjusted_predictions(
            user_id, base_recs, context
        )
        
        # 5. Context-aware reranking
        context_reranked = self.reranker.rerank(
            user_adjusted, context, user_info
        )
        
        # 6. Add diversity
        final_recs = self.reranker.apply_diversity_boost(
            context_reranked, diversity_weight=0.2
        )[:20]
        
        # 7. Add booking likelihood
        for rec in final_recs:
            rec["booking_likelihood"] = self.feedback.get_booking_likelihood(
                user_id, rec
            )
        
        # 8. Monitor predictions
        for rec in final_recs:
            self.monitor.log_prediction({
                "session_id": session_id,
                "user_id": user_id,
                "place_id": rec["place_id"],
                "predicted_rating": rec["prediction"],
                "confidence": rec["confidence"],
                "context": context,
                "timestamp": datetime.now()
            })
        
        # 9. Check abandonment risk (if session exists)
        abandonment_risk = None
        if session_id:
            abandonment_risk = self.abandonment.check_abandonment_risk(session_id)
        
        return {
            "recommendations": final_recs,
            "context": context,
            "abandonment_risk": abandonment_risk,
            "model_version": "v1.0",
            "features_used": [
                "deep_fm_prediction",
                "uncertainty_estimation",
                "user_learning",
                "context_reranking",
                "diversity_boost"
            ]
        }