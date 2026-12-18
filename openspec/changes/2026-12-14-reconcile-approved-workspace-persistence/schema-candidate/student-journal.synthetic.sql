-- Synthetic independent notes and exact recovery.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-4000-8000-0000000000f1','journal-a@example.invalid'),('00000000-0000-4000-8000-0000000000f2','journal-b@example.invalid');
INSERT INTO public.teachers(id,email,display_name) SELECT id,email,'Synthetic journal' FROM auth.users WHERE id IN ('00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000f2');
INSERT INTO public.students(id,teacher_id,name,teacher_notes) VALUES
 ('00000000-0000-4000-8000-0000000000f3','00000000-0000-4000-8000-0000000000f1','Synthetic learner','Undated legacy note');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000f1',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE s uuid:='00000000-0000-4000-8000-0000000000f3'; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); result jsonb; stamp text; BEGIN
 IF has_table_privilege('authenticated','public.student_journal_revisions','SELECT') OR has_function_privilege('anon','public.ccp_student_journal_read(uuid,uuid,uuid,integer,integer,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Private journal exposed'; END IF;
 result:=public.ccp_student_journal_write(s,a,0,'First independent note',req,true);
 IF result->>'revision'<>'1' OR result?'privateBody' THEN RAISE EXCEPTION 'Unexpected receipt'; END IF;
 IF (public.ccp_student_journal_write(s,a,0,'First independent note',req,true))->>'replayed'<>'true' THEN RAISE EXCEPTION 'Retry failed'; END IF;
 stamp:=public.ccp_student_journal_read(s,a,NULL,NULL,30,true)->'entries'->0->>'recordedAt';
 PERFORM public.ccp_student_journal_write(s,b,0,'Second independent note',gen_random_uuid(),true);
 PERFORM public.ccp_student_journal_write(s,a,1,'Corrected first note',gen_random_uuid(),true);
 result:=public.ccp_student_journal_read(s,NULL,NULL,NULL,1,true);
 IF result->'entries'->0->>'noteId'<>b::text OR result->>'nextNoteId'<>b::text THEN RAISE EXCEPTION 'Original timestamp order lost'; END IF;
 result:=public.ccp_student_journal_read(s,NULL,b,NULL,1,true);
 IF result->'entries'->0->>'noteId'<>a::text OR result->'entries'->0->>'recordedAt'<>stamp OR result->>'nextNoteId' IS NOT NULL THEN RAISE EXCEPTION 'Cursor or timestamp failed'; END IF;
 BEGIN PERFORM public.ccp_student_journal_write(s,a,1,'Stale update',gen_random_uuid(),true); RAISE EXCEPTION 'Stale revision accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM public.ccp_student_journal_read(s,NULL,NULL,NULL,30,false); RAISE EXCEPTION 'Unconfirmed read accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.ccp_student_journal_write(s,a,2,NULL,gen_random_uuid(),true);
 result:=public.ccp_student_journal_read(s,a,NULL,NULL,2,true);
 IF result->'entries'->0->'privateBody'<>'null'::jsonb OR result->'entries'->1->>'privateBody'<>'Corrected first note' OR result->>'nextRevision'<>'2' THEN RAISE EXCEPTION 'Void history missing'; END IF;
 IF public.ccp_student_journal_read(s,a,NULL,2,2,true)->'entries'->0->>'privateBody'<>'First independent note' THEN RAISE EXCEPTION 'First revision lost'; END IF;
 IF public.ccp_student_journal_revision_count(s)<>4 OR (SELECT teacher_notes FROM public.students WHERE id=s)<>'Undated legacy note' THEN RAISE EXCEPTION 'Independent note changed legacy'; END IF;
 BEGIN DELETE FROM public.students WHERE id=s; RAISE EXCEPTION 'Student history erased'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 PERFORM set_config('ccp_test.journal_note',a::text,true);
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000f2',true);
DO $$ BEGIN
 BEGIN PERFORM public.ccp_student_journal_read('00000000-0000-4000-8000-0000000000f3',NULL,NULL,NULL,30,true); RAISE EXCEPTION 'Foreign read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.ccp_student_journal_write('00000000-0000-4000-8000-0000000000f3',gen_random_uuid(),0,'Foreign note',gen_random_uuid(),true); RAISE EXCEPTION 'Foreign write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000f1',true);
DO $$ DECLARE b jsonb; req uuid:=gen_random_uuid(); BEGIN
 b:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF jsonb_array_length(b->'tables'->'student_journal_revisions')<>4 THEN RAISE EXCEPTION 'Backup lost revisions'; END IF;
 PERFORM public.ccp_teacher_account_erasure_request(req,true,'DELETE MY ACCOUNT');
 PERFORM set_config('ccp_test.journal_backup',b::text,true);
 PERFORM set_config('ccp_test.journal_erase',req::text,true);
END $$;
RESET ROLE;
SELECT set_config('ccp_test.journal_digest',public.ccp_coaching_command_hash(current_setting('ccp_test.journal_backup')::jsonb),true);
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $$ DECLARE t uuid:='00000000-0000-4000-8000-0000000000f1'; r jsonb; BEGIN
 r:=public.ccp_teacher_account_erase(t,current_setting('ccp_test.journal_erase')::uuid);
 IF r->>'ownerDataErased'<>'true' THEN RAISE EXCEPTION 'Erasure failed'; END IF;
 r:=public.ccp_successor_teacher_backup_restore(t,current_setting('ccp_test.journal_backup')::jsonb,current_setting('ccp_test.journal_digest'));
 IF r->>'exactDomainReadback'<>'true' THEN RAISE EXCEPTION 'Exact recovery failed'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ BEGIN
 IF public.ccp_student_journal_read('00000000-0000-4000-8000-0000000000f3',current_setting('ccp_test.journal_note')::uuid,NULL,NULL,30,true)->'entries'->2->>'privateBody'<>'First independent note' THEN RAISE EXCEPTION 'Recovered history missing'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
\echo STUDENT_JOURNAL_SYNTHETIC_OK
