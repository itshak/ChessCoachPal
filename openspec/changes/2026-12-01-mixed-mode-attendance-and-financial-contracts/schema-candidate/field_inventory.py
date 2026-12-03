#!/usr/bin/env python3
"""Review the physical public-table and field delta of the inactive successor.

This is a deterministic source inventory, not a materialized catalog, semantic
disposition approval, or permission to change the canonical schema. Fail
closed on unhandled field/constraint ALTER operations. The statement-level
assembly review separately inventories routines, ACLs, triggers and indexes.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

from pglast import ast, parse_sql
from pglast.stream import RawStream

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BASE = ROOT / "supabase/migrations/20261107000000_chesscoachpal_baseline.sql"
DRAFT = HERE / "assembled-draft.sql"
OUTPUT = HERE / "field-inventory.json"


def sql(node):
    return RawStream()(node)


def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def table_key(node):
    if node.schemaname not in (None, "public"):
        return None
    return node.relname


def column_definition(node):
    constraints = [sql(c) for c in node.constraints or ()]
    return {
        "type": sql(node.typeName),
        "original_declaration": sql(node),
        "column_constraints": constraints,
        "explicit_not_null": node.is_not_null or any(
            c.contype.name in ("CONSTR_NOTNULL", "CONSTR_PRIMARY")
            for c in node.constraints or ()
        ),
        "altered_not_null": False,
    }


def add_constraint(table, node, table_name):
    definition = sql(node)
    if node.conname:
        key = node.conname
    elif node.contype.name == "CONSTR_UNIQUE":
        key = table_name + "_" + "_".join(k.sval for k in node.keys or ()) + "_key"
    elif node.contype.name == "CONSTR_PRIMARY":
        key = table_name + "_pkey"
    else:
        key = "unnamed:" + digest(definition)
    if key in table["constraints"]:
        raise ValueError("Duplicate table constraint: " + key)
    table["constraints"][key] = definition
    if node.contype.name == "CONSTR_PRIMARY":
        for field in node.keys or ():
            table["columns"][field.sval]["table_primary_key"] = True


def physical_tables(text):
    tables = {}
    for raw in parse_sql(text):
        stmt = raw.stmt
        if isinstance(stmt, ast.CreateStmt):
            key = table_key(stmt.relation)
            if key is None:
                continue
            if key in tables:
                raise ValueError("Duplicate CREATE TABLE " + key)
            table = {"columns": {}, "constraints": {}, "row_security_enabled": False}
            tables[key] = table
            for field in stmt.tableElts or ():
                if isinstance(field, ast.ColumnDef):
                    table["columns"][field.colname] = column_definition(field)
            for field in stmt.tableElts or ():
                if isinstance(field, ast.Constraint):
                    add_constraint(table, field, key)
                elif not isinstance(field, ast.ColumnDef):
                    raise ValueError("Unhandled CREATE TABLE element " + type(field).__name__)
        elif isinstance(stmt, ast.AlterTableStmt):
            key = table_key(stmt.relation)
            if key is None:
                continue
            if key not in tables:
                raise ValueError("ALTER references unknown public table " + key)
            table = tables[key]
            for cmd in stmt.cmds:
                kind = cmd.subtype.name
                if kind == "AT_AddColumn":
                    field = cmd.def_
                    if field.colname in table["columns"]:
                        raise ValueError("Duplicate ADD COLUMN " + key + "." + field.colname)
                    table["columns"][field.colname] = column_definition(field)
                elif kind == "AT_SetNotNull":
                    table["columns"][cmd.name]["altered_not_null"] = True
                elif kind == "AT_AddConstraint":
                    add_constraint(table, cmd.def_, key)
                elif kind == "AT_DropConstraint":
                    if cmd.name in table["constraints"]:
                        del table["constraints"][cmd.name]
                    else:
                        # PostgreSQL assigns names to simple inline CHECKs;
                        # resolve only an unambiguous conventional name.
                        matches = [(field, constraint)
                                   for field, definition in table["columns"].items()
                                   for constraint in definition["column_constraints"]
                                   if cmd.name == key + "_" + field + "_check"
                                   and constraint.startswith("CHECK ")]
                        if len(matches) == 1:
                            field, constraint = matches[0]
                            table["columns"][field]["column_constraints"].remove(constraint)
                        elif not matches and cmd.missing_ok:
                            pass
                        else:
                            raise ValueError("Unresolved DROP constraint " + key + "." + cmd.name)
                elif kind == "AT_EnableRowSecurity":
                    table["row_security_enabled"] = True
                elif kind == "AT_ChangeOwner":
                    pass  # Existing statement inventory records ownership.
                else:
                    raise ValueError("Unhandled public table ALTER " + key + ": " + kind)
        elif isinstance(stmt, ast.DropStmt) and stmt.removeType.name == "OBJECT_TABLE":
            for obj in stmt.objects or ():
                names = [x.sval for x in obj]
                if len(names) == 1 or names[-2] == "public":
                    del tables[names[-1]]
    return tables


def classify(old, new):
    if old is None:
        return "add"
    if new is None:
        return "drop"
    return "keep" if old == new else "replace"


def compare(old, new):
    changes = {}
    field_counts = Counter()
    table_counts = Counter()
    for name in sorted(old.keys() | new.keys()):
        before, after = old.get(name), new.get(name)
        old_fields = (before or {}).get("columns", {})
        new_fields = (after or {}).get("columns", {})
        disposition = classify(before, after)
        table_counts[disposition] += 1
        fields = {}
        for field in sorted(old_fields.keys() | new_fields.keys()):
            a, b = old_fields.get(field), new_fields.get(field)
            action = classify(a, b)
            field_counts[action] += 1
            fields[field] = {"action": action, "before": a, "after": b}
        changes[name] = {
            "action": disposition,
            "fields": fields,
            "constraints_before": (before or {}).get("constraints"),
            "constraints_after": (after or {}).get("constraints"),
            "row_security_before": (before or {}).get("row_security_enabled"),
            "row_security_after": (after or {}).get("row_security_enabled"),
        }
    return {
        "table_counts": dict(sorted(table_counts.items())),
        "field_counts": dict(sorted(field_counts.items())),
        "tables": changes,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail if committed review inventory is stale")
    args = parser.parse_args()
    before, after = BASE.read_text(), DRAFT.read_text()
    review = {
        "format": 1,
        "status": "static source delta; static constraint names and nullability require materialized catalog verification; semantic review required",
        "baseline_sha256": digest(before),
        "draft_sha256": digest(after),
        **compare(physical_tables(before), physical_tables(after)),
    }
    encoded = json.dumps(review, indent=2, ensure_ascii=False) + "\n"
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text() != encoded:
            raise SystemExit("Field inventory is stale; regenerate and review the complete delta")
    else:
        OUTPUT.write_text(encoded)
    print(json.dumps({k: v for k, v in review.items() if k != "tables"}, indent=2))


if __name__ == "__main__":
    main()
