# app/abandonment_detector.py
"""
Real-time abandonment detection and intervention.
"""

from datetime import datetime, timedelta

class AbandonmentDetector:
    def __init__(self):
        self.at_risk_sessions = set()
        
        # Abandonment risk factors
        self.risk_thresholds = {
            "rapid_browsing": 10,  # >10 views in 2 minutes
            "declining_dwell": 0.5,  # Dwell time declining by 50%
            "no_engagement": 300,  # 5 minutes no action
            "high_bounce_rate": 0.7  # >70% views < 10 seconds
        }
    
    def check_abandonment_risk(self, session_id):
        """
        Check if session is at risk of abandonment.
        Returns risk level and intervention suggestion.
        """
        session = clickstream_analyzer.sessions.get(session_id)
        
        if not session or not session["events"]:
            return {"risk": "none"}
        
        events = session["events"]
        recent_events = [e for e in events if 
                        (datetime.now() - e["timestamp"]).total_seconds() < 120]
        
        risks = []
        
        # Risk 1: Rapid browsing (scanning without engagement)
        if len(recent_events) > self.risk_thresholds["rapid_browsing"]:
            view_events = [e for e in recent_events if e["action"] == "view"]
            if view_events:
                avg_dwell = np.mean([e.get("dwell_time", 30) for e in view_events])
                if avg_dwell < 15:
                    risks.append({
                        "type": "rapid_browsing",
                        "severity": "high",
                        "intervention": "offer_filters"
                    })
        
        # Risk 2: Declining engagement
        if len(events) > 5:
            # Compare first half vs second half dwell times
            mid_point = len(events) // 2
            first_half = events[:mid_point]
            second_half = events[mid_point:]
            
            first_avg = np.mean([e.get("dwell_time", 30) for e in first_half if e["action"] == "view"])
            second_avg = np.mean([e.get("dwell_time", 30) for e in second_half if e["action"] == "view"])
            
            if second_avg < first_avg * self.risk_thresholds["declining_dwell"]:
                risks.append({
                    "type": "declining_engagement",
                    "severity": "medium",
                    "intervention": "show_personalized_picks"
                })
        
        # Risk 3: No recent activity
        if events:
            last_activity = events[-1]["timestamp"]
            inactive_seconds = (datetime.now() - last_activity).total_seconds()
            
            if inactive_seconds > self.risk_thresholds["no_engagement"]:
                risks.append({
                    "type": "inactive",
                    "severity": "high",
                    "intervention": "send_notification"
                })
        
        # Risk 4: High bounce rate
        if len(events) > 5:
            view_events = [e for e in events if e["action"] == "view"]
            if view_events:
                bounces = sum(1 for e in view_events if e.get("dwell_time", 30) < 10)
                bounce_rate = bounces / len(view_events)
                
                if bounce_rate > self.risk_thresholds["high_bounce_rate"]:
                    risks.append({
                        "type": "high_bounce",
                        "severity": "high",
                        "intervention": "improve_recommendations"
                    })
        
        # Determine overall risk
        if not risks:
            risk_level = "none"
        elif any(r["severity"] == "high" for r in risks):
            risk_level = "high"
        else:
            risk_level = "medium"
        
        return {
            "session_id": session_id,
            "risk_level": risk_level,
            "risk_factors": risks,
            "recommended_intervention": self._get_intervention(risks)
        }
    
    def _get_intervention(self, risks):
        """Determine best intervention based on risk factors."""
        if not risks:
            return None
        
        # Prioritize interventions
        for risk in risks:
            if risk["type"] == "rapid_browsing":
                return {
                    "action": "show_filter_modal",
                    "message": "Finding it hard to choose? Let us help narrow it down!",
                    "ui": "filter_wizard"
                }
            
            elif risk["type"] == "declining_engagement":
                return {
                    "action": "show_top_picks",
                    "message": "Based on your browsing, we think you'll love these!",
                    "ui": "personalized_carousel"
                }
            
            elif risk["type"] == "inactive":
                return {
                    "action": "reminder_notification",
                    "message": "Still planning your trip? Your saved places are waiting!",
                    "ui": "push_notification"
                }
            
            elif risk["type"] == "high_bounce":
                return {
                    "action": "refine_algorithm",
                    "message": "Let us learn more about your preferences",
                    "ui": "preference_quiz"
                }
        
        return None
    
    def log_abandonment(self, session_id, reason=None):
        """Log when a session is actually abandoned."""
        session = clickstream_analyzer.sessions.get(session_id)
        
        if not session:
            return
        
        abandonment_data = {
            "session_id": session_id,
            "timestamp": datetime.now(),
            "duration": (datetime.now() - session["start_time"]).total_seconds(),
            "views": len([e for e in session["events"] if e["action"] == "view"]),
            "bookmarks": len(session["bookmarks"]),
            "bookings": len(session["bookings"]),
            "reason": reason,
            "last_action": session["events"][-1]["action"] if session["events"] else None
        }
        
        # Store for analysis
        # db.store_abandonment(abandonment_data)
        
        return abandonment_data

# Initialize global detector
abandonment_detector = AbandonmentDetector()