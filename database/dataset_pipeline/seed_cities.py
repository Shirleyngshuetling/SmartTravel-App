import psycopg2
from uuid import uuid4

# ----------------------------------------
# Cities & coordinates
# ----------------------------------------
CITIES = {
    "London": (51.509865, -0.118092, "United Kingdom"),
    "Manchester": (53.483959, -2.244644, "United Kingdom"),
    "Birmingham": (52.4862, -1.8904, "United Kingdom"),
    "Edinburgh": (55.953251, -3.188267, "United Kingdom"),
    "Glasgow": (55.8642, -4.2518, "United Kingdom"),
    "Liverpool": (53.4084, -2.9916, "United Kingdom"),
    "Nottingham": (52.9540, -1.1550, "United Kingdom"),
    "Paris": (48.8566, 2.3522, "France"),
    "Berlin": (52.5200, 13.4050, "Germany"),
    "Madrid": (40.4168, -3.7038, "Spain"),
}

# ----------------------------------------
# PostgreSQL connection config
# ----------------------------------------
DB_CONFIG = {
    "dbname": "your_dbname",
    "user": "your_user",
    "password": "your_password",
    "host": "localhost",
    "port": 5432,
}

# ----------------------------------------
# Insert SQL
# ----------------------------------------
INSERT_SQL = """
INSERT INTO cities (city_id, city_name, country, lat, lon, geom)
VALUES (%s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 4326))
ON CONFLICT (city_name) DO NOTHING;
"""

def seed_cities():
    conn = psycopg2.connect(**DB_CONFIG)
    cur = conn.cursor()

    for name, (lat, lon, country) in CITIES.items():
        city_id = str(uuid4())
        cur.execute(
            INSERT_SQL,
            (city_id, name, country, lat, lon, lon, lat)
        )
        print(f"Inserted: {name} ({country})")

    conn.commit()
    cur.close()
    conn.close()
    print("✅ Cities successfully seeded.")

if __name__ == "__main__":
    seed_cities()
