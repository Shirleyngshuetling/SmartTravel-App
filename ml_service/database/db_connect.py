"""Database connection helpers for PostgreSQL and MongoDB.

Uses ``urllib.parse`` to correctly parse connection URIs, avoiding the
fragile string-split approach that broke on passwords containing ``@``
or ``:`` characters.
"""

import os

import psycopg2
from pymongo import MongoClient
from dotenv import load_dotenv
from urllib.parse import urlparse


def get_postgres_conn():
    """Create and return a psycopg2 connection using the PG_URI environment variable.

    The URI is parsed with ``urllib.parse.urlparse`` so that special characters
    in the password (e.g. ``@``, ``:``, ``/``) are handled correctly.

    Example PG_URI::

        postgres://admin:p%40ss%3Aword@postgres:5432/smarttravel

    Returns
    -------
    psycopg2.extensions.connection
        An open connection to the PostgreSQL database.
    """
    load_dotenv()
    uri = os.getenv("PG_URI")
    if not uri:
        raise ValueError("PG_URI environment variable is not set")

    parsed = urlparse(uri)

    conn = psycopg2.connect(
        dbname=parsed.path.lstrip("/"),
        user=parsed.username,
        password=parsed.password,
        host=parsed.hostname,
        port=parsed.port or 5432,
    )
    return conn


def get_mongo_db():
    """Return a handle to the ``smarttravel`` MongoDB database.

    Uses the MONGO_URI environment variable.  The client is created on
    every call — for high-throughput scenarios consider caching the client.

    Returns
    -------
    pymongo.database.Database
        The ``smarttravel`` database handle.
    """
    client = MongoClient(os.getenv("MONGO_URI"))
    return client["smarttravel"]
