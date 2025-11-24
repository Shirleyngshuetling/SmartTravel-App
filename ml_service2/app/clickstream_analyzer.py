# app/clickstream_analyzer.py
"""
Real-time clickstream analysis and learning.
"""

from collections import defaultdict, deque
from datetime import datetime, timedelta

class ClickstreamAnalyzer:
    def __init__(self):
        self.sessions = defaultdict(lambda: {
            "events": [],
            "start_time": None,
            "last_activity": None,
            "viewed_places": set(),
            "bookmarks": set(),
            "bookings": set()
        })
        
        # Pattern detection
        self.common_sequences = defaultdict(int)  # Track common navigation paths
        self.refinement_patterns = defaultdict(list)  # Track search refinements
    
    def log_event(self, session_id, event):
        """
        Log a clickstream event.
        
        Args:
            event: {
                "user_id": str,
                "place_id": str,
                "action": str,  # "view", "bookmark", "book", "back", "filter"
                "timestamp": datetime,
                "context": dict
            }
        """
        session = self.sessions[session_id]
        
        if not session["start_time"]:
            session["start_time"] = event["timestamp"]
        
        session["last_activity"] = event["timestamp"]
        session["events"].append(event)
        
        # Track viewed places
        if event["action"] == "view":
            session["viewed_places"].add(event["place_id"])
        elif event["action"] == "bookmark":
            session["bookmarks"].add(event["place_id"])
        elif event["action"] == "book":
            session["bookings"].add(event["place_id"])
        
        # Detect patterns
        self._detect_patterns(session_id, event)
    
    def _detect_patterns(self, session_id, event):
        """Detect common navigation patterns."""
        session = self.sessions[session_id]
        events = session["events"]
        
        # Pattern 1: Sequential viewing of same category
        if len(events) >= 3:
            last_3_actions = [e["action"] for e in events[-3:]]
            if all(action == "view" for action in last_3_actions):
                # User is browsing similar items - increase exploration
                pattern = "sequential_browsing"
                self.common_sequences[pattern] += 1
        
        # Pattern 2: Back-and-forth (comparing)
        if len(events) >= 4:
            place_sequence = [e.get("place_id") for e in events[-4:]]
            if len(place_sequence) == len(set(place_sequence)) - 1:  # One repeat
                pattern = "comparison_behavior"
                self.common_sequences[pattern] += 1
        
        # Pattern 3: Bookmark then continue browsing (not ready to book)
        if event["action"] == "bookmark":
            pattern = "deferred_decision"
            self.common_sequences[pattern] += 1
    
    def get_session_insights(self, session_id):
        """Get insights about a user session."""
        session = self.sessions[session_id]
        
        if not session["events"]:
            return {"status": "no_activity"}
        
        duration = (session["last_activity"] - session["start_time"]).total_seconds()
        
        # Calculate metrics
        view_count = sum(1 for e in session["events"] if e["action"] == "view")
        bookmark_count = len(session["bookmarks"])
        booking_count = len(session["bookings"])
        
        # Engagement score
        engagement_score = (
            view_count * 1 +
            bookmark_count * 3 +
            booking_count * 10
        ) / max(1, duration / 60)  # Normalize by minutes
        
        # Detect user intent
        if booking_count > 0:
            intent = "high_intent"  # Ready to book
        elif bookmark_count > 2:
            intent = "medium_intent"  # Comparing options
        elif view_count > 10:
            intent = "browsing"  # Just exploring
        else:
            intent = "low_engagement"
        
        return {
            "session_id": session_id,
            "duration_seconds": duration,
            "view_count": view_count,
            "bookmark_count": bookmark_count,
            "booking_count": booking_count,
            "unique_places_viewed": len(session["viewed_places"]),
            "engagement_score": round(engagement_score, 2),
            "intent": intent,
            "patterns": self._get_session_patterns(session_id)
        }
    
    def _get_session_patterns(self, session_id):
        """Identify patterns in this session."""
        session = self.sessions[session_id]
        events = session["events"]
        
        patterns = []
        
        # Rapid browsing (many views, short dwell)
        if len(events) > 10:
            view_events = [e for e in events if e["action"] == "view"]
            if view_events:
                avg_dwell = np.mean([e.get("dwell_time", 30) for e in view_events])
                if avg_dwell < 20:
                    patterns.append("rapid_browsing")
        
        # Deep engagement (few views, long dwell)
        if len(events) < 5:
            view_events = [e for e in events if e["action"] == "view"]
            if view_events:
                avg_dwell = np.mean([e.get("dwell_time", 30) for e in view_events])
                if avg_dwell > 120:
                    patterns.append("deep_engagement")
        
        # Category hopping
        if len(events) > 5:
            categories = [e.get("category", "unknown") for e in events]
            unique_ratio = len(set(categories)) / len(categories)
            if unique_ratio > 0.7:
                patterns.append("category_exploration")
        
        return patterns
    
    def get_next_action_recommendation(self, session_id):
        """
        Recommend next action based on session pattern.
        Used for adaptive UI.
        """
        insights = self.get_session_insights(session_id)
        
        if insights.get("intent") == "high_intent":
            return {
                "action": "prompt_booking",
                "message": "Ready to book? Complete your reservation now!",
                "ui_hint": "show_booking_cta"
            }
        
        elif insights.get("intent") == "medium_intent":
            return {
                "action": "show_comparison",
                "message": "Compare your bookmarked places side-by-side",
                "ui_hint": "enable_comparison_view"
            }
        
        elif "rapid_browsing" in insights.get("patterns", []):
            return {
                "action": "refine_results",
                "message": "Too many options? Try filtering by your preferences",
                "ui_hint": "highlight_filters"
            }
        
        else:
            return {
                "action": "explore_more",
                "message": "Discover more places you might like",
                "ui_hint": "show_recommendations"
            }

# Initialize global analyzer
clickstream_analyzer = ClickstreamAnalyzer()