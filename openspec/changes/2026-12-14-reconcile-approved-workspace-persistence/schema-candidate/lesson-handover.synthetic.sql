-- Synthetic only, after baseline + Lichess candidate + handover candidate.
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
 IF has_table_privilege('authenticated','public.lesson_handover_revisions','SELECT')
 OR has_table_privilege('authenticated','public.lesson_handover_acknowledgments','INSERT')
 OR has_function_privilege('anon','public.ccp_lesson_handover_read(uuid,text,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Private handover surface exposed'; END IF;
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
SELECT set_config('ccp_test.source',pg_temp.hlesson('Identical title','2024-01-01 08:00+00','00000000-0000-4000-8000-0000000000e1',NULL)::text,true);
SELECT set_config('ccp_test.other',pg_temp.hlesson('Identical title','2024-01-01 09:00+00','00000000-0000-4000-8000-0000000000e2',NULL)::text,true);
SELECT set_config('ccp_test.next',pg_temp.hlesson('Different title','2024-01-01 10:00+00','00000000-0000-4000-8000-0000000000e1',NULL)::text,true);
SELECT set_config('ccp_test.later',pg_temp.hlesson('Later same group','2039-01-01 11:00+00','00000000-0000-4000-8000-0000000000e1',NULL)::text,true);
SELECT set_config('ccp_test.private',pg_temp.hlesson('Private lesson','2024-01-01 12:00+00',NULL,'00000000-0000-4000-8000-0000000000d1')::text,true);
DO $$ DECLARE source uuid:=current_setting('ccp_test.source')::uuid; rev timestamptz; req uuid:=gen_random_uuid(); r jsonb; BEGIN
 SELECT updated_at INTO rev FROM public.teaching_sessions WHERE id=source;
 r:=public.ccp_lesson_handover_save(source,NULL,0,rev,'Practice rook endings',req,true);
 IF r->>'revision'<>'1' OR r ? 'privateBody' OR r->>'replayed'<>'false' THEN RAISE EXCEPTION 'Unexpected handover receipt'; END IF;
 IF (public.ccp_lesson_handover_save(source,NULL,0,rev,'Practice rook endings',req,true))->>'replayed'<>'true' THEN RAISE EXCEPTION 'Handover retry did not replay'; END IF;
 IF public.ccp_lesson_handover_read(current_setting('ccp_test.next')::uuid,'target',true)<>'[]'::jsonb THEN RAISE EXCEPTION 'Unclosed lesson handed over'; END IF;
 PERFORM public.ccp_lesson_handover_save(source,'00000000-0000-4000-8000-0000000000d1',0,rev,'Individual pawn ending',gen_random_uuid(),true);
 BEGIN
  PERFORM public.ccp_lesson_handover_save(source,'00000000-0000-4000-8000-0000000000d2',0,rev,'Not in frozen roster',gen_random_uuid(),true);
  RAISE EXCEPTION 'Nonparticipant was accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM public.ccp_coaching_commit_lesson_observations(source,rev,'{"status":"completed"}',
  jsonb_build_array(jsonb_build_object('studentId','00000000-0000-4000-8000-0000000000d1','status','present','expectedUpdatedAt',NULL,'note','')),gen_random_uuid(),true);
END $$;
DO $$ DECLARE src uuid:=current_setting('ccp_test.source')::uuid; dst uuid:=current_setting('ccp_test.next')::uuid;
 other uuid:=current_setting('ccp_test.other')::uuid; later uuid:=current_setting('ccp_test.later')::uuid; rev timestamptz; target_rev timestamptz; r jsonb; k uuid:=gen_random_uuid(); BEGIN
 r:=public.ccp_lesson_handover_read(dst,'target',true);
 IF jsonb_array_length(r)<>1 OR r->0->>'privateBody'<>'Practice rook endings' OR r->0->>'acknowledged'<>'false' THEN RAISE EXCEPTION 'Group target not selected: %',r; END IF;
 r:=public.ccp_lesson_handover_read(other,'target',true);
 IF jsonb_array_length(r)<>1 OR r->0->>'scopeKind'<>'learner' THEN RAISE EXCEPTION 'Learner handover not scoped to frozen roster: %',r; END IF;
 IF public.ccp_lesson_handover_read(later,'target',true)<>'[]'::jsonb THEN RAISE EXCEPTION 'Handover duplicated'; END IF;
 BEGIN
  PERFORM public.ccp_lesson_handover_read(dst,'target',false); RAISE EXCEPTION 'Unconfirmed private read';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 SELECT updated_at INTO target_rev FROM public.teaching_sessions WHERE id=dst;
 IF public.ccp_lesson_handover_summary(dst) IS DISTINCT FROM '{"pending":1,"acknowledged":0}'::jsonb THEN RAISE EXCEPTION 'Pending preparation summary incorrect'; END IF;
 r:=public.ccp_lesson_handover_ack(src,'lesson',1,dst,target_rev,k,true);
 IF public.ccp_lesson_handover_summary(dst) IS DISTINCT FROM '{"pending":0,"acknowledged":1}'::jsonb THEN RAISE EXCEPTION 'Acknowledged preparation summary incorrect'; END IF;
 IF r->>'acknowledged'<>'true' OR r->>'replayed'<>'false' THEN RAISE EXCEPTION 'Acknowledgment failed'; END IF;
 IF (public.ccp_lesson_handover_ack(src,'lesson',1,dst,target_rev,k,true))->>'replayed'<>'true' THEN RAISE EXCEPTION 'Acknowledgment replay failed'; END IF;
 IF (public.ccp_lesson_handover_read(dst,'target',true))->0->>'acknowledged'<>'true' THEN RAISE EXCEPTION 'Acknowledgment not persisted'; END IF;
 SELECT updated_at INTO rev FROM public.teaching_sessions WHERE id=src;
 r:=public.ccp_lesson_handover_save(src,NULL,1,rev,'Practice rook endings',gen_random_uuid(),true);
 IF r->>'revision'<>'1' THEN RAISE EXCEPTION 'No-op reset acknowledgment'; END IF;
 r:=public.ccp_lesson_handover_save(src,NULL,1,rev,'Review Lucena position',gen_random_uuid(),true);
 IF r->>'revision'<>'2' THEN RAISE EXCEPTION 'Revision missing'; END IF;
 IF (public.ccp_lesson_handover_read(dst,'target',true))->0->>'acknowledged'<>'false' THEN RAISE EXCEPTION 'Edited note did not reopen'; END IF;
 BEGIN
  PERFORM public.ccp_lesson_handover_ack(src,'lesson',1,dst,target_rev,gen_random_uuid(),true);
  RAISE EXCEPTION 'Stale acknowledgment accepted';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
 -- A reviewed cancellation does not modify or duplicate the source note.
 IF public.ccp_lesson_handover_summary(dst) IS DISTINCT FROM '{"pending":1,"acknowledged":0}'::jsonb THEN RAISE EXCEPTION 'Revised preparation summary incorrect'; END IF;
 PERFORM public.ccp_lesson_handover_ack(src,'lesson',2,dst,target_rev,gen_random_uuid(),true);
 PERFORM public.ccp_coaching_commit_lesson_observations(dst,target_rev,'{"status":"cancelled","instructorOutcome":"not_performed","instructorOutcomeNote":"Synthetic cancellation"}',
 jsonb_build_array(jsonb_build_object('studentId','00000000-0000-4000-8000-0000000000d1','status','teacher_cancelled','expectedUpdatedAt',NULL,'note','','cancelReason','Synthetic cancellation')),gen_random_uuid(),true);
 IF public.ccp_lesson_handover_read(dst,'target',true)<>'[]'::jsonb THEN RAISE EXCEPTION 'Cancelled target retained'; END IF;
 r:=public.ccp_lesson_handover_read(later,'target',true);
 IF jsonb_array_length(r)<>1 OR r->0->>'revision'<>'2' OR r->0->>'acknowledged'<>'false' OR r->0->>'privateBody'<>'Review Lucena position' THEN RAISE EXCEPTION 'Cancelled target did not reopen handover: %',r; END IF;
END $$;
RESET ROLE;
-- A whole private-lesson note follows private coaching for the same learner,
-- not an unrelated group containing that learner. Keep it pending with no
-- matching scheduled lesson, then resolve as new lessons are added.
SET ROLE authenticated;
DO $$ DECLARE src uuid:=current_setting('ccp_test.private')::uuid; rev timestamptz; target uuid; group_target uuid; later uuid:=current_setting('ccp_test.later')::uuid; moved_start timestamptz:='2041-01-01 10:00+00'; local_zone text; local_start timestamp; offset_minutes integer; r jsonb; BEGIN
 SELECT updated_at INTO rev FROM public.teaching_sessions WHERE id=src;
 PERFORM public.ccp_lesson_handover_save(src,NULL,0,rev,'Private follow-up',gen_random_uuid(),true);
 PERFORM public.ccp_coaching_commit_lesson_observations(src,rev,'{"status":"completed"}',
  jsonb_build_array(jsonb_build_object('studentId','00000000-0000-4000-8000-0000000000d1','status','present','expectedUpdatedAt',NULL,'note','')),gen_random_uuid(),true);
 IF public.ccp_lesson_handover_read(src,'source',true)->0->>'targetSessionId' IS NOT NULL THEN RAISE EXCEPTION 'Invented a target'; END IF;
 group_target:=pg_temp.hlesson('Group after private','2040-01-01 13:00+00','00000000-0000-4000-8000-0000000000e1',NULL);
 target:=pg_temp.hlesson('Next private lesson','2024-01-01 14:00+00',NULL,'00000000-0000-4000-8000-0000000000d1');
 IF public.ccp_lesson_handover_read(group_target,'target',true)<>'[]'::jsonb THEN RAISE EXCEPTION 'Private instruction leaked into group'; END IF;
 IF (public.ccp_lesson_handover_read(target,'target',true))->0->>'privateBody'<>'Private follow-up' THEN RAISE EXCEPTION 'Private instruction not resolved'; END IF;
 SELECT updated_at,local_timezone INTO rev,local_zone FROM public.teaching_sessions WHERE id=later;
 local_start:=moved_start AT TIME ZONE local_zone;
 offset_minutes:=extract(epoch from (local_start-(moved_start AT TIME ZONE 'UTC')))/60;
 PERFORM public.ccp_coaching_reschedule_scheduled_session(later,rev,moved_start,local_start,offset_minutes,NULL,'specified',30,'Synthetic reviewed reschedule',gen_random_uuid(),true);
 IF public.ccp_lesson_handover_read(later,'target',true)<>'[]'::jsonb THEN RAISE EXCEPTION 'Rescheduled target retained an unacknowledged note'; END IF;
 IF (public.ccp_lesson_handover_read(group_target,'target',true))->0->>'privateBody'<>'Review Lucena position' THEN RAISE EXCEPTION 'Reschedule did not select the earlier relevant lesson'; END IF;
 SELECT updated_at INTO rev FROM public.teaching_sessions WHERE id=src;
 r:=public.ccp_lesson_handover_save(src,NULL,1,rev,'',gen_random_uuid(),true);
 IF r->>'revision'<>'2' OR r->>'cleared'<>'true' OR public.ccp_lesson_handover_read(target,'target',true)<>'[]'::jsonb THEN RAISE EXCEPTION 'Clearing did not retain history and withdraw handover'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c2',true);
DO $$ BEGIN
 BEGIN
  PERFORM public.ccp_lesson_handover_read(current_setting('ccp_test.source')::uuid,'source',true);
  RAISE EXCEPTION 'Foreign note read accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  PERFORM public.ccp_lesson_handover_ack(current_setting('ccp_test.source')::uuid,'lesson',2,current_setting('ccp_test.later')::uuid,now(),gen_random_uuid(),true);
  RAISE EXCEPTION 'Foreign acknowledgment accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.lesson_handover_revisions)<>5 OR (SELECT count(*) FROM public.lesson_handover_acknowledgments)<>2
 THEN RAISE EXCEPTION 'Canonical handover history was not retained'; END IF;
 PERFORM public.ccp_successor_assert_recovery_inventory();
END $$;
-- Rehearse exact backup/confirmed erasure/restore with actual notes and
-- acknowledgments, not just empty candidate relations.
SET CONSTRAINTS ALL IMMEDIATE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c1',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE b jsonb; req uuid:=gen_random_uuid(); BEGIN
 b:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF jsonb_array_length(b->'tables'->'lesson_handover_revisions')<>5
 OR jsonb_array_length(b->'tables'->'lesson_handover_acknowledgments')<>2
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(b->'tables'->'lesson_handover_revisions') x WHERE x->>'private_body'='Review Lucena position')
 THEN RAISE EXCEPTION 'Handover portable inventory lost private history'; END IF;
 PERFORM public.ccp_teacher_account_erasure_request(req,true,'DELETE MY ACCOUNT');
 PERFORM set_config('ccp_test.handover_backup',b::text,true);
 PERFORM set_config('ccp_test.handover_erase',req::text,true);
END $$;
RESET ROLE;
SELECT set_config('ccp_test.handover_digest',public.ccp_coaching_command_hash(current_setting('ccp_test.handover_backup')::jsonb),true);
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $$ DECLARE t uuid:='00000000-0000-4000-8000-0000000000c1'; result jsonb; BEGIN
 result:=public.ccp_teacher_account_erase(t,current_setting('ccp_test.handover_erase')::uuid);
 IF result->>'ownerDataErased'<>'true' THEN RAISE EXCEPTION 'Handover erase failed'; END IF;
 result:=public.ccp_successor_teacher_backup_restore(t,current_setting('ccp_test.handover_backup')::jsonb,current_setting('ccp_test.handover_digest'));
 IF result->>'exactDomainReadback'<>'true' THEN RAISE EXCEPTION 'Handover exact recovery failed'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE b jsonb:=current_setting('ccp_test.handover_backup')::jsonb; restored jsonb; BEGIN
 restored:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF restored->'tables' IS DISTINCT FROM b->'tables' OR restored->'teacher_profile' IS DISTINCT FROM b->'teacher_profile'
 THEN RAISE EXCEPTION 'Restored handover domain differs'; END IF;
 IF public.ccp_lesson_handover_read(current_setting('ccp_test.source')::uuid,'source',true)->0->>'revision' IS NULL
 THEN RAISE EXCEPTION 'Restored source is unavailable'; END IF;
END $$;
RESET ROLE;
\echo LESSON_HANDOVER_RECOVERY_OK
ROLLBACK;
\echo LESSON_HANDOVER_SYNTHETIC_OK
