"""dwell_time_learner
=====================

Lightweight module to learn and expose dwell-time based signals used
by the recommendation pipeline. The :class:`DwellTimeLearner` collects
per-category and per-rating dwell samples, maintains simple
statistics, and provides convenience methods to estimate expected dwell
time, compute engagement scores and predict outcome probabilities
(bookmark / book) based on observed dwell behaviour.

This module is intentionally simple and in-memory to support quick
experimentation and local evaluation. In production, collected samples
should be periodically flushed to persistent storage and aggregated by
an offline job.
"""

from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

import numpy as np


class DwellTimeLearner:
    """Collects dwell-time samples and exposes simple learned signals.

    Attributes
    ----------
    dwell_stats:
        Mapping of feature key -> statistics dict with recent samples,
        mean and std.
    dwell_outcome_correlations:
        Mapping of outcome -> list of (dwell_seconds, outcome_flag)
    """

    def __init__(self) -> None:
        # Track dwell time statistics per feature
        self.dwell_stats: Dict[str, Dict[str, Any]] = defaultdict(
            lambda: {"samples": [], "mean": 0.0, "std": 0.0}
        )

        # Track dwell time → outcome relationships
        # Each entry stores tuples of (dwell_seconds, did_outcome_flag)
        self.dwell_outcome_correlations: Dict[str, List[Tuple[float, int]]] = {
            "bookmark": [],  # (dwell_time, did_bookmark)
            "book": [],  # (dwell_time, did_book)
        }
    
    def log_dwell_time(
        self,
        session_id: str,
        place_id: str,
        dwell_seconds: float,
        features: Dict[str, Any],
        outcome: Optional[str] = None,
    ) -> None:
        """Record one dwell-time observation with optional outcome.

        Parameters
        ----------
        session_id:
            Session identifier (kept for traceability; not used in this
            in-memory learner beyond being part of the record API).
        place_id:
            POI identifier.
        dwell_seconds:
            Observed dwell time in seconds.
        features:
            Dictionary of place features (e.g., ``category``, ``rating``).
        outcome:
            Optional outcome label: ``"bookmark"``, ``"book"`` or
            ``None``/``"nothing"``.
        """

        # Update category-level statistics
        category = features.get("category", "unknown")
        self.dwell_stats[f"category_{category}"]["samples"].append(dwell_seconds)

        # Update rating-level statistics (bucketed by integer rating)
        rating = features.get("rating", 0)
        try:
            rating_bucket = int(rating)
        except Exception:
            rating_bucket = 0
        self.dwell_stats[f"rating_{rating_bucket}"]["samples"].append(dwell_seconds)

        # Track dwell → outcome correlation
        if outcome:
            did_bookmark = 1 if outcome == "bookmark" else 0
            did_book = 1 if outcome == "book" else 0

            self.dwell_outcome_correlations["bookmark"].append((dwell_seconds, did_bookmark))
            self.dwell_outcome_correlations["book"].append((dwell_seconds, did_book))

            # Keep a bounded history to control memory usage
            if len(self.dwell_outcome_correlations["bookmark"]) > 1000:
                self.dwell_outcome_correlations["bookmark"].pop(0)
            if len(self.dwell_outcome_correlations["book"]) > 1000:
                self.dwell_outcome_correlations["book"].pop(0)
    
    def update_statistics(self) -> None:
        """Recompute mean and std for all tracked feature buckets.

        Keeps only the most recent 500 samples per bucket to bound memory
        usage.
        """
        for key, data in self.dwell_stats.items():
            samples = data.get("samples", [])
            if len(samples) > 10:
                data["mean"] = float(np.mean(samples))
                data["std"] = float(np.std(samples))

                # Keep only recent samples
                if len(samples) > 500:
                    data["samples"] = samples[-500:]
    
    def get_expected_dwell_time(self, features: Dict[str, Any]) -> float:
        """Return an expected dwell time (seconds) for a place.

        Uses category-level baseline with optional adjustment from rating
        buckets. Falls back to a conservative default when no data is
        available.
        """
        category = features.get("category", "unknown")
        try:
            rating = int(features.get("rating", 3))
        except Exception:
            rating = 3

        # Get category baseline
        category_stats = self.dwell_stats.get(f"category_{category}")
        if category_stats and category_stats.get("mean", 0) > 0:
            expected_dwell = float(category_stats["mean"])
        else:
            expected_dwell = 45.0  # Default baseline (seconds)

        # Adjust for rating bucket if available
        rating_stats = self.dwell_stats.get(f"rating_{rating}")
        if rating_stats and rating_stats.get("mean", 0) > 0:
            expected_dwell = (expected_dwell + float(rating_stats["mean"])) / 2.0

        return expected_dwell
    
    def predict_outcome_probability(self, dwell_seconds: float, outcome_type: str = "book") -> float:
        """Estimate probability of an outcome (bookmark/book) given dwell time.

        If insufficient empirical data is available the method falls back
        to simple heuristics tuned for typical user behaviour.
        """
        correlations = self.dwell_outcome_correlations.get(outcome_type, [])

        if len(correlations) < 50:
            # Not enough data, use heuristics
            if outcome_type == "book":
                # Bookings typically require longer consideration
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

        # Use learned data: find samples with similar dwell times (±20s)
        dwells, outcomes = zip(*correlations)
        dwells = np.array(dwells)
        outcomes = np.array(outcomes)

        similar_mask = np.abs(dwells - dwell_seconds) < 20

        if similar_mask.sum() > 0:
            probability = float(outcomes[similar_mask].mean())
        else:
            probability = float(outcomes.mean())

        return probability
    
    def get_engagement_score(self, dwell_seconds: float, features: Dict[str, Any]) -> float:
        """Return an engagement ratio: observed / expected dwell time.

        Values > 1 indicate stronger-than-expected engagement; values < 1
        indicate weaker engagement. The result is clipped to a sensible
        range to avoid outliers dominating downstream logic.
        """
        expected = self.get_expected_dwell_time(features)

        if expected == 0:
            return 1.0

        engagement_ratio = float(dwell_seconds) / float(expected)

        # Clip to reasonable range
        return float(np.clip(engagement_ratio, 0.1, 3.0))

# Initialize global learner
dwell_time_learner = DwellTimeLearner()