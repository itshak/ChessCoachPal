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
SELECT set_config('ccp_test.multi',pg_temp.hlesson('Multiple materials','2024-03-01 10:00+00','00000000-0000-4000-8000-0000000000e1',NULL)::text,true);
DO $$ DECLARE s uuid:=current_setting('ccp_test.multi')::uuid; wp uuid:=current_setting('ccp_test.wp')::uuid; ts timestamptz; day date; a jsonb; mats jsonb; m1 uuid; m2 uuid; learner uuid:='00000000-0000-4000-8000-0000000000d1'; req uuid:=gen_random_uuid(); rec jsonb; draft jsonb; BEGIN
 SELECT updated_at,(starts_at AT TIME ZONE local_timezone)::date INTO ts,day FROM public.teaching_sessions WHERE id=s;
 m1:=(public.ccp_material_catalog_create('game','Synthetic first','','https://example.invalid/game1','{"pgn":"1. e4 *","result":"*"}',gen_random_uuid())->>'id')::uuid;
 m2:=(public.ccp_material_catalog_create('game','Synthetic second','','https://example.invalid/game2','{"pgn":"1. d4 *","result":"*"}',gen_random_uuid())->>'id')::uuid;
 a:=jsonb_build_array(jsonb_build_object('studentId',learner,'status','present','note','Attendance note','expectedUpdatedAt',NULL));
 mats:=jsonb_build_array(jsonb_build_object('materialId',m1,'materialRevision','1','contentRevision','1','learners',jsonb_build_array(jsonb_build_object('studentId',learner,'note','Understood first concept'))),
 jsonb_build_object('materialId',m2,'materialRevision','1','contentRevision','1','learners',jsonb_build_array(jsonb_build_object('studentId',learner,'note','Needs more practice'))));
 draft:=jsonb_build_object('attendance',a,'lessonNote','Draft note','instructor',jsonb_build_object('outcome','keep','note',''),'materials',jsonb_build_array((mats->0)-ARRAY['materialRevision','contentRevision'],(mats->1)-ARRAY['materialRevision','contentRevision']),'guideIndex',1);
 PERFORM public.ccp_lesson_draft_write(s,0,ts,draft,gen_random_uuid(),true);
 IF public.ccp_lesson_draft_read(s,true)->'privatePayload' IS DISTINCT FROM draft OR jsonb_array_length(public.ccp_lesson_draft_read(s,true)->'materialTitles')<>2 THEN RAISE EXCEPTION 'Multi-material draft not restored exactly'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_daily_complete_with_materials(s,wp,NULL,ts,'Shared note',a,jsonb_set(mats,'{1,contentRevision}','"2"'),day,gen_random_uuid(),true,'{}');
  RAISE EXCEPTION 'Stale second material accepted';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 IF (SELECT status FROM public.teaching_sessions WHERE id=s)<>'scheduled' OR EXISTS(SELECT 1 FROM public.session_attendance WHERE session_id=s)
 OR EXISTS(SELECT 1 FROM public.material_links WHERE session_id=s) OR public.ccp_lesson_draft_read(s,true)->>'state'<>'ready'
 THEN RAISE EXCEPTION 'Rejected multi-material command changed canonical state'; END IF;
 BEGIN
  PERFORM public.ccp_coaching_daily_complete_with_materials(s,wp,NULL,ts,'Shared note',jsonb_set(a,'{0,status}','"absent"'),mats,day,gen_random_uuid(),true,'{}');
  RAISE EXCEPTION 'Absent learner taught';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM public.ccp_coaching_daily_complete_with_materials(s,wp,NULL,ts,'Shared note',a,jsonb_build_array(mats->0,mats->0),day,gen_random_uuid(),true,'{}');
  RAISE EXCEPTION 'Duplicate material accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 rec:=public.ccp_coaching_daily_complete_with_materials(s,wp,NULL,ts,'Shared note',a,mats,day,req,true,'{}');
 IF rec->>'status'<>'completed' OR jsonb_array_length(rec->'materials')<>2 OR rec->>'attendanceCount'<>'1' OR rec->>'replayed'<>'false'
 THEN RAISE EXCEPTION 'Incorrect multi-material receipt'; END IF;
 IF (public.ccp_coaching_daily_complete_with_materials(s,wp,NULL,ts,'Shared note',a,mats,day,req,true,'{}'))->>'replayed'<>'true' THEN RAISE EXCEPTION 'Retry not replayed'; END IF;
 IF (SELECT count(*) FROM public.material_links WHERE session_id=s)<>2 OR (SELECT count(*) FROM public.session_attendance WHERE session_id=s)<>1
 OR (SELECT count(*) FROM public.material_teaching_evidence WHERE session_id=s AND stage='taught' AND material_content_revision=1 AND content_revision_origin='pinned')<>2
 OR NOT EXISTS(SELECT 1 FROM public.material_teaching_evidence WHERE session_id=s AND material_id=m1 AND student_id=learner AND note='Understood first concept')
 OR NOT EXISTS(SELECT 1 FROM public.material_teaching_evidence WHERE session_id=s AND material_id=m2 AND student_id=learner AND note='Needs more practice')
 OR public.ccp_lesson_draft_read(s,true)->>'state'<>'empty'
 THEN RAISE EXCEPTION 'Multiple material canonical evidence wrong'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
\echo LESSON_MULTIPLE_MATERIALS_SYNTHETIC_OK
