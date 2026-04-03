"""app.services.user_service - user data loading and preference helpers.

Extracted from main.py to separate user-related logic from routing.
"""

from database.db_connect import get_postgres_conn
from database.db_connect import get_mongo_db
from app.taxonomy import SWIPE_CARD_TAGS
from app.config import DEFAULT_AGE, DEFAULT_PRICE_SENSITIVITY


VALID_PREFERENCE_KEYS = set(SWIPE_CARD_TAGS.keys())


def load_user_from_postgres(user_id: str) -> dict | None:
    """Load user data from PostgreSQL by UUID."""
    try:
        conn = get_postgres_conn()
        cur = conn.cursor()
        cur.execute(
            "SELECT user_id, age, price_sensitivity FROM users WHERE user_id = %s",
            (user_id,),
        )
        row = cur.fetchone()
        cur.close()
        conn.close()

        if row is None:
            return None

        return {
            "user_id": row[0],
            "age": row[1] if row[1] is not None else DEFAULT_AGE,
            "price_sensitivity": row[2] if row[2] is not None else DEFAULT_PRICE_SENSITIVITY,
        }
    except Exception as e:
        print(f"[WARN] PostgreSQL user lookup failed for {user_id}: {e}")
        return None


def load_plan_preferences_from_postgres(plan_id: str) -> dict:
    """Load travel plan preferences from normalized travel_plan_preferences."""
    selected_preferences = []
    seen_preferences = set()

    try:
        conn = get_postgres_conn()
        cur = conn.cursor()
        cur.execute(
            "SELECT tp.plan_id, tpp.preference_key "
            "FROM travel_plans tp "
            "LEFT JOIN travel_plan_preferences tpp ON tp.plan_id = tpp.plan_id "
            "WHERE tp.plan_id = %s",
            (plan_id,),
        )
        rows = cur.fetchall()
        cur.close()
        conn.close()

        if not rows:
            print(f"[INFO] Travel plan {plan_id} not found in PostgreSQL")
            return {}

        for _, preference_key in rows:
            if not preference_key:
                continue

            normalized = str(preference_key).strip().lower()
            if normalized in VALID_PREFERENCE_KEYS and normalized not in seen_preferences:
                seen_preferences.add(normalized)
                selected_preferences.append(normalized)

        print(f"[INFO] Loaded plan preferences for {plan_id}: {len(selected_preferences)} selected preferences")
        return {"selected_preferences": selected_preferences}
    except Exception as e:
        print(f"[WARN] PostgreSQL plan lookup failed for {plan_id}: {e}")
        return {}


def load_user_for_recommendation(user_id: str, plan_id: str = None) -> dict | None:
    """Load user info from PostgreSQL with plan preferences.

    Primary entry point for loading user data for recommendations.
    """
    user_info = load_user_from_postgres(user_id)

    if user_info is None:
        print(f"[WARN] User {user_id} not found in PostgreSQL")
        return None

    print(f"[INFO] Loaded user {user_id} from PostgreSQL")

    if plan_id:
        plan_prefs = load_plan_preferences_from_postgres(plan_id)
        user_info.update(plan_prefs)
    else:
        user_info.setdefault("selected_preferences", [])

    return user_info


def load_excluded_place_ids(user_id: str, plan_id: str = None) -> set:
    """Fetch place IDs already in the user's tripbag or travel plan."""
    excluded: set = set()
    try:
        conn = get_postgres_conn()
        cur = conn.cursor()

        cur.execute(
            "SELECT place_id FROM tripbag_items WHERE user_id = %s AND removed_at IS NULL",
            (user_id,),
        )
        excluded.update(row[0] for row in cur.fetchall())

        if plan_id:
            cur.execute(
                "SELECT DISTINCT se.place_id FROM schedule_entries se "
                "JOIN trip_days td ON se.day_id = td.day_id "
                "WHERE td.plan_id = %s AND se.place_id IS NOT NULL",
                (plan_id,),
            )
            excluded.update(row[0] for row in cur.fetchall())

        cur.close()
        conn.close()
        print(f"[FILTER] Loaded {len(excluded)} excluded place IDs for user={user_id}, plan_id={plan_id}")
    except Exception as e:
        print(f"[WARN] Could not load excluded place IDs for {user_id}: {e}")

    return excluded


def expand_swipe_preferences(user_info: dict) -> dict:
    """Expand selected_preferences into fine-grained wants_* features.

    Idempotent - calling twice has no extra effect.
    """
    if "wants_pub" in user_info:
        return user_info

    selected_preferences = {
        str(pref).strip().lower()
        for pref in user_info.get("selected_preferences", [])
        if pref is not None
    }

    for card_name, tags in SWIPE_CARD_TAGS.items():
        is_wanted = card_name in selected_preferences

        for tag in tags:
            tag_col = f"wants_{tag}"
            if tag_col not in user_info:
                user_info[tag_col] = 1 if is_wanted else 0

    return user_info


def build_travel_plan_onboarding_wants_varlen(user_info: dict) -> dict:
    """Build VarLen travel_plan_onboarding_wants from binary wants_* flags."""
    wants_tags = []
    for key, val in user_info.items():
        if key.startswith("wants_") and val == 1:
            tag = key.replace("wants_", "")
            wants_tags.append(tag)

    user_info["travel_plan_onboarding_wants"] = "|".join(wants_tags) if wants_tags else ""

    if wants_tags:
        print(f"[BUILD_VARLEN] travel_plan_onboarding_wants: {len(wants_tags)} tags -> {user_info['travel_plan_onboarding_wants'][:100]}...")
    else:
        print(f"[BUILD_VARLEN] travel_plan_onboarding_wants: empty (no plan preferences)")

    return user_info


def apply_learned_features(user_info: dict, user_id: str, plan_id: str = None) -> dict:
    """Look up learned features from feature_store and apply to user_info."""
    try:
        db = get_mongo_db()
        fs = db["feature_store"]

        general_doc = fs.find_one({
            "type": "user_features",
            "user_id": user_id,
            "plan_id": None,
        })
        if general_doc:
            print(f"[FEATURE_STORE] Found user-level features for user={user_id}")

        plan_doc = None
        if plan_id:
            plan_doc = fs.find_one({
                "type": "plan_features",
                "user_id": user_id,
                "plan_id": plan_id,
            })
            if plan_doc:
                print(f"[FEATURE_STORE] Found plan-specific features for user={user_id}, plan={plan_id}")

    except Exception as e:
        print(f"[WARN] feature_store lookup failed for {user_id}: {e}")
        return user_info

    if not general_doc and not plan_doc:
        print(f"[FEATURE_STORE] No learned features found for user={user_id}, plan_id={plan_id}")
        user_info["learned_general_wants"] = ""
        user_info["learned_general_weights"] = ""
        user_info["learned_plan_wants"] = ""
        user_info["learned_plan_weights"] = ""
        user_info["has_learned_features"] = False
        return user_info

    applied = []
    user_info["has_learned_features"] = True

    if general_doc and general_doc.get("learned_general_wants", "").strip():
        user_info["learned_general_wants"] = general_doc["learned_general_wants"]
        user_info["learned_general_weights"] = general_doc.get("learned_general_weights", "")
        tag_count = len(general_doc["learned_general_wants"].split('|'))
        applied.append(f"learned_general_wants={tag_count} tags")
        print(f"[VARLEN_CHECK] learned_general_wants: {user_info['learned_general_wants'][:80]}...")
    else:
        user_info["learned_general_wants"] = ""
        user_info["learned_general_weights"] = ""

    if plan_doc and plan_doc.get("learned_plan_wants", "").strip():
        user_info["learned_plan_wants"] = plan_doc["learned_plan_wants"]
        user_info["learned_plan_weights"] = plan_doc.get("learned_plan_weights", "")
        tag_count = len(plan_doc["learned_plan_wants"].split('|'))
        applied.append(f"learned_plan_wants={tag_count} tags")
        print(f"[VARLEN_CHECK] learned_plan_wants: {user_info['learned_plan_wants'][:80]}...")
    else:
        user_info["learned_plan_wants"] = ""
        user_info["learned_plan_weights"] = ""

    if applied:
        sources = []
        if general_doc:
            sources.append("user_features")
        if plan_doc:
            sources.append(f"plan_features(plan_id={plan_id})")
        print(f"[FEATURE_STORE] Applied learned prefs from {' + '.join(sources)}: {', '.join(applied)}")
    else:
        print(f"[FEATURE_STORE] Feature store docs found but no learned features present")

    return user_info
