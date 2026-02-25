import psycopg2
from pymongo import MongoClient
import os

# PostgreSQL connection
def get_postgres_conn():
    conn = psycopg2.connect(
        dbname="smarttravel",
        user="admin",
        password="admin",
        host="postgres",   # matches the service name in docker-compose
        port=5432
    )
    return conn

# MongoDB connection
def get_mongo_db():
    client = MongoClient(os.getenv("MONGO_URI"))
    db = client["smarttravel"]
    return db
