import csv
import os
import psycopg2
from uuid import uuid4

# ----------------------------------------
# CSV-driven Cities & coordinates
# ----------------------------------------
# This script now reads a `cities.csv` (flexible column names) from the
# ml_service2 processed data folder (or a few fallback locations). It will
# skip inserting a city if a row with the same `city_name` already exists.

# ----------------------------------------
# PostgreSQL connection config
# ----------------------------------------
DB_CONFIG = {
    "dbname": "smarttravel",
    "user": "admin",
    "password": "admin",
    "host": "localhost",
    "port": 5432,
}

# ----------------------------------------
# Insert SQL
# ----------------------------------------
INSERT_SQL = """
INSERT INTO cities (city_id, city_name, country, lat, lon, geom)
VALUES (%s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 4326))
;
"""

def parse_city_row(row):
    # Flexible mapping for common column names
    name = (row.get('city_name') or row.get('city') or row.get('name') or '').strip()
    country = (row.get('country') or row.get('country_name') or row.get('countryCode') or '').strip()
    # optional id column
    cid = (row.get('city_id') or row.get('id') or row.get('uuid') or '').strip()

    # latitude / longitude fallbacks
    lat_raw = row.get('lat') or row.get('latitude') or row.get('Lat') or row.get('LAT') or ''
    lon_raw = row.get('lon') or row.get('lng') or row.get('longitude') or row.get('Lon') or row.get('LON') or ''

    try:
        lat = float(lat_raw) if lat_raw != '' else None
    except Exception:
        lat = None

    try:
        lon = float(lon_raw) if lon_raw != '' else None
    except Exception:
        lon = None

    if not name:
        return None

    return {
        'name': name,
        'country': country or 'Unknown',
        'lat': lat,
        'lon': lon,
        'id': cid or None,
    }


def seed_cities():
    base = os.path.dirname(__file__)
    csv_path = os.path.abspath(os.path.join(base, '../../ml_service2/data/processed/cities.csv'))
    if not csv_path:
        raise FileNotFoundError('cities.csv not found in expected locations')

    conn = psycopg2.connect(**DB_CONFIG)
    cur = conn.cursor()

    inserted = 0
    skipped = 0

    with open(csv_path, newline='', encoding='utf-8') as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            info = parse_city_row(row)
            if not info:
                print('Skipping row without city name or invalid data')
                skipped += 1
                continue

            name = info['name']
            country = info['country']
            lat = info['lat']
            lon = info['lon']

            # If CSV provided an id, use it; otherwise generate a UUID
            provided_id = info.get('id')

            # If provided_id exists in DB, skip to avoid collision
            if provided_id:
                cur.execute('SELECT city_id FROM cities WHERE city_id = %s LIMIT 1', (provided_id,))
                if cur.fetchone():
                    print(f"Skipping existing city by id: {name} ({provided_id})")
                    skipped += 1
                    continue

            # Check if city already exists by name (case-insensitive)
            cur.execute('SELECT city_id FROM cities WHERE LOWER(city_name) = LOWER(%s) LIMIT 1', (name,))
            if cur.fetchone():
                print(f"Skipping existing city by name: {name}")
                skipped += 1
                continue

            city_id = provided_id if provided_id else str(uuid4())
            # If lat/lon are None, insert NULLs; ST_MakePoint requires numbers, so pass None accordingly
            try:
                if lat is None or lon is None:
                    # Insert without geom if coordinates missing
                    cur.execute(
                        "INSERT INTO cities (city_id, city_name, country, lat, lon) VALUES (%s, %s, %s, %s, %s)",
                        (city_id, name, country, lat, lon)
                    )
                else:
                    cur.execute(INSERT_SQL, (city_id, name, country, lat, lon, lon, lat))

                print(f"Inserted: {name} ({country})")
                inserted += 1
            except Exception as e:
                print(f"Error inserting {name}: {e}")
                skipped += 1

    conn.commit()
    cur.close()
    conn.close()
    print(f"✅ Cities seeding done. Inserted: {inserted}, Skipped: {skipped}")


if __name__ == "__main__":
    seed_cities()
