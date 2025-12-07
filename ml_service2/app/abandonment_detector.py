# app/abandonment_detector.py
"""ml_service2.app.abandonment_detector
=====================================

Utilities to detect and log user session abandonment risk in real-time.

This module provides the :class:`AbandonmentDetector` which inspects a
clickstream session and computes a concise risk profile together with a
recommended intervention (UI action or notification). The detector is
lightweight and intended to run in-process as part of real-time
monitoring or as a callable from API endpoints.

Key behaviours:
- Identify rapid browsing, declining engagement, inactivity and high bounce rate
- Provide a prioritized intervention suggestion for the UX layer
- Return structured data suitable for analytics or downstream logging

Note: this module depends on a runtime `clickstream_analyzer` object
that provides a `sessions` mapping; persistence (DB) hooks are commented
out to keep the module decoupled for unit testing.
"""

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import numpy as np


class AbandonmentDetector:
    """Detects abandonment risk in user sessions and recommends interventions.

    The detector inspects a session's event timeline and computes a set of
    risk factors. Each factor contains a type, severity and a suggested
    intervention. A single high-severity factor leads to an overall
    ``high`` risk rating; otherwise the rating can be ``medium`` or ``none``.

    The class is intentionally stateless with lightweight configuration in
    ``self.risk_thresholds`` so behaviour can be tuned in production.
    """

    def __init__(self) -> None:
        """Create an instance of :class:`AbandonmentDetector`.

        Attributes are kept minimal to ease unit testing; `at_risk_sessions`
        can be extended to include timestamps or counters if required.
        """
        self.at_risk_sessions = set()
        # Abandonment risk factors
        self.risk_thresholds: Dict[str, Any] = {
            "rapid_browsing": 10,  # >10 views in 2 minutes
            "declining_dwell": 0.5,  # Dwell time declining by 50%
            "no_engagement": 300,  # 5 minutes no action
            "high_bounce_rate": 0.7,  # >70% views < 10 seconds
        }
    
    def check_abandonment_risk(self, session_id: str) -> Dict[str, Any]:
        """Evaluate a session and return an abandonment risk profile.

        Parameters
        ----------
        session_id:
            Identifier corresponding to an entry in ``clickstream_analyzer.sessions``.

        Returns
        -------
        dict
            Structured result containing keys: ``session_id``, ``risk_level``
            ("none", "medium", "high"), a list of ``risk_factors`` and a
            ``recommended_intervention`` (a short dict or ``None``).
        """
        session = clickstream_analyzer.sessions.get(session_id)

        if not session or not session.get("events"):
            return {"session_id": session_id, "risk_level": "none", "risk_factors": [], "recommended_intervention": None}

        events: List[Dict[str, Any]] = session["events"]
        recent_events = [
            e for e in events
            if (datetime.now() - e["timestamp"]).total_seconds() < 120
        ]

        risks: List[Dict[str, Any]] = []

        # Risk 1: Rapid browsing (scanning without engagement)
        if len(recent_events) > int(self.risk_thresholds["rapid_browsing"]):
            view_events = [e for e in recent_events if e.get("action") == "view"]
            if view_events:
                avg_dwell = float(np.mean([e.get("dwell_time", 30) for e in view_events]))
                if avg_dwell < 15:
                    risks.append({
                        "type": "rapid_browsing",
                        "severity": "high",
                        "intervention": "offer_filters",
                    })

        # Risk 2: Declining engagement
        if len(events) > 5:
            # Compare first half vs second half dwell times
            mid_point = len(events) // 2
            first_half = [e for e in events[:mid_point] if e.get("action") == "view"]
            second_half = [e for e in events[mid_point:] if e.get("action") == "view"]

            if first_half and second_half:
                first_avg = float(np.mean([e.get("dwell_time", 30) for e in first_half]))
                second_avg = float(np.mean([e.get("dwell_time", 30) for e in second_half]))

                if second_avg < first_avg * float(self.risk_thresholds["declining_dwell"]):
                    risks.append({
                        "type": "declining_engagement",
                        "severity": "medium",
                        "intervention": "show_personalized_picks",
                    })

        # Risk 3: No recent activity
        if events:
            last_activity = events[-1].get("timestamp")
            if last_activity:
                inactive_seconds = (datetime.now() - last_activity).total_seconds()
                if inactive_seconds > float(self.risk_thresholds["no_engagement"]):
                    risks.append({
                        "type": "inactive",
                        "severity": "high",
                        "intervention": "send_notification",
                    })

        # Risk 4: High bounce rate
        if len(events) > 5:
            view_events = [e for e in events if e.get("action") == "view"]
            if view_events:
                bounces = sum(1 for e in view_events if e.get("dwell_time", 30) < 10)
                bounce_rate = float(bounces) / float(len(view_events))

                if bounce_rate > float(self.risk_thresholds["high_bounce_rate"]):
                    risks.append({
                        "type": "high_bounce",
                        "severity": "high",
                        "intervention": "improve_recommendations",
                    })

        # Determine overall risk
        if not risks:
            risk_level = "none"
        elif any(r.get("severity") == "high" for r in risks):
            risk_level = "high"
        else:
            risk_level = "medium"

        return {
            "session_id": session_id,
            "risk_level": risk_level,
            "risk_factors": risks,
            "recommended_intervention": self._get_intervention(risks),
        }
    
    def _get_intervention(self, risks: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        """Select the highest-priority intervention for a list of risks.

        Parameters
        ----------
        risks:
            A list of risk dictionaries produced by :meth:`check_abandonment_risk`.

        Returns
        -------
        dict | None
            A small action descriptor for the UX layer or ``None`` if no
            intervention is appropriate.
        """
        if not risks:
            return None

        # Prioritize interventions by type severity/heuristics
        for risk in risks:
            rtype = risk.get("type")
            if rtype == "rapid_browsing":
                return {
                    "action": "show_filter_modal",
                    "message": "Finding it hard to choose? Let us help narrow it down!",
                    "ui": "filter_wizard",
                }

            if rtype == "declining_engagement":
                return {
                    "action": "show_top_picks",
                    "message": "Based on your browsing, we think you'll love these!",
                    "ui": "personalized_carousel",
                }

            if rtype == "inactive":
                return {
                    "action": "reminder_notification",
                    "message": "Still planning your trip? Your saved places are waiting!",
                    "ui": "push_notification",
                }

            if rtype == "high_bounce":
                return {
                    "action": "refine_algorithm",
                    "message": "Let us learn more about your preferences",
                    "ui": "preference_quiz",
                }

        return None
    
    def log_abandonment(self, session_id: str, reason: Optional[str] = None) -> Optional[Dict[str, Any]]:
        """Create a structured abandonment record for analytic pipelines.

        Parameters
        ----------
        session_id:
            Identifier of the session to log.
        reason:
            Optional human-readable reason or tag for the abandonment.

        Returns
        -------
        dict | None
            The record prepared for persistence, or ``None`` if the session
            could not be found.
        """
        session = clickstream_analyzer.sessions.get(session_id)

        if not session:
            return None

        abandonment_data: Dict[str, Any] = {
            "session_id": session_id,
            "timestamp": datetime.now(),
            "duration": (datetime.now() - session.get("start_time", datetime.now())).total_seconds(),
            "views": len([e for e in session.get("events", []) if e.get("action") == "view"]),
            "bookmarks": len(session.get("bookmarks", [])),
            "bookings": len(session.get("bookings", [])),
            "reason": reason,
            "last_action": session.get("events", [])[-1].get("action") if session.get("events") else None,
        }

        # Store for analysis (hooked to DB in production)
        # db.store_abandonment(abandonment_data)

        return abandonment_data

# Initialize global detector
abandonment_detector = AbandonmentDetector()