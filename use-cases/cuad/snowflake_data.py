"""
Explicit setup/load/cleanup for the two use-case-owned Snowflake tables.

Table of contents
1. Imports and use-case table contract
2. Explicit configuration and allowed table identifiers
3. Named connection lifecycle
4. Table marker and schema safety checks
5. SQL template rendering and statement execution
6. Parameter-bound MERGE and transactional data loading
7. Setup/cleanup command routing and script entry point

=== 1. Imports and use-case table contract ===
The table map defines the only write targets, stable keys, and expected columns.
OWNER_MARKER identifies tables designated for this use case, not a substitute
for Snowflake privileges. ROOT locates SQL templates next to this module.
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from io import StringIO
import json
import logging
import os
from pathlib import Path
import re

LOGGER = logging.getLogger(__name__)
ROOT = Path(__file__).resolve().parent
OWNER_MARKER = "fine-tune-shop/cuad/v1"
TABLES = {
    "CUAD_DOCUMENTS": {
        "key": "document_id",
        "columns": ("dataset_fingerprint", "document_id", "split", "record"),
    },
    "CUAD_EXAMPLES": {
        "key": "example_id",
        "columns": ("dataset_fingerprint", "example_id", "document_id", "split", "category", "prompt", "completion", "record"),
    },
}


"""
=== 2. Explicit configuration and allowed table identifiers ===
Require a named connection, existing namespace, role, and warehouse from environment.
Reject non-simple identifiers before quoting them, and allow only the declared
use-case table names. No account defaults or credential values are selected here.
"""
def config_from_environment() -> dict[str, str]:
    names = ("SNOWFLAKE_CONNECTION_NAME", "SNOWFLAKE_DATABASE", "SNOWFLAKE_SCHEMA", "SNOWFLAKE_ROLE", "SNOWFLAKE_WAREHOUSE")
    config = {name: os.environ.get(name, "") for name in names}
    missing = [name for name, value in config.items() if not value]
    if missing:
        raise ValueError("Set explicit Snowflake configuration: " + ", ".join(missing))
    # This small starter deliberately supports simple, unquoted identifiers only.
    for name in names[1:]:
        if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", config[name]):
            raise ValueError(f"{name} must be a simple unquoted Snowflake identifier.")
        config[name] = config[name].upper()
    return config


def table_fqn(config: dict, table: str) -> str:
    if table not in TABLES:
        raise ValueError("Table is outside this use case.")
    return ".".join(f'"{part}"' for part in (config["SNOWFLAKE_DATABASE"], config["SNOWFLAKE_SCHEMA"], table))


"""
=== 3. Named connection lifecycle ===
Open the connector's named connection with the explicitly validated execution context.
Authentication stays in its supported configuration/secret mechanisms, not this file.
The context manager closes the connection on success or failure; callers decide
when transactions commit or roll back, and importing the module never connects.
"""
@contextmanager
def connection():
    import snowflake.connector
    config = config_from_environment()
    # Named connections use the connector's standard connections.toml; no fallback.
    client = snowflake.connector.connect(
        connection_name=config["SNOWFLAKE_CONNECTION_NAME"],
        database=config["SNOWFLAKE_DATABASE"], schema=config["SNOWFLAKE_SCHEMA"],
        role=config["SNOWFLAKE_ROLE"], warehouse=config["SNOWFLAKE_WAREHOUSE"],
    )
    try:
        yield client, config
    finally:
        client.close()


"""
=== 4. Table marker and schema safety checks ===
Inspect only the requested table in the configured namespace before writing or DDL.
Missing tables may be allowed for initial setup/cleanup, but existing targets must
carry the expected marker, uppercase columns, compatible types, and NOT NULL flags.
Fail on mismatches rather than destructively replacing or repairing shared tables.
"""
def check_owned_table(cursor, config: dict, table: str, *, allow_missing: bool = False) -> bool:
    schema = ".".join(f'"{config[name]}"' for name in ("SNOWFLAKE_DATABASE", "SNOWFLAKE_SCHEMA"))
    cursor.execute("SHOW TABLES LIKE %s IN SCHEMA IDENTIFIER(%s)", (table, schema))
    names = [column[0].lower() for column in cursor.description]
    rows = [dict(zip(names, row)) for row in cursor.fetchall()]
    rows = [row for row in rows if row["name"] == table]
    if not rows:
        if allow_missing:
            return False
        raise ValueError(f"Missing {table}; run approved setup first.")
    if len(rows) != 1 or rows[0].get("comment") != OWNER_MARKER:
        raise ValueError(f"Refusing unmarked/shared table: {table}")
    cursor.execute("DESCRIBE TABLE IDENTIFIER(%s)", (table_fqn(config, table),))
    description_names = [column[0].lower() for column in cursor.description]
    columns = [dict(zip(description_names, row)) for row in cursor.fetchall()]
    expected = {column.upper() for column in TABLES[table]["columns"]}
    if {column["name"] for column in columns} != expected:
        raise ValueError(f"Unexpected schema for {table}; no destructive repair is attempted.")
    for column in columns:
        expected_type = "VARIANT" if column["name"] == "RECORD" else "VARCHAR"
        type_name = column["type"].split("(", 1)[0].upper()
        if type_name != expected_type or column["null?"] != "N":
            raise ValueError(f"Unexpected type/nullability for {table}.{column['name']}.")
    return True


"""
=== 5. SQL template rendering and statement execution ===
Replace the namespace token in repository-owned SQL with the validated quoted context.
Use the connector's statement parser rather than splitting SQL naively on semicolons.
Execute the resulting statements only through an explicit setup/cleanup caller;
rendering by itself neither creates objects nor verifies live account permissions.
"""
def render_sql(path: Path, config: dict) -> str:
    namespace = ".".join(f'"{config[name]}"' for name in ("SNOWFLAKE_DATABASE", "SNOWFLAKE_SCHEMA"))
    return path.read_text(encoding="utf-8").replace("{{namespace}}", namespace)


def execute_sql_file(cursor, path: Path, config: dict) -> None:
    from snowflake.connector.util_text import split_statements
    for statement, _ in split_statements(StringIO(render_sql(path, config))):
        if statement.strip():
            cursor.execute(statement)


"""
=== 6. Parameter-bound MERGE and transactional data loading ===
Build SQL from the fixed table contract and pass record JSON through a bound parameter.
Match by dataset fingerprint plus stable ID so different versions remain separate.
Check both targets before loading, write bounded batches in one transaction, and
commit only when row and distinct-ID counts match; any failure rolls both writes back.
Rerun safety assumes one loader at a time, not enforced unique keys or concurrency control.
"""
def merge_sql(table: str, config: dict) -> str:
    spec = TABLES[table]
    columns = spec["columns"]
    projection = ", ".join(
        "VALUE AS record" if column == "record" else f"VALUE:{column}::VARCHAR AS {column}"
        for column in columns
    )
    updates = ", ".join(f"target.{column} = source.{column}" for column in columns)
    values = ", ".join(f"source.{column}" for column in columns)
    return (
        f"MERGE INTO {table_fqn(config, table)} target "
        f"USING (SELECT {projection} FROM TABLE(FLATTEN(INPUT => PARSE_JSON(%s)))) source "
        f"ON target.dataset_fingerprint = source.dataset_fingerprint AND target.{spec['key']} = source.{spec['key']} "
        f"WHEN MATCHED THEN UPDATE SET {updates} "
        f"WHEN NOT MATCHED THEN INSERT ({', '.join(columns)}) VALUES ({values})"
    )


def load_records(documents: list[dict], examples: list[dict], manifest: dict) -> None:
    with connection() as (client, config), client.cursor() as cursor:
        for table in TABLES:
            check_owned_table(cursor, config, table)
        fingerprint = manifest["dataset_fingerprint"]
        client.autocommit(False)
        try:
            for table, records in (("CUAD_DOCUMENTS", documents), ("CUAD_EXAMPLES", examples)):
                for offset in range(0, len(records), 25):
                    cursor.execute(merge_sql(table, config), (json.dumps(records[offset:offset + 25], ensure_ascii=False),))
                cursor.execute(
                    f"SELECT COUNT(*), COUNT(DISTINCT {TABLES[table]['key']}) "
                    f"FROM {table_fqn(config, table)} WHERE dataset_fingerprint = %s", (fingerprint,),
                )
                if tuple(cursor.fetchone()) != (len(records), len(records)):
                    raise ValueError(f"Loaded {table} counts differ; rolling back both tables.")
            client.commit()
        except Exception:
            client.rollback()
            raise
        LOGGER.info("Loaded dataset %s into %s and %s", fingerprint, table_fqn(config, "CUAD_DOCUMENTS"), table_fqn(config, "CUAD_EXAMPLES"))


"""
=== 7. Setup/cleanup command routing and script entry point ===
Require explicit confirmation for cleanup because it drops all stored table versions.
Precheck every target before running either SQL file; verify schemas after setup.
No database, schema, warehouse, training pool, or endpoint is created by this runner.
Only direct script invocation dispatches these account operations.
"""
def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("setup", "cleanup"))
    parser.add_argument("--confirm", choices=("yes",), help="Required for irreversible table cleanup")
    args = parser.parse_args()
    if args.command == "cleanup" and args.confirm != "yes":
        parser.error("Cleanup drops both use-case tables and all stored versions; pass --confirm yes explicitly.")
    try:
        with connection() as (client, config), client.cursor() as cursor:
            # Check every target before any DDL. Missing targets are safe on initial setup/cleanup.
            for table in TABLES:
                check_owned_table(cursor, config, table, allow_missing=True)
            filename = "00_setup.sql" if args.command == "setup" else "99_cleanup.sql"
            execute_sql_file(cursor, ROOT / "sql" / filename, config)
            if args.command == "setup":
                for table in TABLES:
                    check_owned_table(cursor, config, table)
            LOGGER.info("Completed %s in %s.%s", args.command, config["SNOWFLAKE_DATABASE"], config["SNOWFLAKE_SCHEMA"])
    except (ValueError, OSError) as error:
        parser.exit(2, f"Error: {error}\n")


if __name__ == "__main__":
    main()