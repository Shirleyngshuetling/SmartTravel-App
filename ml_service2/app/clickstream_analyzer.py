# app/clickstream_analyzer.py
"""Clickstream analysis utilities for SmartTravel.

This module implements a lightweight in-memory clickstream analyzer used
by the ML service for session-level insights and adaptive UI guidance.

The :class:`ClickstreamAnalyzer` collects event streams per session and
computes engagement metrics, navigation patterns, and next-action
recommendations. The implementation is intentionally simple and is
intended to be mocked in unit tests; production deployments may replace
the in-memory store with a persistent session store.

External dependencies (runtime):
- ``clickstream_analyzer.sessions`` is used by other modules (e.g. the
  abandonment detector) and therefore the global instance exported at
  the module bottom should be available at runtime.

Usage summary::

    from ml_service2.app.clickstream_analyzer import clickstream_analyzer
    clickstream_analyzer.log_event(session_id, event)
    insights = clickstream_analyzer.get_session_insights(session_id)

"""

from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import numpy as np


class ClickstreamAnalyzer:
    """Simple in-memory clickstream event collector and analyzer.

    The analyzer stores a mapping of ``session_id`` to a session record
    that contains event timeline, start/last timestamps and sets for
    viewed/bookmarked/booked place IDs. It provides:

    - ``log_event``: appends an event to a session
    - ``get_session_insights``: computes aggregate metrics and intent
    - ``get_next_action_recommendation``: suggests a UI action based on
      inferred intent/patterns

    The class is not thread-safe; if used in a multi-threaded server,
    protect access to ``self.sessions`` with a lock or use an external
    session store.
    """

    def __init__(self) -> None:
        """Initialize an empty analyzer instance.

        The session record schema is intentionally compact to keep memory
        usage reasonable for short-lived service instances.
        """
        self.sessions: Dict[str, Dict[str, Any]] = defaultdict(lambda: {
            "events": [],
            "start_time": None,
            "last_activity": None,
            "viewed_places": set(),
            "bookmarks": set(),
            "bookings": set(),
        })

        # Pattern detection
        self.common_sequences: Dict[str, int] = defaultdict(int)  # Track common navigation paths
        self.refinement_patterns: Dict[str, List[Any]] = defaultdict(list)  # Track search refinements
    
    def log_event(self, session_id: str, event: Dict[str, Any]) -> None:
        """Append a clickstream event to the session timeline.

        Parameters
        ----------
        session_id:
            Unique identifier for the user session.
        event:
            Dictionary describing the event. Expected keys include:
            ``user_id``, ``place_id``, ``action`` (e.g. ``view``,
            ``bookmark``, ``book``), ``timestamp`` (a ``datetime``) and an
            optional ``context`` mapping.

        Notes
        -----
        This method mutates the in-memory session record and updates
        lightweight pattern counters used for analytics and adaptive UI
        suggestions.
        """
        session = self.sessions[session_id]

        if not session["start_time"]:
            session["start_time"] = event["timestamp"]

        session["last_activity"] = event["timestamp"]
        session["events"].append(event)

        # Track viewed places
        action = event.get("action")
        if action == "view":
            session["viewed_places"].add(event.get("place_id"))
        elif action == "bookmark":
            session["bookmarks"].add(event.get("place_id"))
        elif action == "book":
            session["bookings"].add(event.get("place_id"))

        # Detect patterns
        self._detect_patterns(session_id, event)
    
    def _detect_patterns(self, session_id: str, event: Dict[str, Any]) -> None:
        """Internal: detect and count simple navigation patterns.

        This updates ``self.common_sequences`` counters and is intentionally
        simple; richer sequence mining would be implemented in a separate
        analytics job.
        """
        session = self.sessions[session_id]
        events = session["events"]

        # Pattern 1: Sequential viewing of same category
        if len(events) >= 3:
            last_3_actions = [e.get("action") for e in events[-3:]]
            if all(action == "view" for action in last_3_actions):
                pattern = "sequential_browsing"
                self.common_sequences[pattern] += 1

        # Pattern 2: Back-and-forth (comparing)
        if len(events) >= 4:
            place_sequence = [e.get("place_id") for e in events[-4:]]
            # Heuristic: one repeated place indicates comparison
            if len(place_sequence) - len(set(place_sequence)) == 1:
                pattern = "comparison_behavior"
                self.common_sequences[pattern] += 1

        # Pattern 3: Bookmark then continue browsing (not ready to book)
        if event.get("action") == "bookmark":
            pattern = "deferred_decision"
            self.common_sequences[pattern] += 1
    
    def get_session_insights(self, session_id: str) -> Dict[str, Any]:
        """Compute aggregate metrics and inferred intent for a session.

        Parameters
        ----------
        session_id:
            Session identifier to inspect.

        Returns
        -------
        dict
            A mapping that includes duration (seconds), view/bookmark/booking
            counts, a normalized engagement score, inferred intent and
            detected patterns. If no events are present, a short
            ``{"status": "no_activity"}`` record is returned.
        """
        session = self.sessions[session_id]

        if not session["events"]:
            return {"status": "no_activity"}

        duration = (session["last_activity"] - session["start_time"]).total_seconds()

        # Calculate metrics
        view_count = sum(1 for e in session["events"] if e.get("action") == "view")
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
            "patterns": self._get_session_patterns(session_id),
        }
    
    def _get_session_patterns(self, session_id: str) -> List[str]:
        """Return a list of detected high-level patterns for the session.

        Patterns are heuristic and intentionally conservative; they are
        best-effort signals for UI adaptation and analytics.
        """
        session = self.sessions[session_id]
        events = session["events"]

        patterns: List[str] = []

        # Rapid browsing (many views, short dwell)
        if len(events) > 10:
            view_events = [e for e in events if e.get("action") == "view"]
            if view_events:
                avg_dwell = np.mean([e.get("dwell_time", 30) for e in view_events])
                if avg_dwell < 20:
                    patterns.append("rapid_browsing")

        # Deep engagement (few views, long dwell)
        if len(events) < 5:
            view_events = [e for e in events if e.get("action") == "view"]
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
    
    def get_next_action_recommendation(self, session_id: str) -> Dict[str, Any]:
        """Suggest the next UI action for a session based on inferred intent.

        Parameters
        ----------
        session_id:
            Session identifier to evaluate.

        Returns
        -------
        dict
            A small action descriptor with ``action``, ``message`` and
            ``ui_hint`` keys suitable for the frontend to render.
        """
        insights = self.get_session_insights(session_id)

        if insights.get("intent") == "high_intent":
            return {
                "action": "prompt_booking",
                "message": "Ready to book? Complete your reservation now!",
                "ui_hint": "show_booking_cta",
            }

        if insights.get("intent") == "medium_intent":
            return {
                "action": "show_comparison",
                "message": "Compare your bookmarked places side-by-side",
                "ui_hint": "enable_comparison_view",
            }

        if "rapid_browsing" in insights.get("patterns", []):
            return {
                "action": "refine_results",
                "message": "Too many options? Try filtering by your preferences",
                "ui_hint": "highlight_filters",
            }

        return {
            "action": "explore_more",
            "message": "Discover more places you might like",
            "ui_hint": "show_recommendations",
        }

# Initialize global analyzer
clickstream_analyzer = ClickstreamAnalyzer()