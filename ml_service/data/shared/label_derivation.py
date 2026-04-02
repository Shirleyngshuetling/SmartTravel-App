"""data.shared.label_derivation - shared label derivation logic.

Extracted from ``build_deepfm_data.py`` and ``build_xgboost_data.py`` so
both scripts use the same label scoring system.

Label scale
-----------
    5.0 - poi_completed + media_pin_drop / visit_navigate_click
    4.8 - poi_completed
    4.3 - itinerary_add + schedule_navigate_click
    4.0 - itinerary_add
    3.8 - tripbag_add
    3.5 - card_click + high modal dwell (>10 s)
    3.0 - card_click only
    2.5 - impression + low dwell (<2 s)
    2.0 - no interaction (implicit negative)
    1.8 - visit_skipped
    1.6 - itinerary_remove
    1.5 - tripbag_remove
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Dwell thresholds
# ---------------------------------------------------------------------------
HIGH_DWELL_THRESHOLD_MS = 10_000  # 10 seconds
LOW_DWELL_THRESHOLD_MS = 2_000    # 2 seconds

# ---------------------------------------------------------------------------
# Label scores
# ---------------------------------------------------------------------------
LABEL_SCORES: Dict[str, float] = {
    "explicit_rating": None,         # use actual submitted rating value
    "poi_completed_pin": 5.0,        # poi_completed + media_pin_drop
    "poi_completed_navigate": 5.0,   # poi_completed + visit_navigate_click
    "poi_completed": 4.8,            # poi_completed only
    "itinerary_navigate": 4.3,       # itinerary_add + schedule_navigate_click
    "itinerary_add": 4.0,            # itinerary_add only
    "tripbag_add": 3.8,              # tripbag_add only
    "click_high_dwell": 3.5,         # card_click + modal_dwell
    "click_only": 3.0,               # card_click only
    "impression_low_dwell": 2.5,     # card_impression + low dwell
    "visit_skipped": 1.8,            # skipped in visit_day_end_early
    "itinerary_remove": 1.6,         # itinerary_remove as final state
    "tripbag_remove": 1.5,           # tripbag_remove only
    "no_interaction": 2.0,           # shown/no strong interaction
}

# Signal-bearing event types (excludes filter_click, scroll_depth, etc.)
SIGNAL_EVENTS: set[str] = {
    "card_impression", "card_dwell", "card_click", "modal_dwell",
    "marker_click", "tripbag_add", "tripbag_remove", "schedule_navigate_click",
    "itinerary_add", "itinerary_remove", "feedback_submitted",
    # Visit execution signals
    "poi_completed", "visit_navigate_click", "media_pin_drop", "media_pin_share",
    "visit_day_complete", "visit_day_end_early", "calendar_export",
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def normalize_plan_id(raw_plan_id: Any) -> str:
    """Normalize nullable plan IDs to a stable string key."""
    if raw_plan_id in (None, ""):
        return ""
    return str(raw_plan_id)


def determine_season(dt: datetime) -> str:
    """Map a datetime to meteorological season (Northern Hemisphere)."""
    m = dt.month
    if m in (12, 1, 2):
        return "winter"
    if m in (3, 4, 5):
        return "spring"
    if m in (6, 7, 8):
        return "summer"
    return "autumn"


def determine_time_of_day(hour: int) -> str:
    """Map hour of day to time-of-day category."""
    if hour < 12:
        return "morning"
    if hour < 17:
        return "afternoon"
    return "evening"


# ---------------------------------------------------------------------------
# Label derivation
# ---------------------------------------------------------------------------

def derive_label_from_events(
    events: List[Dict[str, Any]],
    place_id: Optional[str] = None,
) -> Tuple[float, str, Dict[str, Any], Dict[str, Any]]:
    """Derive a training label from a group of events for one (user, place) pair.

    Resolves conflicting signals by recency/final state rather than
    score-only ordering.  For example, a ``visit_skipped`` that happened
    after a ``tripbag_add`` will override the positive signal.

    Parameters
    ----------
    events : list[dict]
        Raw event dicts from MongoDB ``user_events``.
    place_id : str, optional
        Target POI ID for resolving skipped-place signals.

    Returns
    -------
    tuple[float, str, dict, dict]
        ``(feedback_rating, label_source, interaction_details, context)``
    """
    by_type: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for ev in events:
        by_type[ev.get("event", "")].append(ev)

    def _latest_ts(ev_list: List[Dict[str, Any]]) -> Optional[datetime]:
        """Return latest timestamp among events or None."""
        ts_values = [e.get("ts") for e in ev_list if e.get("ts") is not None]
        if not ts_values:
            return None
        return max(ts_values)

    max_card_dwell = 0
    for ev in by_type.get("card_dwell", []):
        dwell = (ev.get("metrics") or {}).get("dwell_ms", 0)
        if dwell and dwell > max_card_dwell:
            max_card_dwell = dwell

    max_modal_dwell = 0
    for ev in by_type.get("modal_dwell", []):
        dwell = (ev.get("metrics") or {}).get("dwell_ms", 0)
        if dwell and dwell > max_modal_dwell:
            max_modal_dwell = dwell

    details: Dict[str, Any] = {
        "clicked": bool(by_type.get("card_click")),
        "dwell_ms": max_card_dwell,
        "modal_dwell_ms": max_modal_dwell,
        "added_to_tripbag": bool(by_type.get("tripbag_add")),
        "removed_from_tripbag": bool(by_type.get("tripbag_remove")),
        "navigated": bool(by_type.get("schedule_navigate_click")),
        "poi_completed": bool(by_type.get("poi_completed")),
        "visit_navigate_clickd": bool(by_type.get("visit_navigate_click")),
        "media_pin_dropped": bool(by_type.get("media_pin_drop")),
        "explicit_rating": None,
    }

    context = _best_context(events)

    # Priority 1: explicit feedback_submitted with rating
    for ev in by_type.get("feedback_submitted", []):
        rating = (ev.get("metrics") or {}).get("rating")
        if rating is not None:
            details["explicit_rating"] = float(rating)
            return float(rating), "explicit_rating", details, context

    # Build place-specific skipped signal from visit_day_end_early metrics.
    target_place_id = ""
    if place_id not in (None, ""):
        target_place_id = str(place_id)
    else:
        for e in events:
            eid = (e.get("entity") or {}).get("id", "")
            if eid not in (None, ""):
                target_place_id = str(eid)
                break

    skipped_events: List[Dict[str, Any]] = []
    for ev in by_type.get("visit_day_end_early", []):
        raw_skipped = (ev.get("metrics") or {}).get("skipped_place_ids", [])
        if not isinstance(raw_skipped, (list, tuple, set)):
            raw_skipped = [raw_skipped]

        skipped = {
            str(spid)
            for spid in raw_skipped
            if spid not in (None, "")
        }
        if target_place_id and target_place_id in skipped:
            skipped_events.append(ev)

    latest_poi_completed_ts = _latest_ts(by_type.get("poi_completed", []))
    latest_skipped_ts = _latest_ts(skipped_events)
    latest_tripbag_add_ts = _latest_ts(by_type.get("tripbag_add", []))
    latest_tripbag_remove_ts = _latest_ts(by_type.get("tripbag_remove", []))
    latest_itinerary_add_ts = _latest_ts(by_type.get("itinerary_add", []))
    latest_itinerary_remove_ts = _latest_ts(by_type.get("itinerary_remove", []))

    has_completion = latest_poi_completed_ts is not None
    has_skipped = latest_skipped_ts is not None

    # Resolve terminal visit outcomes by recency so skipped can override stale positives.
    if has_completion and (not has_skipped or latest_poi_completed_ts >= latest_skipped_ts):
        if by_type.get("media_pin_drop"):
            return LABEL_SCORES["poi_completed_pin"], "poi_completed_pin", details, context
        if by_type.get("visit_navigate_click"):
            return LABEL_SCORES["poi_completed_navigate"], "poi_completed_navigate", details, context
        return LABEL_SCORES["poi_completed"], "poi_completed", details, context

    if has_skipped and (not has_completion or latest_skipped_ts > latest_poi_completed_ts):
        return LABEL_SCORES["visit_skipped"], "visit_skipped", details, context

    tripbag_active = bool(by_type.get("tripbag_add")) and (
        latest_tripbag_remove_ts is None
        or (
            latest_tripbag_add_ts is not None
            and latest_tripbag_add_ts > latest_tripbag_remove_ts
        )
    )
    tripbag_removed_final = bool(by_type.get("tripbag_remove")) and (
        latest_tripbag_add_ts is None
        or (
            latest_tripbag_remove_ts is not None
            and latest_tripbag_remove_ts >= latest_tripbag_add_ts
        )
    )

    itinerary_active = bool(by_type.get("itinerary_add")) and (
        latest_itinerary_remove_ts is None
        or (
            latest_itinerary_add_ts is not None
            and latest_itinerary_add_ts > latest_itinerary_remove_ts
        )
    )
    itinerary_removed_final = bool(by_type.get("itinerary_remove")) and (
        latest_itinerary_add_ts is None
        or (
            latest_itinerary_remove_ts is not None
            and latest_itinerary_remove_ts >= latest_itinerary_add_ts
        )
    )

    # Final-state removals should override older intent signals.
    if itinerary_removed_final:
        return LABEL_SCORES["itinerary_remove"], "itinerary_remove", details, context

    if tripbag_removed_final:
        return LABEL_SCORES["tripbag_remove"], "tripbag_remove", details, context

    # Positive intent and engagement, only when not cancelled later.
    if itinerary_active and by_type.get("schedule_navigate_click"):
        return LABEL_SCORES["itinerary_navigate"], "itinerary_navigate", details, context

    if itinerary_active:
        return LABEL_SCORES["itinerary_add"], "itinerary_add", details, context

    if tripbag_active:
        return LABEL_SCORES["tripbag_add"], "tripbag_add", details, context

    if by_type.get("card_click") and max_modal_dwell > HIGH_DWELL_THRESHOLD_MS:
        return LABEL_SCORES["click_high_dwell"], "click_high_dwell", details, context

    if by_type.get("card_click"):
        return LABEL_SCORES["click_only"], "click_only", details, context

    if by_type.get("card_impression") and by_type.get("card_dwell") and max_card_dwell < LOW_DWELL_THRESHOLD_MS:
        return LABEL_SCORES["impression_low_dwell"], "impression_low_dwell", details, context

    # Default: some impression/dwell but no strong interaction
    return LABEL_SCORES["no_interaction"], "no_interaction", details, context


def _best_context(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Extract the best available context dict from a list of events.

    Prefers the most recent event with a non-empty ``context.weather_condition``.
    Falls back to deriving season from timestamp and using safe defaults.
    """
    best: Optional[Dict[str, Any]] = None
    best_ts: Optional[datetime] = None
    for ev in reversed(events):  # reversed = most recent first
        ctx = ev.get("context") or {}
        if ctx.get("weather_condition"):
            if best_ts is None or (ev.get("ts") and ev["ts"] > best_ts):
                best = ctx
                best_ts = ev.get("ts")

    if best:
        return {
            "weather_condition": best.get("weather_condition", "Clear"),
            "temperature": best.get("temperature", 15.0),
            "season": best.get("season", ""),
            "time_of_day": best.get("time_of_day", "afternoon"),
            "hour": best.get("hour", 14),
            "event_count": best.get("event_count", 0),
            "event_rank": best.get("event_rank", 0.0),
        }

    # Fallback: derive season from most recent event timestamp
    ts: Optional[datetime] = None
    for ev in reversed(events):
        if ev.get("ts"):
            ts = ev["ts"]
            break

    season = determine_season(ts) if ts else "summer"
    hour = ts.hour if ts else 14

    return {
        "weather_condition": "Clear",
        "temperature": 15.0,
        "season": season,
        "time_of_day": determine_time_of_day(hour),
        "hour": hour,
        "event_count": 0,
        "event_rank": 0.0,
    }
