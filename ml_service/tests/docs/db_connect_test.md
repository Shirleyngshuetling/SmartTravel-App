# ML Service - DB Connect Test Plan

This document outlines the test plan for `tests/unit/test_db_connect.py`, covering `database/db_connect.py`.

## Module: `database/db_connect.py`

### Overview
Provides helper functions for creating PostgreSQL and MongoDB connections using environment variables and URI parsing.

### Plan
- External dependencies (`psycopg2`, `pymongo`, `dotenv`) are replaced with lightweight stubs.
- Environment variables are controlled with `monkeypatch` for each scenario.
- Tests verify parsed connection arguments and expected error handling without touching real databases.

## Test Plan

| Test ID | Test Name | Function | Purpose | Expected Behaviour |
|---------|-----------|----------|---------|-------------------|
| DBC-01 | `test_get_postgres_conn_raises_when_pg_uri_missing` | `get_postgres_conn` | Verify missing `PG_URI` is rejected | Raises `ValueError` mentioning `PG_URI` |
| DBC-02 | `test_get_postgres_conn_parses_uri_and_calls_connect` | `get_postgres_conn` | Verify URI fields are parsed and forwarded to psycopg2 | Calls `psycopg2.connect` with parsed dbname/user/password/host/port |
| DBC-03 | `test_get_postgres_conn_uses_default_port_when_missing` | `get_postgres_conn` | Verify default PostgreSQL port is applied | Uses port `5432` when URI omits port |
| DBC-04 | `test_get_mongo_db_uses_mongo_uri_and_returns_smarttravel_db` | `get_mongo_db` | Verify Mongo client is created from env URI and DB handle is returned | Calls `MongoClient(MONGO_URI)` and returns `client["smarttravel"]` |
