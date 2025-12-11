"""recommendation_service
=========================

High-level orchestration for the recommendation pipeline. This module
wraps the DeepFM predictor, online learners and reranking components to
produce a final, diversified recommendation list.

Design notes
------------
- Keep orchestration code thin: heavy lifting remains in specialized
  components (predictor, uncertainty_estimator, feedback_learner, reranker).
- Operates on dict-like records to remain framework-agnostic and easy to
  unit-test.

Status tags
-----------
- [SUCCESS] Service orchestration implemented
- [INFO] For production, expose these methods via FastAPI endpoints
"""

from datetime import datetime
from typing import Any, Dict, List, Optional


class AdvancedRecommendationService:
    """Orchestrates candidate generation, scoring and post-processing.

    The service composes functionality from multiple modules:
    - `predictor` (DeepFMPredictor): base scoring
    - `uncertainty_estimator`: per-recommendation uncertainty
    - `feedback_learner`: online personalization and booking likelihoods
    - `context_reranker`: rule-based reranking and diversity
    - `model_monitor`: lightweight monitoring for predictions
    """

    def __init__(self) -> None:
        # These runtime dependencies are imported at module level where the
        # application wires together components; keep references here for
        # clarity and easier mocking in unit tests.
        self.predictor = DeepFMPredictor()
        self.monitor = model_monitor
        self.clickstream = clickstream_analyzer
        self.dwell_learner = dwell_time_learner
        self.abandonment = abandonment_detector
        self.uncertainty = uncertainty_estimator
        self.reranker = context_reranker
        self.feedback = feedback_learner

    def get_recommendations(self, request: Dict[str, Any]) -> Dict[str, Any]:
        """Produce final recommendations for a user request.

        Parameters
        ----------
        request:
            Dict containing at minimum `user_id` and `city`. Optional keys
            include `trip_preferences`, `context` and `session_id`.

        Returns
        -------
        dict
            Response containing final recommendations and metadata.
        """
        user_id: str = request["user_id"]
        city: str = request["city"]
        trip_prefs: Dict[str, Any] = request.get("trip_preferences", {})
        context: Dict[str, Any] = request.get("context") or get_current_context(city)
        session_id: Optional[str] = request.get("session_id")

        # 1. Load candidates and user profile (thin wrappers around loaders)
        candidates = load_places(city)
        user_info = load_user(user_id)

        # 2. Base predictions (two entry-points for trip-specific vs general)
        if trip_prefs:
            base_recs: List[Dict[str, Any]] = self.predictor.rank_candidates_trip(
                user_info, candidates, trip_prefs, context, top_k=50
            )
        else:
            base_recs = self.predictor.rank_candidates_general(
                user_info, candidates, top_k=50
            )

        # 3. Add uncertainty estimates per candidate
        for rec in base_recs:
            uncertainty_data = self.uncertainty.estimate_uncertainty(
                user_info, rec, context, rec.get("prediction")
            )
            rec.update(uncertainty_data)

        # 4. Apply lightweight online personalization adjustments
        user_adjusted = self.feedback.get_user_adjusted_predictions(
            user_id, base_recs, context
        )

        # 5. Context-aware reranking and diversity
        context_reranked = self.reranker.rerank(user_adjusted, context, user_info)
        final_recs = self.reranker.apply_diversity_boost(context_reranked, diversity_weight=0.2)[:20]

        # 6. Predict booking likelihoods and log predictions for monitoring
        for rec in final_recs:
            rec["booking_likelihood"] = self.feedback.get_booking_likelihood(user_id, rec)

            self.monitor.log_prediction(
                {
                    "session_id": session_id,
                    "user_id": user_id,
                    "place_id": rec.get("place_id") or rec.get("osm_id"),
                    "predicted_rating": rec.get("prediction"),
                    "confidence": rec.get("confidence", 1.0),
                    "context": context,
                    "timestamp": datetime.now(),
                }
            )

        # 7. Optionally evaluate abandonment risk for the session
        abandonment_risk: Optional[Dict[str, Any]] = None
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
                "diversity_boost",
            ],
        }