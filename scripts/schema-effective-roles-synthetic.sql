-- Materialized P0 ACL proof, disposable canonical Supabase only.
-- Expected direct privilege, including PUBLIC and inherited role grants.
-- The browser/API fixture separately tests real signed users and populated rows.
BEGIN READ ONLY;
DO $schema_effective_roles$
DECLARE
 x record;
 fn regprocedure;
 rel regclass;
BEGIN
 FOR x IN
  SELECT * FROM (VALUES
   ('ccp_coaching_change_occurrence(uuid,date,timestamptz,text,timestamptz,public.coaching_location,public.coaching_default_resolution,integer,text,uuid,boolean)',true,false),
   ('ccp_coaching_revoke_cancelled_occurrence(uuid,bigint,uuid,boolean)',true,false),
   ('ccp_coaching_split_series(uuid,date,timestamptz,time,public.coaching_location,public.coaching_default_resolution,integer,boolean,uuid,boolean)',true,false),
   ('ccp_coaching_commit_scoped_series(uuid,text,date,uuid,jsonb,date,timestamptz,text,uuid,boolean)',true,false),
   ('ccp_coaching_commit_occurrence_move(uuid,date,date,time,timestamptz,text,text,uuid,boolean)',true,false),
   ('ccp_rating_refresh_claim(uuid,uuid)',false,true),
   ('ccp_rating_refresh_finalize(uuid,uuid,uuid,integer,text,text,timestamptz,text,jsonb,text)',false,true),
   ('ccp_coaching_rule_start(public.lesson_slots,date)',false,false),
   ('ccp_report_publish_entitlement_guard()',false,false),
   ('ccp_rating_consent_binding_epoch()',false,false),
   ('ccp_rating_handle_changed()',false,false)
  ) AS expected(signature,teacher_execute,service_execute)
 LOOP
  fn:=to_regprocedure('public.'||x.signature);
  IF fn IS NULL OR has_function_privilege('anon',fn,'EXECUTE')
   OR has_function_privilege('authenticated',fn,'EXECUTE') IS DISTINCT FROM x.teacher_execute
   OR has_function_privilege('service_role',fn,'EXECUTE') IS DISTINCT FROM x.service_execute
  THEN
   RAISE EXCEPTION 'P0_EFFECTIVE_ROUTINE_ACL_MISMATCH: %', x.signature;
  END IF;
 END LOOP;

 FOR x IN
  SELECT * FROM (VALUES
   ('student_rating_sync_consents',true,true),
   ('student_rating_refresh_jobs',true,true),
   ('student_rating_refresh_receipts',true,false),
   ('slot_occurrence_exceptions',false,false),
   ('report_publications',true,true),
   ('report_publication_audiences',true,true)
  ) AS expected(table_name,service_insert,service_change)
 LOOP
  rel:=to_regclass('public.'||x.table_name);
  IF rel IS NULL OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=rel AND relrowsecurity)
   OR has_any_column_privilege('anon',rel,'SELECT,INSERT,UPDATE')
   OR has_table_privilege('anon',rel,'DELETE')
   OR NOT has_table_privilege('authenticated',rel,'SELECT')
   OR has_any_column_privilege('authenticated',rel,'INSERT,UPDATE')
   OR has_table_privilege('authenticated',rel,'DELETE')
   OR NOT has_table_privilege('service_role',rel,'SELECT')
   OR has_table_privilege('service_role',rel,'INSERT') IS DISTINCT FROM x.service_insert
   OR has_any_column_privilege('service_role',rel,'UPDATE') IS DISTINCT FROM x.service_change
   OR has_table_privilege('service_role',rel,'DELETE') IS DISTINCT FROM x.service_change
  THEN
   RAISE EXCEPTION 'P0_EFFECTIVE_TABLE_ACL_MISMATCH: %', x.table_name;
  END IF;
 END LOOP;

 -- Schema-wide least-privilege verification across all public tables.
 IF EXISTS(SELECT 1 FROM information_schema.role_table_grants
   WHERE table_schema='public' AND grantee='anon') THEN
  RAISE EXCEPTION 'P0_ANON_PUBLIC_TABLE_GRANT_LEAK';
 END IF;
 IF EXISTS(SELECT 1 FROM information_schema.role_table_grants
   WHERE table_schema='public' AND grantee='authenticated'
     AND privilege_type IN ('TRUNCATE','MAINTAIN','REFERENCES','TRIGGER')) THEN
  RAISE EXCEPTION 'P0_AUTHENTICATED_PRIVILEGED_TABLE_GRANT_LEAK';
 END IF;
 IF EXISTS(SELECT 1 FROM information_schema.role_table_grants
   WHERE table_schema='public' AND grantee='authenticated'
     AND table_name IN ('agent_oauth_clients','agent_oauth_codes','agent_oauth_grants','agent_tool_receipts')) THEN
  RAISE EXCEPTION 'P0_AUTHENTICATED_OAUTH_TABLE_GRANT_LEAK';
 END IF;
END
$schema_effective_roles$;
ROLLBACK;
