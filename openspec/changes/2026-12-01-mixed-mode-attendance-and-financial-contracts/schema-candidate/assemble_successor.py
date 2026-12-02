#!/usr/bin/env python3
"""Assemble the clean schema successor from the pinned baseline and SQL inputs.

This is a source tool only. It never connects to a database and does not
modify the canonical migration, schema lock, or permit. The generated SQL is
an unactivated review artifact under this directory.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from dataclasses import asdict, dataclass
from pathlib import Path


ROOT = Path(__file__).resolve().parents[4]
CANDIDATE_DIR = Path(__file__).resolve().parent
BASELINE = ROOT / "supabase/migrations/20261107000000_chesscoachpal_baseline.sql"
DEPENDENCIES = CANDIDATE_DIR / "source-dependencies.json"
EXPECTED_BASE_SHA256 = "19edeeb942d1979b01ec399218e03fc650b339d50f2f0c100dbc66fb9a218509"

# This order is the dependency order of the construction inputs. Additions
# that depend on the complete native ledger follow its relation and guard
# definitions; scheduling is after the new occurrence/attendance contract.
FRAGMENTS = (
    "relations.sql",
    "guards.sql",
    "context-agreements.sql",
    "credit-provenance.sql",
    "settlement-invariants.sql",
    "finance-writers.sql",
    "agreement-writers.sql",
    "credit-writers.sql",
    "teaching-writers.sql",
    "occurrence-posting.sql",
    "coverage-posting.sql",
    "period-posting.sql",
    "scheduling-writers.sql",
    "terms-review.sql",
    "provider-checkout.sql",
    "invoice-documents.sql",
    "teaching-corrections.sql",
    "portal-cancellation.sql",
    "restore-erasure.sql",
)

# These legacy authorities are intentionally absent from the target model.
# The remaining legacy call sites must have an explicit replacement rather
# than retaining an old writer or inventing a compatibility layer.
RETIRED_TABLES = frozenset({"payments"})
RETIRED_COLUMNS = frozenset(
    {
        "is_home_visit",
        "default_rate_cents",
        "travel_fee_cents",
        "slot_rate_cents",
        "rate_cents",
    }
)

DOLLAR_TAG = re.compile(r"\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$")
CREATE_TABLE = re.compile(
    r"^\s*CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"
    r'(?:(?:"?public"?)\s*\.\s*)?"?([A-Za-z_][A-Za-z_0-9]*)"?',
    re.IGNORECASE,
)
CREATE_FUNCTION = re.compile(
    r"^\s*CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+"
    r'(?:(?:"?public"?)\s*\.\s*)?"?([A-Za-z_][A-Za-z_0-9]*)"?',
    re.IGNORECASE,
)
CREATE_TYPE = re.compile(
    r'^\s*CREATE\s+TYPE\s+(?:(?:"?public"?)\s*\.\s*)?'
    r'"?([A-Za-z_][A-Za-z_0-9]*)"?',
    re.IGNORECASE,
)
PUBLIC_TABLE_REF = re.compile(
    r"\b(?:FROM|JOIN|UPDATE|REFERENCES|INSERT\s+INTO)\s+"
    r'(?:(?:"?public"?)\s*\.\s*)?"?([A-Za-z_][A-Za-z_0-9]*)"?',
    re.IGNORECASE,
)
PUBLIC_FUNCTION_REF = re.compile(
    r'(?:(?:"?public"?)\s*\.\s*)"?([A-Za-z_][A-Za-z_0-9]*)"?\s*\(',
    re.IGNORECASE,
)
PUBLIC_TYPE_REF = re.compile(
    r'(?:(?:"?public"?)\s*\.\s*)"?([A-Za-z_][A-Za-z_0-9]*)"?'
    r"(?=\s*(?:\[\])?(?:[,)\s]|%ROWTYPE))",
    re.IGNORECASE,
)
OLD_COLUMN_REF = re.compile(
    r"\b(" + "|".join(re.escape(name) for name in sorted(RETIRED_COLUMNS)) + r")\b",
    re.IGNORECASE,
)


class AssemblyError(Exception):
    """Raised when source cannot be assembled without guessing."""


@dataclass(frozen=True)
class Statement:
    source: str
    index: int
    first_line: int
    last_line: int
    sql: str


@dataclass
class Disposition:
    source: str
    index: int
    first_line: int
    last_line: int
    action: str
    reason: str
    sha256: str


def _skip_quoted(text: str, offset: int) -> int:
    """Return the index after a single-quoted SQL string."""
    i = offset + 1
    while i < len(text):
        if text[i] == "'":
            if i + 1 < len(text) and text[i + 1] == "'":
                i += 2
                continue
            return i + 1
        if text[i] == "\\" and i + 1 < len(text):
            i += 2
        else:
            i += 1
    raise AssemblyError("unterminated SQL string literal")


def split_statements(text: str, source: str) -> list[Statement]:
    """Split SQL at top-level semicolons, respecting comments and quotes."""
    statements: list[Statement] = []
    start = 0
    start_line: int | None = None
    line = 1
    i = 0
    block_depth = 0
    dollar_tag: str | None = None

    def add(end: int, end_line: int) -> None:
        nonlocal start, start_line
        sql = text[start:end]
        if sql.strip():
            statements.append(
                Statement(
                    source,
                    len(statements) + 1,
                    start_line if start_line is not None else end_line,
                    end_line,
                    sql,
                )
            )
        start = end
        start_line = None

    while i < len(text):
        ch = text[i]
        if ch == "\n":
            line += 1
            i += 1
            continue
        if block_depth:
            if text.startswith("/*", i):
                block_depth += 1
                i += 2
            elif text.startswith("*/", i):
                block_depth -= 1
                i += 2
            else:
                i += 1
            continue
        if dollar_tag:
            if text.startswith(dollar_tag, i):
                i += len(dollar_tag)
                dollar_tag = None
            else:
                i += 1
            continue
        if text.startswith("--", i):
            newline = text.find("\n", i)
            if newline < 0:
                i = len(text)
            else:
                i = newline
            continue
        if text.startswith("/*", i):
            block_depth = 1
            i += 2
            continue
        if start_line is None and not ch.isspace():
            start_line = line
        if ch == "'":
            i = _skip_quoted(text, i)
            continue
        if ch == '"':
            i += 1
            while i < len(text):
                if text[i] == '"':
                    if i + 1 < len(text) and text[i + 1] == '"':
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            continue
        if ch == "$":
            match = DOLLAR_TAG.match(text, i)
            if match:
                dollar_tag = match.group(0)
                i = match.end()
                continue
        if ch == ";":
            add(i + 1, line)
            i += 1
            continue
        i += 1

    if block_depth:
        raise AssemblyError(f"{source}: unterminated block comment")
    if dollar_tag:
        raise AssemblyError(f"{source}: unterminated dollar-quoted body")
    trailing = text[start:]
    if trailing.strip():
        statements.append(
            Statement(
                source,
                len(statements) + 1,
                start_line if start_line is not None else line,
                line,
                trailing,
            )
        )
    return statements


def without_comments_and_literals(sql: str) -> str:
    """Blank comments/literals while retaining token boundaries and newlines."""
    out = list(sql)
    i = 0
    block_depth = 0
    dollar_tag: str | None = None

    def blank(begin: int, end: int) -> None:
        for pos in range(begin, end):
            if out[pos] not in "\r\n":
                out[pos] = " "

    while i < len(sql):
        if block_depth:
            if sql.startswith("/*", i):
                block_depth += 1
                blank(i, i + 2)
                i += 2
            elif sql.startswith("*/", i):
                block_depth -= 1
                blank(i, i + 2)
                i += 2
            else:
                if sql[i] not in "\r\n":
                    out[i] = " "
                i += 1
            continue
        if dollar_tag and sql.startswith(dollar_tag, i):
            blank(i, i + len(dollar_tag))
            i += len(dollar_tag)
            dollar_tag = None
            continue
        if sql.startswith("--", i):
            end = sql.find("\n", i)
            if end < 0:
                blank(i, len(sql))
                break
            blank(i, end)
            i = end
            continue
        if sql.startswith("/*", i):
            block_depth = 1
            blank(i, i + 2)
            i += 2
            continue
        if sql[i] == "'":
            end = _skip_quoted(sql, i)
            blank(i, end)
            i = end
            continue
        if not dollar_tag and sql[i] == "$":
            match = DOLLAR_TAG.match(sql, i)
            if match:
                dollar_tag = match.group(0)
                blank(i, match.end())
                i = match.end()
                continue
        i += 1
    return "".join(out)


def _plain_statement(statement: Statement) -> str:
    return without_comments_and_literals(statement.sql).strip()


def _function_name(statement: Statement) -> str | None:
    match = CREATE_FUNCTION.match(_plain_statement(statement))
    return match.group(1).lower() if match else None


def _table_name(statement: Statement) -> str | None:
    match = CREATE_TABLE.match(_plain_statement(statement))
    return match.group(1).lower() if match else None


def _type_name(statement: Statement) -> str | None:
    match = CREATE_TYPE.match(_plain_statement(statement))
    return match.group(1).lower() if match else None


def _target_table(statement: Statement) -> str | None:
    sql = _plain_statement(statement)
    patterns = (
        r"^\s*ALTER\s+TABLE\s+(?:ONLY\s+)?(?:public\.)?([a-z_][a-z_0-9]*)",
        r"^\s*CREATE\s+(?:UNIQUE\s+)?INDEX\b.*?\bON\s+(?:public\.)?([a-z_][a-z_0-9]*)",
        r"^\s*CREATE\s+(?:CONSTRAINT\s+)?TRIGGER\b.*?\bON\s+(?:public\.)?([a-z_][a-z_0-9]*)",
        r"^\s*CREATE\s+POLICY\b.*?\bON\s+(?:public\.)?([a-z_][a-z_0-9]*)",
        r"^\s*(?:GRANT|REVOKE)\b.*?\bON\s+(?:TABLE\s+)?(?:public\.)?([a-z_][a-z_0-9]*)",
        r"^\s*COMMENT\s+ON\s+(?:TABLE|COLUMN)\s+(?:public\.)?([a-z_][a-z_0-9]*)",
        r"^\s*DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?([a-z_][a-z_0-9]*)",
    )
    for pattern in patterns:
        match = re.search(pattern, sql, re.IGNORECASE | re.DOTALL)
        if match:
            return match.group(1).lower()
    return None


def _disp(statement: Statement, action: str, reason: str) -> Disposition:
    return Disposition(
        statement.source,
        statement.index,
        statement.first_line,
        statement.last_line,
        action,
        reason,
        hashlib.sha256(statement.sql.encode("utf-8")).hexdigest(),
    )


def _read_sql(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except OSError as exc:
        raise AssemblyError(f"cannot read {path}: {exc}") from exc


def _inside_candidate(path: Path) -> bool:
    try:
        path.resolve().relative_to(CANDIDATE_DIR.resolve())
        return True
    except ValueError:
        return False


def _ordered_fragments() -> list[Statement]:
    result: list[Statement] = []
    for name in FRAGMENTS:
        path = CANDIDATE_DIR / name
        if not path.is_file():
            raise AssemblyError(f"required candidate source is missing: {name}")
        result.extend(split_statements(_read_sql(path), name))
    return result


def _validate_candidate_references(
    statements: list[Statement],
    known_tables: set[str],
    known_functions: set[str],
    known_types: set[str],
    retired_tables: set[str],
) -> list[str]:
    problems: list[str] = []
    for statement in statements:
        plain = _plain_statement(statement)
        if not plain:
            continue
        target = _target_table(statement)
        if target and target not in known_tables and target not in retired_tables:
            problems.append(
                f"{statement.source}:{statement.first_line}: unresolved DDL target relation {target}"
            )
        for match in PUBLIC_TABLE_REF.finditer(plain):
            name = match.group(1).lower()
            if name == "lateral":
                continue
            if plain[match.end() :].lstrip().startswith("(") and name not in known_tables:
                continue
            if name in retired_tables:
                problems.append(
                    f"{statement.source}:{statement.first_line}: candidate references retired table {name}"
                )
            elif name not in known_tables:
                problems.append(
                    f"{statement.source}:{statement.first_line}: unresolved relation reference {name}"
                )
        for match in PUBLIC_FUNCTION_REF.finditer(plain):
            name = match.group(1).lower()
            prefix = plain[max(0, match.start() - 12) : match.start()].lower()
            if "public." in prefix and name not in known_functions:
                problems.append(
                    f"{statement.source}:{statement.first_line}: unresolved public function reference {name}"
                )
        for match in PUBLIC_TYPE_REF.finditer(plain):
            name = match.group(1).lower()
            # Only names explicitly qualified as public types are considered.
            prefix = plain[max(0, match.start() - 12) : match.start()].lower()
            if "public." in prefix and name not in known_types and name not in known_tables:
                problems.append(
                    f"{statement.source}:{statement.first_line}: unresolved public type reference {name}"
                )
    return problems


def assemble(baseline_path: Path) -> tuple[str, dict[str, object]]:
    baseline_text = _read_sql(baseline_path)
    baseline_hash = hashlib.sha256(baseline_text.encode("utf-8")).hexdigest()
    if baseline_hash != EXPECTED_BASE_SHA256:
        raise AssemblyError(
            "pinned baseline digest mismatch: "
            f"expected {EXPECTED_BASE_SHA256}, got {baseline_hash}"
        )
    dependency_index = json.loads(_read_sql(DEPENDENCIES))
    if dependency_index.get("baseline_sha256") != EXPECTED_BASE_SHA256:
        raise AssemblyError("source dependency index does not pin the expected baseline")
    if dependency_index.get("baseline_lines") != len(baseline_text.splitlines()):
        raise AssemblyError("source dependency index line count does not match the baseline")

    base = split_statements(baseline_text, baseline_path.relative_to(ROOT).as_posix())
    candidate = _ordered_fragments()
    candidate_tables = {
        name for statement in candidate if (name := _table_name(statement))
    }
    candidate_functions = {
        name for statement in candidate if (name := _function_name(statement))
    }
    candidate_types = {name for statement in candidate if (name := _type_name(statement))}
    base_tables = {name for statement in base if (name := _table_name(statement))}
    base_functions = {name for statement in base if (name := _function_name(statement))}
    base_types = {name for statement in base if (name := _type_name(statement))}

    replaced_tables = candidate_tables & base_tables
    retired_tables = set(RETIRED_TABLES)
    replaced_functions = candidate_functions & base_functions
    replaced_types = candidate_types & base_types
    removed_tables = replaced_tables | retired_tables
    known_tables = (base_tables | candidate_tables) - retired_tables
    known_functions = base_functions | candidate_functions
    known_types = base_types | candidate_types

    output: list[str] = []
    dispositions: list[Disposition] = []
    skipped_table_objects: set[str] = set()
    unresolved: list[str] = []
    routine_dependencies = dependency_index.get("routines")
    if not isinstance(routine_dependencies, list):
        raise AssemblyError("source dependency index has no routine inventory")
    for item in routine_dependencies:
        if not isinstance(item, dict) or not isinstance(item.get("routine"), str):
            raise AssemblyError("source dependency index contains a malformed routine entry")
        name = item["routine"].lower()
        refs = item.get("references")
        if not isinstance(refs, list) or not all(isinstance(ref, str) for ref in refs):
            raise AssemblyError(f"source dependency entry for {name} has malformed references")
        affected = sorted({ref.lower() for ref in refs} & removed_tables)
        if affected and name not in replaced_functions:
            unresolved.append(
                f"baseline routine {name} (source line {item.get('line', '?')}) "
                f"references replaced relation(s) {', '.join(affected)} and has no exact replacement"
            )

    for statement in base:
        plain = _plain_statement(statement)
        table = _table_name(statement)
        function = _function_name(statement)
        type_name = _type_name(statement)
        target = _target_table(statement)

        if table in replaced_tables:
            dispositions.append(_disp(statement, "replace-table-definition", table or ""))
            skipped_table_objects.add(table or "")
            continue
        if table in retired_tables:
            dispositions.append(_disp(statement, "retire-table-definition", table or ""))
            skipped_table_objects.add(table or "")
            continue
        if target in removed_tables:
            dispositions.append(
                _disp(
                    statement,
                    "replace-table-dependent-ddl",
                    f"DDL targets replaced/retired relation {target}",
                )
            )
            continue
        if function in replaced_functions:
            dispositions.append(
                _disp(statement, "replace-function-definition", function or "")
            )
            continue
        if type_name in replaced_types:
            dispositions.append(_disp(statement, "replace-type-definition", type_name or ""))
            continue

        if plain and OLD_COLUMN_REF.search(plain):
            unresolved.append(
                f"{statement.source}:{statement.first_line}: retained statement references retired column "
                f"{OLD_COLUMN_REF.search(plain).group(1)}"
            )
        for match in PUBLIC_TABLE_REF.finditer(plain):
            name = match.group(1).lower()
            if name in removed_tables:
                unresolved.append(
                    f"{statement.source}:{statement.first_line}: retained statement references replaced/retired relation {name}"
                )
            elif name in replaced_tables and function is None:
                unresolved.append(
                    f"{statement.source}:{statement.first_line}: non-routine statement references replaced relation {name}; "
                    "its exact foreign-key/view dependency needs a disposition"
                )
        dispositions.append(_disp(statement, "preserve", "unaffected baseline statement"))
        output.append(statement.sql.rstrip() + "\n")

    if skipped_table_objects != removed_tables:
        missing = sorted(removed_tables - skipped_table_objects)
        # A retired relation may not exist on a future predecessor, so it is
        # allowed only when the exact table definition is absent.
        missing = [name for name in missing if name in base_tables]
        if missing:
            unresolved.append("no baseline table declaration found for: " + ", ".join(missing))

    # A same-name function is replaced as a complete bundle: function body,
    # ownership, comments and grants. Anything else with an unhandled legacy
    # column/table reference fails below rather than becoming an old writer.
    for statement in candidate:
        output.append(statement.sql.rstrip() + "\n")
        dispositions.append(_disp(statement, "insert-candidate", statement.source))

    all_output = "\n".join(output)
    assembled_statements = split_statements(all_output, "assembled-successor.sql")
    unresolved.extend(
        _validate_candidate_references(
            candidate,
            known_tables,
            known_functions,
            known_types,
            retired_tables,
        )
    )

    # Do not mistake function body tokens for table declarations, but do
    # reject unresolved legacy references in retained baseline source.
    retained = [
        statement
        for statement, disposition in zip(base, dispositions)
        if disposition.source == statement.source
        and disposition.action == "preserve"
    ]
    for statement in retained:
        plain = _plain_statement(statement)
        for match in PUBLIC_FUNCTION_REF.finditer(plain):
            name = match.group(1).lower()
            if name in replaced_functions:
                unresolved.append(
                    f"{statement.source}:{statement.first_line}: preserved statement invokes replaced function {name}"
                )

    # Ensure every baseline statement has exactly one disposition and every
    # candidate statement is represented in the audit manifest.
    base_dispositions = [
        item for item in dispositions if item.source == baseline_path.relative_to(ROOT).as_posix()
    ]
    candidate_dispositions = [item for item in dispositions if item.source not in {
        baseline_path.relative_to(ROOT).as_posix()
    }]
    if len(base_dispositions) != len(base) or len(candidate_dispositions) != len(candidate):
        unresolved.append("statement disposition count is incomplete")

    audit: dict[str, object] = {
        "format": 1,
        "baseline": baseline_path.relative_to(ROOT).as_posix(),
        "baseline_sha256": baseline_hash,
        "baseline_statements": len(base),
        "candidate_fragments": list(FRAGMENTS),
        "candidate_statements": len(candidate),
        "replacement_tables": sorted(replaced_tables),
        "retired_tables": sorted(retired_tables),
        "replacement_functions": sorted(replaced_functions),
        "replacement_types": sorted(replaced_types),
        "dispositions": [asdict(item) for item in dispositions],
        "unresolved": sorted(set(unresolved)),
    }
    if unresolved:
        return "", audit
    if not assembled_statements:
        raise AssemblyError("assembled successor is empty")
    return all_output, audit


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, default=BASELINE)
    parser.add_argument(
        "--output",
        type=Path,
        default=CANDIDATE_DIR / "assembled-successor.sql",
        help="review artifact path (must remain inside schema-candidate)",
    )
    parser.add_argument(
        "--dispositions",
        type=Path,
        default=CANDIDATE_DIR / "statement-dispositions.json",
        help="statement-level source audit path (must remain inside schema-candidate)",
    )
    args = parser.parse_args()
    if not _inside_candidate(args.output) or not _inside_candidate(args.dispositions):
        print("output and disposition paths must remain inside schema-candidate", file=sys.stderr)
        return 2
    if args.baseline.resolve() != BASELINE.resolve():
        print("baseline path is fixed to the canonical migration in this worktree", file=sys.stderr)
        return 2
    try:
        assembled, audit = assemble(args.baseline.resolve())
        args.dispositions.write_text(
            json.dumps(audit, indent=2, sort_keys=True) + "\n", encoding="utf-8"
        )
        if audit["unresolved"]:
            for problem in audit["unresolved"]:
                print(f"UNRESOLVED: {problem}", file=sys.stderr)
            print(
                "No successor SQL emitted; resolve each source disposition and rerun the assembler.",
                file=sys.stderr,
            )
            return 1
        args.output.write_text(assembled, encoding="utf-8")
    except (AssemblyError, OSError, json.JSONDecodeError, ValueError) as exc:
        print(f"schema successor assembly failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
