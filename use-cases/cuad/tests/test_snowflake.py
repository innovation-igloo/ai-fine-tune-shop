"""
Offline Snowflake configuration, SQL, and transaction-control tests.

Table of contents
1. Imports and explicit environment fixture
2. Configuration, identifier safety, and rendered SQL checks
3. Table marker, column-case, type, and nullability guards
4. Offline cursor and connection test doubles
5. Single-writer MERGE rerun behavior
6. Count-mismatch rollback behavior

=== 1. Imports and explicit environment fixture ===
Install synthetic namespace/connection settings through pytest's temporary environment.
Import the SQL runner helpers without opening a real Snowflake connection.
All tests below are offline; passing them does not establish account permissions
or prove that the generated statements compile against a live namespace.
"""
import json

import pytest

from snowflake_data import TABLES, OWNER_MARKER, check_owned_table, config_from_environment, load_records, merge_sql, render_sql, ROOT


def config(monkeypatch):
    for name, value in {"CONNECTION_NAME": "explicit", "DATABASE": "dev", "SCHEMA": "cuad", "ROLE": "engineer", "WAREHOUSE": "dev_wh"}.items():
        monkeypatch.setenv("SNOWFLAKE_" + name, value)
    return config_from_environment()


"""
=== 2. Configuration, identifier safety, and rendered SQL checks ===
Missing configuration and malicious identifier text must be rejected locally.
Inspect generated MERGE and setup SQL for bound record parameters, the intended
namespace, version-aware matching, and the absence of destructive replacement.
"""
def test_missing_configuration_does_not_connect(monkeypatch):
    monkeypatch.delenv("SNOWFLAKE_CONNECTION_NAME", raising=False)
    with pytest.raises(ValueError, match="explicit Snowflake"):
        config_from_environment()


def test_identifier_injection_rejected(monkeypatch):
    config(monkeypatch)
    monkeypatch.setenv("SNOWFLAKE_SCHEMA", 'bad"; DROP DATABASE x;')
    with pytest.raises(ValueError, match="identifier"):
        config_from_environment()


def test_sql_parameterizes_records_and_renders_namespace(monkeypatch):
    settings = config(monkeypatch)
    statement = merge_sql("CUAD_EXAMPLES", settings)
    assert "PARSE_JSON(%s)" in statement
    assert '"DEV"."CUAD"."CUAD_EXAMPLES"' in statement
    assert "dataset_fingerprint = source.dataset_fingerprint" in statement
    setup = render_sql(ROOT / "sql/00_setup.sql", settings)
    assert "{{namespace}}" not in setup
    assert "CREATE OR REPLACE" not in setup


"""
=== 3. Table marker, column-case, type, and nullability guards ===
Simulate SHOW/DESCRIBE results for both a valid target and incompatible tables.
Check rejection of wrong use-case markers, quoted lowercase columns, wrong types,
and nullable columns before the runner is allowed to load or execute DDL.
"""
@pytest.mark.parametrize("wrong", ["comment", "case", "type", "nullable", "none"])
def test_ownership_schema_guard(monkeypatch, wrong):
    settings = config(monkeypatch)
    class DescriptionCursor:
        def execute(self, sql, parameters):
            self.show = sql.startswith("SHOW")
            self.description = [(name,) for name in (["name", "comment"] if self.show else ["name", "type", "null?"])]
        def fetchall(self):
            if self.show:
                return [("CUAD_DOCUMENTS", "shared" if wrong == "comment" else OWNER_MARKER)]
            return [
                (column.lower() if wrong == "case" else column.upper(),
                 "VARCHAR(16777216)" if column != "record" or wrong == "type" else "VARIANT",
                 "Y" if wrong == "nullable" else "N")
                for column in TABLES["CUAD_DOCUMENTS"]["columns"]
            ]
    if wrong == "none":
        assert check_owned_table(DescriptionCursor(), settings, "CUAD_DOCUMENTS")
    else:
        with pytest.raises(ValueError):
            check_owned_table(DescriptionCursor(), settings, "CUAD_DOCUMENTS")


"""
=== 4. Offline cursor and connection test doubles ===
The cursor interprets only the loader's MERGE/count operations using an in-memory map.
The client records autocommit, commit, and rollback calls without a SQL engine.
This isolates Python control flow; it does not emulate Snowflake transaction storage,
concurrency, enforced uniqueness, or live query compilation.
"""
class Cursor:
    def __init__(self, fail=False):
        self.fail = fail
        self.records = {}
        self.current_table = None
    def __enter__(self): return self
    def __exit__(self, *args): pass
    def execute(self, sql, parameters=()):
        if sql.startswith("MERGE"):
            table = "CUAD_DOCUMENTS" if "CUAD_DOCUMENTS" in sql else "CUAD_EXAMPLES"
            key = TABLES[table]["key"]
            for record in json.loads(parameters[0]):
                self.records[(table, record["dataset_fingerprint"], record[key])] = record
        elif sql.startswith("SELECT"):
            self.current_table = "CUAD_DOCUMENTS" if "CUAD_DOCUMENTS" in sql else "CUAD_EXAMPLES"
    def fetchone(self):
        count = sum(key[0] == self.current_table for key in self.records)
        return (count + int(self.fail), count)


class Client:
    def __init__(self, cursor): self._cursor=cursor; self.commits=0; self.rollbacks=0
    def cursor(self): return self._cursor
    def autocommit(self, value): assert value is False
    def commit(self): self.commits += 1
    def rollback(self): self.rollbacks += 1


"""
=== 5. Single-writer MERGE rerun behavior ===
Replace live connections and table inspection with the offline doubles above.
Two loads of the same fingerprint/IDs must keep one logical record per table key
and commit twice. This checks the intended sequential rerun contract only.
"""
def test_merge_rerun_is_idempotent_with_single_writer(monkeypatch):
    from contextlib import contextmanager
    settings = config(monkeypatch)
    cursor = Cursor()
    client = Client(cursor)
    @contextmanager
    def mocked_connection(): yield client, settings
    monkeypatch.setattr("snowflake_data.connection", mocked_connection)
    monkeypatch.setattr("snowflake_data.check_owned_table", lambda *args: True)
    document = {"document_id": "doc", "dataset_fingerprint": "fp"}
    example = {"example_id": "example", "dataset_fingerprint": "fp"}
    for _ in range(2):
        load_records([document], [example], {"dataset_fingerprint": "fp"})
    assert len(cursor.records) == 2
    assert client.commits == 2 and client.rollbacks == 0


"""
=== 6. Count-mismatch rollback behavior ===
Configure the fake count query to disagree with the expected number of records.
The loader must raise, call rollback, and never call commit for that run.
The assertion verifies the rollback branch, not rollback durability in a live warehouse.
"""
def test_count_mismatch_rolls_back(monkeypatch):
    from contextlib import contextmanager
    settings = config(monkeypatch)
    client = Client(Cursor(fail=True))
    @contextmanager
    def mocked_connection(): yield client, settings
    monkeypatch.setattr("snowflake_data.connection", mocked_connection)
    monkeypatch.setattr("snowflake_data.check_owned_table", lambda *args: True)
    with pytest.raises(ValueError, match="rolling back"):
        load_records([{"document_id": "doc", "dataset_fingerprint": "fp"}], [], {"dataset_fingerprint": "fp"})
    assert client.rollbacks == 1 and client.commits == 0