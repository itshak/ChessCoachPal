-- All fixtures are synthetic, isolated and rolled back. Do not use live data.
BEGIN;
DO $catalog$
DECLARE name text;
BEGIN
 IF to_regclass('public.payments') IS NOT NULL THEN RAISE EXCEPTION 'LEGACY_PAYMENT_AUTHORITY'; END IF;
 FOREACH name IN ARRAY ARRAY['lesson_slots','teaching_sessions','session_participants','session_attendance',
 'compensation_agreements','compensation_agreement_versions','financial_obligations','received_payments',
 'payment_allocations','financial_reversals','credit_packages','credit_entitlement_lots','credit_redemptions',
 'invoices','invoice_items','invoice_draft_sources','invoice_delivery_claims','session_financial_terms_snapshots'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public.'||name) AND relrowsecurity)
   OR NOT has_table_privilege('authenticated','public.'||name,'SELECT')
   OR has_table_privilege('authenticated','public.'||name,'INSERT,UPDATE,DELETE,TRUNCATE')
   OR has_table_privilege('anon','public.'||name,'SELECT,INSERT,UPDATE,DELETE') THEN
   RAISE EXCEPTION 'UNSAFE_OR_MISSING_RELATION: %',name;
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p')
   AND (NOT c.relrowsecurity
    OR has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
    OR has_table_privilege('authenticated',c.oid,'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'))) THEN
  RAISE EXCEPTION 'UNSAFE_PUBLIC_TABLE_ACL_OR_RLS';
 END IF;
 FOREACH name IN ARRAY ARRAY['agent_oauth_clients','agent_oauth_codes','agent_oauth_grants','agent_tool_receipts'] LOOP
  IF has_table_privilege('authenticated','public.'||name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN
   RAISE EXCEPTION 'SERVICE_ONLY_OAUTH_TABLE_EXPOSED: %',name;
  END IF;
 END LOOP;
 IF has_table_privilege('authenticated','public.session_notes','INSERT,UPDATE,DELETE')
  OR has_table_privilege('authenticated','public.teachers','INSERT,DELETE') THEN
  RAISE EXCEPTION 'DIRECT_AUTHENTICATED_DML_EXPOSED';
 END IF;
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
 VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003',current_date-90,'manual');
INSERT INTO public.contacts(id,teacher_id,display_name,email,kind)
 VALUES ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','Synthetic office','office@example.test','organization');
INSERT INTO public.billing_accounts(id,teacher_id,display_name,account_kind,contact_id)
 VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','Synthetic payer','organization','00000000-0000-4000-8000-000000000005');
-- Two independent teachers, each with parent-owned child records.
INSERT INTO auth.users(id,email,aud,role,raw_app_meta_data,raw_user_meta_data)
 VALUES ('00000000-0000-4000-8000-000000000099','other-ci@example.test','authenticated','authenticated','{}','{}');
INSERT INTO public.teachers(id,email,display_name)
 VALUES ('00000000-0000-4000-8000-000000000099','other-ci@example.test','Other synthetic coach');
INSERT INTO public.students(id,teacher_id,name)
 VALUES ('00000000-0000-4000-8000-000000000098','00000000-0000-4000-8000-000000000099','Other learner');
INSERT INTO public.events(id,teacher_id,title,starts_at)
 VALUES ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','Own event',now()),
 ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000099','Other event',now());
INSERT INTO public.event_students(id,event_id,student_id)
 VALUES ('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000003'),
 ('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000098');
INSERT INTO public.skill_dimensions(id,teacher_id,name)
 VALUES ('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000001','Synthetic own dimension'),
 ('00000000-0000-4000-8000-000000000016','00000000-0000-4000-8000-000000000099','Synthetic other dimension');
INSERT INTO public.skill_assessments(id,dimension_id,student_id,rating,assessed_on)
 VALUES ('00000000-0000-4000-8000-000000000017','00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000003',3,current_date),
 ('00000000-0000-4000-8000-000000000018','00000000-0000-4000-8000-000000000016','00000000-0000-4000-8000-000000000098',4,current_date);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
-- A new coach's effective calendar is the normal product default until
-- settings are saved. Exercise archive, scheduled return and exact replay.
RESET ROLE;
INSERT INTO auth.users(id,email,aud,role,raw_app_meta_data,raw_user_meta_data)
 VALUES ('00000000-0000-4000-8000-000000009900','new-coach-ci@example.test','authenticated','authenticated','{}','{}');
INSERT INTO public.teachers(id,email,display_name)
 VALUES ('00000000-0000-4000-8000-000000009900','new-coach-ci@example.test','Synthetic new coach');
INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency)
 VALUES ('00000000-0000-4000-8000-000000009901','00000000-0000-4000-8000-000000009900','Synthetic recovery venue','UTC','USD');
INSERT INTO public.students(id,teacher_id,name)
 VALUES ('00000000-0000-4000-8000-000000009902','00000000-0000-4000-8000-000000009900','Synthetic returning learner');
INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
 VALUES ('00000000-0000-4000-8000-000000009900','00000000-0000-4000-8000-000000009901','00000000-0000-4000-8000-000000009902',current_date-30,'manual');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009900',true);
DO $default_recovery_calendar$
DECLARE
 t uuid:=auth.uid();
 w uuid:='00000000-0000-4000-8000-000000009901';
 st uuid:='00000000-0000-4000-8000-000000009902';
 review jsonb; archive jsonb; result jsonb; replay jsonb;
 reactivations jsonb; request_id uuid:=gen_random_uuid();
 starts timestamptz:=clock_timestamp()+interval '30 days';
 reason text:='Reviewed synthetic return of archived learner';
BEGIN
 IF EXISTS(SELECT 1 FROM public.teacher_settings WHERE teacher_id=t) THEN
  RAISE EXCEPTION 'EXPECTED_NEW_COACH_WITHOUT_SETTINGS';
 END IF;
 review:=public.ccp_student_lifecycle_preview(st);
 archive:=public.ccp_student_lifecycle_commit(st,'archive',(review->>'expectedUpdatedAt')::timestamptz,
  ARRAY[]::uuid[],gen_random_uuid(),'Reviewed synthetic archival',true);
 IF archive->>'archived' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'DEFAULT_CALENDAR_ARCHIVE_FAILED'; END IF;
 review:=public.ccp_student_lifecycle_preview(st);
 reactivations:=jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',review->>'expectedUpdatedAt'));
 result:=public.ccp_coaching_archived_student_recovery(w,ARRAY[st],reactivations,'schedule','Reviewed return',
  starts,'specified',45,NULL,'[]'::jsonb,'{"lessonNote":"Synthetic returning learner"}'::jsonb,request_id,reason,true);
 IF result->'session'->>'status' IS DISTINCT FROM 'scheduled'
 OR result->'session'->>'student_id' IS DISTINCT FROM st::text
 OR result->'reactivatedStudentIds' IS DISTINCT FROM to_jsonb(ARRAY[st])
 OR NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=st AND archived_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments WHERE teacher_id=t AND student_id=st AND workplace_id=w
  AND ends_on IS NULL AND cancelled_at IS NULL)
 THEN RAISE EXCEPTION 'DEFAULT_CALENDAR_RECOVERY_FAILED'; END IF;
 replay:=public.ccp_coaching_archived_student_recovery(w,ARRAY[st],reactivations,'schedule','Reviewed return',
  starts,'specified',45,NULL,'[]'::jsonb,'{"lessonNote":"Synthetic returning learner"}'::jsonb,request_id,reason,true);
 IF replay IS DISTINCT FROM result||'{"replayed":true}'::jsonb
 OR (SELECT count(*) FROM public.teaching_sessions WHERE teacher_id=t)<>1
 OR (SELECT count(*) FROM public.workplace_enrollments WHERE teacher_id=t AND student_id=st AND workplace_id=w)<>2
 OR EXISTS(SELECT 1 FROM public.teacher_settings WHERE teacher_id=t)
 THEN RAISE EXCEPTION 'DEFAULT_CALENDAR_RECOVERY_REPLAY_FAILED'; END IF;
END;
$default_recovery_calendar$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $behavior$
DECLARE
 t uuid:=auth.uid();
 w uuid:='00000000-0000-4000-8000-000000000002';
 st uuid:='00000000-0000-4000-8000-000000000003';
 payer uuid:='00000000-0000-4000-8000-000000000004';
 req uuid:=gen_random_uuid();
 ctx jsonb; result jsonb; replay jsonb; v_session_id uuid; v_payment_id uuid;
 v_package_id uuid; v_obligation_id uuid; v_invoice_id uuid; v_line_id uuid;
 recipe jsonb; payment_selection jsonb;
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
 result:=public.ccp_coaching_create_session(w,st,NULL,NULL,starts,'Synthetic private lesson',NULL,'inherit',NULL,req,true,'Synthetic reviewed note');
 v_session_id:=(result->'session'->>'id')::uuid;
 IF result->'session'->>'lesson_note' IS DISTINCT FROM 'Synthetic reviewed note' OR (result->'session'->>'duration_minutes')::int<>60 OR
  NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.session_id=v_session_id AND sp.student_id=st)
 THEN RAISE EXCEPTION 'SESSION_OR_ROSTER_FAILED'; END IF;
 replay:=public.ccp_coaching_create_session(w,st,NULL,NULL,starts,'Synthetic private lesson',NULL,'inherit',NULL,req,true,'Synthetic reviewed note');
 IF (replay->>'replayed')::boolean IS DISTINCT FROM true OR replay->'session'->>'id'<>v_session_id::text THEN
  RAISE EXCEPTION 'SESSION_REPLAY_FAILED'; END IF;
 result:=public.ccp_coaching_commit_lesson_observations(v_session_id,(result->'session'->>'updated_at')::timestamptz,
  jsonb_build_object('status','completed','actualStart',starts,'actualStartOrigin','teacher_observed',
   'actualDuration',55,'actualDurationOrigin','teacher_observed','instructorOutcome','worked','instructorOutcomeNote','Synthetic observed instructor work'),
  jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','present','note','',
   'actualMode','video','deliveryOrigin','teacher_observed','attendedMinutes',50,'durationOrigin','teacher_observed')),
  gen_random_uuid(),true);
 IF result->'session'->>'status'<>'completed' OR
  (result->'attendance'->0->>'actual_attended_minutes')::int<>50 THEN RAISE EXCEPTION 'OBSERVATION_FAILED'; END IF;
 result:=public.ccp_coaching_commit_lesson_observations(v_session_id,(result->'session'->>'updated_at')::timestamptz,
  '{}'::jsonb,jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',result->'attendance'->0->>'updated_at',
   'status','present','note','Note-only correction')),gen_random_uuid(),true);
 IF result->'attendance'->0->>'actual_delivery_mode' IS DISTINCT FROM 'video'
  OR (result->'attendance'->0->>'actual_attended_minutes')::int IS DISTINCT FROM 50
  OR result->'attendance'->0->>'duration_origin' IS DISTINCT FROM 'teacher_observed'
 THEN RAISE EXCEPTION 'OMITTED_OBSERVATION_FACTS_LOST: %',result; END IF;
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
 -- An unposted source preview is not a debt. The first approved partial
 -- payment must post and allocate in one transaction, leaving the draft private.
 result:=public.ccp_coaching_save_agreement_version(NULL,0,w,NULL,NULL,NULL,NULL,
  'coach_earning','coach_counterparty',payer,'USD','coach_compensation',current_date-30,NULL,NULL,NULL,
  '',NULL,true,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','per_session','role','standalone','eligibility','all_qualifying',
   'amountMinor',6000,'extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 ctx:=public.ccp_coaching_preview_terms_review(v_session_id,NULL,'coach_earning');
 PERFORM public.ccp_coaching_commit_terms_review(v_session_id,NULL,'coach_earning',ctx->>'previewHash',
  'Synthetic explicit terms review',gen_random_uuid(),true);
 recipe:=jsonb_build_object('kind','occurrence','sessionId',v_session_id,'studentId',NULL,'role','coach_earning','selectedExtras','[]'::jsonb);
 ctx:=public.ccp_coaching_preview_invoice_source(recipe);
 IF (ctx->>'amountMinor')::bigint<>6000 THEN RAISE EXCEPTION 'SOURCE_PREVIEW_AMOUNT_WRONG'; END IF;
 result:=public.ccp_coaching_save_invoice_draft(NULL,NULL,payer,'USD',current_date-3,current_date,
  ARRAY[]::uuid[],jsonb_build_array(jsonb_build_object('recipe',recipe,'previewHash',ctx->>'previewHash')),
  'Synthetic pending draft',gen_random_uuid(),true);
 v_invoice_id:=(result->>'invoiceId')::uuid;
 v_line_id:=(result->'pendingSources'->0->>'lineId')::uuid;
 ctx:=public.ccp_coaching_review_invoice_delivery(v_invoice_id,true);
 IF ctx->'invoice'->>'previewTotalMinor' IS DISTINCT FROM '6000' OR ctx->>'recipientHash' IS NULL OR
  jsonb_array_length(ctx->'invoice'->'pendingSources')<>1 OR EXISTS(SELECT 1 FROM public.financial_obligations WHERE session_id=v_session_id)
  THEN RAISE EXCEPTION 'PENDING_DELIVERY_PREVIEW_MUTATED_DEBT'; END IF;
 IF public.ccp_coaching_review_invoice_delivery(v_invoice_id,false)->>'recipientHash' IS NOT NULL
  THEN RAISE EXCEPTION 'ANONYMIZED_DELIVERY_REVIEW_EXPOSED_RECIPIENT'; END IF;

 IF result->>'status'<>'draft' OR (result->>'previewTotalMinor')::bigint<>6000
  OR (result->'balance'->>'net_due')::bigint<>0
  OR EXISTS(SELECT 1 FROM public.financial_obligations WHERE session_id=v_session_id) THEN RAISE EXCEPTION 'SAVED_DRAFT_CREATED_DEBT'; END IF;
 ctx:=public.ccp_coaching_preview_invoice(v_invoice_id);
 req:=gen_random_uuid();
 payment_selection:=jsonb_build_array(jsonb_build_object('lineId',v_line_id,'amountMinor',2500));
 result:=public.ccp_coaching_record_invoice_payment(v_invoice_id,ctx->>'previewHash',2500,observed,
  'bank_transfer',NULL,NULL,'Synthetic partial payment',payment_selection,req,true);
 IF result->'invoice'->>'status'<>'draft' OR result->'invoice'->>'sentAt' IS NOT NULL
  OR (result->'invoice'->'balance'->>'net_due')::bigint<>6000
  OR (result->'invoice'->'balance'->>'net_allocated')::bigint<>2500
  OR (result->'invoice'->'balance'->>'outstanding')::bigint<>3500
  OR jsonb_array_length(result->'invoice'->'pendingSources')<>0
  OR (SELECT count(*) FROM public.financial_obligations WHERE session_id=v_session_id)<>1 THEN
  RAISE EXCEPTION 'INVOICE_PAYMENT_PROMOTION_FAILED: %',result; END IF;
 replay:=public.ccp_coaching_record_invoice_payment(v_invoice_id,ctx->>'previewHash',2500,observed,
  'bank_transfer',NULL,NULL,'Synthetic partial payment',payment_selection,req,true);
 IF (replay->>'replayed')::boolean IS DISTINCT FROM true OR replay->'payment'->>'id'<>result->'payment'->>'id' THEN
  RAISE EXCEPTION 'INVOICE_PAYMENT_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_record_invoice_payment(v_invoice_id,ctx->>'previewHash',2500,observed,
   'bank_transfer',NULL,NULL,'Synthetic stale preview',payment_selection,gen_random_uuid(),true);
  RAISE EXCEPTION 'STALE_INVOICE_PAYMENT_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 ctx:=public.ccp_coaching_preview_invoice(v_invoice_id);
 v_line_id:=(ctx->'items'->0->>'lineId')::uuid;
 BEGIN
  PERFORM public.ccp_coaching_save_invoice_draft(v_invoice_id,ctx->>'previewHash',payer,'USD',current_date-3,current_date,
   ARRAY[v_obligation_id], '[]'::jsonb,'Would discard paid line',gen_random_uuid(),true);
  RAISE EXCEPTION 'PAID_FLOOR_BYPASSED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 result:=public.ccp_coaching_record_invoice_payment(v_invoice_id,ctx->>'previewHash',3500,observed,
  'bank_transfer',NULL,NULL,'Synthetic final payment',jsonb_build_array(jsonb_build_object('lineId',v_line_id,'amountMinor',3500)),gen_random_uuid(),true);
 IF result->'invoice'->>'status'<>'draft' OR result->'invoice'->>'sentAt' IS NOT NULL
  OR (result->'invoice'->'balance'->>'settled')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'PAID_UNSENT_PRIVACY_FAILED'; END IF;
 ctx:=public.ccp_coaching_preview_invoice(v_invoice_id);
 result:=public.ccp_coaching_issue_invoice(v_invoice_id,ctx->>'previewHash',gen_random_uuid(),true);
 IF result->>'deliveryState'<>'approved' OR result->'invoice'->>'status'<>'draft' OR result->'invoice'->>'sentAt' IS NOT NULL
  THEN RAISE EXCEPTION 'APPROVAL_EXPOSED_UNSENT_DRAFT'; END IF;
 PERFORM set_config('ccp.test_delivery_claim',result->>'deliveryClaimId',true);
 PERFORM set_config('ccp.test_delivery_invoice',v_invoice_id::text,true);
 BEGIN
  PERFORM public.ccp_coaching_claim_invoice_delivery(t,(result->>'deliveryClaimId')::uuid,gen_random_uuid());
  RAISE EXCEPTION 'UNTRUSTED_DELIVERY_CLAIM_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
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
DO $makeup_snapshot$
DECLARE
 t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000002';
 st uuid:='00000000-0000-4000-8000-000000000003';
 lesson uuid; result jsonb; expiry timestamptz; revision timestamptz; marked timestamptz;
BEGIN
 INSERT INTO public.teacher_settings(teacher_id,no_show_earns_makeup,makeup_credit_expiry_days)
 VALUES(t,true,14) ON CONFLICT(teacher_id) DO UPDATE SET no_show_earns_makeup=true,makeup_credit_expiry_days=14;
 result:=public.ccp_coaching_create_session(w,st,NULL,NULL,clock_timestamp()-interval '5 days','Synthetic missed lesson',NULL,'inherit',NULL,gen_random_uuid(),true);
 lesson:=(result->'session'->>'id')::uuid;
 result:=public.ccp_coaching_commit_lesson_observations(lesson,(result->'session'->>'updated_at')::timestamptz,
  jsonb_build_object('status','completed'),jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','absent','note','')),gen_random_uuid(),true);
 revision:=(result->'session'->>'updated_at')::timestamptz;
 marked:=(result->'attendance'->0->>'updated_at')::timestamptz;
 expiry:=(result->'attendance'->0->>'makeup_expires_at_snapshot')::timestamptz;
 IF expiry IS NULL OR (result->'attendance'->0->>'makeup_eligible_snapshot')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'MAKEUP_POLICY_NOT_CAPTURED'; END IF;
 UPDATE public.teacher_settings SET no_show_earns_makeup=false,makeup_credit_expiry_days=1 WHERE teacher_id=t;
 result:=public.ccp_coaching_commit_lesson_observations(lesson,revision,'{}'::jsonb,
  jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',marked,'status','absent','note','Reviewed note')),gen_random_uuid(),true);
 IF (result->'attendance'->0->>'makeup_eligible_snapshot')::boolean IS DISTINCT FROM true OR
  (result->'attendance'->0->>'makeup_expires_at_snapshot')::timestamptz IS DISTINCT FROM expiry THEN
  RAISE EXCEPTION 'HISTORICAL_MAKEUP_POLICY_CHANGED'; END IF;
 result:=public.ccp_coaching_create_makeup(lesson,st,(result->'session'->>'updated_at')::timestamptz,
  (result->'attendance'->0->>'updated_at')::timestamptz,clock_timestamp()+interval '7 days',NULL,'inherit',NULL,gen_random_uuid(),true);
 IF result->'session'->>'makeup_for_session_id' IS DISTINCT FROM lesson::text THEN RAISE EXCEPTION 'FROZEN_MAKEUP_NOT_REDEEMABLE'; END IF;
END;
$makeup_snapshot$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $claim$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; attempt uuid:=gen_random_uuid(); result jsonb;
BEGIN
 result:=public.ccp_coaching_claim_invoice_delivery(t,current_setting('ccp.test_delivery_claim')::uuid,attempt);
 IF result->'recipient'->>'email'<>'office@example.test' OR (result->'balance'->>'outstanding')::bigint<>0 THEN
  RAISE EXCEPTION 'DELIVERY_CLAIM_RECIPIENT_OR_BALANCE_WRONG'; END IF;
 PERFORM set_config('ccp.test_delivery_attempt',attempt::text,true);
 BEGIN
  PERFORM public.ccp_coaching_resolve_invoice_delivery(t,current_setting('ccp.test_delivery_claim')::uuid,attempt,'delivered','not-staged',repeat('a',64));
  RAISE EXCEPTION 'DELIVERY_WITHOUT_BYTES_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%DELIVERY_PDF_NOT_STAGED_OR_MISMATCHED%' THEN RAISE; END IF;
 END;
 PERFORM public.ccp_coaching_stage_invoice_pdf(t,current_setting('ccp.test_delivery_claim')::uuid,attempt,
  encode(convert_to('%PDF-1.7 synthetic invoice A','UTF8'),'base64'),encode(extensions.digest(convert_to('%PDF-1.7 synthetic invoice A','UTF8'),'sha256'),'hex'));
 IF (public.ccp_coaching_stage_invoice_pdf(t,current_setting('ccp.test_delivery_claim')::uuid,attempt,
  encode(convert_to('%PDF-1.7 synthetic invoice A','UTF8'),'base64'),encode(extensions.digest(convert_to('%PDF-1.7 synthetic invoice A','UTF8'),'sha256'),'hex'))->>'replayed')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'PDF_STAGE_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_stage_invoice_pdf(t,current_setting('ccp.test_delivery_claim')::uuid,attempt,
   encode(convert_to('%PDF-1.7 changed','UTF8'),'base64'),encode(extensions.digest(convert_to('%PDF-1.7 changed','UTF8'),'sha256'),'hex'));
  RAISE EXCEPTION 'STAGED_PDF_CHANGED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%DELIVERY_PDF_ALREADY_STAGED%' THEN RAISE; END IF;
 END;
 PERFORM public.ccp_coaching_resolve_invoice_delivery(t,current_setting('ccp.test_delivery_claim')::uuid,attempt,'uncertain',NULL);
END;
$claim$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $fence$
DECLARE inv uuid:=current_setting('ccp.test_delivery_invoice')::uuid; snap jsonb; obs uuid[];
BEGIN
 snap:=public.ccp_coaching_preview_invoice(inv);
 SELECT array_agg(i.obligation_id) INTO obs FROM public.invoice_items i WHERE i.invoice_id=inv AND i.released_at IS NULL;
 BEGIN
  PERFORM public.ccp_coaching_save_invoice_draft(inv,snap->>'previewHash',(snap->>'accountId')::uuid,snap->>'currency',
   (snap->>'periodStart')::date,(snap->>'periodEnd')::date,obs,'[]'::jsonb,'Blocked while delivery uncertain',gen_random_uuid(),true);
  RAISE EXCEPTION 'UNRESOLVED_DELIVERY_NOT_FENCED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%INVOICE_DELIVERY_RECONCILIATION_REQUIRED%' THEN RAISE; END IF;
 END;
END;
$fence$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $resolve$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; result jsonb;
BEGIN
 result:=public.ccp_coaching_resolve_invoice_delivery(t,current_setting('ccp.test_delivery_claim')::uuid,
  current_setting('ccp.test_delivery_attempt')::uuid,'delivered','synthetic-message-reference',encode(extensions.digest(convert_to('%PDF-1.7 synthetic invoice A','UTF8'),'sha256'),'hex'));
 IF result->>'state'<>'delivered' OR NOT EXISTS(SELECT 1 FROM public.invoices i WHERE i.teacher_id=t
  AND i.id=current_setting('ccp.test_delivery_invoice')::uuid AND i.document_status='sent' AND i.sent_at IS NOT NULL)
 THEN RAISE EXCEPTION 'VERIFIED_DELIVERY_NOT_RECORDED'; END IF;
END;
$resolve$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $native_credit$
DECLARE w uuid:='00000000-0000-4000-8000-000000000002'; st uuid:='00000000-0000-4000-8000-000000000003';
 payer uuid:='00000000-0000-4000-8000-000000000004'; start_at timestamptz:=clock_timestamp()-interval '10 days';
 day_on date:=(start_at AT TIME ZONE 'UTC')::date; lesson uuid; pkg uuid; dst uuid; decision uuid; result jsonb; snap jsonb;
BEGIN
 result:=public.ccp_coaching_create_session(w,st,NULL,NULL,start_at,'Synthetic prepaid lesson',NULL,'inherit',NULL,gen_random_uuid(),true);
 lesson:=(result->'session'->>'id')::uuid;
 PERFORM public.ccp_coaching_save_agreement_version(NULL,0,w,st,NULL,NULL,lesson,'participant_charge','exact',payer,'USD','prepaid',
  day_on,day_on,NULL,NULL,'Synthetic prepaid terms','explicit',true,false,false,false,false,false,'[]'::jsonb,NULL,gen_random_uuid(),true);
 PERFORM public.ccp_coaching_commit_lesson_observations(lesson,(result->'session'->>'updated_at')::timestamptz,
  '{"status":"completed"}'::jsonb,jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','present','note','')),gen_random_uuid(),true);
 result:=public.ccp_coaching_create_credit_package(st,w,payer,NULL,'private','lesson_count',4,1,NULL,NULL,NULL,NULL,'USD',0,NULL,day_on,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);
 pkg:=(result->'package'->>'id')::uuid;
 snap:=public.ccp_coaching_preview_coverage(lesson,st,pkg,NULL,ARRAY[]::uuid[],false);
 result:=public.ccp_coaching_commit_coverage(lesson,st,pkg,NULL,ARRAY[]::uuid[],false,snap->>'previewHash',gen_random_uuid(),true);
 decision:=(result->'decision'->>'id')::uuid;
 IF (result->'redemption'->>'quantity')::int IS DISTINCT FROM 1 OR result->'redemption'->>'covered_amount_minor' IS NOT NULL
  OR (public.ccp_coaching_credit_preview(pkg)->>'remainingQuantity')::int IS DISTINCT FROM 3 THEN
  RAISE EXCEPTION 'NATIVE_LESSON_CREDIT_DEDUCTION_FAILED'; END IF;
 PERFORM public.ccp_coaching_reverse_participant_settlement(lesson,st,decision,'Synthetic reviewed return',gen_random_uuid(),true);
 IF (public.ccp_coaching_credit_preview(pkg)->>'remainingQuantity')::int IS DISTINCT FROM 4
 OR (public.ccp_coaching_credit_preview(pkg)->>'returnedQuantity')::int IS DISTINCT FROM 1 THEN
  RAISE EXCEPTION 'NATIVE_CREDIT_RETURN_FAILED'; END IF;
 result:=public.ccp_coaching_create_credit_package(st,w,payer,NULL,'private','lesson_count',1,1,NULL,NULL,NULL,NULL,'USD',0,NULL,day_on,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);
 dst:=(result->'package'->>'id')::uuid;
 PERFORM public.ccp_coaching_transfer_package_units(pkg,dst,2,4,1,'Synthetic reviewed transfer',gen_random_uuid(),true);
 IF (public.ccp_coaching_credit_preview(pkg)->>'remainingQuantity')::int IS DISTINCT FROM 2
 OR (public.ccp_coaching_credit_preview(dst)->>'remainingQuantity')::int IS DISTINCT FROM 3 THEN RAISE EXCEPTION 'NATIVE_CREDIT_TRANSFER_FAILED'; END IF;
 result:=public.ccp_coaching_list_packages(st,w,0,1);
 IF (result->>'total')::int<>3 OR jsonb_array_length(result->'packages')<>1 THEN RAISE EXCEPTION 'NATIVE_PACKAGE_PAGE_FAILED'; END IF;
 result:=public.ccp_coaching_list_agreements(w,NULL,0,1);
 IF (result->>'total')::int<>2 OR jsonb_array_length(result->'agreements')<>1 THEN RAISE EXCEPTION 'NATIVE_AGREEMENT_PAGE_FAILED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.ccp_coaching_finance_options(w,st)->'sessions') s WHERE s->>'id'=lesson::text) THEN
  RAISE EXCEPTION 'NATIVE_FINANCE_SELECTION_FAILED'; END IF;
END;
$native_credit$;
DO $native_period$
DECLARE w uuid:='00000000-0000-4000-8000-000000000002'; st uuid:='00000000-0000-4000-8000-000000000003';
 payer uuid:='00000000-0000-4000-8000-000000000004'; first_on date:=(date_trunc('month',current_date::timestamp)-interval '1 month')::date;
 last_on date:=(date_trunc('month',current_date::timestamp)-interval '1 day')::date; aid uuid; vid uuid; req uuid:=gen_random_uuid(); r jsonb; review jsonb; snap jsonb;
BEGIN
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,st,NULL,NULL,NULL,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
  first_on,NULL,NULL,NULL,'Synthetic fixed compensation',NULL,true,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','fixed_period','role','standalone','eligibility','all_qualifying','amountMinor',42000,'periodCadence','calendar_month','extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 aid:=(r->'agreement'->>'id')::uuid;vid:=(r->'version'->>'id')::uuid;
 review:=public.ccp_coaching_review_periods(w,first_on,last_on,'USD',payer,0,30);
 snap:=public.ccp_coaching_preview_period(vid,NULL,NULL,first_on,last_on);
 IF (review->>'total')::int IS DISTINCT FROM 1 OR review->'items'->0->>'previewHash' IS DISTINCT FROM snap->>'previewHash'
 OR (review->'items'->0->>'amountMinor')::bigint IS DISTINCT FROM 42000 THEN RAISE EXCEPTION 'PERIOD_REVIEW_MISMATCH: %',review; END IF;
 PERFORM public.ccp_coaching_post_period(vid,NULL,NULL,first_on,last_on,snap->>'previewHash',gen_random_uuid(),true);
 IF (public.ccp_coaching_review_periods(w,first_on,last_on,'USD',payer,0,30)->>'total')::int IS DISTINCT FROM 0 THEN
  RAISE EXCEPTION 'POSTED_PERIOD_REVIEWED_TWICE'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_close_agreement_version(aid,vid,1,last_on-1,'Synthetic conflicting closure',gen_random_uuid(),true);
  RAISE EXCEPTION 'HISTORY_ERASING_CLOSURE_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 r:=public.ccp_coaching_close_agreement_version(aid,vid,1,current_date,'Synthetic reviewed closure',req,true);
 IF (r->>'revision')::int IS DISTINCT FROM 2 OR r->>'endsOn' IS DISTINCT FROM current_date::text THEN RAISE EXCEPTION 'CLOSURE_FAILED'; END IF;
 IF (public.ccp_coaching_close_agreement_version(aid,vid,1,current_date,'Synthetic reviewed closure',req,true)->>'replayed')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'CLOSURE_REPLAY_FAILED'; END IF;
END;
$native_period$;
DO $portal_prepare$
DECLARE t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000002'; st uuid:='00000000-0000-4000-8000-000000000003';
 payer uuid:='00000000-0000-4000-8000-000000000004'; contact uuid:='00000000-0000-4000-8000-000000000005';
 grant_id uuid:=gen_random_uuid(); r jsonb; inv uuid; source_id uuid;
BEGIN
 INSERT INTO public.student_contacts(teacher_id,student_id,contact_id,relationship_label,may_receive_messages)
 VALUES(t,st,contact,'Synthetic authorized contact',true);
 INSERT INTO public.portal_access_grants(id,teacher_id,student_id,contact_id,workplace_id,billing_account_id,permissions,expires_at)
 VALUES(grant_id,t,st,contact,w,payer,ARRAY['finance'],clock_timestamp()+interval '1 day');
 PERFORM set_config('ccp.test_finance_grant',grant_id::text,true);
 -- A venue ahead of the teacher's reporting calendar must admit its
 -- own current enrollment. Also verify future-only periods cannot
 -- produce a false successful current enrollment receipt.
 DECLARE
  venue uuid:=gen_random_uuid(); dated_grant uuid:=gen_random_uuid(); future_venue uuid:=gen_random_uuid();
  venue_day date:=(statement_timestamp() AT TIME ZONE 'Pacific/Kiritimati')::date;
  join_request uuid:=gen_random_uuid(); join_payload jsonb; joined jsonb;
 BEGIN
  INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency)
   VALUES(venue,t,'Synthetic dated portal venue','Pacific/Kiritimati','USD'),
    (future_venue,t,'Synthetic future-only venue','Pacific/Kiritimati','USD');
  join_payload:=jsonb_build_object('workplaceId',venue,'studentId',st,'idempotencyKey',join_request);
  joined:=public.agent_coaching_mutate('workplaces.enroll',join_payload,NULL,join_request,'synthetic-website');
  IF joined->>'startsOn' IS DISTINCT FROM venue_day::text OR joined->>'membershipId' IS NULL
   OR public.agent_coaching_mutate('workplaces.enroll',join_payload,NULL,join_request,'synthetic-mcp') IS DISTINCT FROM joined
   THEN RAISE EXCEPTION 'VENUE_JOIN_REPLAY_OR_DATE_MISMATCH'; END IF;
  INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
   VALUES(t,future_venue,st,venue_day+2,'manual');
  BEGIN
   PERFORM public.agent_coaching_mutate('workplaces.enroll',jsonb_build_object('workplaceId',future_venue,'studentId',st),NULL,gen_random_uuid(),'synthetic-mcp');
   RAISE EXCEPTION 'FUTURE_ONLY_ENROLLMENT_FALSE_SUCCESS';
  EXCEPTION WHEN check_violation THEN
   IF SQLERRM<>'FUTURE_ENROLLMENT_CONFLICT' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.workplace_enrollments WHERE teacher_id=t AND student_id=st AND workplace_id=future_venue)<>1
   THEN RAISE EXCEPTION 'FUTURE_ENROLLMENT_MUTATED'; END IF;
  INSERT INTO public.portal_access_grants(id,teacher_id,student_id,contact_id,workplace_id,billing_account_id,permissions,expires_at)
   VALUES(dated_grant,t,st,contact,venue,payer,ARRAY['calendar','finance'],clock_timestamp()+interval '1 day');
  PERFORM set_config('ccp.test_dated_grant',dated_grant::text,true);
  PERFORM set_config('ccp.test_dated_venue',venue::text,true);
 END;

 r:=public.ccp_coaching_create_credit_package(st,w,payer,NULL,'private','lesson_count',4,1,NULL,NULL,NULL,NULL,'USD',4800,current_date,current_date,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);
 source_id:=(r->'purchaseObligation'->>'id')::uuid;
 r:=public.ccp_coaching_create_invoice_document(payer,'USD',current_date,current_date,ARRAY[source_id],'Private synthetic purchase',gen_random_uuid(),true);
 inv:=(r->'invoice'->>'id')::uuid;
 PERFORM set_config('ccp.test_portal_invoice',inv::text,true);
 r:=public.ccp_coaching_preview_invoice(inv);
 r:=public.ccp_coaching_issue_invoice(inv,r->>'previewHash',gen_random_uuid(),true);
 PERFORM set_config('ccp.test_portal_delivery',r->>'deliveryClaimId',true);
 BEGIN
  PERFORM public.ccp_coaching_portal_invoices(repeat('A',43));
  RAISE EXCEPTION 'AUTHENTICATED_PORTAL_SERVICE_RPC_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END;
$portal_prepare$;
DO $approved_cancel_notice$
DECLARE t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000002';
 st uuid:='00000000-0000-4000-8000-000000000003'; req uuid:=gen_random_uuid(); second_contact uuid:=gen_random_uuid();
 created jsonb; saved jsonb; rows jsonb; sid uuid; revision timestamptz;
BEGIN
 created:=public.ccp_coaching_create_session(w,st,NULL,NULL,clock_timestamp()+interval '400 days',
  'Synthetic cancellation notice',NULL,'specified',45,gen_random_uuid(),true);
 sid:=(created->'session'->>'id')::uuid;revision:=(created->'session'->>'updated_at')::timestamptz;
 rows:=jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','teacher_cancelled',
  'note','Private synthetic note','cancelReason','Private synthetic reason','notifyFamily',true));
 INSERT INTO public.contacts(id,teacher_id,display_name,email) VALUES(second_contact,t,'Ambiguous synthetic recipient','second-cancel@example.test');
 INSERT INTO public.student_contacts(teacher_id,student_id,contact_id,relationship_label,may_receive_messages)
 VALUES(t,st,second_contact,'Synthetic second approved contact',true);
 BEGIN
  PERFORM public.ccp_coaching_commit_lesson_observations(sid,revision,'{}'::jsonb,rows,req,true);
  RAISE EXCEPTION 'AMBIGUOUS_CANCELLATION_RECIPIENT_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM<>'CANCELLATION_NOTICE_REQUIRES_ONE_APPROVED_CONTACT' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.session_attendance WHERE teacher_id=t AND session_id=sid)
  OR (SELECT updated_at FROM public.teaching_sessions WHERE teacher_id=t AND id=sid) IS DISTINCT FROM revision THEN
  RAISE EXCEPTION 'FAILED_NOTICE_LEFT_PARTIAL_ATTENDANCE'; END IF;
 UPDATE public.student_contacts SET may_receive_messages=false WHERE teacher_id=t AND contact_id=second_contact AND student_id=st;
 saved:=public.ccp_coaching_commit_lesson_observations(sid,revision,'{}'::jsonb,rows,req,true);
 IF saved->>'notificationsQueued' IS DISTINCT FROM '1'
  OR public.ccp_coaching_commit_lesson_observations(sid,revision,'{}'::jsonb,rows,req,true)
    IS DISTINCT FROM (saved||'{"replayed":true}'::jsonb) THEN
  RAISE EXCEPTION 'NOTICE_QUEUE_REPLAY_FAILED'; END IF;
 PERFORM set_config('ccp.test_cancel_notice_session',sid::text,true);
 PERFORM set_config('ccp.test_cancel_notice_request',req::text,true);
END;
$approved_cancel_notice$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $portal_read$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; attempt uuid:=gen_random_uuid(); result jsonb;
 cash uuid; pkg uuid; allocation uuid; refund_request uuid:=gen_random_uuid(); refund_at timestamptz:=clock_timestamp();
 g uuid:=current_setting('ccp.test_finance_grant')::uuid; inv uuid:=current_setting('ccp.test_portal_invoice')::uuid;
 claim uuid:=current_setting('ccp.test_portal_delivery')::uuid; secret text:=repeat('A',43);
BEGIN
 IF (SELECT count(*) FROM public.ccp_delivery_outbox WHERE teacher_id=t AND session_id=current_setting('ccp.test_cancel_notice_session')::uuid
  AND kind='session_cancel_contacts' AND state='pending' AND payload->>'requestId'=current_setting('ccp.test_cancel_notice_request')
  AND payload->>'approvedBy'=t::text AND payload->>'contactId'='00000000-0000-4000-8000-000000000005'
  AND NOT (payload ? 'note' OR payload ? 'cancelReason') AND payload->>'emailDigest' IS NOT NULL)<>1
  OR (SELECT count(*) FROM public.ccp_delivery_outbox WHERE teacher_id=t AND session_id=current_setting('ccp.test_cancel_notice_session')::uuid)<>1 THEN
  RAISE EXCEPTION 'NOTICE_QUEUE_PRIVACY_OR_DUPLICATION'; END IF;
 UPDATE public.portal_access_grants SET token_digest=encode(extensions.digest(secret,'sha256'),'hex'),issued_at=clock_timestamp()
 WHERE teacher_id=t AND id=g;
 IF public.ccp_coaching_portal_invoices(secret)<>'[]'::jsonb THEN RAISE EXCEPTION 'UNSENT_OR_COACH_ONLY_INVOICE_DISCLOSED'; END IF;
 DECLARE
  dated_grant uuid:=current_setting('ccp.test_dated_grant')::uuid;
  dated_venue uuid:=current_setting('ccp.test_dated_venue')::uuid;
  dated_secret text:=repeat('B',43); saved_zone text;
  venue_day date:=(statement_timestamp() AT TIME ZONE 'Pacific/Kiritimati')::date;
 BEGIN
  SELECT timezone INTO saved_zone FROM public.teacher_settings WHERE teacher_id=t;
  UPDATE public.teacher_settings SET timezone='Etc/GMT+12' WHERE teacher_id=t;
  UPDATE public.portal_access_grants SET token_digest=encode(extensions.digest(dated_secret,'sha256'),'hex'),issued_at=clock_timestamp()
   WHERE teacher_id=t AND id=dated_grant;
  IF public.ccp_coaching_feed_projection(dated_secret,true,venue_day,venue_day+1) IS DISTINCT FROM '{"occurrences":[],"blocked":[]}'::jsonb
   OR public.ccp_coaching_portal_invoices(dated_secret) IS DISTINCT FROM '[]'::jsonb THEN
   RAISE EXCEPTION 'DATED_PORTAL_CURRENT_SCOPE_FAILED'; END IF;
  UPDATE public.teacher_settings SET timezone='Pacific/Kiritimati' WHERE teacher_id=t;
  IF public.ccp_coaching_feed_projection(dated_secret,true,venue_day,venue_day+1) IS DISTINCT FROM '{"occurrences":[],"blocked":[]}'::jsonb
   OR public.ccp_coaching_portal_invoices(dated_secret) IS DISTINCT FROM '[]'::jsonb THEN
   RAISE EXCEPTION 'REPORTING_TIMEZONE_CHANGED_CURRENT_GRANT'; END IF;
  -- Move only the synthetic venue calendar behind the immutable start.
  UPDATE public.workplaces SET timezone='Etc/GMT+12' WHERE teacher_id=t AND id=dated_venue;
  BEGIN
   PERFORM public.ccp_coaching_feed_projection(dated_secret,true,venue_day,venue_day+1);
   RAISE EXCEPTION 'FUTURE_PORTAL_CALENDAR_SCOPE_ACCEPTED';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
   PERFORM public.ccp_coaching_portal_invoices(dated_secret);
   RAISE EXCEPTION 'FUTURE_PORTAL_FINANCE_SCOPE_ACCEPTED';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.workplaces SET timezone='Pacific/Kiritimati' WHERE teacher_id=t AND id=dated_venue;
  UPDATE public.teacher_settings SET timezone=saved_zone WHERE teacher_id=t;
  UPDATE public.portal_access_grants SET revoked_at=clock_timestamp(),token_digest=NULL WHERE teacher_id=t AND id=dated_grant;
 END;

 PERFORM public.ccp_coaching_claim_invoice_delivery(t,claim,attempt);
 PERFORM public.ccp_coaching_stage_invoice_pdf(t,claim,attempt,
  encode(convert_to('%PDF-1.7 synthetic invoice B','UTF8'),'base64'),encode(extensions.digest(convert_to('%PDF-1.7 synthetic invoice B','UTF8'),'sha256'),'hex'));
 PERFORM public.ccp_coaching_resolve_invoice_delivery(t,claim,attempt,'delivered','synthetic-portal-message',encode(extensions.digest(convert_to('%PDF-1.7 synthetic invoice B','UTF8'),'sha256'),'hex'));
 result:=public.ccp_coaching_portal_invoices(secret);
 IF jsonb_array_length(result)<>1 OR result->0->>'id' IS DISTINCT FROM inv::text
 OR result->0->>'kind'<>'prepaid_purchase' OR (result->0->>'subtotalCents')::bigint<>4800
 OR (result->0->>'paidCents')::bigint<>0 OR result->0->>'checkoutUrl' IS NOT NULL THEN
  RAISE EXCEPTION 'PORTAL_NATIVE_BALANCE_OR_SCOPE_FAILED'; END IF;
 -- A synthetic provider claim and succeeded intent, never real provider traffic.
 PERFORM public.ccp_coaching_claim_verified_checkout(t,inv,(SELECT revision FROM public.invoices WHERE id=inv),4800,
  'acct_synthetic','cs_test_refund_fixture','https://checkout.stripe.com/c/pay/cs_test_refund_fixture',NULL);
 result:=public.ccp_coaching_complete_verified_checkout(t,inv,'acct_synthetic','cs_test_refund_fixture','pi_refund_fixture',4800,'USD',refund_at);
 cash:=(result->>'paymentId')::uuid;allocation:=(result->'allocations'->0->>'id')::uuid;
 SELECT f.source_package_id INTO pkg FROM public.payment_allocations a JOIN public.financial_obligations f ON f.teacher_id=a.teacher_id AND f.id=a.obligation_id
  WHERE a.teacher_id=t AND a.id=allocation;
 IF pkg IS NULL THEN RAISE EXCEPTION 'PROVIDER_PACKAGE_FIXTURE_MISSING'; END IF;
 result:=public.ccp_coaching_portal_invoices(secret);
 IF result->0->>'status'<>'paid' OR (result->0->>'paidCents')::bigint<>4800 THEN RAISE EXCEPTION 'PROVIDER_PAYMENT_PORTAL_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_reconcile_verified_refund(t,cash,'acct_synthetic','pi_refund_fixture','re_refund_fixture',1200,'USD',refund_at,
   NULL,NULL,NULL,NULL,'Synthetic incorrect generic refund',gen_random_uuid());
  RAISE EXCEPTION 'GENERIC_PACKAGE_REFUND_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 result:=public.ccp_coaching_reconcile_verified_refund(t,cash,'acct_synthetic','pi_refund_fixture', 're_refund_fixture',1200,'USD',refund_at,
  pkg,allocation,1,4,'Synthetic reviewed provider refund',refund_request);
 IF (SELECT count(*) FROM public.financial_reversals WHERE teacher_id=t AND operation_request_id=refund_request AND effective_at=refund_at)<>3 OR result->'refund'->>'provider_refund_id'<>'re_refund_fixture' OR (result->>'replayed')::boolean IS DISTINCT FROM false THEN RAISE EXCEPTION 'PROVIDER_REFUND_NOT_RECORDED'; END IF;
 result:=public.ccp_coaching_reconcile_verified_refund(t,cash,'acct_synthetic','pi_refund_fixture','re_refund_fixture',1200,'USD',refund_at,
  pkg,allocation,1,4,'Synthetic reviewed provider refund',gen_random_uuid());
 IF (result->>'replayed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'PROVIDER_REFUND_DUPLICATE'; END IF;
 result:=public.ccp_coaching_portal_invoices(secret);
 IF result->0->>'status'<>'paid' OR (result->0->>'paidCents')::bigint<>3600 OR (result->0->>'subtotalCents')::bigint<>3600 THEN RAISE EXCEPTION 'PROVIDER_REFUND_PORTAL_FAILED'; END IF;
 UPDATE public.portal_access_grants SET revoked_at=clock_timestamp(),token_digest=NULL WHERE teacher_id=t AND id=g;
 BEGIN
  PERFORM public.ccp_coaching_portal_invoices(secret);
  RAISE EXCEPTION 'REVOKED_PORTAL_SECRET_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END;
$portal_read$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $temporal_group$
DECLARE
 t uuid:=auth.uid();
 w uuid:='00000000-0000-4000-8000-000000000002';
 st uuid:='00000000-0000-4000-8000-000000000003';
 g uuid; membership uuid; rejoined uuid; req uuid; p jsonb; r jsonb;
BEGIN
 r:=public.agent_coaching_mutate('groups.create',jsonb_build_object('workplaceId',w,'name','Synthetic dated group'),NULL,gen_random_uuid(),'test');
 g:=(r->>'entityId')::uuid;
 req:=gen_random_uuid();
 p:=jsonb_build_object('groupId',g,'studentId',st,'startsOn',current_date+20,'endsOn',current_date+24,'confirmed',true);
 r:=public.agent_coaching_mutate('groups.enroll',p,NULL,req,'test');
 membership:=(r->'membership'->>'id')::uuid;
 IF public.agent_coaching_mutate('groups.enroll',p,NULL,req,'test-replay') IS DISTINCT FROM r THEN
  RAISE EXCEPTION 'GROUP_JOIN_REPLAY_FAILED'; END IF;
 IF jsonb_array_length(public.ccp_coaching_list_group_memberships(g,current_date+19,false)->'memberships')<>0
  OR jsonb_array_length(public.ccp_coaching_list_group_memberships(g,current_date+20,false)->'memberships')<>1
  OR jsonb_array_length(public.ccp_coaching_list_group_memberships(g,current_date+25,false)->'memberships')<>0 THEN
  RAISE EXCEPTION 'GROUP_ASOF_FAILED'; END IF;
 BEGIN
  PERFORM public.agent_coaching_mutate('groups.enroll',p||jsonb_build_object('startsOn',current_date+22),NULL,gen_random_uuid(),'test');
  RAISE EXCEPTION 'GROUP_OVERLAP_ACCEPTED';
 EXCEPTION WHEN exclusion_violation THEN NULL;
 END;
 r:=public.agent_coaching_mutate('groups.unenroll',jsonb_build_object('membershipId',membership,'expectedRevision',1,'mode','cancel','endsOn',NULL,'reason','Synthetic future cancellation','confirmed',true),NULL,gen_random_uuid(),'test');
 IF r->'membership'->>'cancelled_at' IS NULL OR (r->'membership'->>'revision')::integer<>2 THEN RAISE EXCEPTION 'GROUP_CANCEL_FAILED'; END IF;
 r:=public.agent_coaching_mutate('groups.enroll',jsonb_build_object('groupId',g,'studentId',st,'startsOn',current_date+22,'endsOn',current_date+30,'confirmed',true),NULL,gen_random_uuid(),'test');
 rejoined:=(r->'membership'->>'id')::uuid;
 IF rejoined=membership OR jsonb_array_length(public.ccp_coaching_list_group_memberships(g,NULL,true)->'memberships')<>2 THEN RAISE EXCEPTION 'GROUP_REJOIN_HISTORY_FAILED'; END IF;
 r:=public.ccp_coaching_create_session(w,NULL,g,NULL,(current_date+23+time '10:00') AT TIME ZONE 'UTC','Synthetic group roster',NULL,'specified',45,gen_random_uuid(),true);
 IF NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=(r->'session'->>'id')::uuid
  AND sp.student_id=st AND sp.group_membership_id=rejoined AND sp.group_membership_revision=1) THEN
  RAISE EXCEPTION 'FROZEN_GROUP_MEMBERSHIP_FAILED'; END IF;
 BEGIN
  PERFORM public.agent_coaching_mutate('groups.unenroll',jsonb_build_object('membershipId',rejoined,'expectedRevision',1,'mode','cancel','endsOn',NULL,'reason','Synthetic booked cancellation','confirmed',true),NULL,gen_random_uuid(),'test');
  RAISE EXCEPTION 'GROUP_BOOKED_MEMBERSHIP_CANCELLED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 IF (SELECT count(*) FROM public.group_membership_events WHERE teacher_id=t AND membership_id IN (membership,rejoined))<>3 THEN
  RAISE EXCEPTION 'GROUP_MEMBERSHIP_AUDIT_FAILED'; END IF;
END;
$temporal_group$;
DO $material_history$
DECLARE t uuid:=auth.uid(); st uuid:='00000000-0000-4000-8000-000000000003';
 mid uuid; aid uuid; ev uuid; link uuid; req uuid; r jsonb; prior jsonb; local_day date;
 fen text:='8/8/8/8/8/8/4K3/7k w - - 0 1';
BEGIN
 r:=public.ccp_material_catalog_create('puzzle','Synthetic versioned puzzle','Original instructions',NULL,
  jsonb_build_object('fen',fen,'solution','Ke3','themes','[]'::jsonb),gen_random_uuid());
 mid:=(r->>'id')::uuid;
 SELECT (recorded_at AT TIME ZONE coalesce((SELECT timezone FROM public.teacher_settings WHERE teacher_id=t),'UTC'))::date INTO local_day FROM public.material_content_revisions WHERE teacher_id=t AND material_id=mid AND revision=1;
 IF (r->>'contentRevision')::integer<>1 THEN RAISE EXCEPTION 'MATERIAL_INITIAL_REVISION_FAILED'; END IF;
 r:=public.ccp_assign_material(ARRAY[st],mid,'Solve original',NULL,gen_random_uuid());
 aid:=(r->'assignmentIds'->>0)::uuid;
 INSERT INTO public.material_links(teacher_id,material_id,student_id,request_id)
 VALUES(t,mid,st,gen_random_uuid()) RETURNING id INTO link;
 INSERT INTO public.material_teaching_evidence(teacher_id,student_id,material_id,stage,occurred_on,request_id)
 VALUES(t,st,mid,'taught',local_day,gen_random_uuid()) RETURNING id INTO ev;
 req:=gen_random_uuid();
 r:=public.ccp_material_catalog_update(mid,1,'puzzle','Synthetic versioned puzzle','Revised instructions',NULL,
  jsonb_build_object('fen',fen,'solution','Kf3','themes','[]'::jsonb),req);
 IF (r->>'contentRevision')::integer<>2 THEN RAISE EXCEPTION 'MATERIAL_REVISED_CONTENT_FAILED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.training_assignments a WHERE a.id=aid AND a.material_content_revision=1)
 OR NOT EXISTS(SELECT 1 FROM public.material_teaching_evidence e WHERE e.id=ev AND e.material_content_revision=1)
 OR NOT EXISTS(SELECT 1 FROM public.material_links l WHERE l.id=link AND l.material_content_revision=1)
 OR NOT EXISTS(SELECT 1 FROM public.material_content_revisions m WHERE m.teacher_id=t AND m.material_id=mid
    AND m.revision=1 AND m.payload->'details'->>'solution'='Ke3')
 OR NOT EXISTS(SELECT 1 FROM public.material_content_revisions m WHERE m.teacher_id=t AND m.material_id=mid
    AND m.revision=2 AND m.payload->'details'->>'solution'='Kf3') THEN
  RAISE EXCEPTION 'MATERIAL_HISTORICAL_CONTENT_CHANGED'; END IF;
 BEGIN
  UPDATE public.material_links SET material_content_revision=2 WHERE id=link;
  RAISE EXCEPTION 'MATERIAL_LINK_REVISION_REWRITTEN';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 prior:=public.ccp_material_catalog_update(mid,1,'puzzle','Synthetic versioned puzzle','Revised instructions',NULL,
  jsonb_build_object('fen',fen,'solution','Kf3','themes','[]'::jsonb),req);
 IF (prior->>'replayed')::boolean IS DISTINCT FROM true OR (prior->>'contentRevision')::integer<>2 THEN
  RAISE EXCEPTION 'MATERIAL_EDIT_REPLAY_FAILED'; END IF;
 r:=public.ccp_assign_material(ARRAY[st],mid,'Solve revised',NULL,gen_random_uuid());
 IF NOT EXISTS(SELECT 1 FROM public.training_assignments a WHERE a.id=(r->'assignmentIds'->>0)::uuid
  AND a.material_content_revision=2) THEN RAISE EXCEPTION 'NEW_ASSIGNMENT_VERSION_FAILED'; END IF;
 INSERT INTO public.material_teaching_evidence(teacher_id,student_id,material_id,stage,occurred_on,request_id)
 VALUES(t,st,mid,'taught',local_day-1,gen_random_uuid()) RETURNING id INTO ev;
 IF NOT EXISTS(SELECT 1 FROM public.material_teaching_evidence e WHERE e.id=ev AND e.material_content_revision IS NULL
  AND e.content_revision_origin='historical_unknown') THEN RAISE EXCEPTION 'FABRICATED_HISTORICAL_CONTENT'; END IF;
END;
$material_history$;
DO $projection_work_and_slices$
DECLARE t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000002';
 st uuid:='00000000-0000-4000-8000-000000000003'; payer uuid:='00000000-0000-4000-8000-000000000004';
 r jsonb; result jsonb; preview jsonb; slices jsonb; membership_group uuid; sid uuid; series uuid; slot_revision timestamptz;
 first_on date:=(date_trunc('month',current_date::timestamp)+interval '2 months')::date;
 last_on date; split_on date; aid uuid; v1 uuid; v2 uuid; n int;
 start_at timestamptz:=(current_date-4+time '09:00') AT TIME ZONE 'UTC';
 projected_on date:=current_date+15;
BEGIN
 last_on:=(first_on+interval '1 month - 1 day')::date;split_on:=first_on+14;
 -- Teacher calendar reads prospective rules with exact revision and stable
 -- series/date key; repeated projection does not create a teaching row.
 r:=public.ccp_coaching_create_series(w,st,NULL,extract(dow FROM projected_on)::int,time '13:00',projected_on,projected_on+7,NULL,'specified',40,gen_random_uuid(),true);
 series:=(r->'series'->>'id')::uuid;
 SELECT count(*) INTO n FROM public.teaching_sessions WHERE teacher_id=t;
 preview:=public.ccp_coaching_preview_calendar(w,NULL,projected_on,projected_on+7);
 IF jsonb_array_length(preview->'occurrences')<>2 OR (preview->'occurrences'->0->>'seriesId')::uuid<>series
 OR preview->'occurrences'->0->>'slotRevision' IS NULL THEN RAISE EXCEPTION 'PROJECTION_MISSING_REVIEW_IDENTITY: %',preview; END IF;
 IF public.ccp_coaching_preview_calendar(w,NULL,projected_on,projected_on+7) IS DISTINCT FROM preview
 OR (SELECT count(*) FROM public.teaching_sessions WHERE teacher_id=t)<>n THEN RAISE EXCEPTION 'CALENDAR_READ_MUTATED'; END IF;
 slot_revision:=(preview->'occurrences'->0->>'slotRevision')::timestamptz;
 -- An inaccessible or nonexistent slot has the same denial; an owned stale
 -- revision remains a conflict. No unsuccessful command mutates the series.
 SELECT id INTO sid FROM public.lesson_slots WHERE teacher_id=t AND series_id=series;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000099',true);
 BEGIN
  PERFORM public.ccp_coaching_split_series(sid,projected_on+7,slot_revision,time '14:00',NULL,'specified',40,false,gen_random_uuid(),true);
  RAISE EXCEPTION 'FOREIGN_SLOT_SPLIT_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM<>'CANONICAL_SLOT_NOT_FOUND' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_split_series(gen_random_uuid(),projected_on+7,slot_revision,time '14:00',NULL,'specified',40,false,gen_random_uuid(),true);
  RAISE EXCEPTION 'MISSING_SLOT_SPLIT_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM<>'CANONICAL_SLOT_NOT_FOUND' THEN RAISE; END IF;
 END;
 PERFORM set_config('request.jwt.claim.sub',t::text,true);
 BEGIN
  PERFORM public.ccp_coaching_split_series(sid,projected_on+7,slot_revision-interval '1 second',time '14:00',NULL,'specified',40,false,gen_random_uuid(),true);
  RAISE EXCEPTION 'STALE_SLOT_SPLIT_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM<>'STALE_OR_NONTERMINAL_SERIES' THEN RAISE; END IF;
 END;
 IF public.ccp_coaching_preview_calendar(w,NULL,projected_on,projected_on+7) IS DISTINCT FROM preview THEN
  RAISE EXCEPTION 'DENIED_SLOT_SPLIT_CHANGED_CALENDAR';
 END IF;
 r:=public.ccp_coaching_materialize_occurrence(series,projected_on,slot_revision,gen_random_uuid());
 -- An unrostered learner must not create attendance or advance the lesson revision.
 sid:=(r->'session'->>'id')::uuid;
 BEGIN
  PERFORM public.ccp_coaching_commit_lesson_observations(sid,(r->'session'->>'updated_at')::timestamptz,
   '{}'::jsonb,jsonb_build_array(jsonb_build_object('studentId','00000000-0000-4000-8000-000000000098','expectedUpdatedAt',NULL,'status','absent','note','')),gen_random_uuid(),true);
  RAISE EXCEPTION 'UNROSTERED_ATTENDANCE_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM<>'FROZEN_PARTICIPANT_NOT_FOUND' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.session_attendance WHERE teacher_id=t AND session_id=sid)
 OR NOT EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND id=sid AND updated_at=(r->'session'->>'updated_at')::timestamptz)
 THEN RAISE EXCEPTION 'DENIED_ATTENDANCE_CHANGED_LESSON'; END IF;
 IF (SELECT count(*) FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=series)<>1
 OR jsonb_array_length(public.ccp_coaching_preview_calendar(w,NULL,projected_on,projected_on+7)->'occurrences')<>1 THEN
  RAISE EXCEPTION 'PROJECTION_MATERIALIZATION_IDENTITY_FAILED'; END IF;

 -- Per-session compensation is payable for explicitly observed work even
 -- when the student did not attend. Availability requires separate terms.
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,start_at,'Synthetic independent instructor work',NULL,'specified',45,gen_random_uuid(),true);
 sid:=(r->'session'->>'id')::uuid;

 r:=public.ccp_coaching_commit_lesson_observations(sid,(r->'session'->>'updated_at')::timestamptz,
  jsonb_build_object('status','completed','actualStart',start_at+interval '1 day','actualStartOrigin','teacher_observed',
   'actualDuration',45,'actualDurationOrigin','teacher_observed','instructorOutcome','worked','instructorOutcomeNote','Coach worked despite learner absence'),
  jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','absent','note','')),gen_random_uuid(),true);
 BEGIN
  PERFORM public.ccp_coaching_preview_terms_review(sid,NULL,'coach_earning');
  RAISE EXCEPTION 'CROSS_DATE_FINANCE_NOT_REVIEWED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%FINANCIAL_SERVICE_DATE_REVIEW_REQUIRED%' THEN RAISE; END IF;
 END;
 r:=public.ccp_coaching_commit_lesson_observations(sid,(r->'session'->>'updated_at')::timestamptz,
  '{"financialServiceDateBasis":"actual"}'::jsonb,'[]'::jsonb,gen_random_uuid(),true);
 PERFORM public.ccp_coaching_save_agreement_version(NULL,0,w,NULL,NULL,NULL,sid,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
  current_date-3,current_date-3,NULL,NULL,'Independent instructor policy',NULL,false,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','per_session','role','standalone','eligibility','all_qualifying','amountMinor',7000,'extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true,'{"worked":true,"availability":true}');
 preview:=public.ccp_coaching_preview_terms_review(sid,NULL,'coach_earning');
 IF preview->>'serviceOn' IS DISTINCT FROM (current_date-3)::text THEN RAISE EXCEPTION 'WRONG_FINANCIAL_SERVICE_DAY'; END IF;
 PERFORM public.ccp_coaching_commit_terms_review(sid,NULL,'coach_earning',preview->>'previewHash','Synthetic reviewed actual service date',gen_random_uuid(),true);
 preview:=public.ccp_coaching_preview_occurrence(sid,NULL,'coach_earning','{}'::uuid[]);
 IF (preview->>'amountMinor')::bigint<>7000 OR preview->>'instructorOutcome'<>'worked' THEN RAISE EXCEPTION 'ZERO_ATTENDANCE_COACH_EARNING_FAILED'; END IF;
 PERFORM public.ccp_coaching_post_occurrence(sid,NULL,'coach_earning','{}'::uuid[],preview->>'previewHash',gen_random_uuid(),true);
 BEGIN
  PERFORM public.ccp_coaching_commit_lesson_observations(sid,(r->'session'->>'updated_at')::timestamptz,
   '{"instructorOutcome":"not_performed","instructorOutcomeNote":"Revised outcome","actualDuration":null,"actualDurationOrigin":"unknown"}','[]',gen_random_uuid(),true);
  RAISE EXCEPTION 'SETTLED_INSTRUCTOR_WORK_REWRITTEN';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%SESSION_FINANCIAL_CORRECTION_REQUIRED%' THEN RAISE; END IF;
 END;

 -- Two rates in one calendar month; explicit partial/prorated segments
 -- produce one source, not two separate base charges.
 r:=public.agent_coaching_mutate('groups.create',jsonb_build_object('workplaceId',w,'name','Synthetic contract slice group'),NULL,gen_random_uuid(),'test');
 membership_group:=(r->>'entityId')::uuid;
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,NULL,membership_group,NULL,NULL,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
  first_on+4,split_on-1,NULL,NULL,'First reviewed partial month rate',NULL,true,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','fixed_period','role','standalone','eligibility','all_qualifying','amountMinor',30000,'periodCadence','calendar_month','extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 aid:=(r->'agreement'->>'id')::uuid;v1:=(r->'version'->>'id')::uuid;
 r:=public.ccp_coaching_save_agreement_version(aid,1,w,NULL,membership_group,NULL,NULL,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
  split_on,last_on,NULL,NULL,'Second reviewed month rate',NULL,true,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','fixed_period','role','standalone','eligibility','all_qualifying','amountMinor',60000,'periodCadence','calendar_month','extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 v2:=(r->'version'->>'id')::uuid;
 slices:=jsonb_build_array(jsonb_build_object('versionId',v1,'serviceFrom',first_on+4,'serviceTo',split_on-1,'mode','fixed_reviewed','amountMinor',9000,'reason','Approved fixed partial service amount'),
  jsonb_build_object('versionId',v2,'serviceFrom',split_on,'serviceTo',last_on,'mode','calendar_prorate','amountMinor',NULL,'reason','Approved calendar day rate rule'));
 BEGIN
  PERFORM public.ccp_coaching_preview_period(v1,NULL,membership_group,first_on,last_on);
  RAISE EXCEPTION 'IMPLICIT_PARTIAL_MONTH_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  PERFORM public.ccp_coaching_preview_period(v1,NULL,membership_group,first_on,last_on,jsonb_build_array(slices->0));
  RAISE EXCEPTION 'OMITTED_RATE_SLICE_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 preview:=public.ccp_coaching_preview_period(v1,NULL,membership_group,first_on,last_on,slices);
 IF (preview->>'amountMinor')::bigint<>round(9000+60000::numeric*(last_on-split_on+1)/(last_on-first_on+1))::bigint
 OR jsonb_array_length(preview->'components')<>2 THEN RAISE EXCEPTION 'PERIOD_SLICE_CALCULATION_FAILED: %',preview; END IF;
 result:=public.ccp_coaching_post_period(v1,NULL,membership_group,first_on,last_on,preview->>'previewHash',gen_random_uuid(),true,slices);
 IF (result->'obligation'->>'amount_cents')::bigint<>(preview->>'amountMinor')::bigint THEN RAISE EXCEPTION 'PERIOD_SLICE_POST_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_post_period(v1,NULL,membership_group,first_on,last_on,preview->>'previewHash',gen_random_uuid(),true,slices);
  RAISE EXCEPTION 'DUPLICATE_AGREEMENT_PERIOD_ACCEPTED';
 EXCEPTION WHEN check_violation OR unique_violation THEN NULL;
 END;
END;
$projection_work_and_slices$;
-- A retired tail must reject stale approval but still permit a reviewed
-- same-time override of an earlier, unmaterialized date after cancellation revocation.
DO $retired_tail_override$
DECLARE w uuid:='00000000-0000-4000-8000-000000000002'; st uuid:='00000000-0000-4000-8000-000000000003';
 d date:=current_date+1000; r jsonb; root_id uuid; tail_id uuid; rev timestamptz; fresh_rev timestamptz;
 ex jsonb; booked jsonb; changed jsonb; request_id uuid:=gen_random_uuid(); original_start timestamptz;
 rule_before jsonb; preserved jsonb;
BEGIN
 r:=public.ccp_coaching_create_series(w,st,NULL,extract(dow FROM d)::int,time '05:00',d,d+21,NULL,'specified',60,gen_random_uuid(),true);
 root_id:=(r->'series'->>'id')::uuid;
 rev:=(r->'series'->>'updated_at')::timestamptz;
 r:=public.ccp_coaching_split_series(root_id,d+7,rev,time '06:00',NULL,'specified',75,false,gen_random_uuid(),true);
 tail_id:=(r->'tail'->>'id')::uuid;
 rev:=(r->'tail'->>'updated_at')::timestamptz;
 ex:=public.ccp_coaching_change_occurrence(root_id,d+14,rev,'cancel',NULL,NULL,'inherit',NULL,'Reviewed cancellation',gen_random_uuid(),true);
 PERFORM public.ccp_coaching_revoke_cancelled_occurrence((ex->'exception'->>'id')::uuid,(ex->'exception'->>'revision')::bigint,gen_random_uuid(),true);
 booked:=public.ccp_coaching_materialize_occurrence(root_id,d+7,rev,gen_random_uuid());
 SELECT to_jsonb(s) INTO preserved FROM public.teaching_sessions s WHERE s.id=(booked->'session'->>'id')::uuid;
 PERFORM public.ccp_coaching_split_series(tail_id,d+21,rev,NULL,NULL,'inherit',NULL,true,gen_random_uuid(),true);
 SELECT updated_at,to_jsonb(s),(d+14+s.start_time) AT TIME ZONE (SELECT timezone FROM public.workplaces WHERE id=w) INTO fresh_rev,rule_before,original_start FROM public.lesson_slots s WHERE id=tail_id;
 BEGIN
  PERFORM public.ccp_coaching_change_occurrence(root_id,d+14,fresh_rev-interval '1 second','override',original_start,NULL,'specified',85,'Reviewed same-time override',request_id,true);
  RAISE EXCEPTION 'STALE_TAIL_OVERRIDE_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM<>'STALE_SERIES_REVISION' THEN RAISE; END IF;
 END;
 changed:=public.ccp_coaching_change_occurrence(root_id,d+14,fresh_rev,'override',original_start,NULL,'specified',85,'Reviewed same-time override',request_id,true);
 IF changed->'exception'->>'action'<>'override' OR (changed->'session'->>'duration_minutes')::int<>85
 OR (changed->'session'->>'starts_at')::timestamptz<>original_start
 OR (changed->'session'->>'slot_id')::uuid<>tail_id
 OR (changed->'session'->>'source_series_id')::uuid<>root_id
 OR (SELECT to_jsonb(s) FROM public.lesson_slots s WHERE id=tail_id) IS DISTINCT FROM rule_before
 OR (SELECT to_jsonb(s) FROM public.teaching_sessions s WHERE s.id=(booked->'session'->>'id')::uuid) IS DISTINCT FROM preserved
 THEN RAISE EXCEPTION 'RETIRED_TAIL_OVERRIDE_FAILED: %',changed; END IF;
 IF public.ccp_coaching_change_occurrence(root_id,d+14,fresh_rev,'override',original_start,NULL,'specified',85,'Reviewed same-time override',request_id,true) IS DISTINCT FROM (changed||jsonb_build_object('replayed',true))
 THEN RAISE EXCEPTION 'RETIRED_TAIL_OVERRIDE_REPLAY_FAILED'; END IF;
END;
$retired_tail_override$;
RESET ROLE;
INSERT INTO public.students(id,teacher_id,name)
 VALUES ('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000001','Synthetic threshold learner');
INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
 VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000071',current_date-90,'manual');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $threshold_continuity$
DECLARE w uuid:='00000000-0000-4000-8000-000000000002';
 st uuid:='00000000-0000-4000-8000-000000000071'; payer uuid:='00000000-0000-4000-8000-000000000004';
 first_on date:=(date_trunc('month',current_date::timestamp)-interval '1 month')::date;
 split_on date; last_on date; aid uuid; v1 uuid; v2 uuid; cp1 uuid; cp2 uuid; stable_key uuid;
 r jsonb; parts jsonb; preview jsonb; earlier uuid; later uuid; earlier_revision timestamptz;
BEGIN
 split_on:=first_on+14;last_on:=(first_on+interval '1 month - 1 day')::date;
 parts:=jsonb_build_array(
  jsonb_build_object('kind','fixed_period','role','base','eligibility','all_qualifying','amountMinor',10000,'periodCadence','calendar_month','extraAllQualifyingConfirmed',false),
  jsonb_build_object('kind','hourly','role','extra','eligibility','after_period_minutes','thresholdQuantity',90,'amountMinor',6000,'hourlyBasis','instructor_actual','extraAllQualifyingConfirmed',false));
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,st,NULL,NULL,NULL,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
  first_on,split_on-1,NULL,NULL,'Synthetic threshold version one',NULL,true,false,false,false,false,false,parts,NULL,gen_random_uuid(),true);
 aid:=(r->'agreement'->>'id')::uuid;v1:=(r->'version'->>'id')::uuid;cp1:=(r->'components'->1->>'id')::uuid;
 stable_key:=(r->'components'->1->>'component_key')::uuid;
 BEGIN
  PERFORM public.ccp_coaching_save_agreement_version(aid,1,w,st,NULL,NULL,NULL,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
   split_on,last_on,NULL,NULL,'Synthetic invalid reset',NULL,true,false,false,false,false,false,parts,NULL,gen_random_uuid(),true);
  RAISE EXCEPTION 'MID_MONTH_THRESHOLD_RESET_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%THRESHOLD_COMPONENT_CONTINUATION_REQUIRED%' THEN RAISE; END IF;
 END;
 parts:=jsonb_set(parts,'{1}',(parts->1)||jsonb_build_object('previousComponentId',cp1,'amountMinor',9000));
 r:=public.ccp_coaching_save_agreement_version(aid,1,w,st,NULL,NULL,NULL,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
  split_on,last_on,NULL,NULL,'Synthetic threshold rate change',NULL,true,false,false,false,false,false,parts,NULL,gen_random_uuid(),true);
 v2:=(r->'version'->>'id')::uuid;cp2:=(r->'components'->1->>'id')::uuid;
 IF (r->'components'->1->>'component_key')::uuid IS DISTINCT FROM stable_key OR cp2=cp1 THEN RAISE EXCEPTION 'THRESHOLD_LINEAGE_NOT_PRESERVED'; END IF;
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,(first_on+3+time '09:00') AT TIME ZONE 'UTC','Prior threshold work',NULL,'specified',60,gen_random_uuid(),true);
 earlier:=(r->'session'->>'id')::uuid;
 r:=public.ccp_coaching_commit_lesson_observations(earlier,(r->'session'->>'updated_at')::timestamptz,
  '{"status":"completed","actualDuration":60,"actualDurationOrigin":"teacher_observed","instructorOutcome":"worked","instructorOutcomeNote":"Prior verified work"}',jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','absent','note','')),gen_random_uuid(),true);
 earlier_revision:=(r->'session'->>'updated_at')::timestamptz;
 preview:=public.ccp_coaching_preview_occurrence(earlier,NULL,'coach_earning','{}'::uuid[]);
 IF (preview->>'amountMinor')::bigint<>0 THEN RAISE EXCEPTION 'THRESHOLD_FIRST_LESSON_CHARGED'; END IF;
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,(split_on+3+time '09:00') AT TIME ZONE 'UTC','Later threshold work',NULL,'specified',60,gen_random_uuid(),true);
 later:=(r->'session'->>'id')::uuid;
 r:=public.ccp_coaching_commit_lesson_observations(later,(r->'session'->>'updated_at')::timestamptz,
  '{"status":"completed","actualDuration":60,"actualDurationOrigin":"teacher_observed","instructorOutcome":"worked","instructorOutcomeNote":"Later verified work"}',jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','absent','note','')),gen_random_uuid(),true);
 preview:=public.ccp_coaching_preview_occurrence(later,NULL,'coach_earning','{}'::uuid[]);
 IF (preview->>'amountMinor')::bigint IS DISTINCT FROM 4500 OR (preview->'components'->0->>'priorMinutes')::int IS DISTINCT FROM 60
 OR preview->'components'->0->'thresholdEvidence'->0->>'versionId' IS DISTINCT FROM v1::text THEN
  RAISE EXCEPTION 'THRESHOLD_RATE_CONTINUITY_FAILED: %',preview; END IF;
 PERFORM public.ccp_coaching_post_occurrence(later,NULL,'coach_earning','{}'::uuid[],preview->>'previewHash',gen_random_uuid(),true);
 BEGIN
  PERFORM public.ccp_coaching_commit_lesson_observations(earlier,earlier_revision,
   '{"actualDuration":30,"actualDurationOrigin":"teacher_observed"}','[]',gen_random_uuid(),true);
  RAISE EXCEPTION 'THRESHOLD_HISTORY_CHANGED_WITHOUT_REVERSAL';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%SESSION_FINANCIAL_CORRECTION_REQUIRED%' THEN RAISE; END IF;
 END;
END;
$threshold_continuity$;
DO $frozen_invoice$
DECLARE inv uuid:=current_setting('ccp.test_delivery_invoice')::uuid; approved jsonb; prior_hash text; current_hash text;
BEGIN
 SELECT r.render_payload,r.snapshot->>'renderHash' INTO approved,prior_hash
 FROM public.invoice_delivery_claims c JOIN public.invoice_document_revisions r ON r.teacher_id=c.teacher_id
  AND r.invoice_id=c.invoice_id AND r.revision=c.document_revision AND r.snapshot_hash=c.document_hash
 WHERE c.invoice_id=inv AND c.teacher_id=auth.uid() AND c.state='delivered' AND c.pdf_sha256=encode(extensions.digest(convert_to('%PDF-1.7 synthetic invoice A','UTF8'),'sha256'),'hex')
 AND decode(c.pdf_base64,'base64')=convert_to('%PDF-1.7 synthetic invoice A','UTF8');
 IF approved IS NULL OR approved->>'currencyExponent' IS DISTINCT FROM '2' OR approved ?| ARRAY['stripe_secret_key','ai_api_key','email'] THEN
  RAISE EXCEPTION 'ISSUED_RENDER_EVIDENCE_MISSING_OR_PRIVATE'; END IF;
 UPDATE public.teacher_settings SET business_name='Changed after issue',payment_instructions='Changed after issue' WHERE teacher_id=auth.uid();
 current_hash:=public.ccp_coaching_preview_invoice(inv)->>'renderHash';
 IF current_hash IS DISTINCT FROM prior_hash THEN RAISE EXCEPTION 'ISSUED_RENDER_HASH_CHANGED'; END IF;
 IF public.ccp_currency_exponent('JPY')<>0 OR public.ccp_currency_exponent('KWD')<>3 OR public.ccp_currency_exponent('USD')<>2 OR public.ccp_currency_exponent('ZZZ') IS NOT NULL THEN
  RAISE EXCEPTION 'CURRENCY_EXPONENT_WRONG'; END IF;
END;
$frozen_invoice$;
DO $multi_credit$
DECLARE w uuid:='00000000-0000-4000-8000-000000000002'; st uuid:='00000000-0000-4000-8000-000000000003';
 payer uuid:='00000000-0000-4000-8000-000000000004'; day_on date:=current_date-20; lesson uuid;
 p1 uuid; p2 uuid; r jsonb; preview jsonb; portions jsonb; req uuid:=gen_random_uuid(); decision uuid; obligation uuid;
BEGIN
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,(day_on+time '14:15') AT TIME ZONE 'UTC','Synthetic split package lesson',NULL,'specified',60,gen_random_uuid(),true);
 lesson:=(r->'session'->>'id')::uuid;
 PERFORM public.ccp_coaching_save_agreement_version(NULL,0,w,st,NULL,NULL,lesson,'participant_charge','exact',payer,'USD','prepaid',
 day_on,day_on,NULL,NULL,'Synthetic monetary coverage','explicit',true,false,false,false,false,false,
 jsonb_build_array(jsonb_build_object('kind','per_session','role','standalone','eligibility','all_qualifying','amountMinor',10000,'extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 PERFORM public.ccp_coaching_commit_lesson_observations(lesson,(r->'session'->>'updated_at')::timestamptz,
 '{"status":"completed"}',jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','present','note','')),gen_random_uuid(),true);
 r:=public.ccp_coaching_create_credit_package(st,w,payer,NULL,'private','monetary_minor_unit',4000,NULL,NULL,NULL,NULL,NULL,'USD',0,NULL,day_on,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);
 p1:=(r->'package'->>'id')::uuid;
 r:=public.ccp_coaching_create_credit_package(st,w,payer,NULL,'private','monetary_minor_unit',5000,NULL,NULL,NULL,NULL,NULL,'USD',0,NULL,day_on,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);
 p2:=(r->'package'->>'id')::uuid;
 portions:=jsonb_build_array(jsonb_build_object('packageId',p1,'quantity',4000),jsonb_build_object('packageId',p2,'quantity',5000));
 BEGIN
  PERFORM public.ccp_coaching_preview_coverage(lesson,st,NULL,NULL,'{}'::uuid[],false,portions);
  RAISE EXCEPTION 'UNAPPROVED_RESIDUAL_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%RESIDUAL_CHARGE_REQUIRES_APPROVAL%' THEN RAISE; END IF;
 END;
 preview:=public.ccp_coaching_preview_coverage(lesson,st,NULL,NULL,'{}'::uuid[],true,portions);
 IF (preview->>'residualMinor')::int IS DISTINCT FROM 1000 OR (preview->>'coveredMinor')::int IS DISTINCT FROM 9000 THEN RAISE EXCEPTION 'MULTI_CREDIT_PREVIEW_FAILED: %',preview; END IF;
 r:=public.ccp_coaching_commit_coverage(lesson,st,NULL,NULL,'{}'::uuid[],true,preview->>'previewHash',req,true,portions);
 decision:=(r->'decision'->>'id')::uuid;obligation:=(r->'residualObligation'->>'id')::uuid;
 IF jsonb_array_length(r->'redemptions')<>2 OR (r->'residualObligation'->>'amount_cents')::int<>1000
 OR (public.ccp_coaching_credit_preview(p1)->>'remainingQuantity')::int<>0 OR (public.ccp_coaching_credit_preview(p2)->>'remainingQuantity')::int<>0
 THEN RAISE EXCEPTION 'MULTI_CREDIT_SETTLEMENT_FAILED: %',r; END IF;
 IF (public.ccp_coaching_commit_coverage(lesson,st,NULL,NULL,'{}'::uuid[],true,preview->>'previewHash',req,true,portions)->>'replayed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'MULTI_CREDIT_REPLAY_FAILED'; END IF;
 r:=public.ccp_coaching_reverse_participant_settlement(lesson,st,decision,'Synthetic reviewed multi-package return',gen_random_uuid(),true);
 IF jsonb_array_length(r->'returnedRedemptionIds')<>2 OR (public.ccp_coaching_credit_preview(p1)->>'remainingQuantity')::int<>4000 OR (public.ccp_coaching_credit_preview(p2)->>'remainingQuantity')::int<>5000
 THEN RAISE EXCEPTION 'MULTI_CREDIT_RETURN_FAILED'; END IF;
 -- Reuse the returned units, but approve an exact split of the remaining 1000 minor units.
 RESET ROLE;
 INSERT INTO public.billing_accounts(id,teacher_id,display_name,account_kind)
 VALUES('00000000-0000-4000-8000-000000000076',auth.uid(),'Synthetic residual sponsor','organization');
 SET LOCAL ROLE authenticated;
 preview:=public.ccp_coaching_preview_coverage(lesson,st,NULL,NULL,'{}'::uuid[],true,portions,
  jsonb_build_array(jsonb_build_object('billingAccountId',payer,'amountMinor',600,'reason','Reviewed primary residual'),
   jsonb_build_object('billingAccountId','00000000-0000-4000-8000-000000000076','amountMinor',400,'reason','Reviewed sponsor residual')));
 IF preview->>'coverage' IS DISTINCT FROM 'prepaid_split_residual' THEN RAISE EXCEPTION 'SPLIT_RESIDUAL_PREVIEW_FAILED'; END IF;
 r:=public.ccp_coaching_commit_coverage(lesson,st,NULL,NULL,'{}'::uuid[],true,preview->>'previewHash',gen_random_uuid(),true,portions,preview->'liabilityPortions');
 IF jsonb_array_length(r->'residualObligations')<>2 OR jsonb_array_length(r->'redemptions')<>2
  OR r->'residualObligation' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'SPLIT_RESIDUAL_POST_FAILED'; END IF;
 r:=public.ccp_coaching_reverse_participant_settlement(lesson,st,(r->'decision'->>'id')::uuid,'Reviewed split and credit return',gen_random_uuid(),true);
 IF jsonb_array_length(r->'returnedRedemptionIds')<>2 OR jsonb_array_length(r->'liabilityReversalIds')<>2
  OR (public.ccp_coaching_credit_preview(p1)->>'remainingQuantity')::int<>4000 OR (public.ccp_coaching_credit_preview(p2)->>'remainingQuantity')::int<>5000
 THEN RAISE EXCEPTION 'SPLIT_RESIDUAL_RETURN_FAILED'; END IF;
END;
$multi_credit$;
RESET ROLE;
INSERT INTO public.billing_accounts(id,teacher_id,display_name,account_kind)
VALUES('00000000-0000-4000-8000-000000000072','00000000-0000-4000-8000-000000000001','Synthetic historical reporting payer','organization');
SET LOCAL ROLE authenticated;
DO $dated_reversals$
DECLARE t uuid:=auth.uid(); payer uuid:='00000000-0000-4000-8000-000000000072';
 w uuid:='00000000-0000-4000-8000-000000000002'; st uuid:='00000000-0000-4000-8000-000000000071';
 received timestamptz:=clock_timestamp()-interval '4 days'; effective timestamptz:=clock_timestamp()-interval '2 days';
 r jsonb; cash uuid; pkg uuid; debt uuid; alloc uuid; req uuid:=gen_random_uuid(); group_req uuid:=gen_random_uuid();
BEGIN
 r:=public.ccp_coaching_record_receipt(payer,'USD',4000,received,'cash',NULL,NULL,'Synthetic dated receipt',gen_random_uuid(),true);
 cash:=(r->'payment'->>'id')::uuid;
 BEGIN
  PERFORM public.ccp_coaching_reverse_finance('payment_refund',cash,100,'Synthetic missing date',gen_random_uuid(),true);
  RAISE EXCEPTION 'UNDATED_MANUAL_REFUND_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 BEGIN
  PERFORM public.ccp_coaching_reverse_finance('payment_refund',cash,100,'Synthetic before receipt',gen_random_uuid(),true,received-interval '1 day');
  RAISE EXCEPTION 'REFUND_BEFORE_RECEIPT_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%REFUND_PRECEDES_RECEIPT%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_reverse_finance('payment_refund',cash,100,'Synthetic future refund',gen_random_uuid(),true,clock_timestamp()+interval '1 day');
  RAISE EXCEPTION 'FUTURE_REFUND_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 r:=public.ccp_coaching_reverse_finance('payment_refund',cash,1000,'Synthetic backdated refund',req,true,effective);
 IF (r->'reversal'->>'effective_at')::timestamptz IS DISTINCT FROM effective OR
  (r->'reversal'->>'created_at')::timestamptz<=effective OR (r->'reversal'->>'operation_request_id')::uuid IS DISTINCT FROM req THEN
  RAISE EXCEPTION 'REFUND_EFFECTIVE_DATE_NOT_PRESERVED'; END IF;
 IF (public.ccp_coaching_reverse_finance('payment_refund',cash,1000,'Synthetic backdated refund',req,true,effective)->>'replayed')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'REFUND_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_reverse_finance('payment_refund',cash,1000,'Synthetic backdated refund',req,true,effective+interval '1 hour');
  RAISE EXCEPTION 'CHANGED_REFUND_DATE_REPLAY_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 r:=public.ccp_coaching_create_credit_package(st,w,payer,NULL,'private','lesson_count',3,1,NULL,NULL,NULL,NULL,'USD',3000,current_date-4,current_date-4,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);
 pkg:=(r->'package'->>'id')::uuid;debt:=(r->'purchaseObligation'->>'id')::uuid;
 r:=public.ccp_coaching_allocate_receipt(cash,debt,3000,gen_random_uuid(),true);
 alloc:=(r->'allocation'->>'id')::uuid;
 r:=public.ccp_coaching_record_package_refund(pkg,alloc,1,1000,3,'Synthetic dated package refund',group_req,true,effective);
 IF (SELECT count(*) FROM public.financial_reversals WHERE teacher_id=t AND operation_request_id=group_req AND effective_at=effective)<>3
 OR (public.ccp_coaching_credit_preview(pkg)->>'remainingQuantity')::int<>2 THEN
  RAISE EXCEPTION 'PACKAGE_REFUND_GROUP_NOT_PRESERVED'; END IF;
 PERFORM set_config('ccp.test_historical_operation',group_req::text,true);
END;
$dated_reversals$;
DO $historical_reports$
DECLARE w uuid:='00000000-0000-4000-8000-000000000002';payer uuid:='00000000-0000-4000-8000-000000000072';
 r jsonb; first_recorded timestamptz; last_recorded timestamptz;
BEGIN
 r:=public.ccp_coaching_obligation_read(w,current_date-4,current_date-4,'USD',payer,transaction_timestamp()-interval '1 microsecond');
 IF r->>'settlementBasis' IS DISTINCT FROM 'recorded_as_of' OR (r->'totals'->>'grossPostedMinor')::int IS DISTINCT FROM 0 THEN
  RAISE EXCEPTION 'HISTORICAL_REPORT_INCLUDES_LATER_POSTING: %',r; END IF;
 r:=public.ccp_coaching_obligation_read(w,current_date-4,current_date-4,'USD',payer,transaction_timestamp());
 IF (r->'totals'->>'grossPostedMinor')::int IS DISTINCT FROM 3000 OR
  (r->'totals'->>'netAllocatedMinor')::int IS DISTINCT FROM 3000 OR
  (r->'totals'->>'correctedPostedMinor')::int IS DISTINCT FROM 3000 THEN
  RAISE EXCEPTION 'HISTORICAL_REPORT_REINTERPRETED_BACKDATED_REFUND: %',r; END IF;
 SELECT min(created_at),max(created_at) INTO first_recorded,last_recorded FROM public.financial_reversals
 WHERE teacher_id=auth.uid() AND operation_request_id=current_setting('ccp.test_historical_operation')::uuid;
 IF first_recorded IS NULL OR last_recorded IS NULL THEN RAISE EXCEPTION 'REFUND_GROUP_MISSING'; END IF;
 IF first_recorded<last_recorded THEN
  r:=public.ccp_coaching_obligation_read(w,current_date-4,current_date-4,'USD',payer,first_recorded);
  IF (r->'totals'->>'netAllocatedMinor')::int IS DISTINCT FROM 3000 OR
     (r->'totals'->>'correctedPostedMinor')::int IS DISTINCT FROM 3000 THEN
   RAISE EXCEPTION 'HISTORICAL_REPORT_PARTIAL_REFUND_GROUP: %',r; END IF;
 END IF;
 r:=public.ccp_coaching_obligation_read(w,current_date-4,current_date-4,'USD',payer,last_recorded);
 IF (r->'totals'->>'netAllocatedMinor')::int IS DISTINCT FROM 2000 OR
    (r->'totals'->>'correctedPostedMinor')::int IS DISTINCT FROM 2000 OR
    (r->'totals'->>'outstandingMinor')::int IS DISTINCT FROM 0 THEN
  RAISE EXCEPTION 'HISTORICAL_REPORT_COMPLETED_REFUND_GROUP_WRONG: %',r; END IF;
 r:=public.ccp_coaching_obligation_read(w,current_date-4,current_date-4,'USD',payer);
 IF r->>'settlementBasis' IS DISTINCT FROM 'current' OR (r->'totals'->>'netAllocatedMinor')::int IS DISTINCT FROM 2000 THEN
  RAISE EXCEPTION 'CURRENT_REPORT_CHANGED: %',r; END IF;
 BEGIN
  PERFORM public.ccp_coaching_obligation_read(w,current_date-4,current_date-4,'USD',payer,statement_timestamp()+interval '1 day');
  RAISE EXCEPTION 'FUTURE_REPORT_CUTOFF_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
END;
$historical_reports$;
RESET ROLE;
INSERT INTO public.billing_accounts(id,teacher_id,display_name,account_kind)
VALUES ('00000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000001','Synthetic split primary','organization'),
 ('00000000-0000-4000-8000-000000000074','00000000-0000-4000-8000-000000000001','Synthetic split sponsor','organization'),
 ('00000000-0000-4000-8000-000000000075','00000000-0000-4000-8000-000000000099','Other owner payer','organization');
SET LOCAL ROLE authenticated;
DO $split_liability$
DECLARE t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000002'; st uuid:='00000000-0000-4000-8000-000000000003';
 payer uuid:='00000000-0000-4000-8000-000000000073'; sponsor uuid:='00000000-0000-4000-8000-000000000074';
 day_on date:=current_date-18; lesson uuid; r jsonb; snap jsonb; portions jsonb; decision uuid; primary_debt uuid; sponsor_debt uuid;
 req uuid:=gen_random_uuid(); reversal_req uuid:=gen_random_uuid(); cash uuid; alloc uuid; inv uuid; totals jsonb;
BEGIN
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,(day_on+time '11:00') AT TIME ZONE 'UTC','Synthetic split payer lesson',NULL,'specified',60,gen_random_uuid(),true);
 lesson:=(r->'session'->>'id')::uuid;
 PERFORM public.ccp_coaching_save_agreement_version(NULL,0,w,st,NULL,NULL,lesson,'participant_charge','exact',payer,'USD','per_lesson',
 day_on,day_on,NULL,NULL,'Synthetic split liability terms',NULL,true,false,false,false,false,false,
 jsonb_build_array(jsonb_build_object('kind','per_session','role','standalone','eligibility','all_qualifying','amountMinor',10000,'extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 PERFORM public.ccp_coaching_commit_lesson_observations(lesson,(r->'session'->>'updated_at')::timestamptz,
 '{"status":"completed"}',jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','present','note','')),gen_random_uuid(),true);
 portions:=jsonb_build_array(jsonb_build_object('billingAccountId',payer,'amountMinor',6000,'reason','Reviewed parent contribution'),
 jsonb_build_object('billingAccountId',sponsor,'amountMinor',4000,'reason','Reviewed sponsor contribution'));
 BEGIN
  PERFORM public.ccp_coaching_preview_occurrence(lesson,st,'participant_charge','{}'::uuid[],jsonb_set(portions,'{1,amountMinor}','3999'));
  RAISE EXCEPTION 'UNDERALLOCATED_ASSESSMENT_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%LIABILITY_PORTIONS_MUST_RECONCILE_ASSESSMENT%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_preview_occurrence(lesson,st,'participant_charge','{}'::uuid[],jsonb_set(portions,'{1,billingAccountId}',to_jsonb(payer)));
  RAISE EXCEPTION 'DUPLICATE_SPLIT_PAYER_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 BEGIN
  PERFORM public.ccp_coaching_preview_occurrence(lesson,st,'participant_charge','{}'::uuid[],jsonb_set(portions,'{1,billingAccountId}','"00000000-0000-4000-8000-000000000075"'));
  RAISE EXCEPTION 'FOREIGN_SPLIT_PAYER_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 snap:=public.ccp_coaching_preview_occurrence(lesson,st,'participant_charge','{}'::uuid[],portions);
 IF (snap->>'amountMinor')::int IS DISTINCT FROM 10000 OR jsonb_array_length(snap->'liabilityPortions')<>2 THEN RAISE EXCEPTION 'SPLIT_PREVIEW_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_post_occurrence(lesson,st,'participant_charge','{}'::uuid[],snap->>'previewHash',gen_random_uuid(),true,jsonb_set(jsonb_set(portions,'{0,amountMinor}','5000'),'{1,amountMinor}','5000'));
  RAISE EXCEPTION 'CHANGED_SPLIT_PREVIEW_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%STALE_FINANCIAL_PREVIEW%' THEN RAISE; END IF;
 END;
 r:=public.ccp_coaching_post_occurrence(lesson,st,'participant_charge','{}'::uuid[],snap->>'previewHash',req,true,portions);
 decision:=(r->'decision'->>'id')::uuid;
 SELECT id INTO primary_debt FROM public.financial_obligations WHERE teacher_id=t AND liability_decision_id=decision AND billing_account_id=payer;
 SELECT id INTO sponsor_debt FROM public.financial_obligations WHERE teacher_id=t AND liability_decision_id=decision AND billing_account_id=sponsor;
 IF r->'obligation'<>'null'::jsonb OR jsonb_array_length(r->'obligations')<>2 OR primary_debt IS NULL OR sponsor_debt IS NULL
 OR (SELECT sum(amount_cents) FROM public.financial_obligations WHERE teacher_id=t AND session_id=lesson)<>10000
 THEN RAISE EXCEPTION 'SPLIT_POST_FAILED: %',r; END IF;
 IF (public.ccp_coaching_post_occurrence(lesson,st,'participant_charge','{}'::uuid[],snap->>'previewHash',req,true,portions)->>'replayed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'SPLIT_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_post_occurrence(lesson,st,'participant_charge','{}'::uuid[],snap->>'previewHash',gen_random_uuid(),true,portions);
  RAISE EXCEPTION 'DUPLICATE_SPLIT_CHARGE_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 totals:=public.ccp_coaching_obligation_read(w,day_on,day_on,'USD',payer);
 IF (totals->'totals'->>'grossPostedMinor')::int IS DISTINCT FROM 6000 THEN RAISE EXCEPTION 'PRIMARY_PAYER_TOTAL_WRONG'; END IF;
 totals:=public.ccp_coaching_obligation_read(w,day_on,day_on,'USD',sponsor);
 IF (totals->'totals'->>'grossPostedMinor')::int IS DISTINCT FROM 4000 THEN RAISE EXCEPTION 'SPONSOR_PAYER_TOTAL_WRONG'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_create_invoice_document(payer,'USD',day_on,day_on,ARRAY[sponsor_debt],'Wrong account',gen_random_uuid(),true);
  RAISE EXCEPTION 'CROSS_PAYER_INVOICE_ACCEPTED';
 EXCEPTION WHEN check_violation OR insufficient_privilege THEN NULL;
 END;
 r:=public.ccp_coaching_create_invoice_document(payer,'USD',day_on,day_on,ARRAY[primary_debt],'Parent share',gen_random_uuid(),true);
 r:=public.ccp_coaching_create_invoice_document(sponsor,'USD',day_on,day_on,ARRAY[sponsor_debt],'Sponsor share',gen_random_uuid(),true);
 r:=public.ccp_coaching_record_receipt(sponsor,'USD',4000,clock_timestamp(),'cash',NULL,NULL,'Sponsor confirmed receipt',gen_random_uuid(),true);
 cash:=(r->'payment'->>'id')::uuid;
 BEGIN
  PERFORM public.ccp_coaching_allocate_receipt(cash,primary_debt,1000,gen_random_uuid(),true);
  RAISE EXCEPTION 'CROSS_PAYER_ALLOCATION_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 r:=public.ccp_coaching_allocate_receipt(cash,sponsor_debt,4000,gen_random_uuid(),true);
 alloc:=(r->'allocation'->>'id')::uuid;
 BEGIN
  PERFORM public.ccp_coaching_reverse_participant_settlement(lesson,st,decision,'Reviewed split reversal',reversal_req,true);
  RAISE EXCEPTION 'PAID_SPLIT_REVERSED_WITHOUT_ALLOCATION_REVIEW';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%ALLOCATION_CORRECTION_REQUIRED%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_reverse_finance('obligation_correction',primary_debt,1000,'Direct split correction',gen_random_uuid(),true);
  RAISE EXCEPTION 'PARTIAL_SPLIT_CORRECTION_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%PARTICIPANT_FINANCIAL_CORRECTION_REQUIRED%' THEN RAISE; END IF;
 END;
 PERFORM public.ccp_coaching_reverse_finance('allocation_reversal',alloc,4000,'Reviewed sponsor allocation correction',gen_random_uuid(),true);
 r:=public.ccp_coaching_reverse_participant_settlement(lesson,st,decision,'Reviewed split reversal',reversal_req,true);
 IF jsonb_array_length(r->'liabilityReversalIds')<>2 OR (SELECT count(*) FROM public.financial_reversals WHERE teacher_id=t AND operation_request_id=reversal_req)<>2
 OR EXISTS(SELECT 1 FROM public.session_participants WHERE teacher_id=t AND session_id=lesson AND current_financial_decision_id IS NOT NULL)
 THEN RAISE EXCEPTION 'SPLIT_REVERSAL_FAILED'; END IF;
 snap:=public.ccp_coaching_preview_occurrence(lesson,st,'participant_charge','{}'::uuid[],portions);
 r:=public.ccp_coaching_post_occurrence(lesson,st,'participant_charge','{}'::uuid[],snap->>'previewHash',gen_random_uuid(),true,portions);
 IF r->'decision'->>'id'=decision::text THEN RAISE EXCEPTION 'REAPPROVAL_REUSED_OLD_ASSESSMENT'; END IF;
END;
$split_liability$;
DO $split_period$
DECLARE t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000002'; st uuid:='00000000-0000-4000-8000-000000000003';
 payer uuid:='00000000-0000-4000-8000-000000000073'; sponsor uuid:='00000000-0000-4000-8000-000000000074';
 first_on date:=(date_trunc('month',current_date)-interval '1 month')::date; last_on date; v uuid; r jsonb; snap jsonb; portions jsonb;
 assessment uuid; primary_debt uuid; secondary_debt uuid; lesson uuid; decision uuid; req uuid:=gen_random_uuid();
BEGIN
 last_on:=(first_on+interval '1 month - 1 day')::date;
 INSERT INTO public.student_billing_assignments(teacher_id,workplace_id,student_id,billing_account_id,effective_from,effective_to)
 VALUES(t,w,st,payer,first_on,last_on);
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,st,NULL,NULL,NULL,'participant_charge','assignment',NULL,'USD','monthly',
 first_on,last_on,NULL,NULL,'Synthetic split monthly fee',NULL,true,false,false,false,false,false,
 jsonb_build_array(jsonb_build_object('kind','fixed_period','role','standalone','eligibility','all_qualifying','amountMinor',12000,'periodCadence','calendar_month','extraAllQualifyingConfirmed',false),
 jsonb_build_object('kind','per_session','role','extra','eligibility','teacher_selected','amountMinor',1000,'extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 v:=(r->'version'->>'id')::uuid;
 portions:=jsonb_build_array(jsonb_build_object('billingAccountId',payer,'amountMinor',7000,'reason','Reviewed primary month share'),
 jsonb_build_object('billingAccountId',sponsor,'amountMinor',5000,'reason','Reviewed sponsor month share'));
 snap:=public.ccp_coaching_preview_period(v,st,NULL,first_on,last_on,NULL,portions);
 IF (snap->>'amountMinor')::int IS DISTINCT FROM 12000 THEN RAISE EXCEPTION 'PERIOD_SPLIT_PREVIEW_FAILED'; END IF;
 r:=public.ccp_coaching_post_period(v,st,NULL,first_on,last_on,snap->>'previewHash',req,true,NULL,portions);
 assessment:=(r->'assessment'->>'id')::uuid;
 SELECT id INTO primary_debt FROM public.financial_obligations WHERE teacher_id=t AND period_assessment_id=assessment AND billing_account_id=payer;
 SELECT id INTO secondary_debt FROM public.financial_obligations WHERE teacher_id=t AND period_assessment_id=assessment AND billing_account_id=sponsor;
 IF primary_debt IS NULL OR secondary_debt IS NULL OR jsonb_array_length(r->'obligations')<>2 OR r->'obligation' IS DISTINCT FROM 'null'::jsonb THEN
 RAISE EXCEPTION 'PERIOD_SPLIT_POST_FAILED'; END IF;
 IF (public.ccp_coaching_post_period(v,st,NULL,first_on,last_on,snap->>'previewHash',req,true,NULL,portions)->>'replayed')::boolean IS DISTINCT FROM true THEN
 RAISE EXCEPTION 'PERIOD_SPLIT_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_post_period(v,st,NULL,first_on,last_on,snap->>'previewHash',gen_random_uuid(),true,NULL,portions);
  RAISE EXCEPTION 'DUPLICATE_PERIOD_SPLIT_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%PERIOD_SOURCE_ALREADY_POSTED%' THEN RAISE; END IF;
 END;
 BEGIN
  r:=public.ccp_coaching_preview_period(v,st,NULL,first_on,last_on);
  PERFORM public.ccp_coaching_post_period(v,st,NULL,first_on,last_on,r->>'previewHash',gen_random_uuid(),true);
  RAISE EXCEPTION 'DUPLICATE_UNSPLIT_PERIOD_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%PERIOD_SOURCE_ALREADY_POSTED%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_reverse_finance('obligation_correction',secondary_debt,5000,'Reviewed invalid partial correction',gen_random_uuid(),true);
  RAISE EXCEPTION 'SINGLE_PERIOD_PORTION_CORRECTION_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%PERIOD_SPLIT_CORRECTION_REQUIRED%' THEN RAISE; END IF;
 END;
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,(first_on+time '00:01') AT TIME ZONE 'UTC','Synthetic period coverage',NULL,'specified',15,gen_random_uuid(),true);
 lesson:=(r->'session'->>'id')::uuid;
 PERFORM public.ccp_coaching_commit_lesson_observations(lesson,(r->'session'->>'updated_at')::timestamptz,
 '{"status":"completed"}',jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','present','note','')),gen_random_uuid(),true);
 SELECT id INTO req FROM public.compensation_agreement_components WHERE teacher_id=t AND version_id=v AND component_role='extra';
 portions:=jsonb_build_array(jsonb_build_object('billingAccountId',payer,'amountMinor',700,'reason','Reviewed primary extra share'),
 jsonb_build_object('billingAccountId',sponsor,'amountMinor',300,'reason','Reviewed sponsor extra share'));
 snap:=public.ccp_coaching_preview_coverage(lesson,st,NULL,primary_debt,ARRAY[req],false,NULL,portions);
 IF snap->>'coverage' IS DISTINCT FROM 'included_period_split_addon' THEN RAISE EXCEPTION 'PERIOD_SPLIT_ADDON_PREVIEW_FAILED'; END IF;
 r:=public.ccp_coaching_commit_coverage(lesson,st,NULL,primary_debt,ARRAY[req],false,snap->>'previewHash',gen_random_uuid(),true,NULL,portions);
 decision:=(r->'decision'->>'id')::uuid;
 IF jsonb_array_length(r->'residualObligations')<>2 THEN RAISE EXCEPTION 'PERIOD_SPLIT_ADDON_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_reverse_period_liabilities(assessment,'Reviewed period return',gen_random_uuid(),true);
  RAISE EXCEPTION 'PERIOD_WITH_ACTIVE_COVERAGE_REVERSED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%PERIOD_COVERAGE_REVERSAL_REQUIRED%' THEN RAISE; END IF;
 END;
 PERFORM public.ccp_coaching_reverse_participant_settlement(lesson,st,decision,'Reviewed add-on reversal',gen_random_uuid(),true);
 r:=public.ccp_coaching_reverse_period_liabilities(assessment,'Reviewed period return',gen_random_uuid(),true);
 IF jsonb_array_length(r->'liabilityReversalIds')<>2 THEN RAISE EXCEPTION 'PERIOD_SPLIT_REVERSAL_FAILED'; END IF;
END;
$split_period$;
-- Native invoice lifecycle fixture: a fixed contract is not prepaid credit,
-- and allocation correction never deletes or implicitly refunds cash.
RESET ROLE;
INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency)
 VALUES('00000000-0000-4000-8000-000000000077','00000000-0000-4000-8000-000000000001','Synthetic invoice lifecycle venue','UTC','USD');
INSERT INTO public.students(id,teacher_id,name)
 VALUES('00000000-0000-4000-8000-000000000078','00000000-0000-4000-8000-000000000001','Synthetic contract learner');
INSERT INTO public.billing_accounts(id,teacher_id,display_name,account_kind)
 VALUES('00000000-0000-4000-8000-000000000079','00000000-0000-4000-8000-000000000001','Synthetic contract payer','organization');
INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on)
 VALUES('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000077','00000000-0000-4000-8000-000000000078',current_date-2);
INSERT INTO public.student_billing_assignments(teacher_id,workplace_id,student_id,billing_account_id,effective_from)
 VALUES('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000077','00000000-0000-4000-8000-000000000078','00000000-0000-4000-8000-000000000079',current_date-2);
SET LOCAL ROLE authenticated;
DO $contract_invoice$
DECLARE t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000077'; st uuid:='00000000-0000-4000-8000-000000000078';
 payer uuid:='00000000-0000-4000-8000-000000000079'; day_on date:=current_date-2; v uuid; debt uuid; inv uuid; r jsonb; snap jsonb;
BEGIN
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,st,NULL,NULL,NULL,'participant_charge','assignment',NULL,'USD','term',
  day_on,day_on,day_on,day_on,'Synthetic reviewed contract fee',NULL,true,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','fixed_course','role','standalone','eligibility','all_qualifying','amountMinor',12000,
   'periodCadence','contract_period','extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 v:=(r->'version'->>'id')::uuid;
 snap:=public.ccp_coaching_preview_period(v,st,NULL,day_on,day_on);
 r:=public.ccp_coaching_post_period(v,st,NULL,day_on,day_on,snap->>'previewHash',gen_random_uuid(),true);
 debt:=(r->'obligation'->>'id')::uuid;
 r:=public.ccp_coaching_create_invoice_document(payer,'USD',day_on,day_on,ARRAY[debt],'Synthetic contract document',gen_random_uuid(),true);
 inv:=(r->'invoice'->>'id')::uuid;
 IF (r->'balance'->>'net_due')::int IS DISTINCT FROM 12000 THEN RAISE EXCEPTION 'CONTRACT_INVOICE_TOTAL_MISMATCH'; END IF;
 PERFORM set_config('ccp.test_contract_invoice',inv::text,true);
END;
$contract_invoice$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
SELECT public.ccp_coaching_claim_verified_checkout('00000000-0000-4000-8000-000000000001',current_setting('ccp.test_contract_invoice')::uuid,
 1,12000,'acct_synthetic_contract','cs_test_contract_lifecycle','https://checkout.stripe.com/c/pay/cs_test_contract_lifecycle',NULL);
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $checkout_fence$
DECLARE inv uuid:=current_setting('ccp.test_contract_invoice')::uuid; snap jsonb; allocations jsonb;
BEGIN
 snap:=public.ccp_coaching_preview_invoice(inv);
 allocations:=jsonb_build_array(jsonb_build_object('lineId',snap->'items'->0->>'lineId','amountMinor',3000));
 BEGIN
  PERFORM public.ccp_coaching_record_invoice_payment(inv,snap->>'previewHash',3000,clock_timestamp(),'cash',NULL,NULL,'Synthetic blocked payment',allocations,gen_random_uuid(),true);
  RAISE EXCEPTION 'OPEN_CHECKOUT_ALLOWED_MANUAL_PAYMENT';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%INVOICE_NOT_PAYABLE%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_void_invoice_document(inv,(snap->>'revision')::bigint,gen_random_uuid(),true);
  RAISE EXCEPTION 'OPEN_CHECKOUT_ALLOWED_VOID';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%CHECKOUT_CANCELLATION_REQUIRED%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_save_invoice_draft(inv,snap->>'previewHash',(snap->>'accountId')::uuid,'USD',
   (snap->>'periodStart')::date,(snap->>'periodEnd')::date,ARRAY[(snap->'items'->0->>'obligationId')::uuid],
   '[]'::jsonb,'Synthetic blocked revision',gen_random_uuid(),true);
  RAISE EXCEPTION 'OPEN_CHECKOUT_ALLOWED_DRAFT_REWRITE';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%STALE_OR_UNEDITABLE_DRAFT%' THEN RAISE; END IF;
 END;
 IF public.ccp_coaching_preview_invoice(inv) IS DISTINCT FROM snap THEN RAISE EXCEPTION 'FAILED_CHECKOUT_MUTATED_DOCUMENT'; END IF;
END;
$checkout_fence$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $checkout_generation$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; inv uuid:=current_setting('ccp.test_contract_invoice')::uuid;
 r jsonb; winner uuid; rejected uuid;
BEGIN
 SELECT id INTO STRICT winner FROM public.invoice_checkout_attempts WHERE teacher_id=t AND invoice_id=inv AND state='open';
 r:=public.ccp_coaching_claim_verified_checkout(t,inv,1,12000,'acct_synthetic_contract','cs_test_loser',
  'https://checkout.stripe.com/c/pay/cs_test_loser',NULL);
 IF r->'checkout'->>'state'<>'rejected' THEN RAISE EXCEPTION 'COMPETING_CHECKOUT_ACCEPTED'; END IF;
 rejected:=(r->'checkout'->>'id')::uuid;
 IF (SELECT state FROM public.invoice_checkout_attempts WHERE id=winner)<>'open' THEN RAISE EXCEPTION 'WINNER_CHANGED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_complete_verified_checkout(t,inv,'acct_synthetic_contract','cs_test_loser','pi_synthetic_loser',12000,'USD',clock_timestamp());
  RAISE EXCEPTION 'REJECTED_CHECKOUT_POSTED_CASH';
 EXCEPTION WHEN check_violation THEN NULL; END;
 r:=public.ccp_coaching_expire_verified_checkout(t,'acct_synthetic_contract','cs_test_loser');
 IF r->'checkout'->>'state'<>'rejected_expired' THEN RAISE EXCEPTION 'LOSER_EXPIRY_NOT_RECORDED'; END IF;
 PERFORM public.ccp_coaching_expire_verified_checkout(t,'acct_synthetic_contract','cs_test_contract_lifecycle');
 r:=public.ccp_coaching_claim_verified_checkout(t,inv,1,12000,'acct_synthetic_contract','cs_test_loser',
  'https://checkout.stripe.com/c/pay/cs_test_loser',rejected);
 IF r->'checkout'->>'state'<>'rejected_expired' OR (r->>'replayed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'REJECTED_ID_REOPENED'; END IF;
 r:=public.ccp_coaching_claim_verified_checkout(t,inv,1,12000,'acct_synthetic_contract','cs_test_late_loser',
  'https://checkout.stripe.com/c/pay/cs_test_late_loser',NULL);
 IF r->'checkout'->>'state'<>'rejected' THEN RAISE EXCEPTION 'STALE_GENERATION_REOPENED'; END IF;
 PERFORM public.ccp_coaching_expire_verified_checkout(t,'acct_synthetic_contract','cs_test_late_loser');
END;
$checkout_generation$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $contract_settlement$
DECLARE t uuid:=auth.uid(); inv uuid:=current_setting('ccp.test_contract_invoice')::uuid;
 snap jsonb; first jsonb; second jsonb; correction jsonb; allocations jsonb; receipt uuid; allocation uuid;
 request uuid:=gen_random_uuid(); reversal_request uuid:=gen_random_uuid(); received timestamptz:=clock_timestamp()-interval '1 second';
BEGIN
 snap:=public.ccp_coaching_preview_invoice(inv);
 allocations:=jsonb_build_array(jsonb_build_object('lineId',snap->'items'->0->>'lineId','amountMinor',3000));
 first:=public.ccp_coaching_record_invoice_payment(inv,snap->>'previewHash',3000,received,'cash',NULL,NULL,'Synthetic partial cash',allocations,request,true);
 IF (public.ccp_coaching_record_invoice_payment(inv,snap->>'previewHash',3000,received,'cash',NULL,NULL,'Synthetic partial cash',allocations,request,true)->>'replayed')::boolean IS DISTINCT FROM true
 OR (first->'invoice'->'balance'->>'outstanding')::int IS DISTINCT FROM 9000 THEN RAISE EXCEPTION 'CONTRACT_RECEIPT_REPLAY_FAILED'; END IF;
 receipt:=(first->'payment'->>'id')::uuid;
 allocation:=(first->'allocations'->0->'allocation'->>'id')::uuid;
 snap:=public.ccp_coaching_preview_invoice(inv);
 allocations:=jsonb_build_array(jsonb_build_object('lineId',snap->'items'->0->>'lineId','amountMinor',9000));
 second:=public.ccp_coaching_record_invoice_payment(inv,snap->>'previewHash',9000,received,'cash',NULL,NULL,'Synthetic remaining cash',allocations,gen_random_uuid(),true);
 snap:=public.ccp_coaching_preview_invoice(inv);
 IF snap->>'status' IS DISTINCT FROM 'draft' OR snap->>'sentAt' IS NOT NULL OR (snap->'balance'->>'settled')::boolean IS DISTINCT FROM true
  OR (snap->'balance'->>'outstanding')::int IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'SETTLEMENT_CHANGED_DOCUMENT_STATUS'; END IF;
 correction:=public.ccp_coaching_reverse_finance('allocation_reversal',allocation,3000,'Synthetic reviewed unallocation',reversal_request,true);
 IF (public.ccp_coaching_reverse_finance('allocation_reversal',allocation,3000,'Synthetic reviewed unallocation',reversal_request,true)->>'replayed')::boolean IS DISTINCT FROM true
  OR NOT EXISTS(SELECT 1 FROM public.received_payments WHERE teacher_id=t AND id=receipt AND amount_cents=3000) THEN RAISE EXCEPTION 'UNALLOCATION_DESTROYED_RECEIPT'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_reverse_finance('allocation_reversal',allocation,3000,'Synthetic duplicate unallocation',gen_random_uuid(),true);
  RAISE EXCEPTION 'DUPLICATE_UNALLOCATION_ACCEPTED';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 PERFORM public.ccp_coaching_reverse_finance('payment_refund',receipt,3000,'Synthetic actual cash refund',gen_random_uuid(),true,clock_timestamp());
 snap:=public.ccp_coaching_preview_invoice(inv);
 IF snap->>'status' IS DISTINCT FROM 'draft' OR (snap->'balance'->>'outstanding')::int IS DISTINCT FROM 3000
  OR (SELECT count(*) FROM public.received_payments WHERE teacher_id=t AND billing_account_id=(snap->>'accountId')::uuid)<>2
  OR NOT EXISTS(SELECT 1 FROM public.financial_reversals WHERE teacher_id=t AND received_payment_id=receipt AND kind='payment_refund' AND amount_cents=3000)
 THEN RAISE EXCEPTION 'REFUND_AND_ALLOCATION_NOT_SEPARATE'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_void_invoice_document(inv,(snap->>'revision')::bigint,gen_random_uuid(),true);
  RAISE EXCEPTION 'FUNDED_INVOICE_VOID_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%PAID_DOCUMENT_CANNOT_VOID%' THEN RAISE; END IF;
 END;
END;
$contract_settlement$;
-- Exact reviewed parent termination is atomic with dependent group intervals.
-- Use an independent synthetic venue/learner, not the historical finance fixture.
RESET ROLE;
DO $parent_fixture$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; w uuid:=gen_random_uuid(); st uuid:=gen_random_uuid();
BEGIN
 INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency) VALUES(w,t,'Synthetic parent closure venue','UTC','USD');
 INSERT INTO public.students(id,teacher_id,name) VALUES(st,t,'Synthetic parent closure learner');
 INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source) VALUES(t,w,st,current_date-20,'manual');
 PERFORM set_config('ccp.test_parent_venue',w::text,true);
 PERFORM set_config('ccp.test_parent_learner',st::text,true);
END;
$parent_fixture$;
SET LOCAL ROLE authenticated;
DO $dependent_closure$
DECLARE t uuid:=auth.uid(); w uuid:=current_setting('ccp.test_parent_venue')::uuid; st uuid:=current_setting('ccp.test_parent_learner')::uuid;
 g uuid; future_group uuid; member uuid; future_member uuid; parent uuid; r jsonb; snap jsonb; plan jsonb; req uuid:=gen_random_uuid(); revision bigint;
BEGIN
 r:=public.agent_coaching_mutate('groups.create',jsonb_build_object('workplaceId',w,'name','Synthetic ongoing class'),NULL,gen_random_uuid(),'test');
 g:=(r->>'entityId')::uuid;
 r:=public.agent_coaching_mutate('groups.create',jsonb_build_object('workplaceId',w,'name','Synthetic future class'),NULL,gen_random_uuid(),'test');
 future_group:=(r->>'entityId')::uuid;
 r:=public.agent_coaching_mutate('groups.enroll',jsonb_build_object('groupId',g,'studentId',st,'startsOn',current_date-15,'endsOn',NULL,'confirmed',true),NULL,gen_random_uuid(),'test');
 member:=(r->'membership'->>'id')::uuid;
 r:=public.agent_coaching_mutate('groups.enroll',jsonb_build_object('groupId',future_group,'studentId',st,'startsOn',current_date+5,'endsOn',NULL,'confirmed',true),NULL,gen_random_uuid(),'test');
 future_member:=(r->'membership'->>'id')::uuid;
 snap:=public.ccp_workplace_enrollment_end_preview(w,st);
 parent:=(snap->>'membershipId')::uuid; revision:=(snap->>'revision')::bigint; plan:=snap->'affectedGroupMemberships';
 IF (snap->>'canEnd')::boolean IS DISTINCT FROM false OR (snap->>'canEndAfterGroupReview')::boolean IS DISTINCT FROM true
  OR jsonb_array_length(plan)<>2
  OR NOT plan @> jsonb_build_array(jsonb_build_object('membershipId',member,'groupId',g,'expectedRevision',1,'mode','end','endsOn',current_date-1))
  OR NOT plan @> jsonb_build_array(jsonb_build_object('membershipId',future_member,'groupId',future_group,'expectedRevision',1,'mode','cancel','endsOn',NULL))
 THEN RAISE EXCEPTION 'DEPENDENT_GROUP_PLAN_MISMATCH'; END IF;
 BEGIN
  PERFORM public.ccp_workplace_enrollment_end_commit(w,st,revision,req,'Synthetic reviewed parent closure',true,'[]'::jsonb);
  RAISE EXCEPTION 'MISSING_DEPENDENT_GROUP_REVIEW_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN
  IF SQLERRM NOT LIKE '%REVIEW_AFFECTED_GROUP_MEMBERSHIPS%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_workplace_enrollment_end_commit(w,st,revision,req,'Synthetic reviewed parent closure',true,plan||jsonb_build_array(plan->0));
  RAISE EXCEPTION 'DUPLICATE_DEPENDENT_GROUP_REVIEW_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN
  IF SQLERRM NOT LIKE '%REVIEW_AFFECTED_GROUP_MEMBERSHIPS%' THEN RAISE; END IF;
 END;
 IF public.ccp_workplace_enrollment_end_preview(w,st) IS DISTINCT FROM snap THEN RAISE EXCEPTION 'REJECTED_PARENT_CLOSURE_CHANGED_RECORDS'; END IF;
 r:=public.ccp_workplace_enrollment_end_commit(w,st,revision,req,'Synthetic reviewed parent closure',true,plan);
 IF r->'closedGroupMemberships' IS DISTINCT FROM plan OR (r->>'replayed')::boolean IS DISTINCT FROM false
 OR (public.ccp_workplace_enrollment_end_commit(w,st,revision,req,'Synthetic reviewed parent closure',true,plan)->>'replayed')::boolean IS DISTINCT FROM true
 OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments WHERE id=parent AND teacher_id=t AND ends_on=current_date-1)
 OR NOT EXISTS(SELECT 1 FROM public.group_enrollments ge WHERE ge.id=member AND ge.teacher_id=t AND ge.revision=2 AND ends_on=current_date-1 AND cancelled_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM public.group_enrollments ge WHERE ge.id=future_member AND ge.teacher_id=t AND ge.revision=2 AND cancelled_at IS NOT NULL)
 OR (SELECT count(*) FROM public.group_membership_events WHERE teacher_id=t AND membership_id IN(member,future_member))<>4
 THEN RAISE EXCEPTION 'ATOMIC_DEPENDENT_GROUP_CLOSURE_FAILED'; END IF;
 IF jsonb_array_length(public.ccp_coaching_list_group_memberships(g,current_date-2,false)->'memberships')<>1
 OR jsonb_array_length(public.ccp_coaching_list_group_memberships(g,current_date,false)->'memberships')<>0
 OR (public.ccp_student_lifecycle_preview(st)->>'activeGroupMemberships')::integer<>0
 THEN RAISE EXCEPTION 'ENDED_MEMBERSHIP_HISTORY_OR_ARCHIVE_PREVIEW_FAILED'; END IF;
END;
$dependent_closure$;
-- Two workplace civil dates always differ, independent of test clock time.
RESET ROLE;
DO $timezone_fixture$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; east uuid:=gen_random_uuid(); west uuid:=gen_random_uuid(); st uuid:=gen_random_uuid();
BEGIN
 INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency) VALUES
  (east,t,'Synthetic east date venue','Pacific/Kiritimati','USD'),(west,t,'Synthetic west date venue','Etc/GMT+12','USD');
 INSERT INTO public.students(id,teacher_id,name) VALUES(st,t,'Synthetic civil date learner');
 INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source) VALUES
  (t,east,st,(statement_timestamp() AT TIME ZONE 'Pacific/Kiritimati')::date-7,'manual'),
  (t,west,st,(statement_timestamp() AT TIME ZONE 'Etc/GMT+12')::date-7,'manual');
 PERFORM set_config('ccp.test_timezone_east',east::text,true);
 PERFORM set_config('ccp.test_timezone_west',west::text,true);
 PERFORM set_config('ccp.test_timezone_learner',st::text,true);
END;
$timezone_fixture$;
SET LOCAL ROLE authenticated;
DO $timezone_lifecycle$
DECLARE t uuid:=auth.uid(); east uuid:=current_setting('ccp.test_timezone_east')::uuid; west uuid:=current_setting('ccp.test_timezone_west')::uuid;
 st uuid:=current_setting('ccp.test_timezone_learner')::uuid; r jsonb; snap jsonb;
 payer uuid:='00000000-0000-4000-8000-000000000004';
 expired_pkg uuid; unpaid_pkg uuid; purchase uuid; payment uuid;
 old_expired jsonb; old_unpaid jsonb; held jsonb;
 archive_key uuid:=gen_random_uuid(); archive_revision timestamptz;
 east_day date:=(statement_timestamp() AT TIME ZONE 'Pacific/Kiritimati')::date;
 west_day date:=(statement_timestamp() AT TIME ZONE 'Etc/GMT+12')::date;
BEGIN
 IF east_day<=west_day THEN RAISE EXCEPTION 'FIXTURE_DATES_NOT_DISTINCT'; END IF;
 r:=public.ccp_coaching_create_credit_package(st,east,payer,NULL,'private','lesson_count',
  3,1,NULL,NULL,NULL,NULL,'USD',7500,east_day-6,east_day-6,east_day-1,NULL,false,false,false,false,false,gen_random_uuid(),true);
 expired_pkg:=(r->'package'->>'id')::uuid;purchase:=(r->'purchaseObligation'->>'id')::uuid;
 r:=public.ccp_coaching_record_receipt(payer,'USD',7500,clock_timestamp()-interval '5 days','cash',NULL,NULL,'Synthetic funded historic package',gen_random_uuid(),true);
 payment:=(r->'payment'->>'id')::uuid;
 PERFORM public.ccp_coaching_allocate_receipt(payment,purchase,7500,gen_random_uuid(),true);
 r:=public.ccp_coaching_create_credit_package(st,west,payer,NULL,'private','lesson_count',
  2,1,NULL,NULL,NULL,NULL,'USD',5000,west_day,west_day,west_day+30,NULL,false,false,false,false,false,gen_random_uuid(),true);
 unpaid_pkg:=(r->'package'->>'id')::uuid;
 old_expired:=public.ccp_coaching_credit_preview(expired_pkg);
 old_unpaid:=public.ccp_coaching_credit_preview(unpaid_pkg);
 IF (old_expired->>'fundedQuantity')::int<>3 OR (old_expired->>'allocatedFundingMinor')::int<>7500
 OR (old_unpaid->>'fundedQuantity')::int<>0 OR (old_unpaid->>'remainingQuantity')::int<>2
 THEN RAISE EXCEPTION 'LIFECYCLE_CREDIT_FIXTURE_FAILED'; END IF;
 snap:=public.ccp_student_lifecycle_preview(st);
 IF jsonb_array_length(snap->'currentMemberships')<>2 OR (snap->>'canArchive')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'MULTI_VENUE_ARCHIVE_PREVIEW_FAILED'; END IF;
 archive_revision:=(snap->>'expectedUpdatedAt')::timestamptz;
 r:=public.ccp_student_lifecycle_commit(st,'archive',archive_revision,ARRAY[]::uuid[],
  archive_key,'Synthetic review of two civil dates',true);
 IF public.ccp_student_lifecycle_commit(st,'archive',archive_revision,ARRAY[]::uuid[],
  archive_key,'Synthetic review of two civil dates',true) IS DISTINCT FROM (r||'{"replayed":true}'::jsonb)
 THEN RAISE EXCEPTION 'ARCHIVE_CREDIT_REPLAY_FAILED'; END IF;
 held:=public.ccp_coaching_credit_preview(expired_pkg);
 IF held->>'studentArchived' IS DISTINCT FROM 'true' OR
  (held-'studentArchived'-'previewHash') IS DISTINCT FROM (old_expired-'studentArchived'-'previewHash')
 THEN RAISE EXCEPTION 'ARCHIVE_CHANGED_FUNDED_CREDIT'; END IF;
 held:=public.ccp_coaching_credit_preview(unpaid_pkg);
 IF held->>'studentArchived' IS DISTINCT FROM 'true' OR
  (held-'studentArchived'-'previewHash') IS DISTINCT FROM (old_unpaid-'studentArchived'-'previewHash')
 THEN RAISE EXCEPTION 'ARCHIVE_CHANGED_UNFUNDED_CREDIT'; END IF;
 IF (r->>'closedPeriods')::int<>2 OR (r->>'archived')::boolean IS DISTINCT FROM true OR
  NOT EXISTS(SELECT 1 FROM public.workplace_enrollments WHERE teacher_id=t AND student_id=st AND workplace_id=east AND ends_on=east_day-1) OR
  NOT EXISTS(SELECT 1 FROM public.workplace_enrollments WHERE teacher_id=t AND student_id=st AND workplace_id=west AND ends_on=west_day-1) THEN
  RAISE EXCEPTION 'ARCHIVE_WRONG_WORKPLACE_CIVIL_DATE'; END IF;
 snap:=public.ccp_student_lifecycle_preview(st);
 IF jsonb_array_length(snap->'currentMemberships')<>0 OR jsonb_array_length(snap->'previousWorkplaceIds')<>2 THEN
  RAISE EXCEPTION 'ARCHIVE_CIVIL_DATE_HISTORY_FAILED'; END IF;
 r:=public.ccp_student_lifecycle_commit(st,'reactivate',(snap->>'expectedUpdatedAt')::timestamptz,ARRAY[east,west],
  gen_random_uuid(),'Synthetic reviewed reactivation in two workplaces',true);
 IF (r->>'archived')::boolean IS DISTINCT FROM false OR
  NOT EXISTS(SELECT 1 FROM public.workplace_enrollments WHERE teacher_id=t AND student_id=st AND workplace_id=east AND starts_on=east_day AND ends_on IS NULL) OR
  NOT EXISTS(SELECT 1 FROM public.workplace_enrollments WHERE teacher_id=t AND student_id=st AND workplace_id=west AND starts_on=west_day AND ends_on IS NULL) THEN
  RAISE EXCEPTION 'REACTIVATION_WRONG_WORKPLACE_CIVIL_DATE'; END IF;
 IF public.ccp_coaching_credit_preview(expired_pkg) IS DISTINCT FROM old_expired
 OR public.ccp_coaching_credit_preview(unpaid_pkg) IS DISTINCT FROM old_unpaid THEN
  RAISE EXCEPTION 'REACTIVATION_CHANGED_CREDIT_HISTORY'; END IF;
END;
$timezone_lifecycle$;
-- Combined close must pin the reviewed content rather than infer a
-- retrospective current version. Any failed review leaves all records intact.
RESET ROLE;
DO $combined_fixture$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; w uuid:=gen_random_uuid(); st uuid:=gen_random_uuid();
BEGIN
 INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency) VALUES(w,t,'Synthetic combined review venue','UTC','USD');
 INSERT INTO public.students(id,teacher_id,name) VALUES(st,t,'Synthetic combined review learner');
 INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source) VALUES(t,w,st,current_date-10,'manual');
 UPDATE public.teachers SET selected_workplace_id=w WHERE id=t;
 PERFORM set_config('ccp.test_combined_venue',w::text,true);
 PERFORM set_config('ccp.test_combined_learner',st::text,true);
END;
$combined_fixture$;
SET LOCAL ROLE authenticated;
DO $combined_close$
DECLARE t uuid:=auth.uid(); w uuid:=current_setting('ccp.test_combined_venue')::uuid; st uuid:=current_setting('ccp.test_combined_learner')::uuid;
 day_on date:=current_date-2; lesson uuid; material uuid; revision_at timestamptz;
 r jsonb; replay jsonb; req uuid:=gen_random_uuid(); attendance jsonb;
 instructor jsonb:='{"instructorOutcome":"worked","instructorOutcomeNote":"Synthetic independent work evidence"}';
BEGIN
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,(day_on+time '09:00') AT TIME ZONE 'UTC','Synthetic combined review',NULL,'specified',45,gen_random_uuid(),true);
 lesson:=(r->'session'->>'id')::uuid; revision_at:=(r->'session'->>'updated_at')::timestamptz;
 r:=public.ccp_material_catalog_create('puzzle','Synthetic combined revision','Original',NULL,
  '{"fen":"8/8/8/8/8/8/4K3/7k w - - 0 1","solution":"Ke3","themes":[]}',gen_random_uuid());
 material:=(r->>'id')::uuid;
 r:=public.ccp_material_catalog_update(material,1,'puzzle','Synthetic combined revision','Updated',NULL,
  '{"fen":"8/8/8/8/8/8/4K3/7k w - - 0 1","solution":"Kf3","themes":[]}',gen_random_uuid());
 attendance:=jsonb_build_array(jsonb_build_object('studentId',st,'status','present','note','Reviewed participant','expectedUpdatedAt',NULL));
 BEGIN
  PERFORM public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,1,ARRAY[st],day_on,req,true,1,instructor);
  RAISE EXCEPTION 'STALE_COMBINED_MATERIAL_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN
  IF SQLERRM NOT LIKE '%STALE_DAILY_MATERIAL_REVISION%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,2,ARRAY[st],day_on,req,true,1,instructor);
  RAISE EXCEPTION 'STALE_CONTENT_REVISION_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN
  IF SQLERRM NOT LIKE '%STALE_DAILY_MATERIAL_REVISION%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,2,ARRAY[st],day_on,req,true,2,
   '{"instructorOutcome":"unknown","instructorOutcomeNote":"Contradictory"}');
  RAISE EXCEPTION 'INVALID_INSTRUCTOR_EVIDENCE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN
  IF SQLERRM NOT LIKE '%INVALID_INSTRUCTOR_OUTCOME%' THEN RAISE; END IF;
 END;
 IF NOT EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND id=lesson AND status='scheduled' AND updated_at=revision_at AND instructor_outcome='unknown')
 OR EXISTS(SELECT 1 FROM public.session_attendance WHERE teacher_id=t AND session_id=lesson)
 OR EXISTS(SELECT 1 FROM public.material_links WHERE teacher_id=t AND session_id=lesson)
 OR EXISTS(SELECT 1 FROM public.material_teaching_evidence WHERE teacher_id=t AND session_id=lesson)
 THEN RAISE EXCEPTION 'FAILED_COMBINED_REVIEW_MUTATED_RECORDS'; END IF;
 -- Deliberate request-key collision after the lesson writer succeeds.
 -- The failed material insert must roll back the close and observations.
 DECLARE failure_request uuid:=gen_random_uuid();
 BEGIN
  INSERT INTO public.material_links(teacher_id,material_id,student_id,request_id)
  VALUES(t,material,st,md5(failure_request::text||':material-link')::uuid);
  BEGIN
   PERFORM public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,2,ARRAY[st],day_on,failure_request,true,2,instructor);
   RAISE EXCEPTION 'COMBINED_MATERIAL_COLLISION_ACCEPTED';
  EXCEPTION WHEN unique_violation THEN
   IF SQLERRM NOT LIKE '%material_links_teacher_request%' THEN RAISE; END IF;
  END;
  IF NOT EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND id=lesson AND status='scheduled' AND updated_at=revision_at AND instructor_outcome='unknown')
  OR EXISTS(SELECT 1 FROM public.session_attendance WHERE teacher_id=t AND session_id=lesson)
  OR EXISTS(SELECT 1 FROM public.material_links WHERE teacher_id=t AND session_id=lesson)
  OR EXISTS(SELECT 1 FROM public.material_teaching_evidence WHERE teacher_id=t AND session_id=lesson)

  THEN RAISE EXCEPTION 'COMBINED_FAILURE_AFTER_CLOSE_NOT_ROLLED_BACK'; END IF;
  BEGIN
   PERFORM public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,2,ARRAY[st],day_on,failure_request,true,2,instructor);
   RAISE EXCEPTION 'FAILED_COMBINED_REQUEST_FALSE_REPLAY';
  EXCEPTION WHEN unique_violation THEN
   IF SQLERRM NOT LIKE '%material_links_teacher_request%' THEN RAISE; END IF;
  END;
 END;
 r:=public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,2,ARRAY[st],day_on,req,true,2,instructor);
 IF (r->>'contentRevision')::int IS DISTINCT FROM 2 OR r->>'instructorOutcome' IS DISTINCT FROM 'worked'
 OR r->>'instructorOutcomeNote' IS DISTINCT FROM instructor->>'instructorOutcomeNote'
 OR (r->>'oneTransaction')::boolean IS DISTINCT FROM true
 OR NOT EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND id=lesson AND status='completed' AND instructor_outcome='worked' AND lesson_note='Reviewed note')
 OR NOT EXISTS(SELECT 1 FROM public.material_links WHERE teacher_id=t AND session_id=lesson AND material_content_revision=2 AND content_revision_origin='pinned')
 OR NOT EXISTS(SELECT 1 FROM public.material_teaching_evidence WHERE teacher_id=t AND session_id=lesson AND student_id=st AND material_content_revision=2 AND content_revision_origin='pinned' AND occurred_on=day_on AND stage='taught')
 THEN RAISE EXCEPTION 'COMBINED_EXACT_EVIDENCE_NOT_SAVED: %',r; END IF;
 replay:=public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,2,ARRAY[st],day_on,req,true,2,instructor);
 IF replay IS DISTINCT FROM r||'{"replayed":true}'::jsonb THEN RAISE EXCEPTION 'COMBINED_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,2,ARRAY[st],day_on,req,true,2,'{}');
  RAISE EXCEPTION 'CHANGED_COMBINED_REPLAY_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 IF (SELECT count(*) FROM public.material_teaching_evidence WHERE teacher_id=t AND session_id=lesson)<>1 THEN RAISE EXCEPTION 'COMBINED_REPLAY_DUPLICATED_EVIDENCE'; END IF;
 PERFORM public.ccp_material_catalog_update(material,2,'puzzle','Synthetic combined revision','Third version',NULL,
  '{"fen":"8/8/8/8/8/8/4K3/7k w - - 0 1","solution":"Kd3","themes":[]}',gen_random_uuid());
 IF NOT EXISTS(SELECT 1 FROM public.material_links WHERE teacher_id=t AND session_id=lesson AND material_content_revision=2)
 OR NOT EXISTS(SELECT 1 FROM public.material_teaching_evidence WHERE teacher_id=t AND session_id=lesson AND material_content_revision=2)
 OR (public.ccp_coaching_daily_complete_with_material(lesson,w,w,revision_at,'Reviewed note',attendance,material,2,ARRAY[st],day_on,req,true,2,instructor)->>'contentRevision')::int IS DISTINCT FROM 2
 THEN RAISE EXCEPTION 'COMBINED_HISTORICAL_REVISION_NOT_STABLE'; END IF;

END;
$combined_close$;
-- Separate roster fixture: no existing accounting or material history,
-- explicitly verified date-effective workplace and group memberships.
RESET ROLE;
DO $roster_fixture$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; w uuid:=gen_random_uuid();
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
BEGIN
 INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency) VALUES(w,t,'Synthetic historical roster','UTC','USD');
 INSERT INTO public.students(id,teacher_id,name) VALUES(a,t,'Roster alpha'),(b,t,'Roster beta'),(c,t,'Roster gamma');
 INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
 VALUES(t,w,a,current_date-20,'manual'),(t,w,b,current_date-20,'manual'),(t,w,c,current_date-20,'manual');
 PERFORM set_config('ccp.test_roster_context',jsonb_build_object('w',w,'a',a,'b',b,'c',c)::text,true);
END;
$roster_fixture$;
SET LOCAL ROLE authenticated;
DO $historical_roster$
DECLARE context jsonb:=current_setting('ccp.test_roster_context')::jsonb;
 t uuid:=auth.uid(); w uuid:=(context->>'w')::uuid; a uuid:=(context->>'a')::uuid; b uuid:=(context->>'b')::uuid; c uuid:=(context->>'c')::uuid;
 g uuid; sid uuid; req uuid:=gen_random_uuid(); revision timestamptz; r jsonb; prior jsonb; original_terms jsonb; original_participant jsonb;
 start_at timestamptz:=(current_date-12+time '09:00') AT TIME ZONE 'UTC';
BEGIN
 r:=public.agent_coaching_mutate('groups.create',jsonb_build_object('workplaceId',w,'name','Synthetic roster class'),NULL,gen_random_uuid(),'test');
 g:=(r->>'entityId')::uuid;
 PERFORM public.agent_coaching_mutate('groups.enroll',jsonb_build_object('groupId',g,'studentId',a,'startsOn',current_date-20,'endsOn',NULL,'confirmed',true),NULL,gen_random_uuid(),'test');
 PERFORM public.agent_coaching_mutate('groups.enroll',jsonb_build_object('groupId',g,'studentId',b,'startsOn',current_date-20,'endsOn',NULL,'confirmed',true),NULL,gen_random_uuid(),'test');
 r:=public.ccp_coaching_create_session(w,NULL,g,NULL,start_at,'Synthetic completed roster',NULL,'specified',45,gen_random_uuid(),true);
 sid:=(r->'session'->>'id')::uuid;
 r:=public.ccp_coaching_commit_lesson_observations(sid,(r->'session'->>'updated_at')::timestamptz,
  jsonb_build_object('status','completed','actualStart',start_at,'actualStartOrigin','teacher_observed','actualDuration',45,
   'actualDurationOrigin','teacher_observed','instructorOutcome','worked','instructorOutcomeNote','Reviewed historical work'),
  jsonb_build_array(jsonb_build_object('studentId',a,'expectedUpdatedAt',NULL,'status','present','note','Observed learner'),
   jsonb_build_object('studentId',b,'expectedUpdatedAt',NULL,'status','absent','note','Original private absence')),gen_random_uuid(),true);
 revision:=(r->'session'->>'updated_at')::timestamptz;
 SELECT to_jsonb(sp) INTO STRICT original_participant FROM public.session_participants sp WHERE sp.session_id=sid AND sp.student_id=b;
 SELECT to_jsonb(f) INTO STRICT original_terms FROM public.session_financial_terms_snapshots f WHERE f.session_id=sid AND f.student_id=b;
 BEGIN
  PERFORM public.ccp_coaching_correct_roster(sid,ARRAY[a,c],revision,req,'Review ineligible learner',true);
  RAISE EXCEPTION 'ROSTER_ACCEPTED_UNENROLLED_LEARNER';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM<>'ROSTER_MEMBER_NOT_ELIGIBLE_ON_SESSION_DATE' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_correct_roster(sid,ARRAY[a,'00000000-0000-4000-8000-000000000098'::uuid],revision,req,'Review foreign learner',true);
  RAISE EXCEPTION 'ROSTER_ACCEPTED_FOREIGN_LEARNER';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM public.agent_coaching_mutate('groups.enroll',jsonb_build_object('groupId',g,'studentId',c,'startsOn',current_date-20,'endsOn',NULL,'confirmed',true),NULL,gen_random_uuid(),'test');
 r:=public.ccp_coaching_correct_roster(sid,ARRAY[a,c],revision,req,'Correct documented historical roster',true);
 IF r->'removedStudentIds'<>jsonb_build_array(b) OR r->'addedStudentIds'<>jsonb_build_array(c)
 OR NOT EXISTS(SELECT 1 FROM public.session_roster_corrections x WHERE x.teacher_id=t AND x.session_id=sid
   AND x.removed_participants=jsonb_build_array(original_participant) AND x.removed_attendance->0->>'note'='Original private absence')
 OR NOT EXISTS(SELECT 1 FROM public.ccp_session_attendance_audit x WHERE x.teacher_id=t AND x.session_id=sid AND x.student_id=b
   AND x.action='delete' AND x.before_value->>'note'='Original private absence')
 OR EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=sid AND student_id=b)
 OR EXISTS(SELECT 1 FROM public.session_attendance WHERE session_id=sid AND student_id IN(b,c))
 OR NOT EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots f WHERE f.session_id=sid AND f.student_id=b AND to_jsonb(f)=original_terms)
 OR EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots f WHERE f.session_id=sid AND f.student_id=c)
 OR (SELECT count(*) FROM public.group_enrollments WHERE teacher_id=t AND group_id=g AND cancelled_at IS NULL)<>3
 THEN RAISE EXCEPTION 'HISTORICAL_ROSTER_EVIDENCE_LOST'; END IF;
 prior:=public.ccp_coaching_correct_roster(sid,ARRAY[a,c],revision,req,'Correct documented historical roster',true);
 IF prior IS DISTINCT FROM r||'{"replayed":true}'::jsonb THEN RAISE EXCEPTION 'ROSTER_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_correct_roster(sid,ARRAY[a,b,c],revision,gen_random_uuid(),'Stale historical roster revision',true);
  RAISE EXCEPTION 'ROSTER_STALE_REVISION_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM<>'STALE_SESSION_REVISION' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_coaching_preview_terms_review(sid,b,'participant_charge');
  RAISE EXCEPTION 'REMOVED_PARTICIPANT_TERMS_REVIEW_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 r:=public.ccp_coaching_correct_roster(sid,ARRAY[a,b,c],(r->>'updatedAt')::timestamptz,gen_random_uuid(),'Reinstate original reviewed member',true);
 IF EXISTS(SELECT 1 FROM public.session_attendance WHERE session_id=sid AND student_id=b)
  OR NOT EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots f WHERE f.session_id=sid AND f.student_id=b AND to_jsonb(f)=original_terms)
 THEN RAISE EXCEPTION 'ROSTER_REINSTATEMENT_RESTORED_UNREVIEWED_MARK'; END IF;
 r:=public.ccp_coaching_preview_terms_review(sid,b,'participant_charge');
 IF (r->>'nextRevision')::int<>2 THEN RAISE EXCEPTION 'REINSTATED_TERMS_HISTORY_LOST'; END IF;
 PERFORM public.ccp_coaching_commit_terms_review(sid,b,'participant_charge',r->>'previewHash','Re-review terms after roster correction',gen_random_uuid(),true);
 -- Remove it once more: the exact backup must restore both immutable
 -- prior terms snapshots even though current participant is absent.
 SELECT updated_at INTO revision FROM public.teaching_sessions WHERE id=sid;
 PERFORM public.ccp_coaching_correct_roster(sid,ARRAY[a,c],revision,gen_random_uuid(),'Final reviewed roster correction',true);
 IF (SELECT count(*) FROM public.session_financial_terms_snapshots WHERE session_id=sid AND student_id=b)<>2
 OR (SELECT count(*) FROM public.session_roster_corrections WHERE session_id=sid)<>3 THEN RAISE EXCEPTION 'HISTORICAL_ROSTER_AUDIT_HISTORY_MISSING'; END IF;
 -- Post a real instructor obligation, then prove even adding an eligible
 -- participant cannot silently change the calculation's roster evidence.
 PERFORM public.ccp_coaching_save_agreement_version(NULL,0,w,NULL,NULL,NULL,sid,'coach_earning','coach_counterparty',
  '00000000-0000-4000-8000-000000000004','USD','coach_compensation',
  current_date-12,current_date-12,NULL,NULL,'Synthetic historical roster earning',NULL,false,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','per_session','role','standalone','eligibility','all_qualifying','amountMinor',4500,'extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true,'{"worked":true,"availability":false}');
 r:=public.ccp_coaching_preview_terms_review(sid,NULL,'coach_earning');
 PERFORM public.ccp_coaching_commit_terms_review(sid,NULL,'coach_earning',r->>'previewHash','Review historical instructor terms',gen_random_uuid(),true);
 r:=public.ccp_coaching_preview_occurrence(sid,NULL,'coach_earning','{}'::uuid[]);
 PERFORM public.ccp_coaching_post_occurrence(sid,NULL,'coach_earning','{}'::uuid[],r->>'previewHash',gen_random_uuid(),true);
 SELECT updated_at INTO revision FROM public.teaching_sessions WHERE id=sid;
 BEGIN
  PERFORM public.ccp_coaching_correct_roster(sid,ARRAY[a,b,c],revision,gen_random_uuid(),'Refuse addition to settled history',true);
  RAISE EXCEPTION 'POSTED_ROSTER_CHANGE_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM<>'ROSTER_FINANCIAL_CORRECTION_REQUIRED' THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM public.session_roster_corrections WHERE session_id=sid)<>3
 OR EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=sid AND student_id=b)
 OR NOT EXISTS(SELECT 1 FROM public.financial_obligations WHERE teacher_id=t AND session_id=sid AND amount_cents=4500)
 THEN RAISE EXCEPTION 'FAILED_FINANCIAL_ROSTER_CORRECTION_CHANGED_HISTORY'; END IF;
END;
$historical_roster$;
-- Populate the portable recovery graph through normal native writers.
RESET ROLE;
INSERT INTO public.teacher_study_chapter_index(
 teacher_id,study_id,chapter_id,chapter_number,study_name,chapter_name,verified_at)
 VALUES('00000000-0000-4000-8000-000000000001','Synth001','Chapt001',1,
 'Synthetic verified study','Synthetic original chapter',statement_timestamp());
SET LOCAL ROLE authenticated;
DO $chapter_replay$
DECLARE t uuid:=auth.uid(); context jsonb:=current_setting('ccp.test_roster_context')::jsonb;
 w uuid:=(context->>'w')::uuid; ids uuid[]:=ARRAY[(context->>'a')::uuid,(context->>'b')::uuid];
 request_id uuid:=gen_random_uuid(); evidence_id uuid:=gen_random_uuid();
 starts timestamptz:=(current_date+950+time '10:00') AT TIME ZONE 'UTC';
 reviewed timestamptz; roster_hash text; result jsonb; replay jsonb; lesson uuid;
BEGIN
 SELECT verified_at INTO reviewed FROM public.teacher_study_chapter_index
 WHERE teacher_id=t AND study_id='Synth001' AND chapter_id='Chapt001';
 SELECT md5(string_agg(id::text,',' ORDER BY id)) INTO roster_hash FROM unnest(ids) id;
 result:=public.ccp_teacher_lesson_chapter_commit(w,ids,'Synthetic atomic chapter',
 starts,45,'Original synthetic chapter assignment','Synth001','Chapt001',reviewed,roster_hash,request_id,evidence_id,'Synthetic evidence');
 lesson:=(result->'session'->>'id')::uuid;
 IF result->>'replayed'<>'false' OR result->'evidence'->>'replayed'<>'false'
 OR (result->'evidence'->>'participantCoverages')::int<>2 THEN RAISE EXCEPTION 'CHAPTER_INITIAL_RECEIPT_INVALID'; END IF;
 replay:=public.ccp_teacher_lesson_chapter_commit(w,ids,'Synthetic atomic chapter',
 starts,45,'Original synthetic chapter assignment','Synth001','Chapt001',reviewed,roster_hash,request_id,evidence_id,'Synthetic evidence');
 IF replay IS DISTINCT FROM jsonb_set(result||'{"replayed":true}'::jsonb,'{evidence,replayed}','true'::jsonb)
 OR (SELECT count(*) FROM public.material_teaching_evidence WHERE teacher_id=t AND session_id=lesson)<>2
 OR (SELECT count(*) FROM public.material_links WHERE teacher_id=t AND session_id=lesson)<>1
 OR (SELECT count(*) FROM public.teaching_sessions WHERE teacher_id=t AND title='Synthetic atomic chapter')<>1
 THEN RAISE EXCEPTION 'CHAPTER_REPLAY_DUPLICATED_OR_INCOMPLETE'; END IF;
 BEGIN
  PERFORM public.ccp_teacher_lesson_chapter_commit(w,ids,'Changed synthetic title',
  starts,45,'Original synthetic chapter assignment','Synth001','Chapt001',reviewed,roster_hash,request_id,evidence_id,'Synthetic evidence');
  RAISE EXCEPTION 'CHAPTER_CHANGED_REQUEST_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN
  IF SQLERRM<>'REQUEST_CONFLICT' THEN RAISE; END IF;
 END;
END;
$chapter_replay$;
DO $portable_training_history$
DECLARE
 t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000002';
 st uuid:='00000000-0000-4000-8000-000000000003';
 r jsonb; plan uuid; material uuid; collection uuid; sid uuid; rev bigint;
 goal uuid:=gen_random_uuid(); start_at timestamptz:=clock_timestamp()+interval '900 days';
 mark jsonb; note jsonb; old_date date:=current_date-600;
BEGIN
 r:=public.ccp_material_catalog_create('game','Synthetic recoverable game','Original chess study',NULL,
 jsonb_build_object('pgn','1. d4 d5 2. c4 *','whitePlayer','Coach','blackPlayer','Learner','result','*'),gen_random_uuid());
 material:=(r->>'id')::uuid;
 SELECT coalesce((SELECT revision FROM public.material_library_state WHERE teacher_id=t),0) INTO rev;
 r:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,NULL,'Synthetic recoverable studies','Reviewed collection',NULL);
 collection:=(r->'collectionIds'->>0)::uuid;
 rev:=(r->>'libraryRevision')::bigint;
 PERFORM public.ccp_material_library_membership_add(gen_random_uuid(),rev,material,collection);
 PERFORM public.ccp_assign_material(ARRAY[st],material,'Review the original game',NULL,gen_random_uuid());
 r:=public.ccp_student_training_plan_commit(NULL,NULL,st,'Synthetic chess goals','Original plan','active',
 jsonb_build_array(jsonb_build_object('id',goal,'title','Explain pawn tension','status','planned','targetDate',NULL,'coachEvidence',NULL)),gen_random_uuid());
 plan:=(r->>'planId')::uuid;
 PERFORM public.ccp_student_training_plan_commit(plan,1,st,'Synthetic chess goals','Reviewed plan','active',
 jsonb_build_array(jsonb_build_object('id',goal,'title','Explain pawn tension','status','achieved','targetDate',NULL,'coachEvidence','Reviewed explanation of central tension')),gen_random_uuid());
 PERFORM public.ccp_historical_attendance_commit(jsonb_build_array(
 jsonb_build_object('sourceRow',2,'studentId',st,'workplaceId',w,'mode','dated','attendedOn',old_date,'periodStart',NULL,'periodEnd',NULL,'attendanceStatus','present','lessonCount',1,'sourceLabel','Synthetic dated record','sourceTimezone','UTC'),
 jsonb_build_object('sourceRow',3,'studentId',st,'workplaceId',w,'mode','aggregate','attendedOn',NULL,'periodStart',old_date+1,'periodEnd',old_date+30,'attendanceStatus','present','lessonCount',12,'sourceLabel','Synthetic aggregate record','sourceTimezone','UTC')),
 old_date-1,old_date+60,'UTC',repeat('a',64),repeat('b',64),gen_random_uuid());
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,start_at,'Synthetic recoverable private note',NULL,'specified',45,gen_random_uuid(),true);
 sid:=(r->'session'->>'id')::uuid;
 mark:=public.ccp_coaching_commit_lesson_observations(sid,(r->'session'->>'updated_at')::timestamptz,'{}'::jsonb,
 jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',NULL,'status','student_cancelled','note','Original attendance evidence','noticeAt',start_at-interval '2 hours','cancelReason','Original synthetic cancellation')),gen_random_uuid(),true);
 PERFORM public.ccp_coaching_commit_lesson_observations(sid,(mark->'session'->>'updated_at')::timestamptz,'{}'::jsonb,
 jsonb_build_array(jsonb_build_object('studentId',st,'expectedUpdatedAt',mark->'attendance'->0->>'updated_at','status','late','note','Corrected attendance evidence','noticeAt',NULL,'cancelReason','')),gen_random_uuid(),true);
 note:=public.ccp_canonical_session_note_save(sid,st,'Original synthetic public note','Original synthetic private note',false,false,NULL,gen_random_uuid());
 PERFORM public.ccp_canonical_session_note_save(sid,st,'Corrected synthetic public note','Corrected synthetic private note',false,false,(note->>'revision')::timestamptz,gen_random_uuid());
 IF (SELECT count(*) FROM public.student_training_plan_revisions WHERE teacher_id=t AND plan_id=plan)<>2
 OR NOT EXISTS(SELECT 1 FROM public.material_library_memberships WHERE teacher_id=t AND material_id=material AND collection_id=collection)
 OR (SELECT count(*) FROM jsonb_array_elements(public.ccp_successor_teacher_backup_export(t)->'tables'->'ccp_session_note_audit') a WHERE a->>'session_id'=sid::text)<>2
 OR (SELECT count(*) FROM jsonb_array_elements(public.ccp_successor_teacher_backup_export(t)->'tables'->'ccp_session_attendance_audit') a WHERE a->>'session_id'=sid::text)<>2
 THEN RAISE EXCEPTION 'PORTABLE_HISTORY_FIXTURE_INCOMPLETE'; END IF;
END;
$portable_training_history$;
RESET ROLE;
INSERT INTO public.workplaces(id,teacher_id,name,timezone,currency)
 VALUES('00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000001','Synthetic revenue share club','UTC','USD');
INSERT INTO public.students(id,teacher_id,name)
 VALUES('00000000-0000-4000-8000-000000000082','00000000-0000-4000-8000-000000000001','Synthetic revenue share learner');
INSERT INTO public.billing_accounts(id,teacher_id,display_name,account_kind)
 VALUES('00000000-0000-4000-8000-000000000083','00000000-0000-4000-8000-000000000001','Synthetic revenue share payer','organization');
INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on)
 VALUES('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000082',date_trunc('month',current_date)::date-interval '1 month');
INSERT INTO public.student_billing_assignments(teacher_id,workplace_id,student_id,billing_account_id,effective_from)
 VALUES('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000082','00000000-0000-4000-8000-000000000083',date_trunc('month',current_date)::date-interval '1 month');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $revenue_share_evidence$
DECLARE t uuid:=auth.uid(); w uuid:='00000000-0000-4000-8000-000000000081'; st uuid:='00000000-0000-4000-8000-000000000082';
 payer uuid:='00000000-0000-4000-8000-000000000083';
 m_start date:=(date_trunc('month',current_date)-interval '1 month')::date;
 m_end date:=(date_trunc('month',current_date)-interval '1 day')::date;
 r jsonb; v_native uuid; c_native uuid; v_ext uuid; c_ext uuid;
 pkg jsonb; pay jsonb; alloc jsonb; ev jsonb; snap jsonb; posted jsonb;
 req_ev uuid:=gen_random_uuid(); req_post uuid:=gen_random_uuid();
BEGIN
 -- 1. Native-receipt revenue share (35% = 3500 bps of allocated participant package purchase).
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,NULL,NULL,NULL,NULL,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
  m_start,m_end,NULL,NULL,'Synthetic native revenue share',NULL,true,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','revenue_share','role','standalone','eligibility','all_qualifying',
   'rateBasisPoints',3500,'revenueBasis','allocated_native_receipts','periodCadence','calendar_month','extraAllQualifyingConfirmed',false)),
  NULL,gen_random_uuid(),true);
 v_native:=(r->'version'->>'id')::uuid;
 SELECT id INTO STRICT c_native FROM public.compensation_agreement_components WHERE teacher_id=t AND version_id=v_native;
 -- Preview before evidence must fail closed.
 BEGIN
  PERFORM public.ccp_coaching_preview_period(v_native,NULL,NULL,m_start,m_end);
  RAISE EXCEPTION 'REVENUE_SHARE_WITHOUT_EVIDENCE_ALLOWED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%VERIFIED_REVENUE_EVIDENCE_REQUIRED%' THEN RAISE; END IF;
 END;
 pkg:=public.ccp_coaching_create_credit_package(st,w,payer,NULL,'any','lesson_count',4,1,NULL,NULL,NULL,NULL,'USD',20000,m_start,m_start,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);
 pay:=public.ccp_coaching_record_receipt(payer,'USD',20000,(m_start+2)::timestamp AT TIME ZONE 'UTC','bank_transfer',NULL,'rev-share-rcpt','Synthetic participant receipt',gen_random_uuid(),true);
 alloc:=public.ccp_coaching_allocate_receipt((pay->'payment'->>'id')::uuid,(pkg->'purchaseObligation'->>'id')::uuid,20000,gen_random_uuid(),true);
 ev:=public.ccp_coaching_record_revenue_evidence(c_native,m_start,m_end,(alloc->'allocation'->>'id')::uuid,NULL,20000,'Verified participant allocation',req_ev,true);
 IF (public.ccp_coaching_record_revenue_evidence(c_native,m_start,m_end,(alloc->'allocation'->>'id')::uuid,NULL,20000,'Verified participant allocation',req_ev,true)->>'replayed')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'REVENUE_EVIDENCE_REPLAY_FAILED'; END IF;
 snap:=public.ccp_coaching_preview_period(v_native,NULL,NULL,m_start,m_end);
 IF (snap->>'amountMinor')::bigint IS DISTINCT FROM 7000 THEN RAISE EXCEPTION 'NATIVE_REVENUE_SHARE_CALC_MISMATCH'; END IF;
 posted:=public.ccp_coaching_post_period(v_native,NULL,NULL,m_start,m_end,snap->>'previewHash',req_post,true);
 IF (posted->'obligation'->>'amount_cents')::bigint IS DISTINCT FROM 7000 THEN RAISE EXCEPTION 'NATIVE_REVENUE_SHARE_POST_MISMATCH'; END IF;
 IF (public.ccp_coaching_post_period(v_native,NULL,NULL,m_start,m_end,snap->>'previewHash',req_post,true)->>'replayed')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'NATIVE_REVENUE_SHARE_REPLAY_FAILED'; END IF;
 -- Recording additional evidence for an already posted revenue period must fail closed.
 BEGIN
  PERFORM public.ccp_coaching_record_revenue_evidence(c_native,m_start,m_end,(alloc->'allocation'->>'id')::uuid,NULL,20000,'Duplicate posted period evidence',gen_random_uuid(),true);
  RAISE EXCEPTION 'POSTED_REVENUE_PERIOD_ACCEPTED_NEW_EVIDENCE';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%REVENUE_PERIOD_ALREADY_POSTED%' THEN RAISE; END IF;
 END;
 -- 2. Verified external total revenue share (25% = 2500 bps of external club statement) on a second contract period.
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,NULL,NULL,NULL,NULL,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',
  m_start-20,m_start-1,m_start-20,m_start-1,'Synthetic external revenue share',NULL,true,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','revenue_share','role','standalone','eligibility','all_qualifying',
   'rateBasisPoints',2500,'revenueBasis','verified_external_total','periodCadence','contract_period','extraAllQualifyingConfirmed',false)),
  NULL,gen_random_uuid(),true);
 v_ext:=(r->'version'->>'id')::uuid;
 SELECT id INTO STRICT c_ext FROM public.compensation_agreement_components WHERE teacher_id=t AND version_id=v_ext;
 PERFORM public.ccp_coaching_record_revenue_evidence(c_ext,m_start-20,m_start-1,NULL,'EXT-CLUB-STMT-001',40000,'Verified external statement',gen_random_uuid(),true);
 snap:=public.ccp_coaching_preview_period(v_ext,NULL,NULL,m_start-20,m_start-1);
 IF (snap->>'amountMinor')::bigint IS DISTINCT FROM 10000 THEN RAISE EXCEPTION 'EXTERNAL_REVENUE_SHARE_CALC_MISMATCH'; END IF;
 posted:=public.ccp_coaching_post_period(v_ext,NULL,NULL,m_start-20,m_start-1,snap->>'previewHash',gen_random_uuid(),true);
 IF (posted->'obligation'->>'amount_cents')::bigint IS DISTINCT FROM 10000 THEN RAISE EXCEPTION 'EXTERNAL_REVENUE_SHARE_POST_MISMATCH'; END IF;
END;
$revenue_share_evidence$;
DO $export$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001'; b jsonb;
BEGIN
 b:=public.ccp_successor_teacher_backup_export(t);
 PERFORM set_config('ccp.test_exact_backup',b::text,true);
 IF jsonb_array_length(b->'tables'->'event_students')<>1
  OR b->'tables'->'event_students'->0->>'id'<>'00000000-0000-4000-8000-000000000013'
  OR jsonb_array_length(b->'tables'->'skill_assessments')<>1
  OR b->'tables'->'skill_assessments'->0->>'id'<>'00000000-0000-4000-8000-000000000017'
 THEN RAISE EXCEPTION 'PARENT_OWNED_BACKUP_SCOPE_FAILED'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(b->'tables'->'teacher_settings') r
  WHERE r ?| ARRAY['stripe_secret_key','stripe_publishable_key','stripe_webhook_secret','ai_api_key'])
 THEN RAISE EXCEPTION 'BACKUP_EXPOSED_SETTINGS_SECRETS'; END IF;
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_export('00000000-0000-4000-8000-000000000099');
  RAISE EXCEPTION 'FOREIGN_BACKUP_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END;
$export$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
SELECT set_config('ccp.test_backup_digest',public.ccp_coaching_command_hash(current_setting('ccp.test_exact_backup')::jsonb),true);
SELECT set_config('ccp.test_backup_bad_shape_digest',public.ccp_coaching_command_hash(
 jsonb_set(current_setting('ccp.test_exact_backup')::jsonb,'{tables,skill_assessments,0}',
 (current_setting('ccp.test_exact_backup')::jsonb->'tables'->'skill_assessments'->0)-'rating')),true);
SELECT set_config('ccp.test_backup_bad_constraint_digest',public.ccp_coaching_command_hash(
 jsonb_set(current_setting('ccp.test_exact_backup')::jsonb,'{tables,skill_assessments,0,rating}','null'::jsonb)),true);
SELECT set_config('ccp.test_backup_bad_roster_digest',public.ccp_coaching_command_hash(
 jsonb_set(current_setting('ccp.test_exact_backup')::jsonb,'{tables,session_roster_corrections}','[]'::jsonb)),true);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $erasure_request$
DECLARE req uuid:=gen_random_uuid(); result jsonb;
BEGIN
 result:=public.ccp_teacher_account_erasure_request(req,true,'DELETE MY ACCOUNT');
 IF (result->>'replayed')::boolean IS DISTINCT FROM false THEN RAISE EXCEPTION 'ERASURE_REQUEST_FAILED'; END IF;
 PERFORM set_config('ccp.test_erase_request',req::text,true);
 -- A client-controlled custom setting is not sufficient authorization.
 PERFORM set_config('ccp.account_erasure_teacher',auth.uid()::text,true);
 IF public.ccp_successor_recovery_active(auth.uid(),'erase') THEN RAISE EXCEPTION 'FORGED_ERASURE_CONTEXT'; END IF;
END;
$erasure_request$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $roundtrip$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001';
 other uuid:='00000000-0000-4000-8000-000000000099';
 b jsonb:=current_setting('ccp.test_exact_backup')::jsonb;
 digest text:=current_setting('ccp.test_backup_digest');
 req uuid:=current_setting('ccp.test_erase_request')::uuid;
 result jsonb;
BEGIN
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_restore(t,b,digest);
  RAISE EXCEPTION 'POPULATED_RESTORE_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%RESTORE_TARGET_NOT_EMPTY%' THEN RAISE; END IF;
 END;
 result:=public.ccp_teacher_account_erase(t,req);
 IF (result->>'ownerDataErased')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'ERASURE_FAILED'; END IF;
 IF (public.ccp_teacher_account_erase(t,req)->>'replayed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'ERASURE_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_teacher_account_erase(other,req);
  RAISE EXCEPTION 'CROSS_OWNER_ERASURE_REPLAY';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 IF public.ccp_successor_recovery_active(t,'erase') THEN RAISE EXCEPTION 'ERASURE_CONTEXT_LEAK'; END IF;
 -- A malformed late row and a constraint failure after valid inserts must
 -- leave the empty target empty, including the teacher and restore receipt.
 DECLARE bad jsonb;
 BEGIN
  bad:=jsonb_set(b,'{tables,skill_assessments,0}',(b->'tables'->'skill_assessments'->0)-'rating');
  BEGIN
   PERFORM public.ccp_successor_teacher_backup_restore(t,bad,current_setting('ccp.test_backup_bad_shape_digest'));
   RAISE EXCEPTION 'MALFORMED_LATE_RESTORE_ACCEPTED';
  EXCEPTION WHEN invalid_parameter_value THEN
   IF SQLERRM NOT LIKE 'BACKUP_ROW_SCHEMA_MISMATCH:%' THEN RAISE; END IF;
  END;
  -- Retain all columns and parent IDs but violate a required field on an
  -- existing late relation. This passes envelope and exact-column preflight.
  bad:=jsonb_set(b,'{tables,skill_assessments,0,rating}','null'::jsonb);
  BEGIN
   PERFORM public.ccp_successor_teacher_backup_restore(t,bad,current_setting('ccp.test_backup_bad_constraint_digest'));
   RAISE EXCEPTION 'INVALID_LATE_RESTORE_ACCEPTED';
  EXCEPTION WHEN not_null_violation OR check_violation THEN NULL;
  END;
  -- Preserve column completeness and same-owner FKs, but remove the
  -- historical evidence required by immutable removed-participant terms.
  bad:=jsonb_set(b,'{tables,session_roster_corrections}','[]'::jsonb);
  BEGIN
   PERFORM public.ccp_successor_teacher_backup_restore(t,bad,current_setting('ccp.test_backup_bad_roster_digest'));
   RAISE EXCEPTION 'RESTORE_ORPHANED_HISTORICAL_TERMS_ACCEPTED';
  EXCEPTION WHEN check_violation THEN
   IF SQLERRM<>'FINANCIAL_TERMS_ROSTER_PROVENANCE_REQUIRED' THEN RAISE; END IF;
  END;
 END;
END;
$roundtrip$;
RESET ROLE;
-- Check protected receipt/recovery relations as the test database owner,
-- not by granting the trusted service direct read or hash privileges.
DO $rollback_proof$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001';
BEGIN
 IF EXISTS(SELECT 1 FROM public.teachers WHERE id=t)
   OR EXISTS(SELECT 1 FROM public.contacts WHERE teacher_id=t)
   OR EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t)
   OR EXISTS(SELECT 1 FROM public.ccp_successor_backup_restore_receipts WHERE teacher_id=t)
   OR EXISTS(SELECT 1 FROM public.ccp_successor_recovery_contexts WHERE teacher_id=t)
 THEN RAISE EXCEPTION 'FAILED_RESTORE_LEFT_PARTIAL_ROWS'; END IF;
END;
$rollback_proof$;
SET LOCAL ROLE service_role;
DO $restore_after_failed_attempts$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001';
 b jsonb:=current_setting('ccp.test_exact_backup')::jsonb;
 digest text:=current_setting('ccp.test_backup_digest');
 result jsonb;
BEGIN
 result:=public.ccp_successor_teacher_backup_restore(t,b,digest);
 IF (result->>'replayed')::boolean IS DISTINCT FROM false THEN RAISE EXCEPTION 'RESTORE_FAILED'; END IF;
 IF (public.ccp_successor_teacher_backup_restore(t,b,digest)->>'replayed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'RESTORE_REPLAY_FAILED'; END IF;
 IF public.ccp_successor_recovery_active(t,'restore') THEN RAISE EXCEPTION 'RESTORE_CONTEXT_LEAK'; END IF;
END;
$restore_after_failed_attempts$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $readback$
DECLARE t uuid:='00000000-0000-4000-8000-000000000001';
 other uuid:='00000000-0000-4000-8000-000000000099';
 b jsonb:=current_setting('ccp.test_exact_backup')::jsonb;
 result jsonb;
BEGIN
 result:=public.ccp_successor_teacher_backup_export(t);
 IF result->'tables' IS DISTINCT FROM b->'tables' OR result->'teacher_profile' IS DISTINCT FROM b->'teacher_profile' THEN RAISE EXCEPTION 'ROUNDTRIP_READBACK_MISMATCH'; END IF;
 PERFORM set_config('request.jwt.claim.sub',other::text,true);
 result:=public.ccp_successor_teacher_backup_export(other);
 IF jsonb_array_length(result->'tables'->'event_students')<>1 OR jsonb_array_length(result->'tables'->'skill_assessments')<>1 THEN
  RAISE EXCEPTION 'OTHER_OWNER_ERASURE_DAMAGE'; END IF;
 PERFORM set_config('request.jwt.claim.sub',t::text,true);
END;
$readback$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
SELECT 'COACHING_SUCCESSOR_TARGETED_ACCEPTANCE_OK';
