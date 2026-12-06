#!/usr/bin/env python3
"""PostgreSQL-aware source assembly inventory and exact ordered-plan compiler.

Source construction only: no database connections, no tests, no schema-lock
changes. A candidate is emitted only from an explicit complete disposition
and order, including every original and construction statement. A proposed
classification is NOT authorization to remove an object.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
from collections import Counter
from pglast import ast, parse_sql, scan
from pglast.stream import RawStream
from pglast.visitors import Visitor

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BASE = ROOT / "supabase/migrations/20261107000000_chesscoachpal_baseline.sql"
BASE_HASH = "19edeeb942d1979b01ec399218e03fc650b339d50f2f0c100dbc66fb9a218509"
RETIRED_TABLES = {"payments"}
RETIRED_COLUMNS = {"default_rate_cents", "travel_fee_cents", "rate_cents", "slot_rate_cents",
    "is_home_visit", "subtotal_cents", "stripe_payment_intent_id", "stripe_checkout_session_id",
    "stripe_checkout_url", "paid_at", "payment_method"}

# Proposed replacement crosswalk. Entries identify actual construction
# functions, not proof that the old operation has full semantic coverage.
# Missing paths and changed signatures require integration review.
ROUTINE_REPLACEMENTS = {
    "chesscoachpal_snapshot_participants": ["ccp_coaching_freeze_roster"],
    "enforce_credit_package_immutability": ["ccp_coaching_immutable_guard"],
    "enforce_invoice_delete_rules": ["ccp_coaching_void_invoice_document"],
    "enforce_invoice_immutability": ["ccp_coaching_invoice_line_immutable"],
    "enforce_invoice_item_freeze": ["ccp_coaching_invoice_line_immutable"],
    "enforce_package_invoice_void": ["ccp_coaching_void_invoice_document"],
    "enforce_payment_rules": ["ccp_coaching_allocation_guard"],
    "reopen_underpaid_invoice": ["ccp_coaching_invoice_balance"],
    "ccp_session_schedule_guard": ["ccp_coaching_session_schedule_guard"],
    "ccp_teacher_ad_hoc_session_create_internal": ["ccp_coaching_create_schedule_session"],
    "ccp_invoice_draft_update": ["ccp_coaching_revise_invoice"],
    "ccp_teacher_session_commit": ["ccp_coaching_commit_lesson_observations"],
    "ccp_credit_package_create": ["ccp_coaching_create_credit_package"],
    "ccp_credit_redemption_return": ["ccp_coaching_reverse_participant_settlement"],
    "ccp_session_roster_correct": ["ccp_coaching_correct_roster"],
    "ccp_protect_credit_expiry_history": ["ccp_coaching_adjust_package"],
    "ccp_manual_payment_commit": ["ccp_coaching_record_receipt", "ccp_coaching_allocate_receipt"],
    "ccp_manual_payment_remove": ["ccp_coaching_reverse_finance"],
    "ccp_teacher_backup_restore": ["ccp_successor_teacher_backup_restore"],
    "ccp_invoice_void": ["ccp_coaching_void_invoice_document"],
    "ccp_invoice_send_claim": ["ccp_coaching_issue_invoice"],
    "ccp_invoice_checkout_claim": ["ccp_coaching_claim_verified_checkout"],
    "ccp_canonical_slot_materialize": ["ccp_coaching_materialize_occurrence"],
    "ccp_canonical_attendance_mutate": ["ccp_coaching_commit_lesson_observations", "ccp_coaching_clear_attendance"],
    "ccp_canonical_finance_line_guard": ["ccp_coaching_obligation_source_guard", "ccp_coaching_validate_participant_decisions"],
    "ccp_canonical_redemption_guard": ["ccp_coaching_validate_new_redemption"],
    "ccp_protect_canonical_financed_session": ["ccp_coaching_session_observation_guard"],
    "ccp_protect_canonical_financed_attendance": ["ccp_coaching_attendance_observation_guard"],
    "ccp_assert_verified_automatic_billing_source": ["ccp_coaching_billable_attendance"],
    "ccp_canonical_invoice_generation_commit": ["ccp_coaching_post_occurrence", "ccp_coaching_commit_coverage", "ccp_coaching_create_invoice_document"],
    "ccp_canonical_invoice_regenerate_atomic": ["ccp_coaching_revise_invoice"],
    "ccp_canonical_private_session_create": ["ccp_coaching_create_session", "ccp_coaching_commit_lesson_observations"],
    "ccp_canonical_slot_delete": ["ccp_coaching_split_series"],
    "ccp_canonical_slot_update": ["ccp_coaching_split_series", "ccp_coaching_change_occurrence"],
    "ccp_canonical_slot_create": ["ccp_coaching_create_series"],
    "ccp_backup_upsert_protected": ["ccp_successor_teacher_backup_restore"],
    "ccp_capture_cancellation_policy_snapshot": ["ccp_coaching_capture_cancellation_snapshot"],
    "ccp_audit_canonical_attendance": ["ccp_coaching_audit_attendance"],
    "ccp_teacher_completed_group_lesson_create": ["ccp_coaching_capture_completed_group"],
    "ccp_compensation_agreement_no_overlap": ["ccp_coaching_validate_agreement_version"],
    "ccp_payment_allocation_guard": ["ccp_coaching_allocation_guard"],
    "ccp_compensation_posted_history_guard": ["ccp_coaching_immutable_guard"],
    "ccp_financial_reversal_guard": ["ccp_coaching_reversal_guard"],
    "ccp_finance_record_payment": ["ccp_coaching_record_receipt"],
    "ccp_finance_allocate_payment": ["ccp_coaching_allocate_receipt"],
    "ccp_finance_reverse": ["ccp_coaching_reverse_finance"],
    "ccp_compensation_exact_sponsor_commit": ["ccp_coaching_save_agreement_version", "ccp_coaching_commit_terms_review"],
    "ccp_finance_post_obligation_scoped_internal": ["ccp_coaching_post_occurrence", "ccp_coaching_post_period"],
    "ccp_credit_adjustment_commit": ["ccp_coaching_adjust_package", "ccp_coaching_transfer_package_units", "ccp_coaching_record_package_refund"],
    "ccp_teacher_archived_lesson_recovery_commit": ["ccp_coaching_archived_student_recovery"],
    "ccp_lesson_slot_series_identity": ["ccp_coaching_slot_root_guard"],
    "ccp_lesson_slot_series_root": ["ccp_coaching_slot_root_guard"],
    "ccp_canonical_slot_real_start": ["ccp_coaching_rule_start"],
    "ccp_canonical_slot_cancel_unmaterialized": ["ccp_coaching_change_occurrence"],
    "ccp_canonical_slot_revoke_unmaterialized_cancellation": ["ccp_coaching_revoke_cancelled_occurrence"],
    "ccp_canonical_terminal_slot_split": ["ccp_coaching_split_series"],
    "ccp_canonical_slot_edit_scoped": ["ccp_coaching_preview_scoped_series", "ccp_coaching_commit_scoped_series", "ccp_coaching_split_series"],
    "ccp_canonical_reschedule_unmaterialized_slot": ["ccp_coaching_preview_occurrence_move", "ccp_coaching_commit_occurrence_move", "ccp_coaching_change_occurrence"],
    "ccp_teacher_completed_archived_recovery_commit": ["ccp_coaching_archived_student_recovery"],
    "ccp_teacher_daily_session_complete_with_material": ["ccp_coaching_daily_complete_with_material"],
    "ccp_session_amendment_capture": ["ccp_coaching_audit_session"],
    "ccp_private_series_compensation_commit": ["ccp_coaching_save_agreement_version"],
}

def digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()

def names(value) -> tuple[str, ...]:
    if value is None:
        return ()
    if isinstance(value, ast.RangeVar):
        return (value.schemaname or "public", value.relname)
    if isinstance(value, ast.ObjectWithArgs):
        return names(value.objname)
    if isinstance(value, tuple):
        return tuple(x.sval for x in value if isinstance(x, ast.String))
    return ()

class Refs(Visitor):
    def __init__(self):
        self.relations = set()
        self.functions = set()
        self.foreign_keys = []
    def visit_RangeVar(self, ancestors, node):
        if node.schemaname in (None, "public"):
            self.relations.add(node.relname)
    def visit_FuncCall(self, ancestors, node):
        n = names(node.funcname)
        if n:
            self.functions.add(n[-1])
    def visit_CreateTrigStmt(self, ancestors, node):
        n = names(node.funcname)
        if n:
            self.functions.add(n[-1])
    def visit_Constraint(self, ancestors, node):
        if node.pktable and node.pktable.schemaname in (None, "public"):
            self.foreign_keys.append({"table":node.pktable.relname,
                "referencing":list(names(node.fk_attrs)), "referenced":list(names(node.pk_attrs)),
                "name":node.conname})

def routine_body(node):
    if not isinstance(node, ast.CreateFunctionStmt):
        return ""
    for opt in node.options or ():
        if opt.defname == "as" and isinstance(opt.arg, tuple):
            return "\n".join(x.sval for x in opt.arg if isinstance(x, ast.String))
    return ""

def tokens(text):
    result = set()
    if text:
        for token in scan(text):
            if token.name in ("IDENT", "UIDENT"):
                result.add(text[token.start:token.end+1].strip('"').lower())
    return result

def targets(node):
    if isinstance(node, (ast.CreateStmt, ast.AlterTableStmt, ast.IndexStmt,
                         ast.CreateTrigStmt, ast.InsertStmt, ast.UpdateStmt)):
        return [("relation", ".".join(names(node.relation)))]
    if isinstance(node, ast.CreatePolicyStmt):
        return [("relation", ".".join(names(node.table)))]
    if isinstance(node, ast.CreateFunctionStmt):
        return [("function", ".".join(names(node.funcname)))]
    if isinstance(node, ast.GrantStmt):
        return [("function" if isinstance(x, ast.ObjectWithArgs) else "relation", ".".join(names(x)))
                for x in node.objects or () if names(x)]
    if isinstance(node, (ast.CommentStmt, ast.AlterOwnerStmt)):
        n = names(node.object)
        if n:
            object_type = node.objectType if isinstance(node, ast.AlterOwnerStmt) else node.objtype
            if object_type.name in ("OBJECT_COLUMN", "OBJECT_TRIGGER", "OBJECT_POLICY"):
                return [("relation", ".".join(n[:-1]))]
            return [("function" if object_type.name=="OBJECT_FUNCTION" else "relation", ".".join(n))]
    if isinstance(node, ast.DropStmt):
        result=[]
        for obj in node.objects or ():
            n=names(obj)
            if n:
                if node.removeType.name in ("OBJECT_TRIGGER","OBJECT_POLICY"):
                    result.append(("relation",".".join(n[:-1])))
                else:
                    result.append(("function" if node.removeType.name=="OBJECT_FUNCTION" else "object",".".join(n)))
        return result
    return []

def source_statements(path, key):
    text=path.read_text(encoding="utf-8")
    result=[]
    for index, raw in enumerate(parse_sql(text),1):
        n=raw.stmt
        start=raw.stmt_location
        end=start+raw.stmt_len if raw.stmt_len else len(text)
        sql=text[start:end].strip()
        if not sql:
            raise RuntimeError(f"empty AST source span: {key}:{index}")
        if sql.endswith(";"):
            sql=sql[:-1].rstrip()
        ref=Refs()
        ref(n)
        body=routine_body(n)
        body_tokens=tokens(body)
        code_tokens=tokens(RawStream()(n))
        result.append({"key":f"{key}:{index}","source":key,"index":index,
            "line":text.count("\n",0,start)+1,"sha256":digest(sql),
            "kind":type(n).__name__,"targets":targets(n),
            "relation_refs":sorted(ref.relations),"function_refs":sorted(ref.functions),
            "foreign_keys":ref.foreign_keys,"body_identifiers":sorted(body_tokens),
            "legacy_columns":sorted((body_tokens|code_tokens)&RETIRED_COLUMNS),
            "sql":sql})
    return result

def inventory():
    if digest(BASE.read_text(encoding="utf-8"))!=BASE_HASH:
        raise RuntimeError("canonical predecessor digest mismatch")
    source=[*source_statements(BASE,"baseline")]
    for path in sorted(HERE.glob("*.sql")):
        if path.name in ("assembled-successor.sql","assembled-draft.sql","synthetic-acceptance.sql"):
            continue
        source.extend(source_statements(path,path.name))
    candidates=[x for x in source if x["source"]!="baseline"]
    def declared(rows,kind,target):
        return {value.split(".")[-1] for x in rows if x["kind"]==kind
                for t,value in x["targets"] if t==target}
    replaced=declared(candidates,"CreateStmt","relation")
    old_tables=declared([x for x in source if x["source"]=="baseline"],"CreateStmt","relation")
    replaced &= old_tables
    candidate_functions=declared(candidates,"CreateFunctionStmt","function")
    affected=replaced|RETIRED_TABLES|{"slot_occurrence_exceptions"}
    mapped=set(ROUTINE_REPLACEMENTS)|candidate_functions
    for x in source:
        ref=set(x["relation_refs"])|set(x["body_identifiers"])
        funcs=set(x["function_refs"])|set(x["body_identifiers"])
        rel_targets={v.split(".")[-1] for t,v in x["targets"] if t=="relation"}
        fn_targets={v.split(".")[-1] for t,v in x["targets"] if t=="function"}
        x["affected_relations"]=sorted(ref&affected)
        x["legacy_routine_refs"]=sorted(funcs&mapped)
        x["proposed_replacements"]={f:ROUTINE_REPLACEMENTS[f] for f in sorted(fn_targets&ROUTINE_REPLACEMENTS.keys())}
        if x["source"]!="baseline":
            x["classification"]="candidate"
        elif rel_targets&(replaced|RETIRED_TABLES):
            x["classification"]="replace-relation-ddl-review"
        elif fn_targets&mapped:
            x["classification"]="replace-routine-or-acl-review"
        elif x["legacy_columns"] or ref&RETIRED_TABLES:
            x["classification"]="legacy-reference-rewrite-required"
        elif x["affected_relations"] or x["legacy_routine_refs"]:
            x["classification"]="dependent-review-required"
        else:
            x["classification"]="retain-proposed"
    return source

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory",type=Path)
    parser.add_argument("--plan",type=Path)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    source=inventory()
    if args.inventory:
        args.inventory.write_text(json.dumps({"format":1,"base_sha256":BASE_HASH,
            "counts":dict(Counter(x["classification"] for x in source)),
            "statements":[{k:v for k,v in x.items() if k not in ("sql","body_identifiers")} for x in source]},
            indent=2)+"\n",encoding="utf-8")
    print(json.dumps(dict(Counter(x["classification"] for x in source)),sort_keys=True))
    if args.plan is None:
        return
    if not args.output or args.output.resolve()!=(HERE/"assembled-successor.sql").resolve():
        raise RuntimeError("output must be the inactive candidate artifact, never canonical baseline")
    plan=json.loads(args.plan.read_text(encoding="utf-8"))
    if plan.get("format")!=1 or plan.get("base_sha256")!=BASE_HASH:
        raise RuntimeError("plan does not pin this source")
    # A complete plan is an explicit ordered list of exact sources, each
    # retained or omitted once. Source patches must be separate parsed
    # candidate statements, not untracked string rewrites.
    by_key={x["key"]:x for x in source}
    seen=set()
    output=[]
    for entry in plan["ordered_dispositions"]:
        key=entry["key"]
        if key not in by_key or key in seen or entry["sha256"]!=by_key[key]["sha256"]:
            raise RuntimeError(f"unknown, duplicate or changed source: {key}")
        seen.add(key)
        action=entry["action"]
        reason=entry.get("reason","").strip()
        if action=="emit":
            output.append(by_key[key]["sql"]+";")
        elif action!="omit" or not reason:
            raise RuntimeError(f"explicit disposition required: {key}")
        if by_key[key]["classification"] not in ("retain-proposed","candidate") and not reason:
            raise RuntimeError(f"review rationale required: {key}")
    if seen!=set(by_key):
        raise RuntimeError(f"incomplete plan, {len(set(by_key)-seen)} undisposed statements")
    assembled="\n\n".join(output)+"\n"
    parse_sql(assembled) # parse assembled source, never execute it
    args.output.write_text(assembled,encoding="utf-8")
    print(f"inactive candidate SHA256 {digest(assembled)}")
if __name__=="__main__":
    main()
