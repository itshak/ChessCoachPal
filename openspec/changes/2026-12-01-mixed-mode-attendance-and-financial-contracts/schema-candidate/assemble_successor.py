#!/usr/bin/env python3
"""Construct an inactive fresh-install successor from the pinned predecessor.

The predecessor remains the only active migration. This builder performs
actual relation replacement, not a drop/recreate migration or compatibility
layer. It preserves predecessor order for unrelated objects, creates the
new typed relations before dependent predecessor DDL, and installs new FKs
only after all parent keys exist. A construction draft is deliberately
distinct from an approved, testable canonical baseline.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path
from pglast import ast, enums, parse_sql
from pglast.stream import RawStream
from pglast.visitors import Visitor
from catalog_source_plan import BASE, BASE_HASH, ROUTINE_REPLACEMENTS, tokens, routine_body

HERE = Path(__file__).resolve().parent
FRAGMENTS = (
    "relations.sql", "guards.sql", "context-agreements.sql", "credit-provenance.sql",
    "settlement-invariants.sql", "finance-writers.sql", "agreement-writers.sql",
    "credit-writers.sql", "teaching-writers.sql", "occurrence-posting.sql",
    "coverage-posting.sql", "period-posting.sql", "scheduling-writers.sql",
    "terms-review.sql", "provider-checkout.sql", "invoice-documents.sql",
    "teaching-corrections.sql", "portal-cancellation.sql", "restore-erasure.sql",
    "read-models.sql", "default-writers.sql", "makeup-writers.sql",
    "lifecycle-integration.sql", "chapter-integration.sql", "invoice-draft-sources.sql", "invoice-delivery.sql",
)
RETIRED_TABLES = {"payments"}
# Retire only fields whose overlapping financial authority is replaced.
REMOVED_COLUMNS = {
    "students": {"default_rate_cents", "travel_fee_cents"},
    "teacher_settings": {"default_rate_cents", "travel_fee_cents", "duration_rate_cents",
        "rate_basis", "bill_attended", "bill_no_show", "bill_teacher_cancel",
        "bill_timely_student_cancel", "bill_late_student_cancel", "bill_makeup"},
}
LEGACY_COLUMNS = {"is_home_visit", "slot_rate_cents", "rate_cents", "default_rate_cents",
    "travel_fee_cents", "duration_rate_cents", "rate_basis", "subtotal_cents",
    "stripe_payment_intent_id", "stripe_checkout_session_id", "stripe_checkout_url",
    "source_private_series_id", "series_workplace_scope", "paid_at", "payment_method"}
# These are obsolete operation/trigger identities; the new writer is the
# sole authority. Retiring an operation is recorded as a source disposition
# and does not assert that the browser/MCP consumer has been migrated.
EXTRA_RETIRED = {
    "ccp_teacher_ad_hoc_session_create", "ccp_canonical_attendance_bulk_mutate",
    "ccp_session_attendance_write_guard", "ccp_completed_session_guard",
    "ccp_direct_session_enrollment_guard", "ccp_financial_ledger_append_only",
    "ccp_exact_sponsor_write_boundary", "ccp_sponsor_participant_review_guard",
    "ccp_assert_no_automatic_sponsor_source", "ccp_compensation_exact_session_guard",
    "ccp_private_series_compensation_boundary", "ccp_guard_private_series_provenance",
    "ccp_finance_post_obligation", "ccp_finance_post_private_series_obligation",
    "ccp_credit_package_expiry_event_guard", "ccp_credit_adjustment_preview",
    "ccp_invoice_generation_receipt", "ccp_invoice_regeneration_receipt",
    "ccp_finance_earning_summary", "ccp_finance_period_end_actuals",
}
EARLY_FUNCTIONS = {"ccp_coaching_location_valid", "ccp_coaching_duration_default_valid"}

def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()

def qname(n):
    if isinstance(n, ast.RangeVar):
        return (n.schemaname or "public", n.relname)
    if isinstance(n, ast.ObjectWithArgs):
        return qname(n.objname)
    if isinstance(n, tuple):
        return tuple(x.sval for x in n if isinstance(x, ast.String))
    return ()

def public_name(n):
    path=qname(n)
    return path[-1] if len(path)==2 and path[0]=="public" else None

def function_name(n):
    return public_name(n.funcname) if isinstance(n, ast.CreateFunctionStmt) else None

def render(n):
    return RawStream()(n).rstrip(";") + ";"

@dataclass
class Entry:
    source: str
    index: int
    line: int
    sql: str
    node: object
    @property
    def key(self):
        return f"{self.source}:{self.index}"

def entries(path, label):
    text=path.read_text(encoding="utf-8")
    result=[]
    for index, raw in enumerate(parse_sql(text),1):
        begin=raw.stmt_location
        end=begin+raw.stmt_len if raw.stmt_len else len(text)
        sql=text[begin:end].strip().rstrip(";").rstrip()+";"
        result.append(Entry(label,index,text.count("\n",0,begin)+1,sql,raw.stmt))
    return result

def table_target(n):
    if isinstance(n,(ast.CreateStmt,ast.AlterTableStmt,ast.IndexStmt,ast.CreateTrigStmt,ast.InsertStmt,ast.UpdateStmt)):
        return public_name(n.relation)
    if isinstance(n,ast.CreatePolicyStmt):
        return public_name(n.table)
    if isinstance(n,ast.CommentStmt) and n.objtype.name in ("OBJECT_TABLE","OBJECT_COLUMN","OBJECT_TRIGGER","OBJECT_POLICY"):
        path=qname(n.object)
        return path[1] if len(path)>=2 and path[0]=="public" else None
    if isinstance(n,ast.DropStmt) and n.removeType.name in ("OBJECT_TRIGGER","OBJECT_POLICY","OBJECT_TABLE"):
        paths=[qname(obj) for obj in n.objects or ()]
        if len(paths)==1 and len(paths[0])>=2 and paths[0][0]=="public":
            return paths[0][1]
    return None

def add_constraint(table, constraint):
    return ast.AlterTableStmt(
        relation=table,
        cmds=(ast.AlterTableCmd(subtype=enums.AlterTableType.AT_AddConstraint,def_=constraint),),
        objtype=enums.ObjectType.OBJECT_TABLE,
    )

def defer_column_fk(table, column, fks):
    keep=[]
    for c in column.constraints or ():
        if c.contype.name=="CONSTR_FOREIGN":
            c.fk_attrs=(ast.String(sval=column.colname),)
            fks.append(add_constraint(table,c))
        else:
            keep.append(c)
    column.constraints=tuple(keep) or None
    return column

def create_without_fks(n):
    fks=[]; keep=[]
    for elt in n.tableElts or ():
        if isinstance(elt,ast.Constraint) and elt.contype.name=="CONSTR_FOREIGN":
            fks.append(add_constraint(n.relation,elt))
        elif isinstance(elt,ast.ColumnDef):
            keep.append(defer_column_fk(n.relation,elt,fks))
        else:
            keep.append(elt)
    n.tableElts=tuple(keep)
    return n,fks

def alter_without_fks(n):
    fks=[]; keep=[]
    for c in n.cmds:
        if c.subtype.name=="AT_AddConstraint" and isinstance(c.def_,ast.Constraint) and c.def_.contype.name=="CONSTR_FOREIGN":
            fks.append(add_constraint(n.relation,c.def_))
        else:
            if c.subtype.name=="AT_AddColumn" and isinstance(c.def_,ast.ColumnDef):
                defer_column_fk(n.relation,c.def_,fks)
            keep.append(c)
    n.cmds=tuple(keep)
    return (n if keep else None),fks

def strip_columns(n,removed):
    keep=[]
    for e in n.tableElts or ():
        if isinstance(e,ast.ColumnDef) and e.colname in removed:
            continue
        if isinstance(e,ast.Constraint) and e.contype.name=="CONSTR_CHECK" and tokens(render(e))&removed:
            continue
        keep.append(e)
    n.tableElts=tuple(keep)
    return n

def retired_reference(n, retired, changed):
    if isinstance(n,ast.GrantStmt):
        return False
    if isinstance(n,ast.CreateFunctionStmt):
        return function_name(n) in retired
    if isinstance(n,ast.CreateTrigStmt):
        return public_name(n.funcname) in retired
    if isinstance(n,(ast.CommentStmt,ast.AlterOwnerStmt)):
        typ=n.objectType if isinstance(n,ast.AlterOwnerStmt) else n.objtype
        if typ.name=="OBJECT_FUNCTION":
            return public_name(n.object) in retired
    return False

def grant_filter(n, retired, changed):
    # Explicit object ACLs are filtered element-by-element: a predecessor
    # multi-table grant must not silently disappear for unrelated tables.
    if n.targtype.name!="ACL_TARGET_OBJECT":
        return n,False
    drop=retired if n.objtype.name in ("OBJECT_FUNCTION","OBJECT_PROCEDURE","OBJECT_ROUTINE") else changed if n.objtype.name=="OBJECT_TABLE" else set()
    keep=tuple(o for o in n.objects or () if public_name(o) not in drop)
    if len(keep)==len(n.objects or ()):
        return n,False
    n.objects=keep
    return (n if keep else None),True

class TableReferences(Visitor):
    def __init__(self):
        self.names=set()
    def visit_RangeVar(self,ancestors,node):
        if node.schemaname=="public":
            self.names.add(node.relname)

def compile_source():
    text=BASE.read_text(encoding="utf-8")
    if sha(text)!=BASE_HASH:
        raise RuntimeError("pinned predecessor digest changed")
    base=entries(BASE,"baseline")
    found={p.name for p in HERE.glob("*.sql") if p.name not in ("assembled-draft.sql","assembled-successor.sql","synthetic-acceptance.sql")}
    if found!=set(FRAGMENTS):
        raise RuntimeError(f"fragment inventory mismatch: extra={sorted(found-set(FRAGMENTS))} missing={sorted(set(FRAGMENTS)-found)}")
    candidate=[e for name in FRAGMENTS for e in entries(HERE/name,name)]
    replaced={table_target(e.node) for e in candidate if isinstance(e.node,ast.CreateStmt)}
    replaced&={table_target(e.node) for e in base if isinstance(e.node,ast.CreateStmt)}
    changed=replaced|RETIRED_TABLES
    replacements={function_name(e.node) for e in candidate if function_name(e.node)}
    retired=set(ROUTINE_REPLACEMENTS)|EXTRA_RETIRED|replacements
    # All source records are classified once; split FK emissions retain the
    # originating statement identity and exact source digest.
    dispositions={}
    early=[]; pre=[]; body=[]; late=[]; physical=[]; deferred=[]; routines=[]; guards=[]; final_assertions=[]
    blockers=[]
    def record(e,action,reason,emitted):
        if e.key in dispositions: raise RuntimeError(f"duplicate disposition {e.key}")
        dispositions[e.key]={"source":e.source,"index":e.index,"line":e.line,"source_sha256":sha(e.sql),
            "action":action,"reason":reason,"emitted":len(emitted)}
    def place(e,target,action,reason,sqls=None):
        parts=[e.sql] if sqls is None else sqls
        target.extend((e.key,s) for s in parts)
        record(e,action,reason,parts)
    def omit(e,reason):
        record(e,"omit",reason,[])
    # Candidate type declarations and the two pure typed checks precede
    # all new table definitions. Inline FKs must wait for parent key DDL.
    for e in candidate:
        n=e.node
        if isinstance(n,(ast.CreateEnumStmt,ast.CompositeTypeStmt)):
            place(e,early,"emit","typed contract before tables")
        elif function_name(n) in EARLY_FUNCTIONS:
            place(e,early,"emit","pure typed CHECK helper before table creation")
        elif isinstance(n,ast.CreateStmt):
            table,fks=create_without_fks(n)
            early.append((e.key,render(table)))
            deferred.extend((e.key,render(f)) for f in fks)
            record(e,"split","new table and deferred parent-key constraints",[table,*fks])
        elif isinstance(n,ast.AlterTableStmt):
            if all(c.subtype.name=="AT_EnableRowSecurity" for c in n.cmds):
                place(e,guards,"emit","new tenant RLS after physical DDL")
            else:
                stmt,fks=alter_without_fks(n)
                if stmt is not None: physical.append((e.key,render(stmt)))
                deferred.extend((e.key,render(f)) for f in fks)
                record(e,"split" if fks else "emit","physical amendments before FK checks",([stmt] if stmt else [])+fks)
        elif isinstance(n,(ast.IndexStmt,ast.DropStmt)):
            place(e,physical,"emit","physical index or explicit replaced index disposition")
        elif isinstance(n,ast.CreateFunctionStmt):
            place(e,routines,"emit","canonical writer/read contract after all row types exist")
        else:
            place(e,guards,"emit","canonical triggers and ACLs after all routine declarations")
    # Preserve predecessor's unrelated order. Its early schema/extension
    # creation is moved only when a candidate physical type requires it.
    for e in base:
        n=e.node; target=table_target(n)
        if isinstance(n,ast.CreateExtensionStmt) and n.extname=="btree_gist":
            place(e,pre,"move","GiST exclusion operator classes required by new recurrence")
            continue
        if isinstance(n,ast.CreateSchemaStmt) and n.schemaname=="extensions":
            place(e,pre,"move","extension schema before GiST extension")
            continue
        if isinstance(n,ast.GrantStmt):
            filtered,modified=grant_filter(n,retired,changed)
            if filtered is None:
                omit(e,"ACL on replaced relation or retired routine")
            elif modified:
                place(e,body,"rewrite","retain unrelated ACL objects",[render(filtered)])
            else:
                place(e,body,"retain","unrelated exact ACL")
            continue
        if target in changed:
            # Original generated schedule revision trigger is equivalent and
            # needed for all ordinary segment writes. Its generic helper is
            # retained; the candidate owns all other changed-relation guards.
            if isinstance(n,ast.CreateTrigStmt) and n.trigname=="ccp_lesson_slots_updated_at":
                place(e,late,"move","retain segment timestamp revision trigger")
            else:
                omit(e,"replaced relation definition, indexes, triggers or ACL: "+target)
            continue
        if retired_reference(n,retired,changed):
            omit(e,"replaced or retired routine declaration/ACL")
            continue
        if isinstance(n,ast.CreateStmt) and target in REMOVED_COLUMNS:
            place(e,body,"rewrite","remove superseded default rate/billability columns",[render(strip_columns(n,REMOVED_COLUMNS[target]))])
            continue
        if isinstance(n,ast.CommentStmt) and target in REMOVED_COLUMNS and n.objtype.name=="OBJECT_COLUMN":
            if qname(n.object)[-1] in REMOVED_COLUMNS[target]:
                omit(e,"comment on retired column")
                continue
        if isinstance(n,ast.DoStmt) and "chesscoachpal_snapshot_participants" in e.sql:
            place(e,final_assertions,"rewrite","preserve privilege assertions against successor roster trigger",
                [e.sql.replace("chesscoachpal_snapshot_participants()","ccp_coaching_freeze_roster()")])
            continue
        # Retained immutable/history triggers must recognize only the private
        # owner-scoped erasure context. Do not disable triggers or use a GUC.
        if isinstance(n,ast.CreateFunctionStmt) and function_name(n) in {
            "ccp_restrict_student_history_delete","ccp_restrict_workplace_unenroll",
            "ccp_personal_workplace_guard","ccp_report_publication_immutable_guard",
            "ccp_report_audience_immutable_guard","ccp_report_snapshot_immutable",
            "ccp_session_amendment_immutable","ccp_grant_immutable_guard",
            "ccp_audit_subscription_change","ccp_reject_immutable_event_change",
        }:
            guard="IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;"
            if function_name(n)=="ccp_reject_immutable_event_change":
                guard="IF TG_OP='DELETE' AND TG_TABLE_NAME IN ('account_usage_events','entitlement_audit_events') AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;"
            patched,count=re.subn(r'(?im)^([ \t]*)BEGIN[ \t]*
    # The extension schema must be created before its extension even when
    # they appeared in the reverse order in a historical dump.
    pre.sort(key=lambda item:0 if "CREATE SCHEMA" in item[1].upper() else 1)
    # All new relation names must exist before original dependent FKs. Keep
    # predecessor initial settings and public schema owner before injection.
    split=next(i for i,(_,s) in enumerate(body) if re.search(r'CREATE\s+TYPE\s+"?public"?\."?rsvp_status"?',s,re.I))
    sections=[("predecessor setup",body[:split]),("required extension",pre),
      ("typed successor relations",early),("retained predecessor",body[split:]),
      ("successor physical amendments",physical),("successor parent-key constraints",deferred),
      ("canonical routines",routines),("retained revision triggers",late),
      ("canonical tenant guards",guards),("privilege assertions",final_assertions)]
    all_sql=[]
    for title,items in sections:
        all_sql.append("-- === "+title+" ===")
        for key,s in items:
            all_sql.append("-- source: "+key+"\n"+s)
    # Source checks identify unresolved legacy bodies, not test results.
    declarations=set()
    tables=set()
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if isinstance(n,ast.CreateFunctionStmt): declarations.add(".".join(qname(n.funcname)))
        if isinstance(n,ast.CreateStmt): tables.add(".".join(qname(n.relation)))
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if not isinstance(n,ast.CreateFunctionStmt): continue
        f=".".join(qname(n.funcname)); content=routine_body(n)
        identifiers=tokens(content)
        missing=set(re.findall(r'\bpublic\.(ccp_[a-zA-Z0-9_]+|agent_coaching_mutate)\s*\(',content))-{
            k.split(".")[-1] for k in declarations|tables if k.startswith("public.")}
        if missing: blockers.append({"source":e.key,"routine":f,"reason":"unresolved canonical routine references","names":sorted(missing)})
        old=identifiers & LEGACY_COLUMNS
        if old: blockers.append({"source":e.key,"routine":f,"reason":"retired column identifier requires source review","names":sorted(old)})
        if re.search(r'\bpublic\."?payments"?\b',content):
            blockers.append({"source":e.key,"routine":f,"reason":"retired invoice payment authority"})
    # Existing review gates are intentionally not self-authorized by a
    # structural compiler. Incomplete runtime/security contracts are
    # explicit blockers rather than ignored or converted to stubs.
    blockers.extend([
      {"reason":"restore/erasure requires exact FK and trusted restore provenance reconciliation"},
      {"reason":"invoice draft promotion, trusted delivery and checkout integration require complete regression evidence"},
      {"reason":"all retained dependent routines and candidate PL/pgSQL bodies require semantic review"},
      {"reason":"exact generated types, required-object manifests and all browser/MCP callers remain unreconciled"},
    ])
    if len(dispositions)!=len(base)+len(candidate):
        raise RuntimeError("not every source statement has exactly one disposition")
    out="-- INACTIVE CONSTRUCTION DRAFT. NOT AN APPROVED BASELINE.\n-- Do not install, test against live data, or activate from this file.\n\n"+"\n\n".join(all_sql)+"\n"
    audit={"format":2,"baseline_sha256":BASE_HASH,"draft_sha256":sha(out),"baseline_statements":len(base),
        "candidate_statements":len(candidate),"replacement_tables":sorted(replaced),"retired_tables":sorted(RETIRED_TABLES),
        "dispositions":dispositions,"blockers":blockers}
    return out,audit

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--draft",action="store_true",help="emit inactive construction SQL with explicit blockers")
    args=parser.parse_args()
    out,audit=compile_source()
    (HERE/"assembly-review.json").write_text(json.dumps(audit,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in audit.items() if k!="dispositions"},indent=2))
    if not args.draft:
        raise SystemExit("Assembly is not authorized: resolve source and verification blockers before emitting an accepted successor.")
    (HERE/"assembled-draft.sql").write_text(out,encoding="utf-8")
if __name__=="__main__":
    main()
,lambda m:m.group(0)+"\n "+guard,e.sql,count=1)
            if count!=1:
                raise RuntimeError(f"Recovery guard anchor missing: {e.key}")
            place(e,body,"rewrite","allow only authorized transaction-bound account erasure",[patched])
            continue
        # Recovered domain rows already have their exact source identities.
        # Suppress only the normal creation of fresh default rows, not the
        # entitlement-state bootstrap or normal onboarding behavior.
        if isinstance(n,ast.CreateFunctionStmt) and function_name(n) in {
            "ccp_provision_personal_workplace","chesscoachpal_seed_chess_skills",
        }:
            guard="IF public.ccp_successor_recovery_active(NEW.id,'restore') THEN RETURN NEW; END IF;"
            patched,count=re.subn(r'(?im)^([ \t]*)BEGIN[ \t]*
    # The extension schema must be created before its extension even when
    # they appeared in the reverse order in a historical dump.
    pre.sort(key=lambda item:0 if "CREATE SCHEMA" in item[1].upper() else 1)
    # All new relation names must exist before original dependent FKs. Keep
    # predecessor initial settings and public schema owner before injection.
    split=next(i for i,(_,s) in enumerate(body) if re.search(r'CREATE\s+TYPE\s+"?public"?\."?rsvp_status"?',s,re.I))
    sections=[("predecessor setup",body[:split]),("required extension",pre),
      ("typed successor relations",early),("retained predecessor",body[split:]),
      ("successor physical amendments",physical),("successor parent-key constraints",deferred),
      ("canonical routines",routines),("retained revision triggers",late),
      ("canonical tenant guards",guards),("privilege assertions",final_assertions)]
    all_sql=[]
    for title,items in sections:
        all_sql.append("-- === "+title+" ===")
        for key,s in items:
            all_sql.append("-- source: "+key+"\n"+s)
    # Source checks identify unresolved legacy bodies, not test results.
    declarations=set()
    tables=set()
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if isinstance(n,ast.CreateFunctionStmt): declarations.add(".".join(qname(n.funcname)))
        if isinstance(n,ast.CreateStmt): tables.add(".".join(qname(n.relation)))
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if not isinstance(n,ast.CreateFunctionStmt): continue
        f=".".join(qname(n.funcname)); content=routine_body(n)
        identifiers=tokens(content)
        missing=set(re.findall(r'\bpublic\.(ccp_[a-zA-Z0-9_]+|agent_coaching_mutate)\s*\(',content))-{
            k.split(".")[-1] for k in declarations|tables if k.startswith("public.")}
        if missing: blockers.append({"source":e.key,"routine":f,"reason":"unresolved canonical routine references","names":sorted(missing)})
        old=identifiers & LEGACY_COLUMNS
        if old: blockers.append({"source":e.key,"routine":f,"reason":"retired column identifier requires source review","names":sorted(old)})
        if re.search(r'\bpublic\."?payments"?\b',content):
            blockers.append({"source":e.key,"routine":f,"reason":"retired invoice payment authority"})
    # Existing review gates are intentionally not self-authorized by a
    # structural compiler. Incomplete runtime/security contracts are
    # explicit blockers rather than ignored or converted to stubs.
    blockers.extend([
      {"reason":"restore/erasure requires exact FK and trusted restore provenance reconciliation"},
      {"reason":"invoice draft promotion, trusted delivery and checkout integration require complete regression evidence"},
      {"reason":"all retained dependent routines and candidate PL/pgSQL bodies require semantic review"},
      {"reason":"exact generated types, required-object manifests and all browser/MCP callers remain unreconciled"},
    ])
    if len(dispositions)!=len(base)+len(candidate):
        raise RuntimeError("not every source statement has exactly one disposition")
    out="-- INACTIVE CONSTRUCTION DRAFT. NOT AN APPROVED BASELINE.\n-- Do not install, test against live data, or activate from this file.\n\n"+"\n\n".join(all_sql)+"\n"
    audit={"format":2,"baseline_sha256":BASE_HASH,"draft_sha256":sha(out),"baseline_statements":len(base),
        "candidate_statements":len(candidate),"replacement_tables":sorted(replaced),"retired_tables":sorted(RETIRED_TABLES),
        "dispositions":dispositions,"blockers":blockers}
    return out,audit

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--draft",action="store_true",help="emit inactive construction SQL with explicit blockers")
    args=parser.parse_args()
    out,audit=compile_source()
    (HERE/"assembly-review.json").write_text(json.dumps(audit,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in audit.items() if k!="dispositions"},indent=2))
    if not args.draft:
        raise SystemExit("Assembly is not authorized: resolve source and verification blockers before emitting an accepted successor.")
    (HERE/"assembled-draft.sql").write_text(out,encoding="utf-8")
if __name__=="__main__":
    main()
,lambda m:m.group(0)+"\n "+guard,e.sql,count=1)
            if count!=1:
                raise RuntimeError(f"Restore bootstrap guard anchor missing: {e.key}")
            place(e,body,"rewrite","preserve recovered default identities instead of provisioning duplicates",[patched])
            continue
        if isinstance(n,ast.CreateFunctionStmt) and function_name(n) in {
            "ccp_workplace_enrollment_revision_guard","ccp_group_enrollment_period_guard",
            "ccp_chess_material_default_audit","ccp_rating_snapshot_request_cohort",
            "ccp_report_publish_entitlement_guard","ccp_online_rating_binding_epoch",
        }:
            guard="IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;"
            patched,count=re.subn(r'(?im)^([ \t]*)BEGIN[ \t]*
    # The extension schema must be created before its extension even when
    # they appeared in the reverse order in a historical dump.
    pre.sort(key=lambda item:0 if "CREATE SCHEMA" in item[1].upper() else 1)
    # All new relation names must exist before original dependent FKs. Keep
    # predecessor initial settings and public schema owner before injection.
    split=next(i for i,(_,s) in enumerate(body) if re.search(r'CREATE\s+TYPE\s+"?public"?\."?rsvp_status"?',s,re.I))
    sections=[("predecessor setup",body[:split]),("required extension",pre),
      ("typed successor relations",early),("retained predecessor",body[split:]),
      ("successor physical amendments",physical),("successor parent-key constraints",deferred),
      ("canonical routines",routines),("retained revision triggers",late),
      ("canonical tenant guards",guards),("privilege assertions",final_assertions)]
    all_sql=[]
    for title,items in sections:
        all_sql.append("-- === "+title+" ===")
        for key,s in items:
            all_sql.append("-- source: "+key+"\n"+s)
    # Source checks identify unresolved legacy bodies, not test results.
    declarations=set()
    tables=set()
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if isinstance(n,ast.CreateFunctionStmt): declarations.add(".".join(qname(n.funcname)))
        if isinstance(n,ast.CreateStmt): tables.add(".".join(qname(n.relation)))
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if not isinstance(n,ast.CreateFunctionStmt): continue
        f=".".join(qname(n.funcname)); content=routine_body(n)
        identifiers=tokens(content)
        missing=set(re.findall(r'\bpublic\.(ccp_[a-zA-Z0-9_]+|agent_coaching_mutate)\s*\(',content))-{
            k.split(".")[-1] for k in declarations|tables if k.startswith("public.")}
        if missing: blockers.append({"source":e.key,"routine":f,"reason":"unresolved canonical routine references","names":sorted(missing)})
        old=identifiers & LEGACY_COLUMNS
        if old: blockers.append({"source":e.key,"routine":f,"reason":"retired column identifier requires source review","names":sorted(old)})
        if re.search(r'\bpublic\."?payments"?\b',content):
            blockers.append({"source":e.key,"routine":f,"reason":"retired invoice payment authority"})
    # Existing review gates are intentionally not self-authorized by a
    # structural compiler. Incomplete runtime/security contracts are
    # explicit blockers rather than ignored or converted to stubs.
    blockers.extend([
      {"reason":"restore/erasure requires exact FK and trusted restore provenance reconciliation"},
      {"reason":"invoice draft promotion, trusted delivery and checkout integration require complete regression evidence"},
      {"reason":"all retained dependent routines and candidate PL/pgSQL bodies require semantic review"},
      {"reason":"exact generated types, required-object manifests and all browser/MCP callers remain unreconciled"},
    ])
    if len(dispositions)!=len(base)+len(candidate):
        raise RuntimeError("not every source statement has exactly one disposition")
    out="-- INACTIVE CONSTRUCTION DRAFT. NOT AN APPROVED BASELINE.\n-- Do not install, test against live data, or activate from this file.\n\n"+"\n\n".join(all_sql)+"\n"
    audit={"format":2,"baseline_sha256":BASE_HASH,"draft_sha256":sha(out),"baseline_statements":len(base),
        "candidate_statements":len(candidate),"replacement_tables":sorted(replaced),"retired_tables":sorted(RETIRED_TABLES),
        "dispositions":dispositions,"blockers":blockers}
    return out,audit

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--draft",action="store_true",help="emit inactive construction SQL with explicit blockers")
    args=parser.parse_args()
    out,audit=compile_source()
    (HERE/"assembly-review.json").write_text(json.dumps(audit,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in audit.items() if k!="dispositions"},indent=2))
    if not args.draft:
        raise SystemExit("Assembly is not authorized: resolve source and verification blockers before emitting an accepted successor.")
    (HERE/"assembled-draft.sql").write_text(out,encoding="utf-8")
if __name__=="__main__":
    main()
,lambda m:m.group(0)+"\n "+guard,e.sql,count=1)
            if count!=1:
                raise RuntimeError(f"Restore history guard anchor missing: {e.key}")
            if function_name(n)=="ccp_online_rating_binding_epoch":
                patched=patched.replace("NEW.online_rating_binding_epoch:=nextval(", "PERFORM pg_advisory_xact_lock(hashtextextended('ccp.rating-binding-epoch',0));\n  NEW.online_rating_binding_epoch:=nextval(")
            place(e,body,"rewrite","preserve exact recovered history and identities",[patched])
            continue
        if isinstance(n,ast.CreateFunctionStmt) and function_name(n)=="ccp_report_audience_scope_guard":
            guard="""IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN
 IF NOT EXISTS(SELECT 1 FROM public.report_publications p JOIN public.portal_access_grants g
  ON g.teacher_id=p.teacher_id
  WHERE p.teacher_id=NEW.teacher_id AND p.id=NEW.publication_id AND g.id=NEW.portal_grant_id
  AND (p.student_id IS NULL OR p.student_id=g.student_id)
  AND (p.workplace_id IS NULL OR p.workplace_id=g.workplace_id)
  AND 'shared_notes'=ANY(g.permissions)) THEN
  RAISE EXCEPTION 'RESTORED_REPORT_AUDIENCE_SCOPE_MISMATCH' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
 END IF;"""
            patched,count=re.subn(r'(?im)^([ \t]*)BEGIN[ \t]*
    # The extension schema must be created before its extension even when
    # they appeared in the reverse order in a historical dump.
    pre.sort(key=lambda item:0 if "CREATE SCHEMA" in item[1].upper() else 1)
    # All new relation names must exist before original dependent FKs. Keep
    # predecessor initial settings and public schema owner before injection.
    split=next(i for i,(_,s) in enumerate(body) if re.search(r'CREATE\s+TYPE\s+"?public"?\."?rsvp_status"?',s,re.I))
    sections=[("predecessor setup",body[:split]),("required extension",pre),
      ("typed successor relations",early),("retained predecessor",body[split:]),
      ("successor physical amendments",physical),("successor parent-key constraints",deferred),
      ("canonical routines",routines),("retained revision triggers",late),
      ("canonical tenant guards",guards),("privilege assertions",final_assertions)]
    all_sql=[]
    for title,items in sections:
        all_sql.append("-- === "+title+" ===")
        for key,s in items:
            all_sql.append("-- source: "+key+"\n"+s)
    # Source checks identify unresolved legacy bodies, not test results.
    declarations=set()
    tables=set()
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if isinstance(n,ast.CreateFunctionStmt): declarations.add(".".join(qname(n.funcname)))
        if isinstance(n,ast.CreateStmt): tables.add(".".join(qname(n.relation)))
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if not isinstance(n,ast.CreateFunctionStmt): continue
        f=".".join(qname(n.funcname)); content=routine_body(n)
        identifiers=tokens(content)
        missing=set(re.findall(r'\bpublic\.(ccp_[a-zA-Z0-9_]+|agent_coaching_mutate)\s*\(',content))-{
            k.split(".")[-1] for k in declarations|tables if k.startswith("public.")}
        if missing: blockers.append({"source":e.key,"routine":f,"reason":"unresolved canonical routine references","names":sorted(missing)})
        old=identifiers & LEGACY_COLUMNS
        if old: blockers.append({"source":e.key,"routine":f,"reason":"retired column identifier requires source review","names":sorted(old)})
        if re.search(r'\bpublic\."?payments"?\b',content):
            blockers.append({"source":e.key,"routine":f,"reason":"retired invoice payment authority"})
    # Existing review gates are intentionally not self-authorized by a
    # structural compiler. Incomplete runtime/security contracts are
    # explicit blockers rather than ignored or converted to stubs.
    blockers.extend([
      {"reason":"restore/erasure requires exact FK and trusted restore provenance reconciliation"},
      {"reason":"invoice draft promotion, trusted delivery and checkout integration require complete regression evidence"},
      {"reason":"all retained dependent routines and candidate PL/pgSQL bodies require semantic review"},
      {"reason":"exact generated types, required-object manifests and all browser/MCP callers remain unreconciled"},
    ])
    if len(dispositions)!=len(base)+len(candidate):
        raise RuntimeError("not every source statement has exactly one disposition")
    out="-- INACTIVE CONSTRUCTION DRAFT. NOT AN APPROVED BASELINE.\n-- Do not install, test against live data, or activate from this file.\n\n"+"\n\n".join(all_sql)+"\n"
    audit={"format":2,"baseline_sha256":BASE_HASH,"draft_sha256":sha(out),"baseline_statements":len(base),
        "candidate_statements":len(candidate),"replacement_tables":sorted(replaced),"retired_tables":sorted(RETIRED_TABLES),
        "dispositions":dispositions,"blockers":blockers}
    return out,audit

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--draft",action="store_true",help="emit inactive construction SQL with explicit blockers")
    args=parser.parse_args()
    out,audit=compile_source()
    (HERE/"assembly-review.json").write_text(json.dumps(audit,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in audit.items() if k!="dispositions"},indent=2))
    if not args.draft:
        raise SystemExit("Assembly is not authorized: resolve source and verification blockers before emitting an accepted successor.")
    (HERE/"assembled-draft.sql").write_text(out,encoding="utf-8")
if __name__=="__main__":
    main()
,lambda m:m.group(0)+"\n "+guard,e.sql,count=1)
            if count!=1:
                raise RuntimeError(f"Restore audience guard anchor missing: {e.key}")
            place(e,body,"rewrite","retain historical audience without reissuing portal access",[patched])
            continue
        place(e,body,"retain","unrelated predecessor statement; dependent bodies require review where reported")
    # The extension schema must be created before its extension even when
    # they appeared in the reverse order in a historical dump.
    pre.sort(key=lambda item:0 if "CREATE SCHEMA" in item[1].upper() else 1)
    # All new relation names must exist before original dependent FKs. Keep
    # predecessor initial settings and public schema owner before injection.
    split=next(i for i,(_,s) in enumerate(body) if re.search(r'CREATE\s+TYPE\s+"?public"?\."?rsvp_status"?',s,re.I))
    sections=[("predecessor setup",body[:split]),("required extension",pre),
      ("typed successor relations",early),("retained predecessor",body[split:]),
      ("successor physical amendments",physical),("successor parent-key constraints",deferred),
      ("canonical routines",routines),("retained revision triggers",late),
      ("canonical tenant guards",guards),("privilege assertions",final_assertions)]
    all_sql=[]
    for title,items in sections:
        all_sql.append("-- === "+title+" ===")
        for key,s in items:
            all_sql.append("-- source: "+key+"\n"+s)
    # Source checks identify unresolved legacy bodies, not test results.
    declarations=set()
    tables=set()
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if isinstance(n,ast.CreateFunctionStmt): declarations.add(".".join(qname(n.funcname)))
        if isinstance(n,ast.CreateStmt): tables.add(".".join(qname(n.relation)))
    for e in [*base,*candidate]:
        if dispositions[e.key]["action"]=="omit": continue
        n=e.node
        if not isinstance(n,ast.CreateFunctionStmt): continue
        f=".".join(qname(n.funcname)); content=routine_body(n)
        identifiers=tokens(content)
        missing=set(re.findall(r'\bpublic\.(ccp_[a-zA-Z0-9_]+|agent_coaching_mutate)\s*\(',content))-{
            k.split(".")[-1] for k in declarations|tables if k.startswith("public.")}
        if missing: blockers.append({"source":e.key,"routine":f,"reason":"unresolved canonical routine references","names":sorted(missing)})
        old=identifiers & LEGACY_COLUMNS
        if old: blockers.append({"source":e.key,"routine":f,"reason":"retired column identifier requires source review","names":sorted(old)})
        if re.search(r'\bpublic\."?payments"?\b',content):
            blockers.append({"source":e.key,"routine":f,"reason":"retired invoice payment authority"})
    # Existing review gates are intentionally not self-authorized by a
    # structural compiler. Incomplete runtime/security contracts are
    # explicit blockers rather than ignored or converted to stubs.
    blockers.extend([
      {"reason":"restore/erasure requires exact FK and trusted restore provenance reconciliation"},
      {"reason":"invoice draft promotion, trusted delivery and checkout integration require complete regression evidence"},
      {"reason":"all retained dependent routines and candidate PL/pgSQL bodies require semantic review"},
      {"reason":"exact generated types, required-object manifests and all browser/MCP callers remain unreconciled"},
    ])
    if len(dispositions)!=len(base)+len(candidate):
        raise RuntimeError("not every source statement has exactly one disposition")
    out="-- INACTIVE CONSTRUCTION DRAFT. NOT AN APPROVED BASELINE.\n-- Do not install, test against live data, or activate from this file.\n\n"+"\n\n".join(all_sql)+"\n"
    audit={"format":2,"baseline_sha256":BASE_HASH,"draft_sha256":sha(out),"baseline_statements":len(base),
        "candidate_statements":len(candidate),"replacement_tables":sorted(replaced),"retired_tables":sorted(RETIRED_TABLES),
        "dispositions":dispositions,"blockers":blockers}
    return out,audit

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--draft",action="store_true",help="emit inactive construction SQL with explicit blockers")
    args=parser.parse_args()
    out,audit=compile_source()
    (HERE/"assembly-review.json").write_text(json.dumps(audit,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in audit.items() if k!="dispositions"},indent=2))
    if not args.draft:
        raise SystemExit("Assembly is not authorized: resolve source and verification blockers before emitting an accepted successor.")
    (HERE/"assembled-draft.sql").write_text(out,encoding="utf-8")
if __name__=="__main__":
    main()
