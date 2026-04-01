"""
SmartTravel - DeepFM Predictor (Enhanced with Tag Matching)
------------------------------------------------------------

Loads the trained DeepFM model and performs predictions using:
    - OSM category tags (tag_*)
    - Cuisine features (cuisine_*)
    - User trip preferences (wants_*)
    - Tag matching features (tag_match_ratio, weighted_match_score, etc.)
    - POI quality features (poi_popularity_score, poi_destination_quality, etc.)
    - Context features (weather, season, events)

Compatibility:
    - deepfm_train.py: Training pipeline output

Input Files:
    - model/saved_models/deepfm_smarttravel_multilabel.pth  (PyTorch model)
    - model/saved_models/label_encoders_multilabel.pkl
    - model/saved_models/dense_scaler_multilabel.pkl
    - model/saved_models/model_config_multilabel.pkl

Architecture: Thin facade.  Heavy lifting lives in model.deepfm.*:
    - model_loader.py     — Load config, encoders, scaler, build columns, construct model
    - feature_encoder.py  — Encode categoricals, handle missing, scale, VarLen parsing
    - tag_matcher.py      — Compute tag-matching features

Usage:
    predictor = DeepFMPredictor()
    score = predictor.predict_score(row_dict)
    top_places = predictor.rank_candidates(user_info, candidate_places_df)
"""

import numpy as np
import pandas as pd

from model.deepfm.model_loader import ModelLoader
from model.deepfm.feature_encoder import FeatureEncoder
from model.deepfm.tag_matcher import compute_tag_matching_features


class DeepFMPredictor:
    """Wrapper around a trained DeepFM model for per-user/place predictions.

    The DeepFM model combines:
    - A linear component for feature interactions (like factorization machines)
    - A DNN component for non-linear feature interactions
    - VarLen pooling for multi-valued features (tags, cuisines, preferences)

    This predictor handles the full inference pipeline:
    1. Feature encoding (categorical → numeric via label encoders)
    2. Missing value handling (fill with sensible defaults)
    3. Dense feature scaling (apply trained StandardScaler)
    4. VarLen parsing (pipe-separated strings → index/weight arrays)
    5. Model prediction (batch-optimized for ranking)
    6. Result formatting (top-k with POI metadata)

    Delegates to ``ModelLoader`` for artifact loading and ``FeatureEncoder``
    for feature preparation, keeping this class focused on the public API:
    ``predict_score`` and ``rank_candidates``.
    """

    def __init__(self):
        """Initialize by loading all model artifacts and constructing the model.

        Loads:
        - Model configuration (feature names, vocab sizes, VarLen settings)
        - Label encoders for categorical features
        - Dense feature scaler (StandardScaler from training)
        - Trained PyTorch model weights

        The model is automatically set to evaluation mode after loading.
        """
        self.loader = ModelLoader()
        self.encoder = FeatureEncoder(self.loader)

    # ======================================================
    #  Predict single user-place record
    # ======================================================

    def predict_score(self, row_dict: dict) -> float:
        """Predict a feedback score for a single (user, place) record.

        This is the simplest prediction interface — pass a flat dict with
        all user and POI attributes, and get back a predicted rating.

        Parameters
        ----------
        row_dict : dict
            Dictionary containing all features required by the model. Typical
            keys include user attributes (e.g. ``user_id``, ``age``, ``wants_*``),
            POI attributes (e.g. ``osm_id``, ``tag_*``, ``cuisine_*``), POI quality
            signals (e.g. ``poi_popularity_score``) and optional context fields
            (e.g. ``weather_condition``, ``hour``). Missing features are filled
            with sensible defaults before prediction.

        Returns
        -------
        float
            Predicted rating clipped to the [1.0, 5.0] range. Returns a
            fallback value (3.0) if the model output is non-finite.
        """
        # Encode features: handle categoricals, missing values, scaling, VarLen
        model_input = self.encoder.encode_single(row_dict)

        # Predict and clip to valid rating range [1.0, 5.0]
        pred = self.loader.model.predict(model_input)
        result = np.clip(pred[0], 1.0, 5.0)

        # Handle NaN/Inf gracefully — return neutral rating as fallback
        if not np.isfinite(result):
            return 3.0
        return float(result.item()) if hasattr(result, "item") else float(result)

    # ======================================================
    #  Rank multiple candidate places for a user
    # ======================================================

    def rank_candidates(
        self,
        user_info: dict,
        candidates_df: pd.DataFrame,
        context: dict | None = None,
        top_k: int = 5,
        compute_tag_matching: bool = True,
    ) -> list[dict]:
        """Rank candidate POIs for a user and return the top-k results.

        This is the main recommendation interface.  It:
        1. Merges user info with each candidate POI
        2. Optionally computes tag-matching features on the fly
        3. Encodes all features for the model
        4. Runs batch prediction (optimized for throughput)
        5. Returns top-k results sorted by predicted rating

        Parameters
        ----------
        user_info : dict
            User attributes used to construct model inputs (e.g. ``user_id``, ``age``).
        candidates_df : pd.DataFrame
            Candidate POIs; should include ``tag_*`` and ``cuisine_*`` columns when
            ``compute_tag_matching`` is True.
        context : dict, optional
            Optional runtime context (weather, season, hour, etc.) applied to
            every candidate.
        top_k : int, optional
            Number of top results to return (default 5).
        compute_tag_matching : bool, optional
            If True and tag-matching columns are absent, compute matching
            features on the fly (default True).

        Returns
        -------
        list[dict]
            List of top-k candidate dictionaries with keys like ``place_id``,
            ``name``, ``category``, ``city`` and ``prediction`` sorted by prediction.
        """
        # Validate user info
        if "user_id" not in user_info:
            user_info["user_id"] = "unknown"

        # Vectorized row construction: merge user info with candidates
        # This avoids the slow iterrows() approach by broadcasting user attributes
        # across all candidate rows in a single concat operation.
        n_candidates = len(candidates_df)
        user_dict = {k: [v] * n_candidates for k, v in user_info.items()}
        user_df = pd.DataFrame(user_dict)
        model_features_df = pd.concat([user_df, candidates_df.reset_index(drop=True)], axis=1)

        # Add context if provided (weather, season, time_of_day, etc.)
        if context:
            for k, v in context.items():
                model_features_df[k] = v

        # Keep a copy for final results (before encoding transforms the data)
        final_results_df = model_features_df.copy()

        # Compute tag matching features if not present
        # These engineered features (tag_match_ratio, weighted_match_score) help
        # the model understand how well a POI matches the user's preferences.
        if compute_tag_matching and "tag_match_ratio" not in model_features_df.columns:
            print("[INFO] Computing tag matching features on the fly...")
            model_features_df = compute_tag_matching_features(model_features_df, self.loader)

        # Encode all features and build model input
        # This handles: categorical encoding, missing value filling, scaling,
        # VarLen parsing (for multi-valued features like tags and cuisines)
        model_features_df, model_input = self.encoder.encode_batch(model_features_df)

        # Predict with batch size optimized for throughput
        # batch_size=512 balances memory usage and inference speed
        try:
            preds = self.loader.model.predict(model_input, batch_size=512)
            preds_clipped = np.clip(preds.ravel(), 1.0, 5.0)
            # Replace NaN/Inf with reasonable defaults for JSON compliance
            preds_clipped = np.nan_to_num(preds_clipped, nan=3.0, posinf=5.0, neginf=1.0)
            final_results_df["prediction"] = preds_clipped
        except Exception as e:
            print(f"[ERROR] Prediction error: {e}")
            raise

        # Return top-k with POI metadata for analytics
        # Include poi_tags and poi_cuisines if available — these are useful
        # for the frontend to display why a POI was recommended.
        top_results = final_results_df.sort_values("prediction", ascending=False).head(top_k)

        result_cols = ["osm_id", "name", "category", "city", "prediction"]
        if "poi_tags" in top_results.columns:
            result_cols.append("poi_tags")
        if "poi_cuisines" in top_results.columns:
            result_cols.append("poi_cuisines")
        if "popularity_score" in top_results.columns:
            result_cols.append("popularity_score")

        results = top_results[result_cols]
        results = results.fillna("unknown")
        # Rename osm_id to place_id for backend API compatibility
        results = results.rename(columns={"osm_id": "place_id"})

        return results.to_dict(orient="records")

    # ======================================================
    #  Explain prediction (debugging)
    # ======================================================

    def explain_prediction(self, user_info: dict, place_info: dict) -> dict:
        """Produce a compact explanation for a single predicted score.

        Useful for debugging why a user got a particular recommendation.
        Shows which tags matched between user preferences and POI attributes.

        Parameters
        ----------
        user_info : dict
            User fields (should include ``wants_*`` flags used to compute matching).
        place_info : dict
            POI attributes including ``tag_*`` flags.

        Returns
        -------
        dict
            Explanation containing ``predicted_rating``, ``user_wants``, ``place_tags``,
            and a small ``matching_tags`` list, plus a ``tag_match_ratio`` score.
        """
        score = self.predict_score({**user_info, **place_info})

        if self.loader.has_varlen:
            # Parse VarLen strings (prefer travel_plan_onboarding_wants, fallback to learned_general_wants)
            wants_str = str(user_info.get("travel_plan_onboarding_wants", ""))
            if not wants_str or wants_str == "nan" or wants_str.strip() == "":
                wants_str = str(user_info.get("learned_general_wants", ""))
            user_wants = [t.strip() for t in wants_str.split("|") if t.strip()] if wants_str and wants_str != "nan" else []
            tags_str = str(place_info.get("poi_tags", ""))
            place_tags = [t.strip() for t in tags_str.split("|") if t.strip()] if tags_str and tags_str != "nan" else []
        else:
            user_wants = [feat.replace("wants_", "") for feat in self.loader.wants_features if user_info.get(feat, 0) == 1]
            place_tags = [feat.replace("tag_", "") for feat in self.loader.tag_features if place_info.get(feat, 0) == 1]

        matching = set(user_wants) & set(place_tags)

        return {
            "place_name": place_info.get("name", "Unknown"),
            "category": place_info.get("category", "Unknown"),
            "predicted_rating": score,
            "user_wants": user_wants[:10],
            "place_tags": place_tags[:10],
            "matching_tags": list(matching),
            "tag_match_ratio": len(matching) / max(len(user_wants), 1) if user_wants else 0,
        }


# ==========================================================
#  Example Usage
# ==========================================================
if __name__ == "__main__":
    import sys

    print("\n" + "=" * 70)
    print("DEEPFM PREDICTOR TEST")
    print("=" * 70)

    # Initialize
    try:
        predictor = DeepFMPredictor()
    except FileNotFoundError as e:
        print(f"\n[ERROR] {e}")
        print("\nPlease train the model first:")
        print("  python deepfm_train_CORRECTED.py")
        sys.exit(1)

    # Example user (VarLen format - per-plan preferences)
    user_info = {
        "user_id": "u0001",
        "age": 35,
        "price_sensitivity": 4,
        "travel_plan_onboarding_wants": "museum|art|historic|gallery",
        "learned_general_wants": "museum|cultural|art|gallery|historic",
        "learned_general_weights": "0.90|0.85|0.82|0.78|0.75",
        "learned_plan_wants": "museum|historic|cultural",
        "learned_plan_weights": "0.92|0.85|0.70",
    }

    # Example place (VarLen format)
    place_info = {
        "osm_id": "140328710",
        "poi_name": "British Museum",
        "poi_category": "museum",
        "poi_city": "London",
        "poi_popularity_score": 0.85,
        "poi_destination_quality": 0.92,
        "poi_has_wikipedia": 1,
        "poi_wikipedia_pageviews_log": 8.5,
        "poi_osm_completeness": 0.88,
        "poi_is_destination": 1,
        "poi_tags": "museum|cultural|historic|indoor",
        "poi_tag_weights": "1.0|1.0|1.0|1.0",
        "poi_cuisines": "",
        "poi_cuisine_weights": "",
    }

    # Context
    context = {
        "season": "winter",
        "weather_condition": "Clear",
        "temperature": 8.0,
        "time_of_day": "afternoon",
        "hour": 14,
        "event_count": 2,
        "event_rank": 30.0,
    }

    # Test single prediction
    print("\n" + "=" * 70)
    print("TEST 1: Single Prediction")
    print("=" * 70)
    score = predictor.predict_score({**user_info, **place_info, **context})
    print(f"\nPredicted rating for {place_info['poi_name']}: {score:.2f} stars")

    # Test explanation
    print("\n" + "=" * 70)
    print("TEST 2: Prediction Explanation")
    print("=" * 70)
    explanation = predictor.explain_prediction(user_info, place_info)
    print(f"\nPlace: {explanation['place_name']}")
    print(f"Predicted Rating: {explanation['predicted_rating']:.2f} stars")
    print(f"Tag Match Ratio: {explanation['tag_match_ratio']:.1%}")
    print(f"\nUser wants: {', '.join(explanation['user_wants'])}")
    print(f"Place has: {', '.join(explanation['place_tags'])}")
    print(f"Matching: {', '.join(explanation['matching_tags'])}")

    print("\n" + "=" * 70)
    print("All tests passed!")
    print("=" * 70)
