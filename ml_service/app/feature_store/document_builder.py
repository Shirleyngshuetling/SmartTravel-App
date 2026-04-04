"""app.feature_store.document_builder - build feature_store documents.

Takes processed event data from ``EventAccumulator`` and produces the
MongoDB ``feature_store`` document.  Applies evidence-based scoring,
beta-binomial confidence shrinkage, and VarLen serialization.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.feature_store.scoring import _safe_div, _beta_confidence, _apply_evidence_based_scoring
from app.feature_store.constants import PRIOR_WEIGHT


def build_feature_store_doc(
    user_id: str,
    now: datetime,
    plan_id: str | None,
    data: dict[str, Any],
) -> dict[str, Any]:
    """Build a complete feature_store document from processed event data.

    Parameters
    ----------
    user_id : str
    now : datetime
        Current UTC time (used for updated_at and scoring).
    plan_id : str or None
        None → user_features doc; str → plan_features doc.
    data : dict
        Output of ``EventAccumulator.get_processed_data()``.

    Returns
    -------
    dict
        Ready-to-upsert feature_store document.
    """
    # -----------------------------------------------------------------------
    # Evidence-based scoring
    # -----------------------------------------------------------------------
    wants_scores = data["wants_scores"]
    wants_hard_scores = data["wants_hard_scores"]
    wants_ignore_intent_scores = data["wants_ignore_intent_scores"]
    wants_impressions = data["wants_impressions"]
    wants_engagements = data["wants_engagements"]

    total_weighted_events = sum(pts for pts in wants_scores.values() if pts > 0)

    if total_weighted_events <= 0:
        preferred_categories: dict[str, float] = {}
    else:
        preferred_categories = {}
        for feat, total_points in wants_scores.items():
            if total_points <= 0:
                continue
            score = _apply_evidence_based_scoring(
                total_points=total_points,
                hard_points=wants_hard_scores.get(feat, 0.0),
                ignore_intent_points=wants_ignore_intent_scores.get(feat, 0.0),
                impressions=wants_impressions.get(feat, 0),
                engagements=wants_engagements.get(feat, 0),
                total_weighted_events=total_weighted_events,
            )
            if score > 0:
                preferred_categories[feat] = round(score, 4)

    # -----------------------------------------------------------------------
    # Beta-Binomial confidence shrinkage
    # -----------------------------------------------------------------------
    wants_beta_alpha = data["wants_beta_alpha"]
    wants_beta_beta = data["wants_beta_beta"]

    confidence_adjusted: dict[str, float] = {}
    wants_confidences: dict[str, float] = {}
    for feat, score in preferred_categories.items():
        obs_alpha = wants_beta_alpha.get(feat, 0.0)
        obs_beta = wants_beta_beta.get(feat, 0.0)
        conf = _beta_confidence(obs_alpha, obs_beta)
        wants_confidences[feat] = round(conf, 4)
        adjusted = conf * score + (1.0 - conf) * PRIOR_WEIGHT
        confidence_adjusted[feat] = round(adjusted, 4)

    # -----------------------------------------------------------------------
    # VarLen serialization
    # -----------------------------------------------------------------------
    sorted_positive = sorted(
        confidence_adjusted.items(), key=lambda x: x[1], reverse=True
    )
    learned_tags = "|".join(tag for tag, _ in sorted_positive) if sorted_positive else ""
    learned_tag_weights = "|".join(f"{w:.4f}" for _, w in sorted_positive) if sorted_positive else ""

    # -----------------------------------------------------------------------
    # Contradiction scores
    # -----------------------------------------------------------------------
    wants_adds = data["wants_adds"]
    wants_removes = data["wants_removes"]
    contradiction_scores: dict[str, float] = {}
    all_contradiction_tags = set(wants_adds.keys()) | set(wants_removes.keys())
    for feat in all_contradiction_tags:
        adds = wants_adds.get(feat, 0)
        removes = wants_removes.get(feat, 0)
        if adds > 0 and removes > 0:
            contradiction_scores[feat] = round(min(removes / adds, 1.0), 4)

    # -----------------------------------------------------------------------
    # Per-category average dwell
    # -----------------------------------------------------------------------
    cat_dwell_lists = data["cat_dwell_lists"]
    avg_dwell_ms_by_category: dict[str, float] = {}
    for cat_key, dwell_list in cat_dwell_lists.items():
        if dwell_list:
            avg_dwell_ms_by_category[cat_key] = round(sum(dwell_list) / len(dwell_list), 2)

    # -----------------------------------------------------------------------
    # Aggregate metrics
    # -----------------------------------------------------------------------
    all_dwell = data["card_dwell_ms_list"] + data["modal_dwell_ms_list"]
    avg_dwell_ms = (sum(all_dwell) / len(all_dwell)) if all_dwell else 0.0

    avg_card_dwell_ms = (
        sum(data["card_dwell_ms_list"]) / len(data["card_dwell_ms_list"])
    ) if data["card_dwell_ms_list"] else 0.0

    avg_modal_dwell_ms = (
        sum(data["modal_dwell_ms_list"]) / len(data["modal_dwell_ms_list"])
    ) if data["modal_dwell_ms_list"] else 0.0

    avg_roadmap_dwell_ms = (
        sum(data["roadmap_dwell_ms_list"]) / len(data["roadmap_dwell_ms_list"])
    ) if data["roadmap_dwell_ms_list"] else 0.0

    tripbag_adds = data["tripbag_adds"]
    tripbag_removes = data["tripbag_removes"]
    retention = _safe_div(tripbag_adds - tripbag_removes, tripbag_adds) if tripbag_adds > 0 else 0.0

    total_sessions = len(data["session_ids"])
    first_ts = data["first_ts"]
    last_ts = data["last_ts"]
    if total_sessions > 1 and first_ts and last_ts:
        total_duration_ms = (last_ts - first_ts).total_seconds() * 1000
        avg_session_duration_ms = total_duration_ms / total_sessions
    else:
        avg_session_duration_ms = 0.0

    # -----------------------------------------------------------------------
    # New behavioural features
    # -----------------------------------------------------------------------
    ctr_7d = _safe_div(data["last_week_clicks"], data["last_week_impressions"])
    avg_clicks_per_session = _safe_div(
        sum(data["session_clicks"].values()), len(data["session_clicks"])
    ) if data["session_clicks"] else 0.0
    clicks_last_session = data["session_clicks"].get(data["last_session_id"], 0) if data["last_session_id"] else 0

    total_events = data["total_events"]
    navigate_rate = _safe_div(data["navigate_count"], total_events)

    tripbag_net_items = max(tripbag_adds - tripbag_removes, 0)
    planning_intensity_ratio = _safe_div(
        data["manual_reorder_count"] + data["ai_sort_count"], tripbag_net_items
    )

    session_imps = data["session_impressions"].get(data["last_session_id"], 0) if data["last_session_id"] else 0
    ctr_last_session = _safe_div(clicks_last_session, session_imps)

    # -----------------------------------------------------------------------
    # Category interactions
    # -----------------------------------------------------------------------
    category_interactions = {}
    for cat_key, stats in data["cat_stats"].items():
        category_interactions[cat_key] = {
            "clicks": int(stats["clicks"]),
            "dwell_total_ms": int(stats["dwell_total_ms"]),
            "impressions": int(stats["impressions"]),
            "adds": int(stats["adds"]),
            "removes": int(stats["removes"]),
        }

    # -----------------------------------------------------------------------
    # Visit execution features
    # -----------------------------------------------------------------------
    visit_session_completion_ratios = data["visit_session_completion_ratios"]

    # -----------------------------------------------------------------------
    # Build document
    # -----------------------------------------------------------------------
    doc_type = "plan_features" if plan_id else "user_features"
    doc: dict[str, Any] = {
        "type": doc_type,
        "user_id": user_id,
        "plan_id": plan_id,
        "updated_at": now,

        "avg_dwell_ms": round(avg_dwell_ms, 2),

        "category_interactions": category_interactions,
        "contradiction_scores": contradiction_scores,
        "avg_dwell_ms_by_category": avg_dwell_ms_by_category,

        "total_clicks": data["total_clicks"],
        "total_impressions": data["total_impressions"],
        "avg_card_dwell_ms": round(avg_card_dwell_ms, 2),
        "avg_modal_dwell_ms": round(avg_modal_dwell_ms, 2),

        "tripbag_add_count": tripbag_adds,
        "tripbag_remove_count": tripbag_removes,
        "tripbag_retention_rate": round(retention, 4),

        "navigate_count": data["navigate_count"],
        "ai_sort_count": data["ai_sort_count"],
        "manual_reorder_count": data["manual_reorder_count"],
        "avg_roadmap_dwell_ms": round(avg_roadmap_dwell_ms, 2),

        "avg_pre_visit_rating": round(
            sum(data["pre_visit_ratings"]) / len([r for r in data["pre_visit_ratings"] if r != 0]), 2
        ) if any(r != 0 for r in data["pre_visit_ratings"]) else 0.0,
        "avg_post_visit_rating": round(
            sum(data["post_visit_ratings"]) / len([r for r in data["post_visit_ratings"] if r != 0]), 2
        ) if any(r != 0 for r in data["post_visit_ratings"]) else 0.0,
        "feedback_count": data["feedback_count"],

        "total_sessions": total_sessions,
        "avg_session_duration_ms": round(avg_session_duration_ms, 2),
        "first_active_at": first_ts or now,
        "last_active_at": last_ts or now,

        "ctr_7d":                    round(ctr_7d, 4),
        "last_modal_dwell_ms":       round(data["last_modal_dwell_ms"], 2),
        "avg_clicks_per_session":    round(avg_clicks_per_session, 2),
        "clicks_last_session":       clicks_last_session,
        "total_events":              total_events,
        "navigate_rate":             round(navigate_rate, 4),
        "planning_intensity_ratio":  round(planning_intensity_ratio, 4),
        "ctr_last_session":          round(ctr_last_session, 4),

        "total_pois_completed":  data["total_pois_completed"],
        "avg_completion_ratio":  round(
            sum(visit_session_completion_ratios) / len(visit_session_completion_ratios), 4
        ) if visit_session_completion_ratios else 0.0,
        "total_visit_sessions":  data["total_visit_sessions"],
        "total_media_pins":      data["total_media_pins"],
        "total_pin_shares":      data["total_pin_shares"],
        "has_exported_calendar": data["has_exported_calendar"],
        "visit_navigate_click_count":  data["visit_navigate_click_count"],
    }

    if data["user_age"] is not None:
        doc["user_age"] = data["user_age"]

    if doc_type == "user_features":
        doc["learned_general_wants"] = learned_tags
        doc["learned_general_weights"] = learned_tag_weights
    else:
        doc["learned_plan_wants"] = learned_tags
        doc["learned_plan_weights"] = learned_tag_weights

    doc["wants_beta_alpha"] = {k: round(v, 4) for k, v in wants_beta_alpha.items()}
    doc["wants_beta_beta"] = {k: round(v, 4) for k, v in wants_beta_beta.items()}
    doc["wants_confidences"] = wants_confidences
    doc["wants_raw_scores"] = {k: round(v, 4) for k, v in preferred_categories.items()}

    return doc
