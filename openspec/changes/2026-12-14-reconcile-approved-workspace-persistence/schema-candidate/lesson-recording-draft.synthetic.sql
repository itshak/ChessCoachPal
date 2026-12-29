-- Synthetic only, after all three composed candidate inputs.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-0000000000c1','handover-a@example.invalid'),
 ('00000000-0000-4000-8000-0000000000c2','handover-b@example.invalid');
INSERT INTO public.teachers(id,email,display_name) SELECT id,email,'Synthetic handover' FROM auth.users
 WHERE id IN ('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000c2');
INSERT INTO public.students(id,teacher_id,name) VALUES
 ('00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-0000000000c1','Synthetic learner A'),
 ('00000000-0000-4000-8000-0000000000d2','00000000-0000-4000-8000-0000000000c1','Synthetic learner B');
INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
 SELECT s.teacher_id,w.id,s.id,'2020-01-01','manual' FROM public.students s JOIN public.workplaces w ON w.teacher_id=s.teacher_id
 WHERE s.teacher_id='00000000-0000-4000-8000-0000000000c1' AND w.kind='personal';
INSERT INTO public.class_groups(id,teacher_id,workplace_id,name)
 SELECT g.id,w.teacher_id,w.id,g.name FROM public.workplaces w CROSS JOIN (VALUES
 ('00000000-0000-4000-8000-0000000000e1'::uuid,'Synthetic group A'),
 ('00000000-0000-4000-8000-0000000000e2'::uuid,'Synthetic group B')) g(id,name)
 WHERE w.teacher_id='00000000-0000-4000-8000-0000000000c1' AND w.kind='personal';
SELECT set_config('ccp_test.wp',id::text,true) FROM public.workplaces
 WHERE teacher_id='00000000-0000-4000-8000-0000000000c1' AND kind='personal';
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.lesson_recording_drafts','SELECT')
 OR has_table_privilege('authenticated','public.lesson_recording_drafts','UPDATE')
 OR has_function_privilege('anon','public.ccp_lesson_draft_read(uuid,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Private recording draft exposed'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c1',true);
-- Membership and all lessons use canonical commands, not bypassed schedule guards.
DO $$ DECLARE k uuid; g uuid; a uuid:='00000000-0000-4000-8000-0000000000d1'; BEGIN
 FOREACH g IN ARRAY ARRAY['00000000-0000-4000-8000-0000000000e1'::uuid,'00000000-0000-4000-8000-0000000000e2'::uuid] LOOP
  k:=gen_random_uuid();
  PERFORM public.agent_coaching_mutate('groups.enroll',jsonb_build_object('groupId',g,'studentId',a,'startsOn','2020-01-01','endsOn',NULL,'confirmed',true,'idempotencyKey',k),NULL,k,'synthetic-handover');
 END LOOP;
END $$;
CREATE FUNCTION pg_temp.hlesson(label text,at_time timestamptz,grp uuid,learner uuid) RETURNS uuid LANGUAGE sql AS $$
 SELECT (public.ccp_coaching_create_session(current_setting('ccp_test.wp')::uuid,learner,grp,NULL,at_time,label,NULL,'specified',30,gen_random_uuid(),true,'')->'session'->>'id')::uuid
$$;
SELECT set_config('ccp_test.draft_source',pg_temp.hlesson('Draft lesson','2024-02-01 10:00+00','00000000-0000-4000-8000-0000000000e1',NULL)::text,true);
DO $$ DECLARE s uuid:=current_setting('ccp_test.draft_source')::uuid; ts timestamptz; p jsonb; receipt jsonb; req uuid:=gen_random_uuid(); BEGIN
 SELECT updated_at INTO ts FROM public.teaching_sessions WHERE id=s;
 p:=jsonb_build_object('attendance',jsonb_build_array(jsonb_build_object('studentId','00000000-0000-4000-8000-0000000000d1','status','','note','Private unfinished note','expectedUpdatedAt',NULL)),
 'lessonNote','Draft shared note','instructor',jsonb_build_object('outcome','keep','note',''),'materials','[]'::jsonb,'guideIndex',0);
 IF public.ccp_lesson_draft_read(s,true)->>'state'<>'empty' THEN RAISE EXCEPTION 'New lesson already had draft'; END IF;
 receipt:=public.ccp_lesson_draft_write(s,0,ts,p,req,true);
 IF receipt->>'revision'<>'1' OR receipt->>'replayed'<>'false' OR receipt::text LIKE '%Private unfinished note%' THEN RAISE EXCEPTION 'Draft receipt incorrect'; END IF;
 IF (public.ccp_lesson_draft_write(s,0,ts,p,req,true))->>'replayed'<>'true' THEN RAISE EXCEPTION 'Draft retry not idempotent'; END IF;
 IF public.ccp_lesson_draft_read(s,true)->'privatePayload' IS DISTINCT FROM p THEN RAISE EXCEPTION 'Draft readback differs'; END IF;
 IF EXISTS(SELECT 1 FROM public.session_attendance WHERE session_id=s) OR (SELECT status FROM public.teaching_sessions WHERE id=s)<>'scheduled' THEN RAISE EXCEPTION 'Draft created canonical evidence'; END IF;
 BEGIN
  PERFORM public.ccp_lesson_draft_write(s,0,ts,p,gen_random_uuid(),true); RAISE EXCEPTION 'Stale draft revision accepted';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM public.ccp_lesson_draft_write(s,1,ts,p||'{"confirmed":true}',gen_random_uuid(),true); RAISE EXCEPTION 'Approval leaked into draft';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.ccp_lesson_draft_write(s,1,ts,jsonb_set(p,'{attendance,0,studentId}','"00000000-0000-4000-8000-0000000000d2"'),gen_random_uuid(),true);
  RAISE EXCEPTION 'Nonparticipant accepted';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM public.ccp_lesson_draft_read(s,false); RAISE EXCEPTION 'Unconfirmed private read accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('ccp_test.draft_payload',p::text,true);
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c2',true);
DO $$ DECLARE s uuid:=current_setting('ccp_test.draft_source')::uuid; BEGIN
 BEGIN PERFORM public.ccp_lesson_draft_read(s,true); RAISE EXCEPTION 'Foreign draft read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.ccp_lesson_draft_write(s,1,NULL,NULL,gen_random_uuid(),true); RAISE EXCEPTION 'Foreign discard accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c1',true);
DO $$ DECLARE s uuid:=current_setting('ccp_test.draft_source')::uuid; ts timestamptz; p jsonb:=current_setting('ccp_test.draft_payload')::jsonb; r jsonb; BEGIN
 SELECT updated_at INTO ts FROM public.teaching_sessions WHERE id=s;
 PERFORM public.ccp_coaching_commit_lesson_observations(s,ts,'{"lessonNote":"Independent canonical edit"}','[]',gen_random_uuid(),true);
 r:=public.ccp_lesson_draft_read(s,true);
 IF r->>'state'<>'stale' OR r->'privatePayload' IS DISTINCT FROM p THEN RAISE EXCEPTION 'Stale draft lost or applied'; END IF;
 IF (public.ccp_lesson_draft_write(s,1,NULL,NULL,gen_random_uuid(),true))->>'revision'<>'2' THEN RAISE EXCEPTION 'Discard revision incorrect'; END IF;
 SELECT updated_at INTO ts FROM public.teaching_sessions WHERE id=s;
 p:=jsonb_set(p,'{attendance,0,status}','"present"');
 IF (public.ccp_lesson_draft_write(s,2,ts,p,gen_random_uuid(),true))->>'revision'<>'3' THEN RAISE EXCEPTION 'Replacement draft not saved'; END IF;
 PERFORM public.ccp_coaching_commit_lesson_observations(s,ts,'{"status":"completed"}',
  jsonb_build_array(jsonb_build_object('studentId','00000000-0000-4000-8000-0000000000d1','status','present','expectedUpdatedAt',NULL,'note','Canonical final note')),gen_random_uuid(),true);
 r:=public.ccp_lesson_draft_read(s,true);
 IF r->>'state'<>'empty' OR r->>'revision'<>'4' OR r->'privatePayload'<>'null'::jsonb THEN RAISE EXCEPTION 'Completion did not consume draft'; END IF;
END $$;
-- Save a different still-scheduled lesson for exact recovery.
SELECT set_config('ccp_test.draft_second',pg_temp.hlesson('Second draft lesson','2024-02-02 10:00+00','00000000-0000-4000-8000-0000000000e1',NULL)::text,true);
DO $$ DECLARE s uuid:=current_setting('ccp_test.draft_second')::uuid; ts timestamptz; p jsonb:=current_setting('ccp_test.draft_payload')::jsonb; m uuid; learner uuid:='00000000-0000-4000-8000-0000000000d1'; BEGIN
 SELECT updated_at INTO ts FROM public.teaching_sessions WHERE id=s;
 m:=(public.ccp_material_catalog_create('game','Synthetic draft material','','https://example.invalid/game','{"pgn":"1. e4 *","result":"*"}',gen_random_uuid())->>'id')::uuid;
 p:=jsonb_set(p,'{attendance,0,status}','"present"');
 p:=jsonb_set(p,'{materials}',jsonb_build_array(jsonb_build_object('materialId',m,'learners',jsonb_build_array(jsonb_build_object('studentId',learner,'note','Draft material note')))));
 PERFORM public.ccp_lesson_draft_write(s,0,ts,p,gen_random_uuid(),true);
 IF public.ccp_lesson_draft_read(s,true)->'materialTitles'->0->>'title'<>'Synthetic draft material' OR public.ccp_lesson_draft_read(s,true)->'privatePayload' IS DISTINCT FROM p THEN RAISE EXCEPTION 'Selected material checkpoint did not roundtrip'; END IF;
 BEGIN
  PERFORM public.ccp_lesson_draft_write(s,1,ts,jsonb_set(p,'{materials,0,materialId}',to_jsonb(gen_random_uuid())),gen_random_uuid(),true);
  RAISE EXCEPTION 'Unknown material accepted';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
SET ROLE authenticated;
DO $$ DECLARE b jsonb; req uuid:=gen_random_uuid(); BEGIN
 b:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF jsonb_array_length(b->'tables'->'lesson_recording_drafts')<>2
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(b->'tables'->'lesson_recording_drafts') x WHERE x->'private_payload'->>'lessonNote'='Draft shared note')
 THEN RAISE EXCEPTION 'Draft export lost checkpoint'; END IF;
 PERFORM public.ccp_teacher_account_erasure_request(req,true,'DELETE MY ACCOUNT');
 PERFORM set_config('ccp_test.draft_backup',b::text,true);
 PERFORM set_config('ccp_test.draft_erase',req::text,true);
END $$;
RESET ROLE;
SELECT set_config('ccp_test.draft_digest',public.ccp_coaching_command_hash(current_setting('ccp_test.draft_backup')::jsonb),true);
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $$ DECLARE t uuid:='00000000-0000-4000-8000-0000000000c1'; r jsonb; BEGIN
 r:=public.ccp_teacher_account_erase(t,current_setting('ccp_test.draft_erase')::uuid);
 IF r->>'ownerDataErased'<>'true' THEN RAISE EXCEPTION 'Draft erasure failed'; END IF;
 r:=public.ccp_successor_teacher_backup_restore(t,current_setting('ccp_test.draft_backup')::jsonb,current_setting('ccp_test.draft_digest'));
 IF r->>'exactDomainReadback'<>'true' THEN RAISE EXCEPTION 'Draft exact restore failed'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ BEGIN
 IF public.ccp_lesson_draft_read(current_setting('ccp_test.draft_second')::uuid,true)->>'state'<>'ready' THEN RAISE EXCEPTION 'Restored draft is not resumable'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
\echo LESSON_RECORDING_DRAFT_SYNTHETIC_OK
