"""app.feature_store.cooccurrence - place co-occurrence computation.

Extracted from ``feature_aggregator.py`` without logic changes.
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime
from typing import Any

from database.db_connect import get_mongo_db


def compute_place_cooccurrence(
    db=None, top_k: int = 20
) -> dict[str, dict[str, int]]:
    """Build a place co-occurrence map from ``tripbag_add`` events.

    Groups all ``tripbag_add`` events by ``session_id``, then counts how
    often each pair of places appears in the same session.
    """
    if db is None:
        db = get_mongo_db()

    pipeline = [
        {"$match": {"event": "tripbag_add", "entity.id": {"$exists": True}}},
        {"$group": {
            "_id": "$session_id",
            "place_ids": {"$addToSet": "$entity.id"},
        }},
        {"$match": {"place_ids.1": {"$exists": True}}},
    ]

    sessions = list(db["user_events"].aggregate(pipeline))

    cooccurrence: dict[str, Counter] = {}
    for sess in sessions:
        place_ids = [pid for pid in sess["place_ids"] if pid]
        for i, pid_a in enumerate(place_ids):
            for pid_b in place_ids[i + 1:]:
                cooccurrence.setdefault(pid_a, Counter())[pid_b] += 1
                cooccurrence.setdefault(pid_b, Counter())[pid_a] += 1

    trimmed: dict[str, dict[str, int]] = {}
    for place_id, counter in cooccurrence.items():
        trimmed[place_id] = dict(counter.most_common(top_k))

    doc = {
        "type": "place_cooccurrence",
        "updated_at": datetime.utcnow(),
        "cooccurrence": trimmed,
    }
    db["place_cooccurrence"].update_one(
        {"type": "place_cooccurrence"},
        {"$set": doc},
        upsert=True,
    )
    return trimmed
