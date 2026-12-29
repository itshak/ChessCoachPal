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
RESET ROLE;
ROLLBACK;
\echo OCCURRENCE_ROSTER_SYNTHETIC_OK
