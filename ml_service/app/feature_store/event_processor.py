"""app.feature_store.event_processor - event loop and accumulator.

Encapsulates all 30+ accumulator variables and the event processing loop
into an ``EventAccumulator`` class.  Extracted from the 650-line
``aggregate_user`` function in ``feature_aggregator.py``.

Responsibilities
----------------
1. Fetch raw ``user_events`` from MongoDB (sorted by timestamp).
2. Pre-process: resolve plan reopen boundaries, resolve user age.
3. Process each event: update category stats, wants scores, beta accumulators.
4. Post-process: aggregate deduped day-end events.
5. Return all accumulated data as a dict for ``document_builder``.

Key design: Rather than passing 30 accumulator dicts through functions,
the class encapsulates state.  The ``process()`` method runs the event
loop once.  ``get_processed_data()`` returns a flat dict for downstream.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from database.db_connect import get_mongo_db
from app.taxonomy import CATEGORY_TO_WANTS, VALID_WANTS_FEATURES, normalise_category
from app.feature_store.constants import (
    EVENT_WEIGHTS,
    CARD_DWELL_CLICK_WEIGHT, CARD_DWELL_NO_CLICK_WEIGHT,
    FEEDBACK_RATING_NEUTRAL, FEEDBACK_RATING_MAX,
    FEEDBACK_BASE_WEIGHT, FEEDBACK_POST_VISIT_BASE_WEIGHT,
    FEEDBACK_NO_RATING_WEIGHT,
    HARD_INTENT_EVENTS, IGNORE_INTENT_EVENTS,
    BETA_ALPHA_INCREMENTS, BETA_BETA_INCREMENTS,
)
from app.feature_store.scoring import _time_decay


def _resolve_wants_features(category: str) -> list[str]:
    """Map a POI display category to fine-grained wants_* feature name(s).

    Lookup order:
    1. Explicit entry in CATEGORY_TO_WANTS (e.g. "cafe" → ["cafe", "outdoor"])
    2. If the normalised category itself is in VALID_WANTS_FEATURES, use it as-is
    3. Otherwise return [] (event contributes to cat_stats but not to scoring)
    """
    if not category:
        return []
    key = normalise_category(category)
    if not key:
        return []
    if key in CATEGORY_TO_WANTS:
        return CATEGORY_TO_WANTS[key]
    if key in VALID_WANTS_FEATURES:
        return [key]
    return []


class EventAccumulator:
    """Accumulates per-user event statistics from raw ``user_events``."""

    def __init__(self, user_id: str, events: list[dict[str, Any]], now: datetime):
        self.user_id = user_id
        self.events = events
        self.now = now

        # Per-category interaction counts
        self.cat_stats: dict[str, dict[str, float]] = {}
        self.cat_dwell_lists: dict[str, list[float]] = {}

        # Per-wants-feature weighted scores
        self.wants_scores: dict[str, float] = {}
        self.wants_hard_scores: dict[str, float] = {}
        self.wants_ignore_intent_scores: dict[str, float] = {}
        self.wants_impressions: dict[str, int] = {}
        self.wants_engagements: dict[str, int] = {}
        self.wants_adds: dict[str, int] = {}
        self.wants_removes: dict[str, int] = {}

        # Beta-Binomial confidence accumulators
        self.wants_beta_alpha: dict[str, float] = {}
        self.wants_beta_beta: dict[str, float] = {}

        # Global counters
        self.total_clicks = 0
        self.total_impressions = 0
        self.card_dwell_ms_list: list[float] = []
        self.modal_dwell_ms_list: list[float] = []
        self.roadmap_dwell_ms_list: list[float] = []

        self.tripbag_adds = 0
        self.tripbag_removes = 0
        self.navigate_count = 0
        self.ai_sort_count = 0
        self.manual_reorder_count = 0

        self.pre_visit_ratings: list[float] = []
        self.post_visit_ratings: list[float] = []
        self.feedback_count = 0

        self.session_ids: set = set()

        # Visit execution accumulators
        self.total_pois_completed = 0
        self.visit_session_completion_ratios: list[float] = []
        self.total_visit_sessions = 0
        self.total_media_pins = 0
        self.total_pin_shares = 0
        self.has_exported_calendar = 0
        self.visit_navigate_click_count = 0

        # Reopen boundaries
        self.reopen_boundaries: dict[str, Any] = {}

        # Day-end dedup buffer
        self.day_end_events: dict[tuple, dict] = {}

        # New feature accumulators
        self.one_week_ago = now - timedelta(days=7)
        self.last_week_clicks: int = 0
        self.last_week_impressions: int = 0
        self.last_modal_dwell_ms: float = 0.0
        self.session_clicks: dict[str, int] = {}
        self.session_impressions: dict[str, int] = {}
        self.last_session_id: str = ""

        # User age (resolved from recommendation_logs)
        self.user_age: int | None = None

    def process(self) -> None:
        """Run the full event processing pipeline."""
        self._resolve_reopen_boundaries()
        self._resolve_user_age()
        self._process_events()
        self._aggregate_day_end_events()

    # ------------------------------------------------------------------
    # Pre-processing
    # ------------------------------------------------------------------

    def _resolve_reopen_boundaries(self) -> None:
        for ev in self.events:
            if ev.get("event") == "plan_reopened":
                pid = ev.get("plan_id")
                if pid:
                    ts = ev.get("ts")
                    if pid not in self.reopen_boundaries or ts > self.reopen_boundaries[pid]:
                        self.reopen_boundaries[pid] = ts

    def _resolve_user_age(self) -> None:
        try:
            db = get_mongo_db()
            rec_log = db["recommendation_logs"].find_one(
                {"user_id": self.user_id},
                sort=[("ts", -1)],
                projection={"user_features.age": 1},
            )
            if rec_log:
                age_val = (rec_log.get("user_features") or {}).get("age")
                if age_val is not None:
                    self.user_age = int(age_val)
        except Exception:
            pass

    # ------------------------------------------------------------------
    # Main event loop
    # ------------------------------------------------------------------

    def _process_events(self) -> None:
        for ev in self.events:
            event_type = ev.get("event", "")
            entity = ev.get("entity") or {}
            raw_poi_tags = entity.get("poi_tags", "")
            metrics = ev.get("metrics") or {}
            event_ts = ev.get("ts")
            sid = ev.get("session_id", "")

            self.session_ids.add(ev.get("session_id"))
            if sid:
                self.last_session_id = sid

            entity_tag = None
            if isinstance(raw_poi_tags, str) and raw_poi_tags.strip():
                entity_tag = normalise_category(raw_poi_tags)

            features = _resolve_wants_features(entity_tag) if entity_tag else []

            if entity_tag and entity_tag not in self.cat_stats:
                self.cat_stats[entity_tag] = {
                    "clicks": 0, "dwell_total_ms": 0,
                    "impressions": 0, "adds": 0, "removes": 0,
                }

            # --- Per-event-type logic ---
            if event_type == "card_impression":
                self.total_impressions += 1
                if entity_tag:
                    self.cat_stats[entity_tag]["impressions"] += 1
                if event_ts and event_ts >= self.one_week_ago:
                    self.last_week_impressions += 1
                if sid:
                    self.session_impressions[sid] = self.session_impressions.get(sid, 0) + 1

            elif event_type == "card_click":
                self.total_clicks += 1
                if entity_tag:
                    self.cat_stats[entity_tag]["clicks"] += 1
                if event_ts and event_ts >= self.one_week_ago:
                    self.last_week_clicks += 1
                if sid:
                    self.session_clicks[sid] = self.session_clicks.get(sid, 0) + 1

            elif event_type == "card_dwell":
                dwell = metrics.get("dwell_ms", 0)
                if dwell:
                    self.card_dwell_ms_list.append(float(dwell))
                    if entity_tag:
                        self.cat_stats[entity_tag]["dwell_total_ms"] += float(dwell)
                        self.cat_dwell_lists.setdefault(entity_tag, []).append(float(dwell))

            elif event_type == "modal_dwell":
                dwell = metrics.get("dwell_ms", 0)
                if dwell:
                    self.modal_dwell_ms_list.append(float(dwell))
                    self.last_modal_dwell_ms = float(dwell)
                    if entity_tag:
                        self.cat_stats[entity_tag]["dwell_total_ms"] += float(dwell)
                        self.cat_dwell_lists.setdefault(entity_tag, []).append(float(dwell))

            elif event_type == "marker_click":
                pass

            elif event_type == "tripbag_add":
                self.tripbag_adds += 1
                if entity_tag:
                    self.cat_stats[entity_tag]["adds"] += 1

            elif event_type == "tripbag_remove":
                self.tripbag_removes += 1
                if entity_tag:
                    self.cat_stats[entity_tag]["removes"] += 1

            elif event_type == "schedule_navigate_click":
                self.navigate_count += 1

            elif event_type == "itinerary_add":
                if entity_tag:
                    self.cat_stats[entity_tag]["adds"] += 1

            elif event_type == "itinerary_remove":
                if entity_tag:
                    self.cat_stats[entity_tag]["removes"] += 1

            elif event_type == "ai_sort_used":
                self.ai_sort_count += 1

            elif event_type == "manual_reorder":
                self.manual_reorder_count += 1

            elif event_type == "roadmap_dwell":
                dwell = metrics.get("dwell_ms", 0)
                if dwell:
                    self.roadmap_dwell_ms_list.append(float(dwell))

            elif event_type == "feedback_submitted":
                self.feedback_count += 1
                rating = metrics.get("rating")
                rating_type = metrics.get("rating_type", "")
                if rating is not None:
                    if rating_type == "pre_visit":
                        self.pre_visit_ratings.append(float(rating))
                    elif rating_type == "post_visit":
                        self.post_visit_ratings.append(float(rating))

            elif event_type in ("poi_completed", "visit_day_complete", "visit_day_end_early"):
                ev_plan_id = ev.get("plan_id") or ""
                reopen_ts = self.reopen_boundaries.get(ev_plan_id)
                if reopen_ts and event_ts and event_ts < reopen_ts:
                    continue

                if event_type == "poi_completed":
                    self.total_pois_completed += 1
                    if entity_tag:
                        self.cat_stats[entity_tag]["clicks"] += 1

                elif event_type in ("visit_day_complete", "visit_day_end_early"):
                    day_idx = metrics.get("day_index")
                    session_num = metrics.get("visit_session_number", 0)
                    dedup_key = (ev_plan_id, day_idx)
                    existing = self.day_end_events.get(dedup_key)
                    if existing is None or session_num > (existing.get("metrics") or {}).get("visit_session_number", 0):
                        self.day_end_events[dedup_key] = ev

            elif event_type == "visit_navigate_click":
                self.visit_navigate_click_count += 1

            elif event_type == "media_pin_drop":
                self.total_media_pins += 1

            elif event_type == "media_pin_share":
                self.total_pin_shares += 1

            elif event_type == "calendar_export":
                self.has_exported_calendar = 1

            # --- Accumulate wants_* scores ---
            weight = EVENT_WEIGHTS.get(event_type, 0.0)
            if event_type == "card_dwell":
                followed_by_click = metrics.get("followed_by_click", False)
                weight = CARD_DWELL_CLICK_WEIGHT if followed_by_click else CARD_DWELL_NO_CLICK_WEIGHT

            if event_type == "feedback_submitted":
                rating = metrics.get("rating")
                rating_type = metrics.get("rating_type", "")
                if rating is not None:
                    base = FEEDBACK_POST_VISIT_BASE_WEIGHT if rating_type == "post_visit" else FEEDBACK_BASE_WEIGHT
                    rating_normalized = (float(rating) - FEEDBACK_RATING_NEUTRAL) / (FEEDBACK_RATING_MAX - FEEDBACK_RATING_NEUTRAL)
                    weight = base * rating_normalized
                else:
                    weight = FEEDBACK_NO_RATING_WEIGHT

            if weight != 0.0 and features:
                decay = _time_decay(event_ts, self.now)
                per_feat_weight = (weight * decay) / max(len(features), 1)

                is_hard_intent = event_type in HARD_INTENT_EVENTS and weight > 0
                is_ignore_intent = event_type in IGNORE_INTENT_EVENTS

                for f in features:
                    self.wants_scores[f] = self.wants_scores.get(f, 0.0) + per_feat_weight
                    if is_hard_intent:
                        self.wants_hard_scores[f] = self.wants_hard_scores.get(f, 0.0) + per_feat_weight
                    if is_ignore_intent:
                        self.wants_ignore_intent_scores[f] = self.wants_ignore_intent_scores.get(f, 0.0) + per_feat_weight

            if event_type == "card_impression" and features:
                for f in features:
                    self.wants_impressions[f] = self.wants_impressions.get(f, 0) + 1

            if event_type in {"card_click", "tripbag_add", "tripbag_remove",
                              "itinerary_add", "itinerary_remove", "schedule_navigate_click",
                              "poi_completed", "visit_navigate_click", "media_pin_drop"} and features:
                for f in features:
                    self.wants_engagements[f] = self.wants_engagements.get(f, 0) + 1

            # Beta-Binomial accumulation
            if entity_tag:
                alpha_inc = BETA_ALPHA_INCREMENTS.get(event_type, 0.0)
                beta_inc = BETA_BETA_INCREMENTS.get(event_type, 0.0)
                if event_type == "feedback_submitted":
                    if weight > 0:
                        alpha_inc, beta_inc = weight, 0.0
                    elif weight < 0:
                        alpha_inc, beta_inc = 0.0, abs(weight)
                    else:
                        alpha_inc, beta_inc = 0.0, 0.0
                if alpha_inc > 0 or beta_inc > 0:
                    decay = _time_decay(event_ts, self.now)
                    features = _resolve_wants_features(entity_tag)
                    per_feat_div = max(len(features), 1)
                    if alpha_inc > 0:
                        inc = (alpha_inc * decay) / per_feat_div
                        for f in features:
                            self.wants_beta_alpha[f] = self.wants_beta_alpha.get(f, 0.0) + inc
                    if beta_inc > 0:
                        inc = (beta_inc * decay) / per_feat_div
                        for f in features:
                            self.wants_beta_beta[f] = self.wants_beta_beta.get(f, 0.0) + inc

            # Track per-tag adds/removes for contradiction detection
            if event_type in {"tripbag_add", "itinerary_add"} and features:
                for f in features:
                    self.wants_adds[f] = self.wants_adds.get(f, 0) + 1
            if event_type in {"tripbag_remove", "itinerary_remove"} and features:
                for f in features:
                    self.wants_removes[f] = self.wants_removes.get(f, 0) + 1

    # ------------------------------------------------------------------
    # Post-processing
    # ------------------------------------------------------------------

    def _aggregate_day_end_events(self) -> None:
        self.total_visit_sessions = len(self.day_end_events)
        for (_pid, _didx), de_ev in self.day_end_events.items():
            de_type = de_ev.get("event", "")
            de_metrics = de_ev.get("metrics") or {}
            if de_type == "visit_day_complete":
                if de_metrics.get("total_count", 0) > 0:
                    self.visit_session_completion_ratios.append(1.0)
            elif de_type == "visit_day_end_early":
                self.visit_session_completion_ratios.append(float(de_metrics.get("completion_ratio", 0.0)))

    # ------------------------------------------------------------------
    # Output
    # ------------------------------------------------------------------

    def get_processed_data(self) -> dict[str, Any]:
        """Return all accumulated data as a dict for downstream scoring/doc building."""
        return {
            "cat_stats": self.cat_stats,
            "cat_dwell_lists": self.cat_dwell_lists,
            "wants_scores": self.wants_scores,
            "wants_hard_scores": self.wants_hard_scores,
            "wants_ignore_intent_scores": self.wants_ignore_intent_scores,
            "wants_impressions": self.wants_impressions,
            "wants_engagements": self.wants_engagements,
            "wants_adds": self.wants_adds,
            "wants_removes": self.wants_removes,
            "wants_beta_alpha": self.wants_beta_alpha,
            "wants_beta_beta": self.wants_beta_beta,
            "total_clicks": self.total_clicks,
            "total_impressions": self.total_impressions,
            "card_dwell_ms_list": self.card_dwell_ms_list,
            "modal_dwell_ms_list": self.modal_dwell_ms_list,
            "roadmap_dwell_ms_list": self.roadmap_dwell_ms_list,
            "tripbag_adds": self.tripbag_adds,
            "tripbag_removes": self.tripbag_removes,
            "navigate_count": self.navigate_count,
            "ai_sort_count": self.ai_sort_count,
            "manual_reorder_count": self.manual_reorder_count,
            "pre_visit_ratings": self.pre_visit_ratings,
            "post_visit_ratings": self.post_visit_ratings,
            "feedback_count": self.feedback_count,
            "session_ids": self.session_ids,
            "total_pois_completed": self.total_pois_completed,
            "visit_session_completion_ratios": self.visit_session_completion_ratios,
            "total_visit_sessions": self.total_visit_sessions,
            "total_media_pins": self.total_media_pins,
            "total_pin_shares": self.total_pin_shares,
            "has_exported_calendar": self.has_exported_calendar,
            "visit_navigate_click_count": self.visit_navigate_click_count,
            "last_week_clicks": self.last_week_clicks,
            "last_week_impressions": self.last_week_impressions,
            "last_modal_dwell_ms": self.last_modal_dwell_ms,
            "session_clicks": self.session_clicks,
            "session_impressions": self.session_impressions,
            "last_session_id": self.last_session_id,
            "user_age": self.user_age,
            "first_ts": self.events[0].get("ts") if self.events else None,
            "last_ts": self.events[-1].get("ts") if self.events else None,
            "total_events": len(self.events),
        }
