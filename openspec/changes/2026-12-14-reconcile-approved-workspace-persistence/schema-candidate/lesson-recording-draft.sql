-- Inactive construction input: compose after lesson-handover.sql.
-- Explicit draft checkpoints, never a recording approval or canonical observation.
CREATE TABLE public.lesson_recording_drafts (
 teacher_id uuid NOT NULL,
 session_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 source_updated_at timestamptz NOT NULL,
 private_payload jsonb CHECK(private_payload IS NULL OR (jsonb_typeof(private_payload)='object' AND octet_length(private_payload::text)<=150000)),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(teacher_id,session_id),
 FOREIGN KEY(session_id,teacher_id) REFERENCES public.teaching_sessions(id,teacher_id)
);
ALTER TABLE public.lesson_recording_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_recording_drafts FROM PUBLIC,anon,authenticated,service_role;

-- Validate the bounded private checkpoint independently of API validation.
CREATE FUNCTION public.ccp_lesson_draft_shape(p jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE a jsonb; m jsonb; ids uuid[]:='{}'; learner uuid; taught uuid[]; x jsonb; mid uuid; mids uuid[]:='{}';
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT p ?& ARRAY['attendance','lessonNote','instructor','materials','guideIndex']
 OR (p-ARRAY['attendance','lessonNote','instructor','materials','guideIndex'])<>'{}'::jsonb
 OR octet_length(p::text)>150000 OR jsonb_typeof(p->'attendance') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p->'lessonNote') IS DISTINCT FROM 'string' OR length(p->>'lessonNote')>10000
 OR jsonb_typeof(p->'instructor') IS DISTINCT FROM 'object'
 OR jsonb_typeof(p->'guideIndex') NOT IN ('null','number') THEN RETURN false; END IF;
 IF jsonb_array_length(p->'attendance') NOT BETWEEN 1 AND 50 THEN RETURN false; END IF;
 IF p->'guideIndex'<>'null'::jsonb AND ((p->>'guideIndex') !~ '^(0|[1-9][0-9]?)$'
 OR (p->>'guideIndex')::integer>jsonb_array_length(p->'attendance')) THEN RETURN false; END IF;
 a:=p->'instructor';
 IF NOT a ?& ARRAY['outcome','note'] OR (a-ARRAY['outcome','note'])<>'{}'::jsonb
 OR jsonb_typeof(a->'outcome') IS DISTINCT FROM 'string' OR a->>'outcome' NOT IN ('keep','unknown','worked','available','not_performed')
 OR jsonb_typeof(a->'note') IS DISTINCT FROM 'string' OR length(a->>'note')>1000 THEN RETURN false; END IF;
 FOR a IN SELECT value FROM jsonb_array_elements(p->'attendance') LOOP
  IF jsonb_typeof(a) IS DISTINCT FROM 'object' OR NOT a ?& ARRAY['studentId','status','note','expectedUpdatedAt']
  OR (a-ARRAY['studentId','status','note','expectedUpdatedAt'])<>'{}'::jsonb
  OR jsonb_typeof(a->'studentId') IS DISTINCT FROM 'string'
  OR jsonb_typeof(a->'status') IS DISTINCT FROM 'string' OR a->>'status' NOT IN ('','present','late','absent','excused')
  OR jsonb_typeof(a->'note') IS DISTINCT FROM 'string' OR length(a->>'note')>5000
  OR jsonb_typeof(a->'expectedUpdatedAt') NOT IN ('null','string') THEN RETURN false; END IF;
  learner:=(a->>'studentId')::uuid;
  IF learner=ANY(ids) OR (a->>'expectedUpdatedAt' IS NOT NULL AND NOT isfinite((a->>'expectedUpdatedAt')::timestamptz)) THEN RETURN false; END IF;
  ids:=array_append(ids,learner);
 END LOOP;
 IF jsonb_typeof(p->'materials') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'materials')>10 THEN RETURN false; END IF;
 FOR m IN SELECT value FROM jsonb_array_elements(p->'materials') LOOP
  IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR NOT m ?& ARRAY['materialId','learners']
   OR (m-ARRAY['materialId','learners'])<>'{}'::jsonb OR jsonb_typeof(m->'materialId') IS DISTINCT FROM 'string'
   OR jsonb_typeof(m->'learners') IS DISTINCT FROM 'array' OR jsonb_array_length(m->'learners')>50 THEN RETURN false; END IF;
  mid:=(m->>'materialId')::uuid;
  IF mid=ANY(mids) THEN RETURN false; END IF;
  mids:=array_append(mids,mid); taught:='{}';
  FOR x IN SELECT value FROM jsonb_array_elements(m->'learners') LOOP
   IF jsonb_typeof(x) IS DISTINCT FROM 'object' OR NOT x ?& ARRAY['studentId','note'] OR (x-ARRAY['studentId','note'])<>'{}'::jsonb
    OR jsonb_typeof(x->'studentId') IS DISTINCT FROM 'string' OR jsonb_typeof(x->'note') IS DISTINCT FROM 'string' OR length(x->>'note')>2000 THEN RETURN false; END IF;
   learner:=(x->>'studentId')::uuid;
   IF learner=ANY(taught) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'attendance') j WHERE (j->>'studentId')::uuid=learner AND j->>'status' IN ('present','late')) THEN RETURN false; END IF;
   taught:=array_append(taught,learner);
  END LOOP;
 END LOOP;
 RETURN true;
EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN RETURN false;
END $$;
ALTER TABLE public.lesson_recording_drafts ADD CHECK(private_payload IS NULL OR public.ccp_lesson_draft_shape(private_payload));

CREATE FUNCTION public.ccp_lesson_draft_matches(t uuid,s uuid,expected timestamptz,p jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.teaching_sessions x WHERE x.teacher_id=t AND x.id=s AND x.status='scheduled' AND x.updated_at=expected)
 OR public.ccp_lesson_draft_shape(p) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF (SELECT count(*) FROM public.session_participants r WHERE r.teacher_id=t AND r.session_id=s)<>jsonb_array_length(p->'attendance')
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'attendance') j
  LEFT JOIN public.session_participants r ON r.teacher_id=t AND r.session_id=s AND r.student_id=(j->>'studentId')::uuid
  LEFT JOIN public.session_attendance a ON a.teacher_id=t AND a.session_id=s AND a.student_id=r.student_id
  WHERE r.student_id IS NULL OR a.updated_at IS DISTINCT FROM (j->>'expectedUpdatedAt')::timestamptz)
 THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'materials') j WHERE NOT EXISTS(
  SELECT 1 FROM public.learning_materials m WHERE m.teacher_id=t AND m.id=(j->>'materialId')::uuid AND m.archived_at IS NULL
 )) THEN RETURN false; END IF;
 RETURN true;
END $$;

CREATE FUNCTION public.ccp_lesson_draft_read(p_session uuid,p_confirmed_private boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE t uuid:=auth.uid(); s public.teaching_sessions%ROWTYPE; d public.lesson_recording_drafts%ROWTYPE; state text; material_titles jsonb:='[]'::jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_confirmed_private IS DISTINCT FROM true THEN RAISE EXCEPTION 'DRAFT_PRIVATE_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'DRAFT_SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM public.lesson_recording_drafts WHERE teacher_id=t AND session_id=p_session;
 state:=CASE WHEN d.private_payload IS NULL THEN 'empty'
 WHEN public.ccp_lesson_draft_matches(t,p_session,d.source_updated_at,d.private_payload) THEN 'ready' ELSE 'stale' END;
 IF state='ready' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'title',m.title) ORDER BY j.ordinality),'[]'::jsonb) INTO material_titles
  FROM jsonb_array_elements(d.private_payload->'materials') WITH ORDINALITY j(value,ordinality)
  JOIN public.learning_materials m ON m.teacher_id=t AND m.id=(j.value->>'materialId')::uuid;
 END IF;
 RETURN jsonb_build_object('sessionId',p_session,'revision',coalesce(d.revision,0),'state',state,
 'sourceUpdatedAt',d.source_updated_at,'currentSessionUpdatedAt',s.updated_at,'privatePayload',d.private_payload,'materialTitles',material_titles);
END $$;

-- Save or explicitly discard a private checkpoint. Receipt contains no text,
-- review approval, or attendance/finance side effects. Clearing retains the
-- monotonic revision, preventing old clients from recreating a stale draft.
CREATE FUNCTION public.ccp_lesson_draft_write(p_session uuid,p_expected_revision integer,p_source_updated_at timestamptz,p_payload jsonb,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE t uuid:=auth.uid(); s public.teaching_sessions%ROWTYPE; d public.lesson_recording_drafts%ROWTYPE; h text; prior jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_session IS NULL OR p_expected_revision IS NULL OR p_expected_revision<0
 OR (p_payload IS NOT NULL AND (p_source_updated_at IS NULL OR public.ccp_lesson_draft_shape(p_payload) IS DISTINCT FROM true))
 OR (p_payload IS NULL AND p_source_updated_at IS NOT NULL)
 THEN RAISE EXCEPTION 'INVALID_DRAFT' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'revision',p_expected_revision,'source',p_source_updated_at,'payload',p_payload));
 prior:=public.ccp_coaching_begin_command('coaching.draft.write',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'DRAFT_SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM public.lesson_recording_drafts WHERE teacher_id=t AND session_id=p_session FOR UPDATE;
 IF coalesce(d.revision,0)<>p_expected_revision THEN RAISE EXCEPTION 'STALE_DRAFT_REVISION' USING ERRCODE='40001'; END IF;
 IF p_payload IS NOT NULL AND NOT public.ccp_lesson_draft_matches(t,p_session,p_source_updated_at,p_payload)
 THEN RAISE EXCEPTION 'STALE_DRAFT_SOURCE' USING ERRCODE='40001'; END IF;
 IF p_payload IS NULL AND d.private_payload IS NULL THEN
  RETURN public.ccp_coaching_finish_command('coaching.draft.write',p_request,h,jsonb_build_object('sessionId',p_session,'revision',coalesce(d.revision,0),'cleared',true));
 END IF;
 INSERT INTO public.lesson_recording_drafts(teacher_id,session_id,revision,source_updated_at,private_payload)
 VALUES(t,p_session,p_expected_revision+1,coalesce(p_source_updated_at,s.updated_at),p_payload)
 ON CONFLICT(teacher_id,session_id) DO UPDATE SET revision=EXCLUDED.revision,source_updated_at=EXCLUDED.source_updated_at,
 private_payload=EXCLUDED.private_payload,updated_at=clock_timestamp() RETURNING * INTO d;
 RETURN public.ccp_coaching_finish_command('coaching.draft.write',p_request,h,jsonb_build_object('sessionId',p_session,'revision',d.revision,'cleared',d.private_payload IS NULL));
END $$;

-- Canonical completion consumes the checkpoint within the same transaction;
-- cancellation preserves its private contents as stale for explicit review.
CREATE FUNCTION public.ccp_lesson_draft_completed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='completed' AND OLD.status IS DISTINCT FROM NEW.status THEN
  UPDATE public.lesson_recording_drafts SET private_payload=NULL,revision=revision+1,
   updated_at=clock_timestamp(),source_updated_at=NEW.updated_at
  WHERE teacher_id=NEW.teacher_id AND session_id=NEW.id AND private_payload IS NOT NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lesson_draft_completed AFTER UPDATE OF status ON public.teaching_sessions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_lesson_draft_completed();

REVOKE ALL ON FUNCTION public.ccp_lesson_draft_shape(jsonb),public.ccp_lesson_draft_matches(uuid,uuid,timestamptz,jsonb),public.ccp_lesson_draft_read(uuid,boolean),public.ccp_lesson_draft_write(uuid,integer,timestamptz,jsonb,uuid,boolean),public.ccp_lesson_draft_completed() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_lesson_draft_read(uuid,boolean),public.ccp_lesson_draft_write(uuid,integer,timestamptz,jsonb,uuid,boolean) TO authenticated;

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
 'session_amendment_events','session_roster_corrections','slot_occurrence_exceptions','student_chess_profile_history',
 'student_rating_snapshots','rating_snapshot_request_claims','teacher_study_chapter_index'
 ]::text[]
$backup_tables$;
REVOKE ALL ON FUNCTION public.ccp_successor_backup_tables() FROM PUBLIC,anon,authenticated,service_role;
