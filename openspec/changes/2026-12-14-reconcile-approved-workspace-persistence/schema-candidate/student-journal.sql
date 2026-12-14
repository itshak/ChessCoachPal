-- Inactive composed successor input. Independent coach-private dated notes.
CREATE TABLE public.student_journal_revisions (
 teacher_id uuid NOT NULL,
 student_id uuid NOT NULL,
 note_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 recorded_at timestamptz NOT NULL,
 revised_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 private_body text CHECK(private_body IS NULL OR (length(private_body) BETWEEN 1 AND 5000 AND private_body=btrim(private_body))),
 PRIMARY KEY(teacher_id,student_id,note_id,revision),
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id),
 CHECK(revised_at>=recorded_at)
);
CREATE INDEX student_journal_date_idx ON public.student_journal_revisions(teacher_id,student_id,recorded_at DESC,note_id DESC,revision DESC);
ALTER TABLE public.student_journal_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_journal_revisions FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.ccp_student_journal_immutable() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'JOURNAL_IMMUTABLE' USING ERRCODE='23514';
END $$;
REVOKE ALL ON FUNCTION public.ccp_student_journal_immutable() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER student_journal_immutable BEFORE UPDATE OR DELETE ON public.student_journal_revisions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_student_journal_immutable();

CREATE FUNCTION public.ccp_student_journal_read(p_student uuid,p_note uuid,p_before_note uuid,p_before_revision integer,p_limit integer,p_confirmed_private boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE t uuid:=auth.uid(); boundary timestamptz; rows jsonb; n integer; tail jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_confirmed_private IS DISTINCT FROM true OR p_student IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50
 OR (p_note IS NULL AND p_before_revision IS NOT NULL) OR (p_note IS NOT NULL AND p_before_note IS NOT NULL)
 OR (p_before_revision IS NOT NULL AND p_before_revision<1)
 THEN RAISE EXCEPTION 'INVALID_JOURNAL_READ' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p_student)
 THEN RAISE EXCEPTION 'JOURNAL_STUDENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_before_note IS NOT NULL THEN
  SELECT recorded_at INTO boundary FROM public.student_journal_revisions WHERE teacher_id=t AND student_id=p_student AND note_id=p_before_note AND revision=1;
  IF NOT FOUND THEN RAISE EXCEPTION 'JOURNAL_CURSOR_NOT_FOUND' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_note IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.student_journal_revisions WHERE teacher_id=t AND student_id=p_student AND note_id=p_note)
 THEN RAISE EXCEPTION 'JOURNAL_NOTE_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF p_note IS NULL THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q."recordedAt" DESC,q."noteId" DESC),'[]'::jsonb) INTO rows
  FROM (SELECT h.note_id "noteId",h.revision,h.recorded_at "recordedAt",h.revised_at "revisedAt",h.private_body "privateBody"
   FROM (SELECT DISTINCT ON(note_id) * FROM public.student_journal_revisions WHERE teacher_id=t AND student_id=p_student
    ORDER BY note_id,revision DESC) h
   WHERE (p_before_note IS NULL OR (h.recorded_at,h.note_id)<(boundary,p_before_note))
   ORDER BY h.recorded_at DESC,h.note_id DESC LIMIT p_limit+1) q;
 ELSE
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.revision DESC),'[]'::jsonb) INTO rows
  FROM (SELECT note_id "noteId",revision,recorded_at "recordedAt",revised_at "revisedAt",private_body "privateBody"
   FROM public.student_journal_revisions WHERE teacher_id=t AND student_id=p_student AND note_id=p_note AND (p_before_revision IS NULL OR revision<p_before_revision)
   ORDER BY revision DESC LIMIT p_limit+1) q;
 END IF;
 n:=jsonb_array_length(rows);
 IF n>p_limit THEN rows:=rows-(n-1);tail:=rows->(p_limit-1); END IF;
 RETURN jsonb_build_object('studentId',p_student,'entries',rows,'nextNoteId',CASE WHEN p_note IS NULL THEN tail->>'noteId' END,
  'nextRevision',CASE WHEN p_note IS NOT NULL THEN (tail->>'revision')::integer END);
END $$;

CREATE FUNCTION public.ccp_student_journal_write(p_student uuid,p_note uuid,p_expected_revision integer,p_private_body text,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; old public.student_journal_revisions%ROWTYPE; saved public.student_journal_revisions%ROWTYPE; stamp timestamptz; body text:=btrim(p_private_body);
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_student IS NULL OR p_note IS NULL OR p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 0 AND 2147483646
 OR (p_private_body IS NOT NULL AND (length(body) NOT BETWEEN 1 AND 5000 OR length(p_private_body)>5000))
 OR (p_expected_revision=0 AND p_private_body IS NULL)
 THEN RAISE EXCEPTION 'INVALID_JOURNAL_WRITE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('student',p_student,'note',p_note,'revision',p_expected_revision,'privateBody',body));
 prior:=public.ccp_coaching_begin_command('student.journal.write',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM 1 FROM public.students WHERE teacher_id=t AND id=p_student FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'JOURNAL_STUDENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM public.student_journal_revisions WHERE teacher_id=t AND student_id=p_student AND note_id=p_note ORDER BY revision DESC LIMIT 1;
 IF coalesce(old.revision,0)<>p_expected_revision THEN RAISE EXCEPTION 'STALE_JOURNAL_REVISION' USING ERRCODE='40001'; END IF;
 IF old.revision IS NOT NULL AND old.private_body IS NULL THEN RAISE EXCEPTION 'JOURNAL_NOTE_VOIDED' USING ERRCODE='40001'; END IF;
 IF old.revision IS NOT NULL AND old.private_body IS NOT DISTINCT FROM body THEN saved:=old;
 ELSE
  stamp:=clock_timestamp();
  INSERT INTO public.student_journal_revisions(teacher_id,student_id,note_id,revision,recorded_at,revised_at,private_body)
  VALUES(t,p_student,p_note,p_expected_revision+1,coalesce(old.recorded_at,stamp),greatest(stamp,old.revised_at),body) RETURNING * INTO saved;
 END IF;
 RETURN public.ccp_coaching_finish_command('student.journal.write',p_request,h,jsonb_build_object('studentId',p_student,'noteId',p_note,'revision',saved.revision,'voided',saved.private_body IS NULL));
END $$;
REVOKE ALL ON FUNCTION public.ccp_student_journal_read(uuid,uuid,uuid,integer,integer,boolean),public.ccp_student_journal_write(uuid,uuid,integer,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_student_journal_read(uuid,uuid,uuid,integer,integer,boolean),public.ccp_student_journal_write(uuid,uuid,integer,text,uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.ccp_successor_backup_tables()
RETURNS text[] LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog AS $backup_tables$
 SELECT ARRAY[
  'teacher_settings','contacts','students','student_contacts','billing_accounts',
  'workplaces','ccp_historical_attendance_evidence','class_groups',
  'workplace_enrollments','group_enrollments','group_membership_events','student_billing_assignments',
  'teacher_study_preferences','chess_skill_categories','skill_dimensions',
  'chess_observations','skill_assessments','student_federation_memberships',
  'events','event_students','portal_access_grants','portal_event_invitations',
  'learning_materials','material_content_revisions','chess_games','chess_puzzles','chess_drills',
  'chess_study_chapters','lichess_chapter_snapshots','lichess_study_collections','learning_material_relations',
  'material_library_collections','material_library_memberships','material_links',
  'material_teaching_evidence','training_assignments','assignment_attempts',
  'assignment_reviews','student_training_plans','student_training_plan_revisions',
  'lesson_slots','teaching_sessions','session_participants','session_attendance',
  'session_notes','lesson_handover_revisions','lesson_handover_acknowledgments','lesson_recording_drafts','compensation_agreements','compensation_agreement_versions',
  'compensation_version_closures','compensation_agreement_components',
  'session_financial_terms_snapshots','invoices','credit_packages',
  'period_liability_assessments','financial_obligations','received_payments','payment_allocations',
  'financial_reversals','compensation_revenue_evidence','invoice_items',
  'participant_financial_decisions','participant_financial_decision_reversals',
  'credit_redemptions','credit_redemption_returns','credit_adjustment_events',
  'credit_entitlement_lots','credit_entitlement_lot_debits',
  'invoice_delivery_claims','invoice_draft_sources','invoice_document_revisions','invoice_checkout_attempts','event_email_deliveries',
 'ccp_session_attendance_audit','ccp_session_note_audit','chess_material_defaults','chess_material_default_history',
 'material_library_state','report_publications','report_publication_audiences','report_publication_snapshots',
 'session_amendment_events','session_roster_corrections','slot_occurrence_exceptions','student_chess_profile_history','student_journal_revisions',
 'student_rating_snapshots','rating_snapshot_request_claims','teacher_study_chapter_index'
 ]::text[]
$backup_tables$;
REVOKE ALL ON FUNCTION public.ccp_successor_backup_tables() FROM PUBLIC,anon,authenticated,service_role;

-- Count-only deletion-impact projection; no private text or IDs.
CREATE FUNCTION public.ccp_student_journal_revision_count(p_student uuid)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE t uuid:=auth.uid();
BEGIN
 IF t IS NULL OR NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p_student) THEN RAISE EXCEPTION 'JOURNAL_STUDENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 RETURN (SELECT count(*) FROM public.student_journal_revisions WHERE teacher_id=t AND student_id=p_student);
END $$;
REVOKE ALL ON FUNCTION public.ccp_student_journal_revision_count(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_student_journal_revision_count(uuid) TO authenticated;
