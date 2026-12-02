-- All fixtures are synthetic, isolated and rolled back. Do not use live data.
BEGIN;
DO $catalog$
DECLARE name text;
BEGIN
 IF to_regclass('public.payments') IS NOT NULL THEN RAISE EXCEPTION 'LEGACY_PAYMENT_AUTHORITY'; END IF;
 FOREACH name IN ARRAY ARRAY['lesson_slots','teaching_sessions','session_participants','session_attendance',
 'compensation_agreements','compensation_agreement_versions','financial_obligations','received_payments',
 'payment_allocations','financial_reversals','credit_packages','credit_entitlement_lots','credit_redemptions',
 'invoices','invoice_items','session_financial_terms_snapshots'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public.'||name) AND relrowsecurity)
   OR NOT has_table_privilege('authenticated','public.'||name,'SELECT')
   OR has_table_privilege('authenticated','public.'||name,'INSERT,UPDATE,DELETE,TRUNCATE')
   OR has_table_privilege('anon','public.'||name,'SELECT,INSERT,UPDATE,DELETE') THEN
   RAISE EXCEPTION 'UNSAFE_OR_MISSING_RELATION: %',name;
  END IF;
 END LOOP;
END;
$catalog$;
INSERT INTO auth.users(id,email,aud,role,raw_app_meta_data,raw_user_meta_data)
 VALUES ('00000000-0000-4000-8000-000000000001','successor-ci@example.test','authenticated','authenticated','{}','{}');
INSERT INTO public.teachers(id,email,display_name)
 VALUES ('00000000-0000-4000-8000-000000000001','successor-ci@example.test','Synthetic coach');
INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency)
 VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','Synthetic venue','UTC','USD');
INSERT INTO public.students(id,teacher_id,name)
 VALUES ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','Synthetic learner');
INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
 VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003',current_date-30,'manual');
INSERT INTO public.billing_accounts(id,teacher_id,display_name,account_kind)
 VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','Synthetic payer','organization');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $behavior$
DECLARE
 t uuid:=auth.uid();
 w uuid:='00000000-0000-4000-8000-000000000002';
 st uuid:='00000000-0000-4000-8000-000000000003';
 payer uuid:='00000000-0000-4000-8000-000000000004';
 req uuid:=gen_random_uuid();
 ctx jsonb; result jsonb; replay jsonb; v_session_id uuid; v_payment_id uuid;
 v_package_id uuid; v_obligation_id uuid;
 starts timestamptz:=clock_timestamp()-interval '2 days';
 observed timestamptz:=clock_timestamp()-interval '3 days';
BEGIN
 result:=public.ccp_coaching_save_defaults('workplace',w,1,
  ROW('online','video','Synthetic video',NULL,NULL,NULL)::public.coaching_location,'specified',60,req,true);
 IF (result->>'revision')::int<>2 THEN RAISE EXCEPTION 'DEFAULT_REVISION_WRONG'; END IF;
 replay:=public.ccp_coaching_save_defaults('workplace',w,1,
  ROW('online','video','Synthetic video',NULL,NULL,NULL)::public.coaching_location,'specified',60,req,true);
 IF (replay->>'replayed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'DEFAULT_REPLAY_FAILED'; END IF;
 ctx:=public.ccp_coaching_preview_context(w,st,NULL,NULL,current_date,NULL,'inherit',NULL);
 IF (ctx->>'duration_minutes')::int<>60 OR ctx->'location'->>'kind'<>'online' THEN
  RAISE EXCEPTION 'DEFAULT_RESOLUTION_FAILED: %',ctx; END IF;
 req:=gen_random_uuid();
 result:=public.ccp_coaching_create_session(w,st,NULL,NULL,starts,'Synthetic private lesson',NULL,'inherit',NULL,req,true);
 v_session_id:=(result->'session'->>'id')::uuid;
 IF (result->'session'->>'duration_minutes')::int<>60 OR
  NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.session_id=v_session_id AND sp.student_id=st)
 THEN RAISE EXCEPTION 'SESSION_OR_ROSTER_FAILED'; END IF;
 replay:=public.ccp_coaching_create_session(w,st,NULL,NULL,starts,'Synthetic private lesson',NULL,'inherit',NULL,req,true);
 IF (replay->>'replayed')::boolean IS DISTINCT FROM true OR replay->'session'->>'id'<>v_session_id::text THEN
  RAISE EXCEPTION 'SESSION_REPLAY_FAILED'; END IF;
 result:=public.ccp_coaching_commit_lesson_observations(v_session_id,(result->'session'->>'updated_at')::timestamptz,
  jsonb_build_object('status','completed','actualStart',starts,'actualStartOrigin','teacher_observed',
   'actualDuration',55,'actualDurationOrigin','teacher_observed'),
  jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','present','note','',
   'actualMode','video','deliveryOrigin','teacher_observed','attendedMinutes',50,'durationOrigin','teacher_observed')),
  gen_random_uuid(),true);
 IF result->'session'->>'status'<>'completed' OR
  (result->'attendance'->0->>'actual_attended_minutes')::int<>50 THEN RAISE EXCEPTION 'OBSERVATION_FAILED'; END IF;
 IF (SELECT count(*) FROM public.session_financial_terms_snapshots s WHERE s.session_id=v_session_id)<>2 THEN
  RAISE EXCEPTION 'CLOSE_TIME_TERMS_NOT_CAPTURED'; END IF;
 result:=public.ccp_coaching_create_credit_package(st,w,payer,NULL,'private','lesson_count',
  4,1,NULL,NULL,NULL,NULL,'USD',4000,current_date,current_date,NULL,NULL,
  false,false,false,false,false,gen_random_uuid(),true);
 v_package_id:=(result->'package'->>'id')::uuid;
 v_obligation_id:=(result->'purchaseObligation'->>'id')::uuid;
 IF (result->'balance'->>'spendable_quantity')::bigint<>0 THEN RAISE EXCEPTION 'UNFUNDED_CREDIT_SPENDABLE'; END IF;
 req:=gen_random_uuid();
 result:=public.ccp_coaching_record_receipt(payer,'USD',4000,observed,'bank_transfer',NULL,NULL,'Synthetic receipt',req,true);
 v_payment_id:=(result->'payment'->>'id')::uuid;
 replay:=public.ccp_coaching_record_receipt(payer,'USD',4000,observed,'bank_transfer',NULL,NULL,'Synthetic receipt',req,true);
 IF (replay->>'replayed')::boolean IS DISTINCT FROM true OR replay->'payment'->>'id'<>v_payment_id::text THEN
  RAISE EXCEPTION 'RECEIPT_REPLAY_FAILED'; END IF;
 PERFORM public.ccp_coaching_allocate_receipt(v_payment_id,v_obligation_id,4000,gen_random_uuid(),true);
 result:=public.ccp_coaching_credit_preview(v_package_id);
 IF (result->>'remainingQuantity')::bigint<>4 OR (result->>'fundedQuantity')::bigint<>4
  OR (result->>'fullyFunded')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'FUNDED_PACKAGE_WRONG: %',result; END IF;
 result:=public.ccp_coaching_obligation_read(w,current_date,current_date,'USD',payer);
 IF (result->'totals'->>'grossPostedMinor')::bigint<>4000 OR
  (result->'totals'->>'netAllocatedMinor')::bigint<>4000 OR
  (result->'totals'->>'outstandingMinor')::bigint<>0 THEN RAISE EXCEPTION 'LEDGER_TOTALS_WRONG: %',result; END IF;
 BEGIN
  PERFORM public.ccp_coaching_allocate_receipt(v_payment_id,v_obligation_id,1,gen_random_uuid(),true);
  RAISE EXCEPTION 'OVERALLOCATION_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000099',true);
 IF EXISTS(SELECT 1 FROM public.received_payments WHERE id=v_payment_id) THEN RAISE EXCEPTION 'CROSS_OWNER_READ'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_credit_preview(v_package_id);
  RAISE EXCEPTION 'CROSS_OWNER_CREDIT_READ';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM set_config('request.jwt.claim.sub',t::text,true);
END;
$behavior$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
SELECT 'COACHING_SUCCESSOR_TARGETED_ACCEPTANCE_OK';
