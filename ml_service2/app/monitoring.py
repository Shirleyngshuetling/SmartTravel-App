"""
Real-time model monitoring and alerting.
"""

"""monitoring
=================

Lightweight model monitoring utilities used by the SmartTravel ML
service. This module provides an in-memory monitor that collects recent
predictions and feedback, computes simple performance metrics and raises
alerts when thresholds are exceeded.

Notes
-----
- Designed for local experimentation and demo dashboards. For
  production-grade monitoring use Prometheus + Grafana and persistent
  metric stores.
- Uses simple EMA-style thresholds and heuristics rather than rigorous
  statistical drift detectors. This keeps the code easy to understand
  and extend.

Status Tags
-----------
- [SUCCESS] monitoring utilities added
- [INFO] Replace with production monitoring stack in deployment
"""

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from collections import defaultdict
import numpy as np
import pandas as pd


class ModelMonitor:
    """In-memory monitor for model predictions and feedback.

    The monitor keeps bounded buffers of recent prediction records and
    feedback records. It can compute recent MAE/RMSE, confidence
    statistics and produce a small set of human-readable alerts.
    """

    def __init__(self) -> None:
        # Buffers holding dict-like records for recent activity
        self.predictions_buffer: List[Dict[str, Any]] = []
        self.feedback_buffer: List[Dict[str, Any]] = []

        # Alerting thresholds (tunable)
        self.alert_thresholds: Dict[str, float] = {
            "mae_degradation": 0.3,  # Alert if MAE increases by 0.3
            "low_confidence_rate": 0.3,  # Alert if >30% predictions are low confidence
            "prediction_drift": 0.5,  # Alert if mean prediction shifts by 0.5
        }

        # Baseline metrics (from last offline evaluation)
        self.baseline_mae: float = 0.48
        self.baseline_mean: float = 4.38

    def log_prediction(self, prediction_record: Dict[str, Any]) -> None:
        """Append a prediction record to the monitoring buffer.

        Parameters
        ----------
        prediction_record:
            Dict with keys: session_id, user_id, place_id, predicted_rating,
            confidence, context, timestamp.
        """
        self.predictions_buffer.append(prediction_record)

        # Keep buffer size bounded (retain most recent 1000 records)
        if len(self.predictions_buffer) > 1000:
            self.predictions_buffer.pop(0)

    def log_feedback(self, feedback_record: Dict[str, Any]) -> None:
        """Append actual outcome (feedback) and attempt to match to predictions.

        The feedback record should include: session_id, user_id, place_id,
        actual_rating, booked, timestamp.
        """
        self.feedback_buffer.append(feedback_record)

        # Try to match this feedback to a recent prediction and compute error
        self._update_prediction_accuracy(feedback_record)

    def _update_prediction_accuracy(self, feedback: Dict[str, Any]) -> None:
        """Match a feedback record to a prediction and compute the absolute error.

        This method updates the matched prediction in-place adding
        `actual_rating` and `prediction_error` fields for later aggregation.
        """
        for pred in self.predictions_buffer:
            if pred.get("user_id") == feedback.get("user_id") and pred.get("place_id") == feedback.get("place_id"):
                error = abs(float(pred.get("predicted_rating", 0.0)) - float(feedback.get("actual_rating", 0.0)))
                pred["actual_rating"] = float(feedback.get("actual_rating", 0.0))
                pred["prediction_error"] = error
                break

    def get_recent_performance(self, hours: int = 24) -> Dict[str, Any]:
        """Compute recent performance metrics over the last `hours` hours.

        Returns a dict containing MAE, RMSE, mean drift, confidence stats and
        any alerts triggered by threshold checks.
        """
        cutoff = datetime.now() - timedelta(hours=hours)

        # Select predictions that have an associated actual rating and are recent
        recent = [
            p for p in self.predictions_buffer
            if p.get("actual_rating") is not None and p.get("timestamp") and p["timestamp"] > cutoff
        ]

        if len(recent) < 10:
            return {"status": "insufficient_data", "sample_size": len(recent)}

        # Aggregate arrays
        errors = [float(p["prediction_error"]) for p in recent]
        predictions = [float(p["predicted_rating"]) for p in recent]
        actuals = [float(p["actual_rating"]) for p in recent]
        confidences = [float(p.get("confidence", 1.0)) for p in recent]

        mae = float(np.mean(errors))
        rmse = float(np.sqrt(np.mean([e ** 2 for e in errors])))
        pred_mean = float(np.mean(predictions))
        actual_mean = float(np.mean(actuals))
        avg_confidence = float(np.mean(confidences))
        low_confidence_rate = sum(1 for c in confidences if c < 0.5) / len(confidences)

        metrics: Dict[str, Any] = {
            "period_hours": hours,
            "sample_size": len(recent),
            "mae": round(mae, 3),
            "rmse": round(rmse, 3),
            "predicted_mean": round(pred_mean, 2),
            "actual_mean": round(actual_mean, 2),
            "mean_drift": round(abs(pred_mean - actual_mean), 2),
            "avg_confidence": round(avg_confidence, 2),
            "low_confidence_rate": round(low_confidence_rate, 2),
            "timestamp": datetime.now(),
        }

        # Generate alerts based on thresholds
        alerts = self._check_alerts(metrics)
        metrics["alerts"] = alerts

        return metrics

    def _check_alerts(self, metrics: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Return a list of alert dicts if any threshold is exceeded."""
        alerts: List[Dict[str, Any]] = []

        # MAE degradation vs baseline
        mae_increase = float(metrics.get("mae", 0.0)) - self.baseline_mae
        if mae_increase > self.alert_thresholds.get("mae_degradation", 0.3):
            alerts.append({
                "type": "mae_degradation",
                "severity": "high",
                "message": f"MAE increased by {mae_increase:.2f} (baseline: {self.baseline_mae:.2f})",
                "action": "Consider retraining model",
            })

        # Low confidence ratio
        if float(metrics.get("low_confidence_rate", 0.0)) > self.alert_thresholds.get("low_confidence_rate", 0.3):
            alerts.append({
                "type": "low_confidence",
                "severity": "medium",
                "message": f"{metrics.get('low_confidence_rate', 0.0) * 100:.0f}% of predictions have low confidence",
                "action": "Review model features or collect more training data",
            })

        # Prediction mean drift
        if float(metrics.get("mean_drift", 0.0)) > self.alert_thresholds.get("prediction_drift", 0.5):
            alerts.append({
                "type": "prediction_drift",
                "severity": "medium",
                "message": f"Mean prediction drifted by {metrics.get('mean_drift', 0.0):.2f}",
                "action": "Check for data distribution changes",
            })

        return alerts

    def get_dashboard_data(self) -> Dict[str, Any]:
        """Return structured data for simple monitoring dashboards.

        Includes 24h and 7d aggregates plus buffer statistics.
        """
        recent_24h = self.get_recent_performance(hours=24)
        recent_7d = self.get_recent_performance(hours=168)

        total_preds = len(self.predictions_buffer)
        preds_with_feedback = sum(1 for p in self.predictions_buffer if p.get("actual_rating") is not None)

        return {
            "last_24_hours": recent_24h,
            "last_7_days": recent_7d,
            "total_predictions": total_preds,
            "predictions_with_feedback": preds_with_feedback,
            "feedback_rate": preds_with_feedback / total_preds if total_preds else 0,
        }


# Global monitor instance
model_monitor: ModelMonitor = ModelMonitor()