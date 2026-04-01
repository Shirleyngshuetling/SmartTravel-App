"""Unit tests for database connection helpers."""

from __future__ import annotations

import importlib
import sys
import types
from urllib.parse import urlparse
from unittest.mock import MagicMock

import pytest


pytestmark = pytest.mark.unit


@pytest.fixture
def import_db_connect_module(monkeypatch):
    """Import database.db_connect with lightweight dependency stubs.

    Parameters
    ----------
    monkeypatch : pytest.MonkeyPatch
        Fixture used to inject stub modules and environment variables.

    Returns
    -------
    callable
        Function that imports ``database.db_connect`` and returns
        ``(module, connect_mock, mongo_client_ctor, load_dotenv_mock)``.
    """

    def _import():
        connect_mock = MagicMock(name="psycopg2.connect")
        mongo_client_ctor = MagicMock(name="MongoClient")
        load_dotenv_mock = MagicMock(name="load_dotenv")

        psycopg2_stub = types.ModuleType("psycopg2")
        psycopg2_stub.connect = connect_mock

        pymongo_stub = types.ModuleType("pymongo")
        pymongo_stub.MongoClient = mongo_client_ctor

        dotenv_stub = types.ModuleType("dotenv")
        dotenv_stub.load_dotenv = load_dotenv_mock

        monkeypatch.setitem(sys.modules, "psycopg2", psycopg2_stub)
        monkeypatch.setitem(sys.modules, "pymongo", pymongo_stub)
        monkeypatch.setitem(sys.modules, "dotenv", dotenv_stub)

        sys.modules.pop("database.db_connect", None)
        module = importlib.import_module("database.db_connect")
        return module, connect_mock, mongo_client_ctor, load_dotenv_mock

    return _import


def test_get_postgres_conn_raises_when_pg_uri_missing(import_db_connect_module, monkeypatch):
    """Verify get_postgres_conn raises ValueError when PG_URI is missing."""
    module, _connect_mock, _mongo_ctor, _load_dotenv_mock = import_db_connect_module()
    monkeypatch.delenv("PG_URI", raising=False)

    with pytest.raises(ValueError, match="PG_URI"):
        module.get_postgres_conn()


def test_get_postgres_conn_parses_uri_and_calls_connect(import_db_connect_module, monkeypatch):
    """Verify get_postgres_conn parses PG_URI and forwards args to psycopg2."""
    module, connect_mock, _mongo_ctor, load_dotenv_mock = import_db_connect_module()

    uri = "postgres://admin:p%40ss%3Aword@postgres:5432/smarttravel"
    monkeypatch.setenv("PG_URI", uri)

    expected = urlparse(uri)
    module.get_postgres_conn()

    load_dotenv_mock.assert_called_once()
    connect_mock.assert_called_once_with(
        dbname=expected.path.lstrip("/"),
        user=expected.username,
        password=expected.password,
        host=expected.hostname,
        port=expected.port or 5432,
    )


def test_get_postgres_conn_uses_default_port_when_missing(import_db_connect_module, monkeypatch):
    """Verify get_postgres_conn falls back to port 5432 when URI has no port."""
    module, connect_mock, _mongo_ctor, _load_dotenv_mock = import_db_connect_module()

    uri = "postgres://admin:secret@postgres/smarttravel"
    monkeypatch.setenv("PG_URI", uri)

    module.get_postgres_conn()

    assert connect_mock.call_args.kwargs["port"] == 5432


def test_get_mongo_db_uses_mongo_uri_and_returns_smarttravel_db(import_db_connect_module, monkeypatch):
    """Verify get_mongo_db builds MongoClient from MONGO_URI and returns smarttravel DB."""
    module, _connect_mock, mongo_client_ctor, _load_dotenv_mock = import_db_connect_module()

    mongo_db = MagicMock(name="mongo_db")
    client = MagicMock(name="mongo_client")
    client.__getitem__.return_value = mongo_db
    mongo_client_ctor.return_value = client

    monkeypatch.setenv("MONGO_URI", "mongodb://mongo:27017")

    result = module.get_mongo_db()

    mongo_client_ctor.assert_called_once_with("mongodb://mongo:27017")
    client.__getitem__.assert_called_once_with("smarttravel")
    assert result is mongo_db
