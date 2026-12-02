-- Clean-successor exact account backup, trusted restore, and erasure contracts.
-- Construction input only: assemble after relations.sql, guards.sql,
-- credit-provenance.sql, teaching-writers.sql, and provider-checkout.sql.
-- This file is not a migration and must not be installed by itself.
--
-- The exported table allowlist is intentionally closed. It excludes platform
-- subscription/provider state, auth.users, credentials, operational command
-- receipts, and binary Storage objects. Secret/token fields are omitted.
-- The service which invokes restore MUST authenticate the same owner and
-- obtain explicit confirmation; SQL also binds the backup owner and every
-- persisted row to that exact UUID. There is no cross-owner ID translation.

CREATE FUNCTION public.ccp_successor_backup_tables()
RETURNS text[] LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog AS $backup_tables$
 SELECT ARRAY[
  'teacher_settings','contacts','students','student_contacts','billing_accounts',
  'workplaces','ccp_historical_attendance_evidence','class_groups',
  'workplace_enrollments','group_enrollments','student_billing_assignments',
  'teacher_study_preferences','chess_skill_categories','skill_dimensions',
  'chess_observations','skill_assessments','student_federation_memberships',
  'events','event_students','portal_access_grants','portal_event_invitations',
  'learning_materials','chess_games','chess_puzzles','chess_drills',
  'chess_study_chapters','learning_material_relations',
  'material_library_collections','material_library_memberships','material_links',
  'material_teaching_evidence','training_assignments','assignment_attempts',
  'assignment_reviews','student_training_plans','student_training_plan_revisions',
  'lesson_slots','teaching_sessions','session_participants','session_attendance',
  'session_notes','compensation_agreements','compensation_agreement_versions',
  'compensation_version_closures','compensation_agreement_components',
  'session_financial_terms_snapshots','invoices','credit_packages',
  'financial_obligations','received_payments','payment_allocations',
  'financial_reversals','compensation_revenue_evidence','invoice_items',
  'participant_financial_decisions','participant_financial_decision_reversals',
  'credit_redemptions','credit_redemption_returns','credit_adjustment_events',
  'credit_entitlement_lots','credit_entitlement_lot_debits',
  'invoice_delivery_claims','invoice_draft_sources','invoice_document_revisions','invoice_checkout_attempts','event_email_deliveries',
 'ccp_session_attendance_audit','ccp_session_note_audit','chess_material_defaults','chess_material_default_history',
 'material_library_state','report_publications','report_publication_audiences','report_publication_snapshots',
 'session_amendment_events','session_roster_corrections','slot_occurrence_exceptions','student_chess_profile_history',
 'student_rating_snapshots','rating_snapshot_request_claims','teacher_study_chapter_index'
 ]::text[]
$backup_tables$;
REVOKE ALL ON FUNCTION public.ccp_successor_backup_tables() FROM PUBLIC,anon,authenticated,service_role;


-- Private recovery context; a custom GUC alone must never authorize deletion.
CREATE TABLE public.ccp_successor_recovery_contexts (
 teacher_id uuid NOT NULL, transaction_id text NOT NULL,
 operation text NOT NULL CHECK(operation IN ('restore','erase')),
 PRIMARY KEY(teacher_id,transaction_id)
);
ALTER TABLE public.ccp_successor_recovery_contexts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ccp_successor_recovery_contexts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.ccp_successor_recovery_active(p_owner uuid,p_operation text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp
AS $recovery_active$
 SELECT coalesce(current_setting('role',true)='service_role' AND auth.role()='service_role'
  AND EXISTS(SELECT 1 FROM public.ccp_successor_recovery_contexts c
    WHERE c.teacher_id=p_owner AND c.operation=p_operation
    AND c.transaction_id=pg_current_xact_id_if_assigned()::text),false)
$recovery_active$;
REVOKE ALL ON FUNCTION public.ccp_successor_recovery_active(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_successor_recovery_active(uuid,text) TO authenticated,service_role;

CREATE FUNCTION public.ccp_successor_erasure_tables()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp
AS $erase_tables$
 SELECT ARRAY(SELECT DISTINCT t FROM unnest(public.ccp_successor_backup_tables()||ARRAY[
 'agent_tool_receipts','ccp_event_request_receipts','ccp_session_attendance_audit',
 'ccp_session_note_audit','ccp_student_create_receipts','chess_material_defaults',
 'chess_material_default_history','learning_material_edit_receipts','learning_material_lifecycle_receipts',
 'learning_material_relation_receipts','material_library_receipts','material_library_state',
 'rating_snapshot_request_claims','report_publications','report_publication_audiences','report_publication_snapshots',
 'session_amendment_events','session_roster_corrections','skill_assessment_write_receipts',
 'skill_dimension_create_receipts','slot_occurrence_exceptions','student_chess_profile_history',
 'student_rating_snapshots','student_training_plan_receipts','teacher_study_chapter_index',
 'account_usage_events','account_usage_periods','agent_oauth_codes','agent_oauth_grants',
 'ccp_credit_redemption_return_receipts','ccp_delivery_outbox','ccp_historical_import_stages',
 'entitlement_audit_events','lichess_puzzle_publications','lichess_puzzle_series','notifications',
 'platform_billing_customers','platform_subscriptions','push_subscriptions',
 'student_rating_refresh_jobs','student_rating_refresh_receipts','student_rating_sync_consents',
 'teacher_backup_import_receipts','teacher_entitlement_grants','teacher_lichess_connection_events',
 'teacher_lichess_connections','teacher_spreadsheet_import_receipts']::text[]) t ORDER BY t)
$erase_tables$;
REVOKE ALL ON FUNCTION public.ccp_successor_erasure_tables() FROM PUBLIC,anon,authenticated,service_role;

-- Only classified relations may be mutated. Order the explicit scope using
-- actual immediate FK edges; deferrable NO ACTION edges remain checked.
CREATE FUNCTION public.ccp_successor_recovery_order(p_tables text[],p_delete boolean)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp
AS $recovery_order$
DECLARE remaining text[]:=p_tables; ordered text[]:=ARRAY[]::text[];
 candidate text; v_rel oid; blocked boolean;
BEGIN
 IF p_tables IS NULL OR cardinality(p_tables)=0 OR
  (SELECT count(DISTINCT t) FROM unnest(p_tables) t)<>cardinality(p_tables) OR
  EXISTS(SELECT 1 FROM unnest(p_tables) t WHERE NOT t=ANY(public.ccp_successor_erasure_tables())) THEN
  RAISE EXCEPTION 'RECOVERY_RELATION_SET_INVALID' USING ERRCODE='22023';
 END IF;
 FOREACH candidate IN ARRAY remaining LOOP
  IF to_regclass(format('public.%I',candidate)) IS NULL THEN
   RAISE EXCEPTION 'RECOVERY_RELATION_MISSING:%',candidate USING ERRCODE='55000';
  END IF;
 END LOOP;
 WHILE cardinality(remaining)>0 LOOP
  blocked:=true;
  FOR candidate IN SELECT t FROM unnest(remaining) t ORDER BY t LOOP
   v_rel:=to_regclass(format('public.%I',candidate));
   IF NOT EXISTS(SELECT 1 FROM pg_constraint c
    JOIN pg_class cl ON cl.oid=CASE WHEN p_delete THEN c.conrelid ELSE c.confrelid END
    JOIN pg_namespace ns ON ns.oid=cl.relnamespace
    WHERE c.contype='f' AND c.conrelid<>c.confrelid
    AND CASE WHEN p_delete THEN c.confrelid ELSE c.conrelid END=v_rel
    AND ns.nspname='public' AND cl.relname::text=ANY(remaining)
    AND (NOT c.condeferrable OR (p_delete AND c.confdeltype='r'))) THEN
    ordered:=array_append(ordered,candidate);
    remaining:=array_remove(remaining,candidate);
    blocked:=false; EXIT;
   END IF;
  END LOOP;
  IF blocked THEN RAISE EXCEPTION 'RECOVERY_IMMEDIATE_FK_CYCLE:%',remaining USING ERRCODE='55000'; END IF;
 END LOOP;
 RETURN ordered;
END;
$recovery_order$;
REVOKE ALL ON FUNCTION public.ccp_successor_recovery_order(text[],boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_successor_check_parent_scope(p_owner uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp
AS $parent_scope$
BEGIN
 IF EXISTS(SELECT 1 FROM public.event_students r JOIN public.events e ON e.id=r.event_id
  JOIN public.students s ON s.id=r.student_id WHERE (e.teacher_id=p_owner OR s.teacher_id=p_owner)
  AND e.teacher_id IS DISTINCT FROM s.teacher_id)
 OR EXISTS(SELECT 1 FROM public.skill_assessments r JOIN public.skill_dimensions d ON d.id=r.dimension_id
  JOIN public.students s ON s.id=r.student_id WHERE (d.teacher_id=p_owner OR s.teacher_id=p_owner)
  AND d.teacher_id IS DISTINCT FROM s.teacher_id) THEN
  RAISE EXCEPTION 'RECOVERY_CROSS_OWNER_PARENT' USING ERRCODE='42501';
 END IF;
END;
$parent_scope$;
REVOKE ALL ON FUNCTION public.ccp_successor_check_parent_scope(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_successor_delete_owner_rows(p_table text,p_owner uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $delete_rows$
DECLARE n integer;
BEGIN
 IF NOT public.ccp_successor_recovery_active(p_owner,'erase')
 OR NOT p_table=ANY(public.ccp_successor_erasure_tables()) THEN
  RAISE EXCEPTION 'RECOVERY_DELETE_NOT_AUTHORIZED' USING ERRCODE='42501';
 END IF;
 IF p_table='event_students' THEN
  DELETE FROM public.event_students r USING public.events e,public.students s
  WHERE r.event_id=e.id AND r.student_id=s.id AND e.teacher_id=p_owner AND s.teacher_id=p_owner;
 ELSIF p_table='skill_assessments' THEN
  DELETE FROM public.skill_assessments r USING public.skill_dimensions d,public.students s
  WHERE r.dimension_id=d.id AND r.student_id=s.id AND d.teacher_id=p_owner AND s.teacher_id=p_owner;
 ELSE
  EXECUTE format('DELETE FROM public.%I WHERE teacher_id=$1',p_table) USING p_owner;
 END IF;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END;
$delete_rows$;
REVOKE ALL ON FUNCTION public.ccp_successor_delete_owner_rows(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE public.ccp_successor_backup_restore_receipts (
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 result jsonb NOT NULL CHECK(jsonb_typeof(result)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(teacher_id,digest)
);
ALTER TABLE public.ccp_successor_backup_restore_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ccp_successor_backup_restore_receipts
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_successor_backup_row_check(
 p_table text,p_rows jsonb,p_owner uuid,p_tables jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $backup_row_check$
DECLARE
 v_row jsonb;
 v_actual text[];
 v_expected text[];
 v_rel oid;
 v_omitted text[]:=ARRAY[]::text[];
BEGIN
 IF p_table<>ALL(public.ccp_successor_backup_tables()) OR p_owner IS NULL
  OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'BACKUP_RELATION_INVALID' USING ERRCODE='22023';
 END IF;
 v_rel:=to_regclass(format('public.%I',p_table));
 IF v_rel IS NULL THEN RAISE EXCEPTION 'BACKUP_SCHEMA_INCOMPLETE:%',p_table USING ERRCODE='55000'; END IF;
 IF p_table='teacher_settings' THEN
  v_omitted:=ARRAY['stripe_secret_key','stripe_publishable_key','stripe_webhook_secret','ai_api_key'];
 ELSIF p_table='portal_access_grants' THEN
  v_omitted:=ARRAY['token_digest','issued_at'];
 END IF;
 SELECT array_agg(a.attname::text ORDER BY a.attname::text)
 INTO v_expected FROM pg_attribute a
 WHERE a.attrelid=v_rel AND a.attnum>0 AND NOT a.attisdropped
   AND NOT (a.attname::text=ANY(v_omitted));
 IF v_expected IS NULL OR (p_table NOT IN ('event_students','skill_assessments')
  AND NOT ('teacher_id'=ANY(v_expected))) THEN
  RAISE EXCEPTION 'BACKUP_RELATION_NOT_TENANT_SCOPED:%',p_table USING ERRCODE='55000';
 END IF;
 FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF jsonb_typeof(v_row) IS DISTINCT FROM 'object' THEN
   RAISE EXCEPTION 'BACKUP_ROW_SCHEMA_MISMATCH:%',p_table USING ERRCODE='22023';
  END IF;
  -- Both parents must belong to this exact export. These two retained
  -- relations do not have a teacher_id column. Never infer ownership from
  -- one parent alone or from an existing row on the destination.
  IF p_table IN ('event_students','skill_assessments') THEN
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_tables->'students') r
     WHERE r->>'id'=v_row->>'student_id' AND r->>'teacher_id'=p_owner::text)
    OR (p_table='event_students' AND NOT EXISTS(
     SELECT 1 FROM jsonb_array_elements(p_tables->'events') r
     WHERE r->>'id'=v_row->>'event_id' AND r->>'teacher_id'=p_owner::text))
    OR (p_table='skill_assessments' AND NOT EXISTS(
     SELECT 1 FROM jsonb_array_elements(p_tables->'skill_dimensions') r
     WHERE r->>'id'=v_row->>'dimension_id' AND r->>'teacher_id'=p_owner::text)) THEN
    RAISE EXCEPTION 'BACKUP_ROW_OWNER_MISMATCH:%',p_table USING ERRCODE='42501';
   END IF;
  ELSIF v_row->>'teacher_id' IS DISTINCT FROM p_owner::text THEN
   RAISE EXCEPTION 'BACKUP_ROW_OWNER_MISMATCH:%',p_table USING ERRCODE='42501';
  END IF;
  SELECT array_agg(k ORDER BY k) INTO v_actual FROM jsonb_object_keys(v_row) AS keys(k);
  IF v_actual IS DISTINCT FROM v_expected THEN
   RAISE EXCEPTION 'BACKUP_ROW_SCHEMA_MISMATCH:%',p_table USING ERRCODE='22023';
  END IF;
 END LOOP;
END;
$backup_row_check$;
REVOKE ALL ON FUNCTION public.ccp_successor_backup_row_check(text,jsonb,uuid,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;

-- Owner-authenticated export. Rows are serialized in primary-key order;
-- every listed relation must exist, so a partial candidate cannot masquerade
-- as a complete backup. Historical attendance origins and financial evidence
-- are exported verbatim; nothing is upgraded to "observed" or inferred.
CREATE FUNCTION public.ccp_successor_teacher_backup_export(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,extensions,auth,pg_temp SET TimeZone='UTC'
AS $backup_export$
DECLARE
 v_table text;
 v_rel oid;
 v_order text;
 v_rows jsonb;
 v_tables jsonb:='{}'::jsonb;
 v_result jsonb;
BEGIN
 IF NOT ((coalesce(auth.role(),'')='authenticated' AND p_owner IS NOT NULL AND p_owner=auth.uid())
  OR public.ccp_successor_recovery_active(p_owner,'restore')) THEN
  RAISE EXCEPTION 'BACKUP_OWNER_AUTH_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=p_owner) THEN
  RAISE EXCEPTION 'TEACHER_ACCOUNT_NOT_FOUND' USING ERRCODE='23503';
 END IF;
 PERFORM public.ccp_successor_check_parent_scope(p_owner);
 FOREACH v_table IN ARRAY public.ccp_successor_backup_tables() LOOP
  v_rel:=to_regclass(format('public.%I',v_table));
  IF v_rel IS NULL THEN RAISE EXCEPTION 'BACKUP_SCHEMA_INCOMPLETE:%',v_table USING ERRCODE='55000'; END IF;
  SELECT string_agg(format('t.%I',a.attname),',' ORDER BY k.ordinality)
   INTO v_order
   FROM pg_index i
   CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum,ordinality)
   JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.attnum
   WHERE i.indrelid=v_rel AND i.indisprimary;
  IF v_order IS NULL THEN RAISE EXCEPTION 'BACKUP_PRIMARY_KEY_REQUIRED:%',v_table USING ERRCODE='55000'; END IF;
  IF v_table='teacher_settings' THEN
   EXECUTE format(
    'SELECT coalesce(jsonb_agg(to_jsonb(t)-ARRAY[''stripe_secret_key'',''stripe_publishable_key'',''stripe_webhook_secret'',''ai_api_key'']::text[] ORDER BY %s),''[]''::jsonb) FROM public.%I t WHERE t.teacher_id=$1',
    v_order,v_table) INTO v_rows USING p_owner;
  ELSIF v_table='portal_access_grants' THEN
   EXECUTE format(
    'SELECT coalesce(jsonb_agg(to_jsonb(t)-ARRAY[''token_digest'',''issued_at'']::text[] ORDER BY %s),''[]''::jsonb) FROM public.%I t WHERE t.teacher_id=$1',
    v_order,v_table) INTO v_rows USING p_owner;
  ELSIF v_table='event_students' THEN
   SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) INTO v_rows
    FROM public.event_students t
    JOIN public.events e ON e.id=t.event_id AND e.teacher_id=p_owner
    JOIN public.students st ON st.id=t.student_id AND st.teacher_id=p_owner;
  ELSIF v_table='skill_assessments' THEN
   SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) INTO v_rows
    FROM public.skill_assessments t
    JOIN public.skill_dimensions d ON d.id=t.dimension_id AND d.teacher_id=p_owner
    JOIN public.students st ON st.id=t.student_id AND st.teacher_id=p_owner;
  ELSE
   EXECUTE format(
    'SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY %s),''[]''::jsonb) FROM public.%I t WHERE t.teacher_id=$1',
    v_order,v_table) INTO v_rows USING p_owner;
  END IF;
  v_tables:=jsonb_set(v_tables,ARRAY[v_table],coalesce(v_rows,'[]'::jsonb),true);
 END LOOP;
 SELECT jsonb_build_object('display_name',t.display_name)
 INTO v_result FROM public.teachers t WHERE t.id=p_owner;
 RETURN jsonb_build_object(
  'contract','chesscoachpal-clean-successor-2026-12-03',
  'owner_id',p_owner,
  'exported_at',clock_timestamp(),
  'teacher_profile',v_result,
  'tables',v_tables
 );
END;
$backup_export$;
REVOKE ALL ON FUNCTION public.ccp_successor_teacher_backup_export(uuid)
 FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_successor_teacher_backup_export(uuid) TO authenticated;

-- Insert one fixed-allowlist relation. Identifiers come only from the closed
-- table list and catalog metadata; payload text is never executed as SQL.
-- Transfer lots are inserted parent-first in repeated bounded passes because
-- their source/origin FKs are intentionally immediate and immutable.
CREATE FUNCTION public.ccp_successor_backup_insert_table(
 p_table text,p_rows jsonb
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $backup_insert_table$
DECLARE
 v_rel oid;
 v_columns text;
 v_select text;
 v_sql text;
 v_inserted integer;
 v_total integer:=0;
 v_expected integer:=jsonb_array_length(p_rows);
BEGIN
 IF p_table<>ALL(public.ccp_successor_backup_tables()) OR jsonb_typeof(p_rows)<>'array' THEN
  RAISE EXCEPTION 'BACKUP_RELATION_INVALID' USING ERRCODE='22023';
 END IF;
 v_rel:=to_regclass(format('public.%I',p_table));
 IF v_rel IS NULL THEN RAISE EXCEPTION 'BACKUP_SCHEMA_INCOMPLETE:%',p_table USING ERRCODE='55000'; END IF;
 SELECT string_agg(format('%I',a.attname),',' ORDER BY a.attnum),
        string_agg(format('src.%I',a.attname),',' ORDER BY a.attnum)
 INTO v_columns,v_select
 FROM pg_attribute a
 WHERE a.attrelid=v_rel AND a.attnum>0 AND NOT a.attisdropped
   AND a.attgenerated='';
 IF v_columns IS NULL THEN RAISE EXCEPTION 'BACKUP_RELATION_HAS_NO_INSERTABLE_COLUMNS:%',p_table USING ERRCODE='55000'; END IF;
 IF p_table='credit_entitlement_lots' THEN
  WHILE v_total<v_expected LOOP
   v_sql:=format(
    'INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I,$1) AS src
     WHERE (src.origin_lot_id IS NULL OR EXISTS(SELECT 1 FROM public.credit_entitlement_lots parent WHERE parent.id=src.origin_lot_id AND parent.teacher_id=src.teacher_id))
       AND (src.source_lot_id IS NULL OR EXISTS(SELECT 1 FROM public.credit_entitlement_lots parent WHERE parent.id=src.source_lot_id AND parent.teacher_id=src.teacher_id))
     ON CONFLICT DO NOTHING',p_table,v_columns,v_select,p_table);
   EXECUTE v_sql USING p_rows;
   GET DIAGNOSTICS v_inserted=ROW_COUNT;
   v_total:=v_total+v_inserted;
   IF v_inserted=0 THEN RAISE EXCEPTION 'BACKUP_CREDIT_LOT_GRAPH_INVALID' USING ERRCODE='23503'; END IF;
  END LOOP;
 ELSE
  v_sql:=format(
   'INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I,$1) AS src ON CONFLICT DO NOTHING',
   p_table,v_columns,v_select,p_table);
  EXECUTE v_sql USING p_rows;
  GET DIAGNOSTICS v_total=ROW_COUNT;
 END IF;
 IF v_total<>v_expected THEN
  RAISE EXCEPTION 'BACKUP_RESTORE_CONFLICT:%',p_table USING ERRCODE='23505';
 END IF;
 RETURN v_total;
END;
$backup_insert_table$;
REVOKE ALL ON FUNCTION public.ccp_successor_backup_insert_table(text,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;

-- Trusted exact-account restore: service_role only, exact source owner UUID,
-- exact table/row shapes, every row owner checked before writes, fresh target
-- only, no UPDATE/UPSERT, and one transaction/replay receipt. PostgreSQL FKs,
-- checks, RLS-independent constraints, and deferred cyclic candidate FKs
-- validate the complete graph. Unverified spreadsheet/import evidence is not
-- accepted by this contract; it must use a separate reviewed import workflow.
CREATE FUNCTION public.ccp_successor_teacher_backup_restore(
 p_owner uuid,p_backup jsonb,p_digest text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,extensions,auth,pg_temp SET TimeZone='UTC'
AS $backup_restore$
DECLARE
 v_table text;
 v_keys text[];
 v_expected_keys text[]:=ARRAY['contract','exported_at','owner_id','tables','teacher_profile'];
 v_table_keys text[];
 v_expected_tables text[];
 v_rows jsonb;
 v_result jsonb;
 v_exists boolean;
 v_count integer;
 v_counts jsonb:='{}'::jsonb;
 v_profile jsonb;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR coalesce(auth.role(),'')<>'service_role' THEN
  RAISE EXCEPTION 'TRUSTED_BACKUP_SERVICE_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF p_owner IS NULL OR jsonb_typeof(p_backup) IS DISTINCT FROM 'object'
  OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$'
  OR pg_column_size(p_backup)>268435456
  OR public.ccp_coaching_command_hash(p_backup) IS DISTINCT FROM p_digest THEN
  RAISE EXCEPTION 'BACKUP_DIGEST_OR_SIZE_INVALID' USING ERRCODE='22023';
 END IF;
 SELECT array_agg(k ORDER BY k) INTO v_keys FROM jsonb_object_keys(p_backup) AS keys(k);
 IF v_keys IS DISTINCT FROM v_expected_keys
  OR p_backup->>'contract'<>'chesscoachpal-clean-successor-2026-12-03'
  OR p_backup->>'owner_id' IS DISTINCT FROM p_owner::text
  OR (p_backup->>'exported_at')::timestamptz IS NULL
  OR jsonb_typeof(p_backup->'tables') IS DISTINCT FROM 'object'
  OR (p_backup->'teacher_profile'<>'null'::jsonb AND
      (jsonb_typeof(p_backup->'teacher_profile') IS DISTINCT FROM 'object'
       OR (p_backup->'teacher_profile' - 'display_name')<>'{}'::jsonb
       OR jsonb_typeof(p_backup->'teacher_profile'->'display_name') NOT IN ('string','null'))) THEN
  RAISE EXCEPTION 'BACKUP_CONTRACT_INVALID' USING ERRCODE='22023';
 END IF;
 SELECT array_agg(k ORDER BY k) INTO v_table_keys FROM jsonb_object_keys(p_backup->'tables') AS keys(k);
 SELECT array_agg(t ORDER BY t) INTO v_expected_tables
 FROM unnest(public.ccp_successor_backup_tables()) AS allowed(t);
 IF v_table_keys IS DISTINCT FROM v_expected_tables THEN
  RAISE EXCEPTION 'BACKUP_RELATION_SET_MISMATCH' USING ERRCODE='22023';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
 SELECT result INTO v_result FROM public.ccp_successor_backup_restore_receipts
 WHERE teacher_id=p_owner AND digest=p_digest;
 IF FOUND THEN RETURN v_result||jsonb_build_object('replayed',true); END IF;
 IF EXISTS(SELECT 1 FROM public.teachers WHERE id=p_owner) THEN
  RAISE EXCEPTION 'RESTORE_TARGET_NOT_EMPTY' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner AND email IS NOT NULL) THEN
  RAISE EXCEPTION 'RESTORE_AUTH_IDENTITY_REQUIRED' USING ERRCODE='23503';
 END IF;
 -- Do not replay external work from a portable export.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_backup->'tables'->'invoice_checkout_attempts') x WHERE x->>'state'='open')
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_backup->'tables'->'invoice_delivery_claims') x WHERE x->>'state' IN ('approved','sending','uncertain')) THEN
  RAISE EXCEPTION 'BACKUP_EXTERNAL_RECONCILIATION_REQUIRED' USING ERRCODE='23514';
 END IF;

 -- Validate the complete source before inserting even one row. This rejects
 -- foreign-owner IDs, arbitrary keys, sparse/old-schema rows, and omitted or
 -- extra relations instead of accepting a plausible partial restore.
 FOREACH v_table IN ARRAY public.ccp_successor_backup_tables() LOOP
  v_rows:=p_backup->'tables'->v_table;
  PERFORM public.ccp_successor_backup_row_check(v_table,v_rows,p_owner,p_backup->'tables');
 END LOOP;
 FOREACH v_table IN ARRAY public.ccp_successor_backup_tables() LOOP
  IF v_table='event_students' THEN
   SELECT EXISTS(SELECT 1 FROM public.event_students t
    JOIN public.events e ON e.id=t.event_id
    JOIN public.students st ON st.id=t.student_id
    WHERE e.teacher_id=p_owner OR st.teacher_id=p_owner) INTO v_exists;
  ELSIF v_table='skill_assessments' THEN
   SELECT EXISTS(SELECT 1 FROM public.skill_assessments t
    JOIN public.skill_dimensions d ON d.id=t.dimension_id
    JOIN public.students st ON st.id=t.student_id
    WHERE d.teacher_id=p_owner OR st.teacher_id=p_owner) INTO v_exists;
  ELSE
   EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I WHERE teacher_id=$1)',v_table)
    INTO v_exists USING p_owner;
  END IF;
  IF v_exists THEN RAISE EXCEPTION 'RESTORE_TARGET_NOT_EMPTY:%',v_table USING ERRCODE='23514'; END IF;
 END LOOP;

 INSERT INTO public.ccp_successor_recovery_contexts VALUES(p_owner,pg_current_xact_id()::text,'restore');
 INSERT INTO public.teachers(id,email,display_name)
 SELECT id,email,coalesce(p_backup->'teacher_profile'->>'display_name','') FROM auth.users WHERE id=p_owner;
 INSERT INTO public.ccp_successor_backup_restore_receipts(teacher_id,digest,result)
 VALUES(p_owner,p_digest,'{}'::jsonb);
 SET CONSTRAINTS ALL DEFERRED;

 FOREACH v_table IN ARRAY public.ccp_successor_recovery_order(public.ccp_successor_backup_tables(),false) LOOP
  v_rows:=p_backup->'tables'->v_table;
  v_count:=public.ccp_successor_backup_insert_table(v_table,v_rows);
  v_counts:=jsonb_set(v_counts,ARRAY[v_table],to_jsonb(v_count),true);
 END LOOP;
 v_profile:=p_backup->'teacher_profile';
 IF v_profile IS NOT NULL AND v_profile<>'null'::jsonb
  AND v_profile->>'display_name' IS NOT NULL THEN
  UPDATE public.teachers SET display_name=v_profile->>'display_name'
   WHERE id=p_owner AND nullif(btrim(display_name),'') IS NULL;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  v_counts:=jsonb_set(v_counts,'{teacher_profile}',to_jsonb(v_count),true);
 END IF;
 -- Preserve the monotone rating identity namespace after exact recovery.
 PERFORM pg_advisory_xact_lock(hashtextextended('ccp.rating-binding-epoch',0));
 PERFORM setval('public.ccp_online_rating_binding_epoch_seq',
  greatest((SELECT last_value FROM public.ccp_online_rating_binding_epoch_seq),
    coalesce((SELECT max(online_rating_binding_epoch) FROM public.students),1)),true);
 -- Force every deferred validation before readback and successful receipt.
 SET CONSTRAINTS ALL IMMEDIATE;
 PERFORM public.ccp_successor_check_parent_scope(p_owner);
 IF (public.ccp_successor_teacher_backup_export(p_owner)->'tables') IS DISTINCT FROM p_backup->'tables' THEN
  RAISE EXCEPTION 'RESTORE_EXACT_READBACK_MISMATCH' USING ERRCODE='23514';
 END IF;
 DELETE FROM public.ccp_successor_recovery_contexts
 WHERE teacher_id=p_owner AND transaction_id=pg_current_xact_id()::text;
 v_result:=jsonb_build_object('counts',v_counts,'ownerId',p_owner);
 UPDATE public.ccp_successor_backup_restore_receipts SET result=v_result
 WHERE teacher_id=p_owner AND digest=p_digest;
 RETURN v_result||jsonb_build_object('replayed',false);
END;
$backup_restore$;
REVOKE ALL ON FUNCTION public.ccp_successor_teacher_backup_restore(uuid,jsonb,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_successor_teacher_backup_restore(uuid,jsonb,text)
 TO service_role;

-- Account erasure is an authenticated owner request followed by a trusted
-- service operation. The immutable guard's only deletion exception is this
-- service-only path; normal corrections remain append-only. A missing table,
-- unhandled restrictive FK, or immutable trigger failure aborts the whole
-- transaction. Review the complete integrated FK graph before enabling it.
CREATE TABLE public.ccp_teacher_account_erasure_requests (
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(teacher_id,request_id)
);
ALTER TABLE public.ccp_teacher_account_erasure_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ccp_teacher_account_erasure_requests
 FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE public.ccp_teacher_account_erasure_receipts (
 request_id uuid PRIMARY KEY,
 owner_binding text NOT NULL CHECK(owner_binding ~ '^[0-9a-f]{64} CHECK(jsonb_typeof(result)='object'),
 completed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.ccp_teacher_account_erasure_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ccp_teacher_account_erasure_receipts
 FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.ccp_coaching_immutable_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $immutable_guard$
BEGIN
 IF TG_OP='DELETE'
  AND coalesce(auth.role(),'')='service_role'
  AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN
  RETURN OLD;
 END IF;
 IF TG_OP='DELETE' AND NOT EXISTS(
  SELECT 1 FROM public.teachers WHERE id=OLD.teacher_id
 ) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'COACHING_EVIDENCE_IMMUTABLE' USING ERRCODE='23514';
END;
$immutable_guard$;
REVOKE ALL ON FUNCTION public.ccp_coaching_immutable_guard()
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_teacher_account_erasure_request(
 p_request_id uuid,p_confirmed boolean,p_confirmation text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,auth,pg_temp AS $erasure_request$
DECLARE v_owner uuid:=auth.uid();
 v_prior public.ccp_teacher_account_erasure_requests%ROWTYPE;
BEGIN
 IF coalesce(auth.role(),'')<>'authenticated' OR v_owner IS NULL THEN
  RAISE EXCEPTION 'ERASURE_OWNER_AUTH_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true
  OR p_confirmation IS DISTINCT FROM 'DELETE MY ACCOUNT' THEN
  RAISE EXCEPTION 'ERASURE_CONFIRMATION_REQUIRED' USING ERRCODE='22023';
 END IF;
 PERFORM public.ccp_coaching_lock_owner(v_owner);
 SELECT * INTO v_prior FROM public.ccp_teacher_account_erasure_requests
 WHERE teacher_id=v_owner AND request_id=p_request_id;
 IF FOUND THEN RETURN jsonb_build_object('requestId',p_request_id,'replayed',true); END IF;
 INSERT INTO public.ccp_teacher_account_erasure_requests(teacher_id,request_id)
 VALUES(v_owner,p_request_id);
 RETURN jsonb_build_object('requestId',p_request_id,'replayed',false);
END;
$erasure_request$;
REVOKE ALL ON FUNCTION public.ccp_teacher_account_erasure_request(uuid,boolean,text)
 FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_teacher_account_erasure_request(uuid,boolean,text)
 TO authenticated;

CREATE FUNCTION public.ccp_teacher_account_erase(
 p_owner uuid,p_request_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,auth,pg_temp AS $erase_account$
DECLARE
 v_table text;
 v_lot uuid;
 v_count integer;
 v_counts jsonb:='{}'::jsonb;
 v_result jsonb;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR coalesce(auth.role(),'')<>'service_role' OR p_owner IS NULL OR p_request_id IS NULL THEN
  RAISE EXCEPTION 'TRUSTED_ERASURE_SERVICE_REQUIRED' USING ERRCODE='42501';
 END IF;
 SELECT result INTO v_result FROM public.ccp_teacher_account_erasure_receipts
 WHERE request_id=p_request_id AND owner_binding=public.ccp_coaching_command_hash(jsonb_build_array(p_owner,p_request_id));
 IF FOUND THEN RETURN v_result||jsonb_build_object('replayed',true); END IF;
 IF EXISTS(SELECT 1 FROM public.ccp_teacher_account_erasure_receipts WHERE request_id=p_request_id) THEN
  RAISE EXCEPTION 'ERASURE_REQUEST_OWNER_MISMATCH' USING ERRCODE='42501';
 END IF;
 PERFORM public.ccp_coaching_lock_owner(p_owner);
 IF NOT EXISTS(SELECT 1 FROM public.ccp_teacher_account_erasure_requests
   WHERE teacher_id=p_owner AND request_id=p_request_id FOR UPDATE) THEN
  RAISE EXCEPTION 'OWNER_ERASURE_REQUEST_REQUIRED' USING ERRCODE='42501';
 END IF;
 PERFORM public.ccp_successor_check_parent_scope(p_owner);
 IF EXISTS(SELECT 1 FROM public.platform_subscriptions WHERE teacher_id=p_owner AND state NOT IN ('canceled','expired','refunded'))
 OR EXISTS(SELECT 1 FROM public.invoice_checkout_attempts WHERE teacher_id=p_owner AND state='open')
 OR EXISTS(SELECT 1 FROM public.invoice_delivery_claims WHERE teacher_id=p_owner AND state IN ('sending','uncertain'))
 OR EXISTS(SELECT 1 FROM public.ccp_delivery_outbox WHERE teacher_id=p_owner AND state='sending') THEN
  RAISE EXCEPTION 'ERASURE_EXTERNAL_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 INSERT INTO public.ccp_successor_recovery_contexts VALUES(p_owner,pg_current_xact_id()::text,'erase');
 SET CONSTRAINTS ALL DEFERRED;
 FOREACH v_table IN ARRAY public.ccp_successor_recovery_order(public.ccp_successor_erasure_tables(),true) LOOP
  v_count:=public.ccp_successor_delete_owner_rows(v_table,p_owner);
  v_counts:=jsonb_set(v_counts,ARRAY[v_table],to_jsonb(v_count),true);
 END LOOP;
 DELETE FROM public.teachers WHERE id=p_owner;
 IF NOT FOUND THEN RAISE EXCEPTION 'TEACHER_ACCOUNT_NOT_FOUND' USING ERRCODE='23503'; END IF;
 v_result:=jsonb_build_object(
  'requestId',p_request_id,'ownerDataErased',true,
  'authPrincipalDeletionRequired',true,'deletedRelations',v_counts
 );
 SET CONSTRAINTS ALL IMMEDIATE;
 DELETE FROM public.ccp_successor_recovery_contexts
 WHERE teacher_id=p_owner AND transaction_id=pg_current_xact_id()::text;
 INSERT INTO public.ccp_teacher_account_erasure_receipts(request_id,owner_binding,result)
 VALUES(p_request_id,public.ccp_coaching_command_hash(jsonb_build_array(p_owner,p_request_id)),v_result);
 RETURN v_result||jsonb_build_object('replayed',false);
END;
$erase_account$;
REVOKE ALL ON FUNCTION public.ccp_teacher_account_erase(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_teacher_account_erase(uuid,uuid) TO service_role;

-- Integration blockers, intentionally fail-closed:
-- 1. This allowlist must be reconciled with the fully assembled successor's
--    complete relation/view/trigger inventory. In particular, audit and
--    protected material-library writers are not inferred from old imports.
-- 2. Restore requires a fresh Auth identity without a teacher root and SQL-level FKs. Auth
--    metadata, Storage objects, platform subscriptions, and exact schema
--    fingerprint/recovery-key handling belong to separately authorized
--    operator procedures; this SQL neither exports nor mutates them.
-- 3. Erasure deletes the SQL teacher row and listed domain records only. The
--    trusted application must preflight SaaS/provider retention, then delete
--    the Auth principal and Storage objects through their supported admin
--    APIs. Until every non-listed restrictive FK is inventoried and ordered,
--    any constraint failure aborts the whole transaction; do not treat this
--    construction fragment as proof of complete account erasure.
),
 result jsonb NOT NULL CHECK(jsonb_typeof(result)='object'),
 completed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.ccp_teacher_account_erasure_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ccp_teacher_account_erasure_receipts
 FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.ccp_coaching_immutable_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $immutable_guard$
BEGIN
 IF TG_OP='DELETE'
  AND coalesce(auth.role(),'')='service_role'
  AND current_setting('ccp.account_erasure_teacher',true)=OLD.teacher_id::text THEN
  RETURN OLD;
 END IF;
 IF TG_OP='DELETE' AND NOT EXISTS(
  SELECT 1 FROM public.teachers WHERE id=OLD.teacher_id
 ) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'COACHING_EVIDENCE_IMMUTABLE' USING ERRCODE='23514';
END;
$immutable_guard$;
REVOKE ALL ON FUNCTION public.ccp_coaching_immutable_guard()
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_teacher_account_erasure_request(
 p_request_id uuid,p_confirmed boolean,p_confirmation text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,auth,pg_temp AS $erasure_request$
DECLARE v_owner uuid:=auth.uid();
 v_prior public.ccp_teacher_account_erasure_requests%ROWTYPE;
BEGIN
 IF coalesce(auth.role(),'')<>'authenticated' OR v_owner IS NULL THEN
  RAISE EXCEPTION 'ERASURE_OWNER_AUTH_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true
  OR p_confirmation IS DISTINCT FROM 'DELETE MY ACCOUNT' THEN
  RAISE EXCEPTION 'ERASURE_CONFIRMATION_REQUIRED' USING ERRCODE='22023';
 END IF;
 PERFORM public.ccp_coaching_lock_owner(v_owner);
 SELECT * INTO v_prior FROM public.ccp_teacher_account_erasure_requests
 WHERE teacher_id=v_owner AND request_id=p_request_id;
 IF FOUND THEN RETURN jsonb_build_object('requestId',p_request_id,'replayed',true); END IF;
 INSERT INTO public.ccp_teacher_account_erasure_requests(teacher_id,request_id)
 VALUES(v_owner,p_request_id);
 RETURN jsonb_build_object('requestId',p_request_id,'replayed',false);
END;
$erasure_request$;
REVOKE ALL ON FUNCTION public.ccp_teacher_account_erasure_request(uuid,boolean,text)
 FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_teacher_account_erasure_request(uuid,boolean,text)
 TO authenticated;

CREATE FUNCTION public.ccp_teacher_account_erase(
 p_owner uuid,p_request_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,auth,pg_temp AS $erase_account$
DECLARE
 v_table text;
 v_lot uuid;
 v_count integer;
 v_counts jsonb:='{}'::jsonb;
 v_result jsonb;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' OR p_owner IS NULL OR p_request_id IS NULL THEN
  RAISE EXCEPTION 'TRUSTED_ERASURE_SERVICE_REQUIRED' USING ERRCODE='42501';
 END IF;
 SELECT result INTO v_result FROM public.ccp_teacher_account_erasure_receipts
 WHERE request_id=p_request_id;
 IF FOUND THEN RETURN v_result||jsonb_build_object('replayed',true); END IF;
 PERFORM public.ccp_coaching_lock_owner(p_owner);
 IF NOT EXISTS(SELECT 1 FROM public.ccp_teacher_account_erasure_requests
   WHERE teacher_id=p_owner AND request_id=p_request_id FOR UPDATE) THEN
  RAISE EXCEPTION 'OWNER_ERASURE_REQUEST_REQUIRED' USING ERRCODE='42501';
 END IF;
 PERFORM set_config('ccp.account_erasure_teacher',p_owner::text,true);
 SET CONSTRAINTS ALL DEFERRED;

 -- Explicit reverse dependency order for successor rows. Do not replace this
 -- list with an unconstrained catalog loop: immutable source evidence,
 -- provider checkout attempts, invoice lines, package funding, returns,
 -- debits, and decision pointers have distinct FK semantics.
 FOREACH v_table IN ARRAY ARRAY[
  'invoice_document_revisions','invoice_delivery_claims','invoice_draft_sources','invoice_document_revisions','invoice_checkout_attempts','event_email_deliveries',
  'credit_entitlement_lot_debits','credit_redemption_returns',
  'credit_redemptions','participant_financial_decision_reversals',
  'invoice_items','compensation_revenue_evidence','credit_adjustment_events',
  'financial_reversals','payment_allocations','participant_financial_decisions',
  'session_financial_terms_snapshots','financial_obligations','received_payments',
  'invoices','compensation_version_closures','compensation_agreement_components',
  'compensation_agreement_versions','compensation_agreements',
  'session_attendance','session_notes','session_participants','teaching_sessions',
  'lesson_slots','material_teaching_evidence','material_links',
  'learning_material_relations','chess_games','chess_puzzles','chess_drills',
  'chess_study_chapters','material_library_memberships','material_library_collections',
  'student_training_plan_revisions','student_training_plans','assignment_reviews',
  'assignment_attempts','training_assignments','event_students','events',
  'portal_event_invitations','portal_access_grants','skill_assessments',
  'student_federation_memberships','chess_observations','chess_skill_categories',
  'skill_dimensions','teacher_study_preferences','student_contacts',
  'student_billing_assignments','group_enrollments','workplace_enrollments',
  'ccp_historical_attendance_evidence','credit_packages','students','class_groups',
  'workplaces','billing_accounts','contacts','teacher_settings'
 ] LOOP
  EXECUTE format('DELETE FROM public.%I WHERE teacher_id=$1',v_table) USING p_owner;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  v_counts:=jsonb_set(v_counts,ARRAY[v_table],to_jsonb(v_count),true);
 END LOOP;

 -- Lots have immediate self-FKs, so delete leaves before their source/origin
 -- rows. A cycle or unexpected provenance edge fails closed.
 LOOP
  SELECT l.id INTO v_lot FROM public.credit_entitlement_lots l
  WHERE l.teacher_id=p_owner
    AND NOT EXISTS(SELECT 1 FROM public.credit_entitlement_lots child
      WHERE child.teacher_id=p_owner AND
       (child.origin_lot_id=l.id OR child.source_lot_id=l.id))
  ORDER BY l.created_at DESC,l.id LIMIT 1;
  EXIT WHEN NOT FOUND;
  DELETE FROM public.credit_entitlement_lots WHERE teacher_id=p_owner AND id=v_lot;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  v_counts:=jsonb_set(v_counts,'{credit_entitlement_lots}',
    to_jsonb(coalesce((v_counts->>'credit_entitlement_lots')::integer,0)+v_count),true);
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.credit_entitlement_lots WHERE teacher_id=p_owner) THEN
  RAISE EXCEPTION 'ERASURE_CREDIT_LOT_GRAPH_INVALID' USING ERRCODE='23503';
 END IF;
 DELETE FROM public.teachers WHERE id=p_owner;
 IF NOT FOUND THEN RAISE EXCEPTION 'TEACHER_ACCOUNT_NOT_FOUND' USING ERRCODE='23503'; END IF;
 v_result:=jsonb_build_object(
  'requestId',p_request_id,'ownerDataErased',true,
  'authPrincipalDeletionRequired',true,'deletedRelations',v_counts
 );
 INSERT INTO public.ccp_teacher_account_erasure_receipts(request_id,result)
 VALUES(p_request_id,v_result);
 RETURN v_result||jsonb_build_object('replayed',false);
END;
$erase_account$;
REVOKE ALL ON FUNCTION public.ccp_teacher_account_erase(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_teacher_account_erase(uuid,uuid) TO service_role;

-- Integration blockers, intentionally fail-closed:
-- 1. This allowlist must be reconciled with the fully assembled successor's
--    complete relation/view/trigger inventory. In particular, audit and
--    protected material-library writers are not inferred from old imports.
-- 2. Restore assumes an existing, empty teacher root and SQL-level FKs. Auth
--    metadata, Storage objects, platform subscriptions, and exact schema
--    fingerprint/recovery-key handling belong to separately authorized
--    operator procedures; this SQL neither exports nor mutates them.
-- 3. Erasure deletes the SQL teacher row and listed domain records only. The
--    trusted application must preflight SaaS/provider retention, then delete
--    the Auth principal and Storage objects through their supported admin
--    APIs. Until every non-listed restrictive FK is inventoried and ordered,
--    any constraint failure aborts the whole transaction; do not treat this
--    construction fragment as proof of complete account erasure.
