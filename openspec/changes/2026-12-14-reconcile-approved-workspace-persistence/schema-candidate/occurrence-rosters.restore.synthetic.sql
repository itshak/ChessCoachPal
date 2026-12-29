-- Independent disposable instance consumes only synthetic source export.
INSERT INTO auth.users(id,email) VALUES('00000000-0000-4000-8000-000000004001','rosters-a@example.invalid');
SELECT set_config('ccp_test.backup',convert_from(decode(encoded,'base64'),'UTF8'),false) FROM synthetic_backup;
SELECT set_config('ccp_test.digest',public.ccp_coaching_command_hash(current_setting('ccp_test.backup')::jsonb),false);
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',false);
DO $$ DECLARE result jsonb; BEGIN
 result:=public.ccp_successor_teacher_backup_restore('00000000-0000-4000-8000-000000004001',current_setting('ccp_test.backup')::jsonb,current_setting('ccp_test.digest'));
 IF result->>'exactDomainReadback'<>'true' THEN RAISE EXCEPTION 'Independent roster restore not exact'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000004001',false);
DO $$ DECLARE source jsonb:=current_setting('ccp_test.backup')::jsonb; target jsonb; BEGIN
 target:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF target->'tables' IS DISTINCT FROM source->'tables' OR target->'teacher_profile' IS DISTINCT FROM source->'teacher_profile' THEN RAISE EXCEPTION 'Independent roster readback differs'; END IF;
 IF (SELECT count(*) FROM public.session_participants WHERE is_group_guest)<3 OR (SELECT count(*) FROM public.financial_obligations)<>5 OR (SELECT count(*) FROM public.teaching_sessions WHERE status='superseded' AND superseded_by_session_id IS NOT NULL)<>3 OR NOT EXISTS(SELECT 1 FROM public.teaching_sessions WHERE guest_coach_per_student_policy='include' AND guest_coach_per_student_reason='Workplace agreed guest inclusion') THEN RAISE EXCEPTION 'Guest/finance provenance missing'; END IF;
END $$;
RESET ROLE;
\echo OCCURRENCE_ROSTER_INDEPENDENT_RESTORE_OK
