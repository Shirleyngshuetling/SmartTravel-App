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
    place_id,
    city_id,
    place_name,
    description,
    category,
    address,
    place_rating,
    price_range,
    total_reviews,
    image_urls,
    photo_reference,
    typical_duration_minutes,
    opening_hours,
    hotel_stars,
    tags,
    cuisine,
    lat,
    lon,
    geom
) VALUES (
    %(place_id)s,
    %(city_id)s,
    %(place_name)s,
    %(description)s,
    %(category)s,
    %(address)s,
    %(place_rating)s,
    %(price_range)s,
    %(total_reviews)s,
    %(image_urls)s,
    %(photo_reference)s,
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
                    "place_id": row["place_id"] or None,
                    "city_id": row["city_id"],
                    "place_name": row["place_name"],
                    "description": None,                         # your CSV has no description column
                    "category": row["category"],
                    "address": None,                              # google_osm outputs no address yet
                    "place_rating": float(row["place_rating"]) if row["place_rating"] else None,
                    "price_range": row["price_range"] or None,
                    "total_reviews": int(row["total_reviews"]) if row["total_reviews"] else 0,
                    "image_urls": parse_list(row["image_urls"]),
                    "photo_reference": row["photo_reference"] or None,
                    "typical_duration_minutes": int(row["typical_duration_minutes"]) if row["typical_duration_minutes"] else None,
                    "opening_hours": Json(parse_json(row["opening_hours"])),
                    "hotel_stars": float(row["hotel_stars"]) if row["hotel_stars"] else None,
                    "tags": parse_list(row["tags"]),
                    "cuisine": row["cuisine"] or None,
                    "lat": float(row["lat"]),
                    "lon": float(row["lon"]),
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
