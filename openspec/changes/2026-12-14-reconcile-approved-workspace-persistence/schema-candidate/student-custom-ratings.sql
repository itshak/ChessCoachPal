-- Inactive construction input after student-strength.sql.
BEGIN;
CREATE TABLE public.student_custom_rating_sources (
 id uuid PRIMARY KEY,
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 student_id uuid NOT NULL,
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 80 AND name=btrim(name)),
 unit text NOT NULL DEFAULT 'points' CHECK(unit='points'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id,student_id),
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX ccp_custom_rating_source_name ON public.student_custom_rating_sources(teacher_id,student_id,lower(name));
CREATE TABLE public.student_custom_rating_observations (
 id uuid PRIMARY KEY,
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 student_id uuid NOT NULL,
 source_id uuid NOT NULL,
 rating integer NOT NULL CHECK(rating BETWEEN 0 AND 4000),
 observed_on date NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(source_id,teacher_id,student_id) REFERENCES public.student_custom_rating_sources(id,teacher_id,student_id) ON DELETE RESTRICT
);
CREATE INDEX ccp_custom_rating_history ON public.student_custom_rating_observations(teacher_id,student_id,source_id,observed_on DESC,created_at DESC,id DESC);
ALTER TABLE public.student_custom_rating_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_custom_rating_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_custom_rating_sources,public.student_custom_rating_observations FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.student_custom_rating_sources,public.student_custom_rating_observations TO authenticated;
CREATE POLICY ccp_custom_sources_read ON public.student_custom_rating_sources FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
CREATE POLICY ccp_custom_observations_read ON public.student_custom_rating_observations FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
CREATE FUNCTION public.ccp_custom_rating_source_create(p_student uuid,p_source uuid,p_name text,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t uuid:=auth.uid(); name_clean text:=btrim(p_name); h text; prior jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_student IS NULL OR p_source IS NULL OR name_clean IS NULL OR length(name_clean) NOT BETWEEN 1 AND 80
 OR lower(name_clean) IN ('lichess','chess.com','chesscom','fide','icf') THEN RAISE EXCEPTION 'INVALID_CUSTOM_SOURCE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('student',p_student,'source',p_source,'name',name_clean));
 prior:=public.ccp_coaching_begin_command('student.customRating.source',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM 1 FROM public.students WHERE teacher_id=t AND id=p_student FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'STUDENT_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM public.student_custom_rating_sources WHERE teacher_id=t AND student_id=p_student)>=50 THEN RAISE EXCEPTION 'CUSTOM_SOURCE_LIMIT' USING ERRCODE='22023'; END IF;
 INSERT INTO public.student_custom_rating_sources(id,teacher_id,student_id,name) VALUES(p_source,t,p_student,name_clean);
 RETURN public.ccp_coaching_finish_command('student.customRating.source',p_request,h,jsonb_build_object('studentId',p_student,'sourceId',p_source));
END $$;
CREATE FUNCTION public.ccp_custom_rating_record(p_student uuid,p_source uuid,p_observation uuid,p_rating integer,p_observed_on date,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t uuid:=auth.uid(); h text; prior jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_student IS NULL OR p_source IS NULL OR p_observation IS NULL OR p_rating IS NULL OR p_rating NOT BETWEEN 0 AND 4000 OR p_observed_on IS NULL OR p_observed_on>current_date+1 THEN RAISE EXCEPTION 'INVALID_CUSTOM_RATING' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('student',p_student,'source',p_source,'observation',p_observation,'rating',p_rating,'observedOn',p_observed_on));
 prior:=public.ccp_coaching_begin_command('student.customRating.record',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM 1 FROM public.students WHERE teacher_id=t AND id=p_student FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.student_custom_rating_sources WHERE teacher_id=t AND student_id=p_student AND id=p_source) THEN RAISE EXCEPTION 'CUSTOM_SOURCE_NOT_FOUND' USING ERRCODE='42501'; END IF;
 INSERT INTO public.student_custom_rating_observations(id,teacher_id,student_id,source_id,rating,observed_on)
 VALUES(p_observation,t,p_student,p_source,p_rating,p_observed_on);
 RETURN public.ccp_coaching_finish_command('student.customRating.record',p_request,h,jsonb_build_object('studentId',p_student,'sourceId',p_source,'observationId',p_observation));
END $$;
REVOKE ALL ON FUNCTION public.ccp_custom_rating_source_create(uuid,uuid,text,uuid,boolean),public.ccp_custom_rating_record(uuid,uuid,uuid,integer,date,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_custom_rating_source_create(uuid,uuid,text,uuid,boolean),public.ccp_custom_rating_record(uuid,uuid,uuid,integer,date,uuid,boolean) TO authenticated;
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
 'student_custom_rating_sources','student_custom_rating_observations','student_rating_snapshots','rating_snapshot_request_claims','teacher_study_chapter_index'
 ]::text[]
$backup_tables$;
REVOKE ALL ON FUNCTION public.ccp_successor_backup_tables() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
