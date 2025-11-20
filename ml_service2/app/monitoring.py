# app/monitoring.py
"""
Real-time model monitoring and alerting.
"""

import pandas as pd
from datetime import datetime, timedelta
from collections import defaultdict
import numpy as np

class ModelMonitor:
    def __init__(self):
        self.predictions_buffer = []  # Store recent predictions
        self.feedback_buffer = []     # Store actual outcomes
        self.alert_thresholds = {
            "mae_degradation": 0.3,   # Alert if MAE increases by 0.3
            "low_confidence_rate": 0.3,  # Alert if >30% predictions are low confidence
            "prediction_drift": 0.5   # Alert if mean prediction shifts by 0.5
        }
        
        # Baseline metrics (from last evaluation)
        self.baseline_mae = 0.48
        self.baseline_mean = 4.38
    
    def log_prediction(self, prediction_record):
        """
        Log a prediction for monitoring.
        
        Args:
            prediction_record: {
                "session_id": str,
                "user_id": str,
                "place_id": str,
                "predicted_rating": float,
                "confidence": float,
                "context": dict,
                "timestamp": datetime
            }
        """
        self.predictions_buffer.append(prediction_record)
        
        # Keep buffer size manageable (last 1000 predictions)
        if len(self.predictions_buffer) > 1000:
            self.predictions_buffer.pop(0)
    
    def log_feedback(self, feedback_record):
        """
        Log actual user feedback/outcome.
        
        Args:
            feedback_record: {
                "session_id": str,
                "user_id": str,
                "place_id": str,
                "actual_rating": float,  # From implicit or explicit feedback
                "booked": bool,
                "timestamp": datetime
            }
        """
        self.feedback_buffer.append(feedback_record)
        
        # Match with predictions
        self._update_prediction_accuracy(feedback_record)
    
    def _update_prediction_accuracy(self, feedback):
        """Match feedback with prediction and calculate error."""
        # Find matching prediction
        for pred in self.predictions_buffer:
            if (pred["user_id"] == feedback["user_id"] and 
                pred["place_id"] == feedback["place_id"]):
                
                error = abs(pred["predicted_rating"] - feedback["actual_rating"])
                pred["actual_rating"] = feedback["actual_rating"]
                pred["prediction_error"] = error
                break
    
    def get_recent_performance(self, hours=24):
        """Calculate model performance over recent period."""
        cutoff = datetime.now() - timedelta(hours=hours)
        
        # Filter recent predictions with feedback
        recent = [
            p for p in self.predictions_buffer 
            if p.get("actual_rating") is not None 
            and p["timestamp"] > cutoff
        ]
        
        if len(recent) < 10:
            return {"status": "insufficient_data", "sample_size": len(recent)}
        
        # Calculate metrics
        errors = [p["prediction_error"] for p in recent]
        predictions = [p["predicted_rating"] for p in recent]
        actuals = [p["actual_rating"] for p in recent]
        confidences = [p["confidence"] for p in recent]
        
        mae = np.mean(errors)
        rmse = np.sqrt(np.mean([e**2 for e in errors]))
        pred_mean = np.mean(predictions)
        actual_mean = np.mean(actuals)
        avg_confidence = np.mean(confidences)
        low_confidence_rate = sum(1 for c in confidences if c < 0.5) / len(confidences)
        
        metrics = {
            "period_hours": hours,
            "sample_size": len(recent),
            "mae": round(mae, 3),
            "rmse": round(rmse, 3),
            "predicted_mean": round(pred_mean, 2),
            "actual_mean": round(actual_mean, 2),
            "mean_drift": round(abs(pred_mean - actual_mean), 2),
            "avg_confidence": round(avg_confidence, 2),
            "low_confidence_rate": round(low_confidence_rate, 2),
            "timestamp": datetime.now()
        }
        
        # Check for alerts
        alerts = self._check_alerts(metrics)
        metrics["alerts"] = alerts
        
        return metrics
    
    def _check_alerts(self, metrics):
        """Check if any thresholds are exceeded."""
        alerts = []
        
        # MAE degradation
        mae_increase = metrics["mae"] - self.baseline_mae
        if mae_increase > self.alert_thresholds["mae_degradation"]:
            alerts.append({
                "type": "mae_degradation",
                "severity": "high",
                "message": f"MAE increased by {mae_increase:.2f} (baseline: {self.baseline_mae:.2f})",
                "action": "Consider retraining model"
            })
        
        # Low confidence rate
        if metrics["low_confidence_rate"] > self.alert_thresholds["low_confidence_rate"]:
            alerts.append({
                "type": "low_confidence",
                "severity": "medium",
                "message": f"{metrics['low_confidence_rate']*100:.0f}% of predictions have low confidence",
                "action": "Review model features or collect more training data"
            })
        
        # Prediction drift
        if metrics["mean_drift"] > self.alert_thresholds["prediction_drift"]:
            alerts.append({
                "type": "prediction_drift",
                "severity": "medium",
                "message": f"Mean prediction drifted by {metrics['mean_drift']:.2f}",
                "action": "Check for data distribution changes"
            })
        
        return alerts
    
    def get_dashboard_data(self):
        """Get data for monitoring dashboard."""
        recent_24h = self.get_recent_performance(hours=24)
        recent_7d = self.get_recent_performance(hours=168)
        
        return {
            "last_24_hours": recent_24h,
            "last_7_days": recent_7d,
            "total_predictions": len(self.predictions_buffer),
            "predictions_with_feedback": sum(1 for p in self.predictions_buffer if p.get("actual_rating")),
            "feedback_rate": sum(1 for p in self.predictions_buffer if p.get("actual_rating")) / len(self.predictions_buffer) if self.predictions_buffer else 0
        }

# Initialize global monitor
model_monitor = ModelMonitor()