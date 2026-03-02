import psycopg2
from pymongo import MongoClient
import os
from dotenv import load_dotenv

# PostgreSQL connection
def get_postgres_conn():
    load_dotenv()
    # example of PG_URI from .env 
    # postgres://admin:admin@postgres:5432/smarttravel
    uri = os.getenv("PG_URI")

    url = uri.split('://')[1] # admin:adming@postgrest:5432/smarttravel
    dbname = url.split('/')[1] #smarttavel
    url = url.split('/')[0] #admin:adming@postgrest:5432

    username, passwordandhost, port = url.split(':')
    password, host = passwordandhost.split('@')

    conn = psycopg2.connect(
        dbname=dbname,
        user=username,
        password=password,
        host=host,   # matches the service name in docker-compose
        port=port
    )
    return conn

# MongoDB connection
def get_mongo_db():
    client = MongoClient(os.getenv("MONGO_URI"))
    db = client["smarttravel"]
    return db
