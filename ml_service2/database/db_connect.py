import psycopg2
from pymongo import MongoClient

# PostgreSQL connection
def get_postgres_conn():
    conn = psycopg2.connect(
        dbname="smarttravel",
        user="admin",
        password="admin",
        host="postgres",   # 👈 matches the service name in docker-compose
        port=5432
    )
    return conn

# MongoDB connection
def get_mongo_db():
    client = MongoClient("mongodb://mongo:27017/")
    db = client["smarttravel"]
    return db
