-- Disposable synthetic owner and peers; run only after the full composed candidate.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-4000-8000-000000004001','rosters-a@example.invalid'),('00000000-0000-4000-8000-000000004002','rosters-b@example.invalid');
INSERT INTO public.teachers(id,email,display_name) SELECT id,email,'Synthetic occurrence roster' FROM auth.users WHERE id IN ('00000000-0000-4000-8000-000000004001','00000000-0000-4000-8000-000000004002');
INSERT INTO public.students(id,teacher_id,name) SELECT ('00000000-0000-4000-8000-00000000401'||n)::uuid,'00000000-0000-4000-8000-000000004001','Synthetic learner '||n FROM generate_series(1,5) n;
INSERT INTO public.students(id,teacher_id,name) VALUES('00000000-0000-4000-8000-000000004019','00000000-0000-4000-8000-000000004002','Foreign learner');
INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
 SELECT s.teacher_id,w.id,s.id,'2020-01-01','manual' FROM public.students s JOIN public.workplaces w ON w.teacher_id=s.teacher_id AND w.kind='personal' WHERE s.teacher_id='00000000-0000-4000-8000-000000004001';
INSERT INTO public.class_groups(id,teacher_id,workplace_id,name) SELECT '00000000-0000-4000-8000-000000004021',w.teacher_id,w.id,'Synthetic regular group' FROM public.workplaces w WHERE w.teacher_id='00000000-0000-4000-8000-000000004001' AND w.kind='personal';
INSERT INTO public.billing_accounts(id,teacher_id,display_name,account_kind) VALUES
 ('00000000-0000-4000-8000-000000004031','00000000-0000-4000-8000-000000004001','Synthetic group workplace payer','organization'),
 ('00000000-0000-4000-8000-000000004032','00000000-0000-4000-8000-000000004001','Synthetic guest independent payer','person');
SELECT set_config('ccp_test.wp',id::text,true) FROM public.workplaces WHERE teacher_id='00000000-0000-4000-8000-000000004001' AND kind='personal';
DO $$ BEGIN
 IF has_function_privilege('anon','public.ccp_coaching_group_roster_preview(uuid,uuid,date)','EXECUTE') OR has_table_privilege('authenticated','public.session_participants','INSERT') THEN RAISE EXCEPTION 'Unsafe ACL'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true),set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000004001',true);
DO $$ DECLARE g uuid:='00000000-0000-4000-8000-000000004021'; k uuid; a uuid; BEGIN
 FOR i IN 1..3 LOOP
  a:=('00000000-0000-4000-8000-00000000401'||i)::uuid;k:=gen_random_uuid();
  PERFORM public.agent_coaching_mutate('groups.enroll',jsonb_build_object('groupId',g,'studentId',a,'startsOn','2020-01-01','endsOn',NULL,'confirmed',true,'idempotencyKey',k),NULL,k,'synthetic-occurrence');
 END LOOP;
END $$;
DO $$ DECLARE w uuid:=current_setting('ccp_test.wp')::uuid; g uuid:='00000000-0000-4000-8000-000000004021';
 member_ids uuid[]:=ARRAY['00000000-0000-4000-8000-000000004011','00000000-0000-4000-8000-000000004012','00000000-0000-4000-8000-000000004013']::uuid[];
 guest uuid:='00000000-0000-4000-8000-000000004014'; other uuid:='00000000-0000-4000-8000-000000004015'; foreign_id uuid:='00000000-0000-4000-8000-000000004019'; req uuid:=gen_random_uuid();
 p jsonb; r jsonb; again jsonb; sid uuid; rev timestamptz; ordinary uuid;
BEGIN
 p:=public.ccp_coaching_group_roster_preview(w,g,'2039-01-01');
 IF jsonb_array_length(p->'members')<>3 THEN RAISE EXCEPTION 'Expected three members'; END IF;
 r:=public.ccp_coaching_create_group_mixed(w,g,'2039-01-01 10:00+00','Group + one',NULL,'specified',60,member_ids||guest,ARRAY[guest],p->>'rosterDigest',req,true,'');
 sid:=(r->'session'->>'id')::uuid;
 again:=public.ccp_coaching_create_group_mixed(w,g,'2039-01-01 10:00+00','Group + one',NULL,'specified',60,member_ids||guest,ARRAY[guest],p->>'rosterDigest',req,true,'');
 IF again->'session'->>'id'<>sid::text THEN RAISE EXCEPTION 'Replay changed session'; END IF;
 IF (SELECT count(*) FROM public.session_participants WHERE session_id=sid)<>4 OR (SELECT count(*) FROM public.session_participants WHERE session_id=sid AND NOT is_group_guest AND group_membership_revision IS NOT NULL)<>3 OR NOT EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=sid AND student_id=guest AND is_group_guest AND group_membership_id IS NULL) THEN RAISE EXCEPTION 'Member/guest pins incorrect'; END IF;
 IF (SELECT count(*) FROM public.group_enrollments WHERE group_id=g)<>3 OR (SELECT group_id FROM public.teaching_sessions WHERE id=sid)<>g OR (SELECT duration_minutes FROM public.teaching_sessions WHERE id=sid)<>60 THEN RAISE EXCEPTION 'Changed group or teacher duration'; END IF;
 IF EXISTS(SELECT 1 FROM public.session_attendance WHERE session_id=sid) OR EXISTS(SELECT 1 FROM public.financial_obligations WHERE session_id=sid) THEN RAISE EXCEPTION 'Unrequested attendance or finance'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_create_group_mixed(w,g,'2039-01-01 11:00+00','Foreign guest',NULL,'specified',60,member_ids||foreign_id,ARRAY[foreign_id],p->>'rosterDigest',gen_random_uuid(),true,'');
  RAISE EXCEPTION 'Accepted foreign guest'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.ccp_coaching_create_group_mixed(w,g,'2039-01-01 11:00+00','Stale roster',NULL,'specified',60,member_ids||guest,ARRAY[guest],'stale',gen_random_uuid(),true,'');
  RAISE EXCEPTION 'Accepted stale preview'; EXCEPTION WHEN check_violation THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE title IN ('Foreign guest','Stale roster')) THEN RAISE EXCEPTION 'Partial occurrence'; END IF;
 SELECT updated_at INTO rev FROM public.teaching_sessions WHERE id=sid;
 PERFORM public.ccp_coaching_correct_roster_mixed(sid,member_ids||other,rev,gen_random_uuid(),'Reviewed guest replacement',true,ARRAY[other]);
 IF NOT EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=sid AND student_id=other AND is_group_guest) OR EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=sid AND student_id=guest) OR NOT EXISTS(SELECT 1 FROM public.session_roster_corrections WHERE session_id=sid AND removed_participants @> jsonb_build_array(jsonb_build_object('student_id',guest,'is_group_guest',true))) THEN RAISE EXCEPTION 'Correction lost provenance'; END IF;
 ordinary:=(public.ccp_coaching_create_session(w,NULL,g,NULL,'2039-01-02 10:00+00','Regular group next time',NULL,'specified',60,gen_random_uuid(),true,'')->'session'->>'id')::uuid;
 IF (SELECT count(*) FROM public.session_participants WHERE session_id=ordinary)<>3 OR EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=ordinary AND is_group_guest) THEN RAISE EXCEPTION 'Future occurrence changed'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000004002',true);
 BEGIN PERFORM public.ccp_coaching_group_roster_preview(w,g,'2039-01-01'); RAISE EXCEPTION 'Foreign read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000004001',true);
DO $$ DECLARE w uuid:=current_setting('ccp_test.wp')::uuid; g uuid:='00000000-0000-4000-8000-000000004021';
 members uuid[]:=ARRAY['00000000-0000-4000-8000-000000004011','00000000-0000-4000-8000-000000004012','00000000-0000-4000-8000-000000004013']::uuid[];
 guest uuid:='00000000-0000-4000-8000-000000004014'; req uuid:=gen_random_uuid(); r jsonb; p jsonb; series uuid; rev timestamptz; sid uuid; later uuid;
BEGIN
 r:=public.ccp_coaching_create_series(w,NULL,g,extract(dow FROM date '2039-02-01')::integer,'10:00','2039-02-01','2039-02-08',NULL,'specified',60,gen_random_uuid(),true);
 series:=(r->'series'->>'series_id')::uuid;rev:=(r->'series'->>'updated_at')::timestamptz;
 p:=public.ccp_coaching_group_roster_preview(w,g,'2039-02-01');
 r:=public.ccp_coaching_materialize_group_mixed(series,'2039-02-01',rev,members||guest,ARRAY[guest],p->>'rosterDigest',req,true);
 sid:=(r->'session'->>'id')::uuid;
 IF NOT EXISTS(SELECT 1 FROM public.teaching_sessions WHERE id=sid AND source_series_id=series AND slot_occurrence_date='2039-02-01') OR NOT EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=sid AND student_id=guest AND is_group_guest) THEN RAISE EXCEPTION 'Lost recurring occurrence provenance'; END IF;
 IF (public.ccp_coaching_materialize_group_mixed(series,'2039-02-01',rev,members||guest,ARRAY[guest],p->>'rosterDigest',req,true)->'session'->>'id')<>sid::text THEN RAISE EXCEPTION 'Materialize replay mismatch'; END IF;
 BEGIN PERFORM public.ccp_coaching_materialize_group_mixed(series,'2039-02-01',rev,members||guest,ARRAY[guest],p->>'rosterDigest',gen_random_uuid(),true); RAISE EXCEPTION 'Implicit second edit'; EXCEPTION WHEN check_violation THEN NULL; END;
 later:=(public.ccp_coaching_materialize_occurrence(series,'2039-02-08',rev,gen_random_uuid())->'session'->>'id')::uuid;
 IF (SELECT count(*) FROM public.session_participants WHERE session_id=later)<>3 OR EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=later AND is_group_guest) THEN RAISE EXCEPTION 'Guest propagated to future series occurrence'; END IF;
END $$;
DO $$ DECLARE w uuid:=current_setting('ccp_test.wp')::uuid; g uuid:='00000000-0000-4000-8000-000000004021';
 members uuid[]:=ARRAY['00000000-0000-4000-8000-000000004011','00000000-0000-4000-8000-000000004012','00000000-0000-4000-8000-000000004013']::uuid[];
 guest uuid:='00000000-0000-4000-8000-000000004014'; payer uuid:='00000000-0000-4000-8000-000000004031'; guest_payer uuid:='00000000-0000-4000-8000-000000004032';
 day_on date:='2024-06-01'; sid uuid; r jsonb; p jsonb; v_guest uuid; v_coach uuid; closed jsonb; stamps timestamptz; approval jsonb; posted jsonb; mode text; mark jsonb;
BEGIN
 FOREACH mode IN ARRAY ARRAY['fixed','variable'] LOOP
  day_on:=case when mode='fixed' then date '2024-06-01' else date '2024-06-02' end;
  p:=public.ccp_coaching_group_roster_preview(w,g,day_on);
  r:=public.ccp_coaching_create_group_mixed(w,g,(day_on+time '10:00') AT TIME ZONE 'UTC','Synthetic separately paid guest '||mode,NULL,'specified',60,members||guest,ARRAY[guest],p->>'rosterDigest',gen_random_uuid(),true,'');
  sid:=(r->'session'->>'id')::uuid;
  -- Instructor has one workplace counterparty, guest explicitly pays independently.
  approval:=public.ccp_coaching_save_agreement_version(NULL,0,w,NULL,NULL,NULL,sid,'coach_earning','coach_counterparty',payer,'USD','coach_compensation',day_on,day_on,NULL,NULL,'Synthetic workplace instructor terms',NULL,true,false,false,false,false,false,
   jsonb_build_array(jsonb_build_object('kind',CASE WHEN mode='fixed' THEN 'per_session' ELSE 'per_student' END,'role','standalone','eligibility','all_qualifying','amountMinor',10000,'extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true,'{"worked":true,"availability":false}');
  v_coach:=(approval->'version'->>'id')::uuid;
  approval:=public.ccp_coaching_save_agreement_version(NULL,0,w,guest,NULL,NULL,sid,'participant_charge','exact',guest_payer,'USD','per_lesson',day_on,day_on,NULL,NULL,'Synthetic individually priced guest',NULL,true,false,false,false,false,false,
   jsonb_build_array(jsonb_build_object('kind','per_session','role','standalone','eligibility','all_qualifying','amountMinor',3500,'extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
  v_guest:=(approval->'version'->>'id')::uuid;
  SELECT jsonb_agg(jsonb_build_object('studentId',x,'expectedUpdatedAt',NULL,'status','present','note','')) INTO mark FROM unnest(members||guest) x;
  closed:=public.ccp_coaching_commit_lesson_observations(sid,(r->'session'->>'updated_at')::timestamptz,jsonb_build_object('status','completed','actualStart',(day_on+time '10:00') AT TIME ZONE 'UTC','actualStartOrigin','teacher_observed','actualDuration',60,'actualDurationOrigin','teacher_observed','instructorOutcome','worked','instructorOutcomeNote','Synthetic observed group lesson'),mark,gen_random_uuid(),true);
  IF (SELECT count(*) FROM public.session_attendance WHERE session_id=sid)<>4 THEN RAISE EXCEPTION 'Incorrect closure attendance'; END IF;
  IF mode='variable' THEN
   BEGIN PERFORM public.ccp_coaching_preview_occurrence(sid,NULL,'coach_earning','{}'::uuid[]);RAISE EXCEPTION 'Guest count silently assumed'; EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%GUEST_COACH_PER_STUDENT_POLICY_REVIEW_REQUIRED%' THEN RAISE; END IF; END;
   SELECT updated_at INTO stamps FROM public.teaching_sessions WHERE id=sid;
   PERFORM public.ccp_coaching_review_guest_compensation(sid,stamps,'exclude','Guest fee is separately agreed',gen_random_uuid(),true);
   p:=public.ccp_coaching_preview_occurrence(sid,NULL,'coach_earning','{}'::uuid[]);
   IF (p->>'amountMinor')::bigint<>30000 OR p->>'guestPerStudentPolicy'<>'exclude' THEN RAISE EXCEPTION 'Excluded guest counted'; END IF;
   SELECT updated_at INTO stamps FROM public.teaching_sessions WHERE id=sid;
   PERFORM public.ccp_coaching_review_guest_compensation(sid,stamps,'include','Workplace agreed guest inclusion',gen_random_uuid(),true);
  END IF;
  p:=public.ccp_coaching_preview_occurrence(sid,NULL,'coach_earning','{}'::uuid[]);
  IF (p->>'amountMinor')::bigint<>(CASE WHEN mode='fixed' THEN 10000 ELSE 40000 END) OR p->>'accountId'<>payer::text OR (p->>'actualMinutes')::integer<>60 THEN RAISE EXCEPTION 'Instructor earning mismatch %',p; END IF;
  posted:=public.ccp_coaching_post_occurrence(sid,NULL,'coach_earning','{}'::uuid[],p->>'previewHash',gen_random_uuid(),true);
  p:=public.ccp_coaching_preview_occurrence(sid,guest,'participant_charge','{}'::uuid[]);
  IF (p->>'amountMinor')::bigint<>3500 OR p->>'accountId'<>guest_payer::text OR p->>'versionId'<>v_guest::text THEN RAISE EXCEPTION 'Guest payer incorrect %',p; END IF;
  posted:=public.ccp_coaching_post_occurrence(sid,guest,'participant_charge','{}'::uuid[],p->>'previewHash',gen_random_uuid(),true);
  IF (SELECT count(*) FROM public.financial_obligations WHERE session_id=sid)<>2 OR NOT EXISTS(SELECT 1 FROM public.financial_obligations WHERE session_id=sid AND student_id=guest AND billing_account_id=guest_payer AND amount_cents=3500) THEN RAISE EXCEPTION 'Wrong independent liabilities'; END IF;
  SELECT updated_at INTO stamps FROM public.teaching_sessions WHERE id=sid;
  BEGIN PERFORM public.ccp_coaching_review_guest_compensation(sid,stamps,'exclude','Attempt after posted evidence',gen_random_uuid(),true); RAISE EXCEPTION 'Posted terms changed'; EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%GUEST_COMPENSATION_POSTED_EVIDENCE_FENCED%' THEN RAISE; END IF; END;
 END LOOP;
END $$;
-- Explicitly reject private-roster reinterpretation through the new command;
-- baseline historical roster correction remains unchanged for old callers.
DO $$ DECLARE w uuid:=current_setting('ccp_test.wp')::uuid; st uuid:='00000000-0000-4000-8000-000000004011'; other uuid:='00000000-0000-4000-8000-000000004014'; r jsonb; sid uuid; BEGIN
 r:=public.ccp_coaching_create_session(w,st,NULL,NULL,'2039-01-03 10:00+00','Synthetic fixed private session',NULL,'specified',60,gen_random_uuid(),true);
 sid:=(r->'session'->>'id')::uuid;
 BEGIN PERFORM public.ccp_coaching_correct_roster_mixed(sid,ARRAY[st,other],(r->'session'->>'updated_at')::timestamptz,gen_random_uuid(),'Invalid private reinterpretation',true,'{}'::uuid[]); RAISE EXCEPTION 'Private appointment was reinterpreted'; EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%PRIVATE_OCCURRENCE_ROSTER_FIXED%' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.session_participants WHERE session_id=sid)<>1 THEN RAISE EXCEPTION 'Private rejected edit mutated roster'; END IF;
END $$;
-- Group-only period terms must not attach to a guest; explicit own prepaid
-- guest terms permit independent any-scope credits but never group-only seats.
DO $$ DECLARE w uuid:=current_setting('ccp_test.wp')::uuid; g uuid:='00000000-0000-4000-8000-000000004021';
 members uuid[]:=ARRAY['00000000-0000-4000-8000-000000004011','00000000-0000-4000-8000-000000004012','00000000-0000-4000-8000-000000004013']::uuid[];
 guest uuid:='00000000-0000-4000-8000-000000004014'; payer uuid:='00000000-0000-4000-8000-000000004031'; guest_payer uuid:='00000000-0000-4000-8000-000000004032'; day_on date:='2024-07-01'; p jsonb; r jsonb; mark jsonb; sid uuid; group_version uuid; group_pkg uuid; own_pkg uuid; period_id uuid;
BEGIN
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,NULL,g,NULL,NULL,'participant_charge','collective',payer,'USD','monthly',day_on,day_on+30,NULL,NULL,'Synthetic collective group period fee',NULL,true,false,false,false,false,false,
  jsonb_build_array(jsonb_build_object('kind','fixed_period','role','standalone','eligibility','all_qualifying','amountMinor',12000,'periodCadence','calendar_month','extraAllQualifyingConfirmed',false)),NULL,gen_random_uuid(),true);
 group_version:=(r->'version'->>'id')::uuid;
 p:=public.ccp_coaching_group_roster_preview(w,g,day_on);
 r:=public.ccp_coaching_create_group_mixed(w,g,(day_on+time '10:00') AT TIME ZONE 'UTC','Synthetic guest with no agreement',NULL,'specified',60,members||guest,ARRAY[guest],p->>'rosterDigest',gen_random_uuid(),true,'');
 sid:=(r->'session'->>'id')::uuid;
 SELECT jsonb_agg(jsonb_build_object('studentId',x,'expectedUpdatedAt',NULL,'status','present','note','')) INTO mark FROM unnest(members||guest) x;
 PERFORM public.ccp_coaching_commit_lesson_observations(sid,(r->'session'->>'updated_at')::timestamptz,'{"status":"completed"}',mark,gen_random_uuid(),true);
 IF NOT EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots WHERE session_id=sid AND student_id=guest AND role='participant_charge' AND version_id IS NULL) OR NOT EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots WHERE session_id=sid AND student_id=members[1] AND role='participant_charge' AND version_id=group_version) THEN RAISE EXCEPTION 'Group terms leaked or lost'; END IF;
 p:=public.ccp_coaching_preview_period(group_version,NULL,g,day_on,day_on+30);
 IF (p->>'amountMinor')::bigint<>12000 OR p->>'accountId'<>payer::text THEN RAISE EXCEPTION 'Collective fixed period altered by guest'; END IF;
 r:=public.ccp_coaching_post_period(group_version,NULL,g,day_on,day_on+30,p->>'previewHash',gen_random_uuid(),true);
 period_id:=(r->'obligation'->>'id')::uuid;
 BEGIN PERFORM public.ccp_coaching_preview_coverage(sid,guest,NULL,period_id,'{}'::uuid[],false); RAISE EXCEPTION 'Guest inherited group period'; EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%FINANCIAL_TERMS_REVIEW_REQUIRED%' THEN RAISE; END IF; END;
 -- Separate prepaid agreement is explicitly attached to the exact guest occurrence.
 r:=public.ccp_coaching_save_agreement_version(NULL,0,w,guest,NULL,NULL,sid,'participant_charge','exact',guest_payer,'USD','prepaid',day_on,day_on,NULL,NULL,'Synthetic independent guest prepaid terms','explicit',true,false,false,false,false,false,'[]'::jsonb,NULL,gen_random_uuid(),true);
 p:=public.ccp_coaching_preview_terms_review(sid,guest,'participant_charge');
 IF p->>'nextPayer'<>guest_payer::text THEN RAISE EXCEPTION 'Wrong own guest terms'; END IF;
 PERFORM public.ccp_coaching_commit_terms_review(sid,guest,'participant_charge',p->>'previewHash','Synthetic separate terms review',gen_random_uuid(),true);
 r:=public.ccp_coaching_create_credit_package(guest,w,guest_payer,g,'group','group_seat',4,1,NULL,NULL,NULL,NULL,'USD',0,NULL,day_on,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);group_pkg:=(r->'package'->>'id')::uuid;
 r:=public.ccp_coaching_create_credit_package(guest,w,guest_payer,NULL,'any','lesson_count',4,1,NULL,NULL,NULL,NULL,'USD',0,NULL,day_on,NULL,NULL,false,false,false,false,false,gen_random_uuid(),true);own_pkg:=(r->'package'->>'id')::uuid;
 BEGIN PERFORM public.ccp_coaching_preview_coverage(sid,guest,group_pkg,NULL,'{}'::uuid[],false); RAISE EXCEPTION 'Guest used group seat'; EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%CREDIT_PACKAGE_NOT_ELIGIBLE%' THEN RAISE; END IF; END;
 p:=public.ccp_coaching_preview_coverage(sid,guest,own_pkg,NULL,'{}'::uuid[],false);
 PERFORM public.ccp_coaching_commit_coverage(sid,guest,own_pkg,NULL,'{}'::uuid[],false,p->>'previewHash',gen_random_uuid(),true);
 IF (public.ccp_coaching_credit_preview(group_pkg)->>'remainingQuantity')::integer<>4 OR (public.ccp_coaching_credit_preview(own_pkg)->>'remainingQuantity')::integer<>3 THEN RAISE EXCEPTION 'Independent guest credit isolation failed'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE sid uuid; BEGIN
 SELECT id INTO sid FROM public.teaching_sessions WHERE title='Regular group next time';
 BEGIN UPDATE public.teaching_sessions SET guest_coach_per_student_reason='Reason without policy' WHERE id=sid; RAISE EXCEPTION 'Invalid null policy was accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SET ROLE authenticated;
-- Existing independent bookings combine without inventing cancellation or attendance.
DO $$ DECLARE w uuid:=current_setting('ccp_test.wp')::uuid; g uuid:='00000000-0000-4000-8000-000000004021';
 a uuid:='00000000-0000-4000-8000-000000004011'; guest uuid:='00000000-0000-4000-8000-000000004014'; b uuid:='00000000-0000-4000-8000-000000004015';
 first jsonb; second jsonb; input jsonb; p jsonb; r jsonb; sid uuid; first_id uuid; second_id uuid; req uuid:=gen_random_uuid(); host jsonb; host_id uuid; foreign_owner uuid:='00000000-0000-4000-8000-000000004002'; rev timestamptz;
BEGIN
 first:=public.ccp_coaching_create_session(w,guest,NULL,NULL,'2039-03-01 10:00+00','Separate appointment A',NULL,'specified',60,gen_random_uuid(),true);
 second:=public.ccp_coaching_create_session(w,b,NULL,NULL,'2039-03-01 12:00+00','Separate appointment B',NULL,'specified',60,gen_random_uuid(),true);
 first_id:=(first->'session'->>'id')::uuid;second_id:=(second->'session'->>'id')::uuid;
 input:=jsonb_build_array(jsonb_build_object('sessionId',first_id,'expectedUpdatedAt',first->'session'->>'updated_at'),jsonb_build_object('sessionId',second_id,'expectedUpdatedAt',second->'session'->>'updated_at'));
 p:=public.ccp_coaching_preview_combination(input,first_id,'Shared independent lesson');
 IF p->>'financialDisposition'<>'review_new_occurrence_terms_no_posting' OR jsonb_array_length(p->'studentIds')<>2 OR EXISTS(SELECT 1 FROM public.teaching_sessions WHERE id IN(first_id,second_id) AND status<>'scheduled') THEN RAISE EXCEPTION 'Preview changed booking or wrong roster'; END IF;
 BEGIN PERFORM public.ccp_coaching_commit_combination(input,first_id,'Shared independent lesson',repeat('0',64),'Synthetic reviewed combination',gen_random_uuid(),true); RAISE EXCEPTION 'Stale preview accepted'; EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%STALE_COMBINATION_PREVIEW%' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub',foreign_owner::text,true);
 BEGIN PERFORM public.ccp_coaching_preview_combination(input,first_id,'Shared independent lesson'); RAISE EXCEPTION 'Foreign booking exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000004001',true);
 r:=public.ccp_coaching_commit_combination(input,first_id,'Shared independent lesson',p->>'previewHash','Synthetic reviewed combination',req,true);
 sid:=(r->'session'->>'id')::uuid;
 IF sid IN(first_id,second_id) OR (r->'session'->>'roster_mode')<>'ad_hoc' OR (SELECT count(*) FROM public.teaching_sessions WHERE id IN(first_id,second_id) AND status='superseded' AND superseded_by_session_id=sid)<>2 OR (SELECT count(*) FROM public.session_participants WHERE session_id=sid)<>2 OR (SELECT count(*) FROM public.session_participants WHERE session_id IN(first_id,second_id))<>2 THEN RAISE EXCEPTION 'Lost source identity or wrong effective occurrence'; END IF;
 IF EXISTS(SELECT 1 FROM public.session_attendance WHERE session_id IN(first_id,second_id,sid)) OR EXISTS(SELECT 1 FROM public.financial_obligations WHERE session_id IN(first_id,second_id,sid)) OR EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots WHERE session_id IN(first_id,second_id,sid)) THEN RAISE EXCEPTION 'Combination fabricated teaching or money'; END IF;
 IF (public.ccp_coaching_commit_combination(input,first_id,'Shared independent lesson',p->>'previewHash','Synthetic reviewed combination',req,true)->'session'->>'id')<>sid::text THEN RAISE EXCEPTION 'Combination replay duplicated target'; END IF;
 SELECT updated_at INTO rev FROM public.teaching_sessions WHERE id=first_id;
 BEGIN PERFORM public.ccp_coaching_commit_lesson_observations(first_id,rev,'{"status":"completed"}',jsonb_build_array(jsonb_build_object('studentId',guest,'expectedUpdatedAt',NULL,'status','present','note','')),gen_random_uuid(),true);RAISE EXCEPTION 'Superseded source reopened'; EXCEPTION WHEN check_violation THEN NULL; END;
 -- The freed original time can be scheduled normally by another learner.
 PERFORM public.ccp_coaching_create_session(w,a,NULL,NULL,'2039-03-01 12:00+00','Freed source time',NULL,'specified',60,gen_random_uuid(),true);
 -- Existing regular group is retained as host, only the independent source is superseded.
 host:=public.ccp_coaching_create_session(w,NULL,g,NULL,'2039-03-02 10:00+00','Regular group appointment',NULL,'specified',60,gen_random_uuid(),true);host_id:=(host->'session'->>'id')::uuid;
 first:=public.ccp_coaching_create_session(w,guest,NULL,NULL,'2039-03-02 12:00+00','Independent guest appointment',NULL,'specified',60,gen_random_uuid(),true);first_id:=(first->'session'->>'id')::uuid;
 input:=jsonb_build_array(jsonb_build_object('sessionId',host_id,'expectedUpdatedAt',host->'session'->>'updated_at'),jsonb_build_object('sessionId',first_id,'expectedUpdatedAt',first->'session'->>'updated_at'));
 p:=public.ccp_coaching_preview_combination(input,host_id,'Reviewed group with guest');
 r:=public.ccp_coaching_commit_combination(input,host_id,'Reviewed group with guest',p->>'previewHash','Instructor reviewed group guest combination',gen_random_uuid(),true);
 IF r->'session'->>'id'<>host_id::text OR NOT EXISTS(SELECT 1 FROM public.session_participants WHERE session_id=host_id AND student_id=guest AND is_group_guest) OR NOT EXISTS(SELECT 1 FROM public.teaching_sessions WHERE id=first_id AND status='superseded' AND superseded_by_session_id=host_id) OR (SELECT count(*) FROM public.group_enrollments WHERE group_id=g)<>3 THEN RAISE EXCEPTION 'Group consolidation changed membership or identity'; END IF;
 -- Incompatible source bookings and booked evidence must never be silently moved.
 first:=public.ccp_coaching_create_session(w,guest,NULL,NULL,'2039-03-03 10:00+00','Incompatible duration A',NULL,'specified',60,gen_random_uuid(),true);first_id:=(first->'session'->>'id')::uuid;
 second:=public.ccp_coaching_create_session(w,b,NULL,NULL,'2039-03-03 12:00+00','Incompatible duration B',NULL,'specified',45,gen_random_uuid(),true);second_id:=(second->'session'->>'id')::uuid;
 input:=jsonb_build_array(jsonb_build_object('sessionId',first_id,'expectedUpdatedAt',first->'session'->>'updated_at'),jsonb_build_object('sessionId',second_id,'expectedUpdatedAt',second->'session'->>'updated_at'));
 BEGIN PERFORM public.ccp_coaching_preview_combination(input,first_id,'Incompatible'); RAISE EXCEPTION 'Incompatible duration accepted'; EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%COMBINATION_INCOMPATIBLE_BOOKINGS%' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.teaching_sessions WHERE id IN(first_id,second_id) AND status='scheduled')<>2 THEN RAISE EXCEPTION 'Failed combination mutated inputs'; END IF;
END $$;
-- Exact owner export including guest markers, policy, posted debts and audit.
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ DECLARE b jsonb; req uuid:=gen_random_uuid(); BEGIN
 b:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(b->'tables'->'session_participants') x WHERE (x->>'is_group_guest')::boolean) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(b->'tables'->'teaching_sessions') x WHERE x->>'guest_coach_per_student_policy'='include') THEN RAISE EXCEPTION 'Backup lost guest provenance'; END IF;
 PERFORM public.ccp_teacher_account_erasure_request(req,true,'DELETE MY ACCOUNT');
 PERFORM set_config('ccp_test.roster_backup',b::text,true);
 PERFORM set_config('ccp_test.roster_erase',req::text,true);
END $$;
RESET ROLE;
SELECT set_config('ccp_test.roster_digest',public.ccp_coaching_command_hash(current_setting('ccp_test.roster_backup')::jsonb),true) AS roster_digest \gset
\if :{?backup_output}
 SELECT replace(encode(convert_to(current_setting('ccp_test.roster_backup'),'UTF8'),'base64'),chr(10),'') AS encoded \gset
 \o :backup_output
 \qecho :encoded
 \o
\endif
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $$ DECLARE t uuid:='00000000-0000-4000-8000-000000004001'; result jsonb; BEGIN
 result:=public.ccp_teacher_account_erase(t,current_setting('ccp_test.roster_erase')::uuid);
 IF result->>'ownerDataErased'<>'true' THEN RAISE EXCEPTION 'Roster erase failed'; END IF;
 result:=public.ccp_successor_teacher_backup_restore(t,current_setting('ccp_test.roster_backup')::jsonb,current_setting('ccp_test.roster_digest'));
 IF result->>'exactDomainReadback'<>'true' THEN RAISE EXCEPTION 'Roster exact recovery failed'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE b jsonb:=current_setting('ccp_test.roster_backup')::jsonb; restored jsonb; BEGIN
 restored:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF restored->'tables' IS DISTINCT FROM b->'tables' OR restored->'teacher_profile' IS DISTINCT FROM b->'teacher_profile' THEN RAISE EXCEPTION 'Restored occurrence domain differs'; END IF;
END $$;
RESET ROLE;
\echo OCCURRENCE_ROSTER_RECOVERY_OK
ROLLBACK;
\echo OCCURRENCE_ROSTER_SYNTHETIC_OK
