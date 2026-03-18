import ast
import csv
import json
import psycopg2
from pathlib import Path

# -------------------------------------
# CONFIG
# -------------------------------------
CSV_PATH = Path("../../ml_service/data/processed/places_for_db.csv")

DB_CONFIG = {
    "dbname": "smarttravel",
    "user": "admin",
    "password": "admin",
    "host": "localhost",
    "port": 5432
}

# -------------------------------------
# SQL Insert Statement
# -------------------------------------
INSERT_SQL = """
INSERT INTO places_of_interest (
    place_id,
    google_id,
    city_id,
    place_name,
    description,
    category,
    popularity_score,
    image_urls,
    typical_duration_minutes,
    lat,
    lon,
    geom
) VALUES (
    %(place_id)s,
    %(google_id)s,
    %(city_id)s,
    %(place_name)s,
    %(description)s,
    %(category)s,
    %(popularity_score)s,
    %(image_urls)s,
    %(typical_duration_minutes)s,
    %(lat)s,
    %(lon)s,
    ST_SetSRID(ST_MakePoint(%(lon)s, %(lat)s), 4326)
)
ON CONFLICT (place_id) DO UPDATE SET
    google_id = EXCLUDED.google_id,
    city_id = EXCLUDED.city_id,
    place_name = EXCLUDED.place_name,
    description = EXCLUDED.description,
    category = EXCLUDED.category,
    popularity_score = EXCLUDED.popularity_score,
    image_urls = EXCLUDED.image_urls,
    typical_duration_minutes = EXCLUDED.typical_duration_minutes,
    lat = EXCLUDED.lat,
    lon = EXCLUDED.lon,
    geom = EXCLUDED.geom;
"""

DELETE_POI_TAGS_SQL = """
DELETE FROM poi_tags
WHERE place_id = %s;
"""

DELETE_POI_CUISINES_SQL = """
DELETE FROM poi_cuisines
WHERE place_id = %s;
"""

INSERT_POI_TAG_SQL = """
INSERT INTO poi_tags (place_id, tag_name)
VALUES (%s, %s)
ON CONFLICT (place_id, tag_name) DO NOTHING;
"""

INSERT_POI_CUISINE_SQL = """
INSERT INTO poi_cuisines (place_id, cuisine_name)
VALUES (%s, %s)
ON CONFLICT (place_id, cuisine_name) DO NOTHING;
"""


# -------------------------------------
# Helper functions
# -------------------------------------
def parse_list(value):
    """Parse list-like CSV cells safely."""
    if value is None or value == "":
        return []
    if isinstance(value, str) and value.strip().lower() == "none":
        return []
    # Use ast.literal_eval to handle Python-style list literals (single-quoted strings,
    # apostrophes in filenames, etc.) — much more robust than the json/replace hack.
    try:
        result = ast.literal_eval(value)
        if isinstance(result, list):
            return result
        return [str(result)]
    except Exception:
        return [value]


def _normalize_text_label(text):
    normalized = str(text).strip()
    if (normalized.startswith('"') and normalized.endswith('"')) or (
        normalized.startswith("'") and normalized.endswith("'")
    ):
        normalized = normalized[1:-1].strip()
    normalized = normalized.replace('_', ' ')
    return ' '.join(word.capitalize() for word in normalized.split())


def parse_tags(value):
    tags = parse_list(value)
    if len(tags) == 1 and isinstance(tags[0], str):
        text = tags[0].strip()
        if any(delim in text for delim in [';', '|', ',']):
            tags = [t.strip() for t in text.replace(';', ',').replace('|', ',').split(',') if t.strip()]
    normalized = []
    for tag in tags:
        text = _normalize_text_label(tag)
        if text:
            normalized.append(text)
    return normalized


def parse_cuisines(value):
    cuisines = parse_list(value)
    # Handle bare delimited strings that parse_list returns as a single element.
    if len(cuisines) == 1 and isinstance(cuisines[0], str):
        text = cuisines[0].strip()
        if any(delim in text for delim in [';', '|', ',']):
            cuisines = [c.strip() for c in text.replace(';', ',').replace('|', ',').split(',') if c.strip()]
    formatted = []
    for cuisine in cuisines:
        text = _normalize_text_label(cuisine)
        if not text:
            continue
        if text:
            formatted.append(text)
    return formatted


def parse_json(value):
    """Parse JSONB cell safely."""
    if value in ("", None, "None"):
        return None
    try:
        return json.loads(value.replace("'", '"'))
    except:
        return None


# -------------------------------------
# MAIN INSERT FUNCTION
# -------------------------------------
def insert_pois():
    print("Loading CSV:", CSV_PATH)

    with open(CSV_PATH, newline='', encoding="utf-8") as f:
        reader = csv.DictReader(f)

        conn = psycopg2.connect(**DB_CONFIG)
        cur = conn.cursor()

        count = 0
        for row in reader:
            try:
                data = {
                    "place_id": row.get("place_id"),  # Use place_id directly from CSV (osm_id)
                    "google_id": row.get("google_place_id"),  # No google_id in our dataset
                    "city_id": int(row.get("city_id")) if row.get("city_id") else None,
                    "place_name": row.get("place_name"),
                    "description": None,                         # CSV has no description column
                    "category": row.get("category"),
                    # CSV provides `place_popularity` (0-1); use it as place_rating when available
                    "popularity_score": (float(row.get("place_popularity"))
                                     if row.get("place_popularity") not in (None, "", "None") else None),
                    "image_urls": (lambda urls:
                        urls[0] if urls and urls[0].startswith(('http://', 'https://'))
                        # Bare Wikimedia filenames that weren't resolved at CSV-build time:
                        # construct a Special:FilePath redirect URL so the record isn't lost.
                        else ("https://commons.wikimedia.org/wiki/Special:FilePath/"
                              + urls[0].strip().replace(" ", "_")
                              if urls and urls[0] else None)
                    )(parse_list(row.get("image_urls"))),
                    "typical_duration_minutes": (int(row.get("typical_duration_minutes"))
                                                 if row.get("typical_duration_minutes") else None),
                    "tags": parse_tags(row.get("tags")) or None,
                    "cuisine": parse_cuisines(row.get("cuisine")) or None,
                    # lat/lon columns exist in this CSV
                    "lat": float(row.get("lat")) if row.get("lat") else None,
                    "lon": float(row.get("lon")) if row.get("lon") else None,
                }

                cur.execute(INSERT_SQL, data)

                place_id = data["place_id"]

                cur.execute(DELETE_POI_TAGS_SQL, (place_id,))
                for tag in data["tags"] or []:
                    cur.execute(INSERT_POI_TAG_SQL, (place_id, tag))

                cur.execute(DELETE_POI_CUISINES_SQL, (place_id,))
                for cuisine in data["cuisine"] or []:
                    cur.execute(INSERT_POI_CUISINE_SQL, (place_id, cuisine))

                count += 1

            except Exception as e:
                print("Failed row:", row.get("place_name"))
                print("Error:", e)
                conn.rollback()
                continue

        conn.commit()
        cur.close()
        conn.close()

        print(f"Inserted {count} POIs into PostgreSQL")


# -------------------------------------
# RUN SCRIPT
# -------------------------------------
if __name__ == "__main__":
    insert_pois()
