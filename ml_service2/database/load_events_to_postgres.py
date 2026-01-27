import pandas as pd
import psycopg2

# Read your local CSV (already fetched from Ticketmaster)
df = pd.read_csv("/app/data/processed/ticketmaster_events.csv")

# Connect to PostgreSQL (inside Docker)
conn = psycopg2.connect(
    dbname="smarttravel",
    user="admin",
    password="admin",
    host="postgres",  # service name from docker-compose
    port=5432
)
cur = conn.cursor()

# Insert each row
for _, row in df.iterrows():
    cur.execute("""
        INSERT INTO events (city, name, date, time, venue, category, url)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT DO NOTHING;
    """, (
        row.get("city"),
        row.get("name"),
        row.get("date"),
        row.get("time"),
        row.get("venue"),
        row.get("category"),
        row.get("url"),
    ))

conn.commit()
cur.close()
conn.close()

print(f"[SUCCESS] Loaded {len(df)} events into PostgreSQL")
