import csv
import json
import psycopg2
from psycopg2.extras import Json
from pathlib import Path

# -------------------------------------
# CONFIG
# -------------------------------------
CSV_PATH = Path("../../ml_service2/data/processed/places_for_db.csv")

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
    city_id,
    place_name,
    description,
    category,
    address,
    place_rating,
    price_range,
    total_reviews,
    image_urls,
    typical_duration_minutes,
    opening_hours,
    hotel_stars,
    tags,
    cuisine,
    lat,
    lon,
    geom
) VALUES (
    %(city_id)s,
    %(place_name)s,
    %(description)s,
    %(category)s,
    %(address)s,
    %(place_rating)s,
    %(price_range)s,
    %(total_reviews)s,
    %(image_urls)s,
    %(typical_duration_minutes)s,
    %(opening_hours)s,
    %(hotel_stars)s,
    %(tags)s,
    %(cuisine)s,
    %(lat)s,
    %(lon)s,
    ST_SetSRID(ST_MakePoint(%(lon)s, %(lat)s), 4326)
);
"""


# -------------------------------------
# Helper functions
# -------------------------------------
def parse_list(value):
    """Parse list-like CSV cells safely."""
    if value is None or value == "" or value.lower() == "none":
        return []
    try:
        return json.loads(value.replace("'", '"'))
    except:
        return [value]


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
    print("📥 Loading CSV:", CSV_PATH)

    with open(CSV_PATH, newline='', encoding="utf-8") as f:
        reader = csv.DictReader(f)

        conn = psycopg2.connect(**DB_CONFIG)
        cur = conn.cursor()

        count = 0
        for row in reader:
            try:
                data = {
                    # CSV uses city_id_x and city_id_y; prefer city_id_y (populated), fall back to city_id_x
                    "city_id": int(row.get("city_id_y") or row.get("city_id_x") or 0),
                    "place_name": row.get("place_name"),
                    "description": None,                         # CSV has no description column
                    "category": row.get("category"),
                    "address": None,                              # no address available in this CSV
                    # CSV provides `place_popularity` (0-1); use it as place_rating when available
                    "place_rating": (float(row.get("place_popularity"))
                                     if row.get("place_popularity") not in (None, "", "None") else None),
                    "price_range": row.get("price_range") or None,
                    # no total_reviews in this CSV; default to 0
                    "total_reviews": int(row.get("total_reviews") or 0),
                    "image_urls": parse_list(row.get("image_urls")),
                    "typical_duration_minutes": (int(row.get("typical_duration_minutes"))
                                                 if row.get("typical_duration_minutes") else None),
                    "opening_hours": Json(parse_json(row.get("opening_hours"))),
                    "hotel_stars": (float(row.get("hotel_stars"))
                                    if row.get("hotel_stars") not in (None, "", "None") else None),
                    "tags": parse_list(row.get("tags")),
                    # some cuisine values are bare strings (e.g. pizza); keep as-is or None
                    "cuisine": row.get("cuisine") or None,
                    # lat/lon columns exist in this CSV
                    "lat": float(row.get("lat")) if row.get("lat") else None,
                    "lon": float(row.get("lon")) if row.get("lon") else None,
                }

                cur.execute(INSERT_SQL, data)
                count += 1

            except Exception as e:
                print("❌ Failed row:", row.get("place_name"))
                print("Error:", e)
                conn.rollback()
                continue

        conn.commit()
        cur.close()
        conn.close()

        print(f"✅ Inserted {count} POIs into PostgreSQL")


# -------------------------------------
# RUN SCRIPT
# -------------------------------------
if __name__ == "__main__":
    insert_pois()
