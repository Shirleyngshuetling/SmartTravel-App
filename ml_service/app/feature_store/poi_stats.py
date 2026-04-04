"""app.feature_store.poi_stats - POI behavioral stats computation.

Extracted from ``feature_aggregator.py`` without logic changes.
"""

from __future__ import annotations

import logging
from datetime import datetime

from database.db_connect import get_mongo_db

logger = logging.getLogger(__name__)


def compute_poi_behavioral_stats(db=None) -> int:
    """Compute global behavioral stats for each POI and store in ``poi_behavioral_stats``.

    Currently computes:
    - **global_poi_ctr**: click-through rate across all users and events
      ``card_click`` count / ``card_impression`` count per ``entity.id``.

    Returns the number of POIs with stats written.
    """
    if db is None:
        db = get_mongo_db()

    pipeline = [
        {"$match": {
            "event": {"$in": ["card_impression", "card_click"]},
            "entity.id": {"$exists": True, "$ne": ""},
        }},
        {"$group": {
            "_id": {
                "place_id": "$entity.id",
                "event": "$event",
            },
            "count": {"$sum": 1},
        }},
    ]

    raw = list(db["user_events"].aggregate(pipeline))

    poi_counts: dict[str, dict[str, int]] = {}
    for row in raw:
        pid = row["_id"]["place_id"]
        evt = row["_id"]["event"]
        if pid not in poi_counts:
            poi_counts[pid] = {"impressions": 0, "clicks": 0}
        if evt == "card_impression":
            poi_counts[pid]["impressions"] = row["count"]
        elif evt == "card_click":
            poi_counts[pid]["clicks"] = row["count"]

    col = db["poi_behavioral_stats"]
    now = datetime.utcnow()
    written = 0
    for place_id, counts in poi_counts.items():
        imps = counts["impressions"]
        clicks = counts["clicks"]
        global_poi_ctr = clicks / imps if imps > 0 else 0.0

        col.update_one(
            {"place_id": place_id},
            {"$set": {
                "place_id": place_id,
                "global_poi_ctr": round(global_poi_ctr, 6),
                "total_impressions": imps,
                "total_clicks": clicks,
                "updated_at": now,
            }},
            upsert=True,
        )
        written += 1

    logger.info("poi_behavioral_stats updated: %d POIs", written)
    return written
