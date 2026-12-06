-- Transactional teaching corrections for the clean candidate schema.
-- Assemble after finance-writers.sql, teaching-writers.sql,
-- scheduling-writers.sql and the baseline lifecycle/material routines.
-- This is source input, not a migration.

-- Removed roster rows retain their exact original membership/financial pins.
-- A removed attendance row is separately retained in the original full-row
-- attendance audit and in the roster correction receipt.
ALTER TABLE public.session_roster_corrections ADD COLUMN removed_participants jsonb NOT NULL DEFAULT '[]'::jsonb
 CHECK(jsonb_typeof(removed_participants)='array');
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.session_roster_corrections FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER coaching_roster_history_immutable BEFORE UPDATE OR DELETE ON public.session_roster_corrections
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();

-- The same-owner student FK alone is not sufficient for historical terms.
-- Every removed participant with immutable terms must have the exact
-- prior roster row in an append-only correction. Validate both ordinary
-- corrections and restore, after the transaction has inserted all evidence.
CREATE FUNCTION public.ccp_coaching_validate_terms_roster()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $terms_roster$
DECLARE t uuid; sid uuid; learner uuid;
BEGIN
 IF TG_OP='DELETE' THEN t:=OLD.teacher_id;sid:=OLD.session_id;learner:=OLD.student_id;
 ELSE t:=NEW.teacher_id;sid:=NEW.session_id;learner:=NEW.student_id; END IF;
 IF learner IS NULL OR public.ccp_successor_recovery_active(t,'erase') OR NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=t) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots f WHERE f.teacher_id=t AND f.session_id=sid AND f.student_id=learner)
 AND NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=sid AND sp.student_id=learner)
 AND NOT EXISTS(SELECT 1 FROM public.session_roster_corrections c CROSS JOIN LATERAL jsonb_array_elements(c.removed_participants) p
   WHERE c.teacher_id=t AND c.session_id=sid AND p->>'teacher_id'=t::text AND p->>'session_id'=sid::text AND p->>'student_id'=learner::text
   AND c.previous_students ? learner::text AND NOT c.corrected_students ? learner::text) THEN
  RAISE EXCEPTION 'FINANCIAL_TERMS_ROSTER_PROVENANCE_REQUIRED' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END;
$terms_roster$;
CREATE CONSTRAINT TRIGGER coaching_terms_roster_provenance AFTER INSERT ON public.session_financial_terms_snapshots
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_terms_roster();
CREATE CONSTRAINT TRIGGER coaching_removed_roster_provenance AFTER DELETE ON public.session_participants
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_terms_roster();
REVOKE ALL ON FUNCTION public.ccp_coaching_validate_terms_roster() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_correct_roster(
 p_session uuid,p_student_ids uuid[],p_expected_revision timestamptz,
 p_request uuid,p_reason text,p_approved boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $roster_correct$
DECLARE
 t uuid:=auth.uid(); h text; prior jsonb; s public.teaching_sessions%ROWTYPE;
 before_ids uuid[]; after_ids uuid[]; removed_ids uuid[]; added_ids uuid[];
 local_day date; receipt jsonb; audit_id uuid;
 removed_marks jsonb; removed_roster jsonb;
BEGIN
 IF p_approved IS DISTINCT FROM true OR p_session IS NULL OR p_expected_revision IS NULL
  OR p_request IS NULL OR p_student_ids IS NULL OR cardinality(p_student_ids) NOT BETWEEN 1 AND 100
  OR array_position(p_student_ids,NULL) IS NOT NULL
  OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 THEN
  RAISE EXCEPTION 'ROSTER_CORRECTION_REQUIRES_APPROVAL' USING ERRCODE='22023';
 END IF;
 after_ids:=ARRAY(SELECT u.id FROM unnest(p_student_ids) AS u(id) ORDER BY u.id);
 IF cardinality(after_ids)<>(SELECT count(DISTINCT u.id) FROM unnest(after_ids) AS u(id)) THEN
  RAISE EXCEPTION 'DUPLICATE_ROSTER_STUDENT' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object(
  'session',p_session,'students',to_jsonb(after_ids),'revision',p_expected_revision,'reason',btrim(p_reason)));
 prior:=public.ccp_coaching_begin_command('coaching.roster.correct',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.updated_at IS DISTINCT FROM p_expected_revision THEN
  RAISE EXCEPTION 'STALE_SESSION_REVISION' USING ERRCODE='23514';
 END IF;
 IF s.status NOT IN ('scheduled','completed','cancelled') THEN
  RAISE EXCEPTION 'ROSTER_CORRECTION_INVALID_SESSION' USING ERRCODE='23514';
 END IF;
 IF s.student_id IS NOT NULL AND NOT s.student_id=ANY(after_ids) THEN
  RAISE EXCEPTION 'PRIVATE_LESSON_STUDENT_REQUIRED' USING ERRCODE='23514';
 END IF;
 local_day:=coalesce(s.slot_occurrence_date,(s.starts_at AT TIME ZONE s.local_timezone)::date);
 SELECT coalesce(array_agg(student_id ORDER BY student_id),'{}'::uuid[]) INTO before_ids
 FROM public.session_participants WHERE teacher_id=t AND session_id=s.id;
 removed_ids:=ARRAY(SELECT u.id FROM unnest(before_ids) AS u(id) WHERE NOT u.id=ANY(after_ids));
 added_ids:=ARRAY(SELECT u.id FROM unnest(after_ids) AS u(id) WHERE NOT u.id=ANY(before_ids));
 IF cardinality(removed_ids)=0 AND cardinality(added_ids)=0 THEN
  RAISE EXCEPTION 'ROSTER_UNCHANGED' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM unnest(after_ids) u(id) WHERE NOT EXISTS(SELECT 1 FROM public.students st WHERE st.teacher_id=t AND st.id=u.id)) THEN
  RAISE EXCEPTION 'ROSTER_STUDENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF EXISTS(
   SELECT 1 FROM unnest(added_ids) AS u(id)
   WHERE NOT EXISTS(SELECT 1 FROM public.students st
    WHERE st.teacher_id=t AND st.id=u.id AND (st.archived_at IS NULL OR (s.status<>'scheduled' AND (st.archived_at AT TIME ZONE s.local_timezone)::date>local_day)))
    OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e
     WHERE e.teacher_id=t AND e.workplace_id=s.workplace_id AND e.student_id=u.id
      AND e.cancelled_at IS NULL AND NOT e.start_date_unknown AND e.starts_on IS NOT NULL AND e.starts_on<=local_day
      AND (e.ends_on IS NULL OR e.ends_on>=local_day))
    OR (s.group_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.group_enrollments ge
      WHERE ge.teacher_id=t AND ge.workplace_id=s.workplace_id
       AND ge.group_id=s.group_id AND ge.student_id=u.id
       AND ge.cancelled_at IS NULL AND NOT ge.start_date_unknown AND ge.starts_on<=local_day
       AND (ge.ends_on IS NULL OR ge.ends_on>=local_day)))
 ) THEN
  RAISE EXCEPTION 'ROSTER_MEMBER_NOT_ELIGIBLE_ON_SESSION_DATE' USING ERRCODE='23514';
 END IF;
 -- Any roster change can affect instructor per-student earnings or a
 -- later threshold calculation. Preserve all posted evidence (even reversed
 -- history); this command never rewrites or implicitly reopens a settlement.
 IF public.ccp_coaching_threshold_history_fenced(s)
   OR EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=t AND f.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.credit_redemptions c WHERE c.teacher_id=t AND c.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.participant_financial_decisions p WHERE p.teacher_id=t AND p.session_id=s.id)
 THEN RAISE EXCEPTION 'ROSTER_FINANCIAL_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
 -- Attendance may be removed only with full audited preservation; other
 -- dependent evidence, exact agreements, and make-ups remain protected.
 IF cardinality(removed_ids)>0 AND (
   EXISTS(SELECT 1 FROM public.teaching_sessions m WHERE m.teacher_id=t AND m.makeup_for_session_id=s.id AND m.makeup_for_student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.compensation_agreements a WHERE a.teacher_id=t AND a.exact_session_id=s.id AND a.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.chess_observations o
    WHERE o.teacher_id=t AND o.session_id=s.id AND o.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.material_links m
    WHERE m.teacher_id=t AND m.session_id=s.id AND m.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.material_teaching_evidence e
    WHERE e.teacher_id=t AND e.session_id=s.id AND e.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.session_notes n
    WHERE n.teacher_id=t AND n.session_id=s.id AND n.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.financial_obligations f
    WHERE f.teacher_id=t AND f.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.credit_redemptions c
    WHERE c.teacher_id=t AND c.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.invoice_items i JOIN public.financial_obligations f ON f.teacher_id=i.teacher_id AND f.id=i.obligation_id
    WHERE i.teacher_id=t AND f.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.session_participants sp
    WHERE sp.teacher_id=t AND sp.session_id=s.id AND sp.student_id=ANY(removed_ids)
     AND sp.current_financial_decision_id IS NOT NULL)
 ) THEN
  RAISE EXCEPTION 'ROSTER_REMOVAL_HAS_DOMAIN_EVIDENCE' USING ERRCODE='23514';
 END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.student_id),'[]'::jsonb) INTO removed_marks FROM public.session_attendance a
  WHERE a.teacher_id=t AND a.session_id=s.id AND a.student_id=ANY(removed_ids);
 SELECT coalesce(jsonb_agg(to_jsonb(sp) ORDER BY sp.student_id),'[]'::jsonb) INTO removed_roster FROM public.session_participants sp
  WHERE sp.teacher_id=t AND sp.session_id=s.id AND sp.student_id=ANY(removed_ids);
 -- Insert audit before removal: both the historic participant and the
 -- original attendance remain reviewable, even with no current mark.
 INSERT INTO public.session_roster_corrections(
  teacher_id,session_id,request_id,previous_students,corrected_students,removed_attendance,removed_participants,reason,created_at)
 VALUES(t,s.id,p_request,to_jsonb(before_ids),to_jsonb(after_ids),removed_marks,removed_roster,btrim(p_reason),clock_timestamp())
 RETURNING id INTO audit_id;
 IF cardinality(removed_ids)>0 THEN
  DELETE FROM public.session_attendance WHERE teacher_id=t AND session_id=s.id AND student_id=ANY(removed_ids);
  DELETE FROM public.session_participants
   WHERE teacher_id=t AND session_id=s.id AND student_id=ANY(removed_ids);
 END IF;
 IF cardinality(added_ids)>0 THEN
  INSERT INTO public.session_participants(teacher_id,session_id,student_id)
   SELECT t,s.id,u.id FROM unnest(added_ids) AS u(id) ORDER BY u.id;
 END IF;
 UPDATE public.teaching_sessions SET updated_at=clock_timestamp()
  WHERE teacher_id=t AND id=s.id RETURNING updated_at INTO s.updated_at;
 -- Newly added historical participants need an explicit review of terms,
 -- not retroactive pricing. Preserve earlier snapshots if re-added; append
 -- a new review only via the dedicated terms review operation.
 -- No new terms snapshot is inferred for an added learner. Native
 -- posting requires a separate explicit terms review.
 receipt:=jsonb_build_object('sessionId',s.id,'updatedAt',s.updated_at,'auditId',audit_id,
  'addedStudentIds',to_jsonb(added_ids),'removedStudentIds',to_jsonb(removed_ids));
 RETURN public.ccp_coaching_finish_command('coaching.roster.correct',p_request,h,receipt);
END;
$roster_correct$;
REVOKE ALL ON FUNCTION public.ccp_coaching_correct_roster(uuid,uuid[],timestamptz,uuid,text,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_correct_roster(uuid,uuid[],timestamptz,uuid,text,boolean)
 TO authenticated;

-- Unmarked is represented by the absence of a current attendance row. A
-- clear appends the deleted row to the canonical attendance audit trigger;
-- it cannot erase that audit or clear a financially settled decision.
CREATE FUNCTION public.ccp_coaching_clear_attendance(
 p_session uuid,p_student uuid,p_expected_session_revision timestamptz,
 p_expected_attendance_revision timestamptz,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $attendance_clear$
DECLARE
 t uuid:=auth.uid(); h text; prior jsonb; s public.teaching_sessions%ROWTYPE;
 a public.session_attendance%ROWTYPE; receipt jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_session IS NULL OR p_student IS NULL
  OR p_expected_session_revision IS NULL OR p_expected_attendance_revision IS NULL OR p_request IS NULL THEN
  RAISE EXCEPTION 'INVALID_ATTENDANCE_CLEAR' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'student',p_student,
  'sessionRevision',p_expected_session_revision,'attendanceRevision',p_expected_attendance_revision));
 prior:=public.ccp_coaching_begin_command('coaching.attendance.clear',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.session_participants
   WHERE teacher_id=t AND session_id=p_session AND student_id=p_student) THEN
  RAISE EXCEPTION 'SESSION_PARTICIPANT_NOT_OWNED' USING ERRCODE='42501';
 END IF;
 IF s.updated_at IS DISTINCT FROM p_expected_session_revision THEN
  RAISE EXCEPTION 'STALE_SESSION_REVISION' USING ERRCODE='23514';
 END IF;
 SELECT * INTO a FROM public.session_attendance
  WHERE teacher_id=t AND session_id=p_session AND student_id=p_student FOR UPDATE;
 IF NOT FOUND OR a.updated_at IS DISTINCT FROM p_expected_attendance_revision THEN
  RAISE EXCEPTION 'STALE_ATTENDANCE_REVISION' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions m
   WHERE m.teacher_id=t AND m.makeup_for_session_id=p_session AND m.makeup_for_student_id=p_student) THEN
  RAISE EXCEPTION 'ATTENDANCE_HAS_MAKEUP' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.session_participants sp
   WHERE sp.teacher_id=t AND sp.session_id=p_session AND sp.student_id=p_student
    AND sp.current_financial_decision_id IS NOT NULL)
  OR EXISTS(SELECT 1 FROM public.financial_obligations f
   WHERE f.teacher_id=t AND f.session_id=p_session
    AND (f.student_id=p_student OR (f.student_id IS NULL AND f.kind IN ('coach_earning','adjustment')))
    AND f.amount_cents>coalesce((SELECT sum(r.amount_cents) FROM public.financial_reversals r
      WHERE r.teacher_id=f.teacher_id AND r.kind='obligation_correction' AND r.obligation_id=f.id),0)) THEN
  RAISE EXCEPTION 'ATTENDANCE_FINANCIAL_CORRECTION_REQUIRED' USING ERRCODE='23514';
 END IF;
 DELETE FROM public.session_attendance
  WHERE teacher_id=t AND session_id=p_session AND student_id=p_student;
 receipt:=jsonb_build_object('sessionId',p_session,'studentId',p_student,'cleared',true,
  'status',NULL,'attendanceRevision',NULL);
 RETURN public.ccp_coaching_finish_command('coaching.attendance.clear',p_request,h,receipt);
END;
$attendance_clear$;
REVOKE ALL ON FUNCTION public.ccp_coaching_clear_attendance(uuid,uuid,timestamptz,timestamptz,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_clear_attendance(uuid,uuid,timestamptz,timestamptz,uuid,boolean)
 TO authenticated;

-- Preserve the cancellation-policy decision on the attendance row, not a
-- later policy lookup. Restore imports remain explicitly unverified.
CREATE FUNCTION public.ccp_coaching_capture_cancellation_snapshot()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $cancel_snapshot$
DECLARE s public.teaching_sessions%ROWTYPE; w public.workplaces%ROWTYPE;
 settings public.teacher_settings%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 IF NEW.status<>'student_cancelled' THEN
  NEW.cancellation_window_hours_snapshot:=NULL;
  NEW.cancellation_session_starts_at_snapshot:=NULL;
  NEW.cancellation_timely_earns_makeup_snapshot:=NULL;
  NEW.cancellation_late_earns_makeup_snapshot:=NULL;
  NEW.cancellation_policy_snapshot_origin:=NULL;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND OLD.status='student_cancelled' THEN
  NEW.cancellation_window_hours_snapshot:=OLD.cancellation_window_hours_snapshot;
  NEW.cancellation_session_starts_at_snapshot:=OLD.cancellation_session_starts_at_snapshot;
  NEW.cancellation_timely_earns_makeup_snapshot:=OLD.cancellation_timely_earns_makeup_snapshot;
  NEW.cancellation_late_earns_makeup_snapshot:=OLD.cancellation_late_earns_makeup_snapshot;
  NEW.cancellation_policy_snapshot_origin:=OLD.cancellation_policy_snapshot_origin;
  RETURN NEW;
 END IF;
 SELECT * INTO s FROM public.teaching_sessions
  WHERE teacher_id=NEW.teacher_id AND id=NEW.session_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'CANCELLATION_SESSION_NOT_FOUND' USING ERRCODE='23503'; END IF;
 IF auth.uid()=NEW.teacher_id AND
   current_setting('ccp.backup_import_teacher',true)=NEW.teacher_id::text THEN
  IF NEW.cancellation_policy_snapshot_origin IS NOT NULL THEN
   NEW.cancellation_policy_snapshot_origin:='restored_unverified';
  ELSE
   NEW.cancellation_window_hours_snapshot:=NULL;
   NEW.cancellation_session_starts_at_snapshot:=NULL;
   NEW.cancellation_timely_earns_makeup_snapshot:=NULL;
   NEW.cancellation_late_earns_makeup_snapshot:=NULL;
  END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=NEW.teacher_id AND id=s.workplace_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'CANCELLATION_POLICY_CONTEXT_NOT_FOUND' USING ERRCODE='23503'; END IF;
 SELECT * INTO settings FROM public.teacher_settings WHERE teacher_id=NEW.teacher_id;
 NEW.cancellation_window_hours_snapshot:=coalesce(w.cancellation_window_hours,settings.cancellation_window_hours,24);
 NEW.cancellation_session_starts_at_snapshot:=s.starts_at;
 NEW.cancellation_timely_earns_makeup_snapshot:=coalesce(settings.timely_cancel_earns_makeup,true);
 NEW.cancellation_late_earns_makeup_snapshot:=coalesce(settings.late_cancel_earns_makeup,false);
 NEW.cancellation_policy_snapshot_origin:='observed';
 RETURN NEW;
END;
$cancel_snapshot$;
REVOKE ALL ON FUNCTION public.ccp_coaching_capture_cancellation_snapshot()
 FROM PUBLIC,anon,authenticated,service_role;
-- The final baseline replaces (does not retain alongside) the old
-- ccp_capture_cancellation_policy_snapshot trigger.
CREATE TRIGGER coaching_capture_cancellation_snapshot
 BEFORE INSERT OR UPDATE ON public.session_attendance
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_capture_cancellation_snapshot();

-- Explicit archived-student recovery. Lifecycle reactivation, any newly
-- required workplace enrollment, canonical session creation and optional
-- completed-session attendance all commit or roll back as one transaction.
CREATE FUNCTION public.ccp_coaching_archived_student_recovery(
 p_workplace uuid,p_student_ids uuid[],p_reactivations jsonb,p_mode text,
 p_title text,p_starts_at timestamptz,p_duration_resolution public.coaching_default_resolution,
 p_duration integer,p_location public.coaching_location,p_attendance jsonb,
 p_observation_changes jsonb,p_request uuid,p_reason text,p_confirmed boolean,
 p_calendar_review jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $archived_recovery$
DECLARE
 t uuid:=auth.uid(); h text; prior jsonb; w public.workplaces%ROWTYPE;
 teacher_zone text; now_at timestamptz; end_at timestamptz;
 teacher_day date; venue_day date; reviewed_local timestamp; instants timestamptz[];
 ids uuid[]; archived_ids uuid[]; reviewed_ids uuid[]:='{}'::uuid[];
 row_value jsonb; normalized jsonb:='[]'::jsonb; v_student uuid;
 student_row public.students%ROWTYPE; expected_revision timestamptz;
 attendance_ids uuid[]:='{}'::uuid[]; attended_count integer:=0;
 session_row public.teaching_sessions%ROWTYPE; close_result jsonb; receipt jsonb;
 child_request uuid; local_day date;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_workplace IS NULL OR p_request IS NULL
  OR p_student_ids IS NULL OR cardinality(p_student_ids) NOT BETWEEN 1 AND 50
  OR array_position(p_student_ids,NULL) IS NOT NULL
  OR p_reactivations IS NULL OR jsonb_typeof(p_reactivations) IS DISTINCT FROM 'array'
  OR p_mode IS NULL OR p_mode NOT IN ('schedule','complete')
  OR p_starts_at IS NULL OR NOT isfinite(p_starts_at)
  OR NOT public.ccp_coaching_duration_default_valid(p_duration_resolution,p_duration)
  OR (p_location IS DISTINCT FROM NULL AND NOT public.ccp_coaching_location_valid(p_location))
  OR length(btrim(coalesce(p_title,''))) NOT BETWEEN 1 AND 160
  OR length(coalesce(p_reason,'')) NOT BETWEEN 8 AND 1000
  OR jsonb_typeof(p_attendance) IS DISTINCT FROM 'array'
  OR jsonb_typeof(p_observation_changes) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'ARCHIVED_RECOVERY_REQUIRES_EXPLICIT_REVIEW' USING ERRCODE='22023';
 END IF;
 ids:=ARRAY(SELECT u.id FROM unnest(p_student_ids) AS u(id) ORDER BY u.id);
 IF cardinality(ids)<>(SELECT count(DISTINCT u.id) FROM unnest(ids) AS u(id)) THEN
  RAISE EXCEPTION 'DUPLICATE_RECOVERY_STUDENT' USING ERRCODE='22023';
 END IF;
 IF (p_observation_changes-ARRAY['lessonNote','actualStart','actualStartOrigin','actualDuration',
   'actualDurationOrigin','actualLocation','actualLocationOrigin','instructorOutcome','instructorOutcomeNote','financialServiceDateBasis'])<>'{}'::jsonb
  OR (p_observation_changes ? 'lessonNote' AND
      (jsonb_typeof(p_observation_changes->'lessonNote') IS DISTINCT FROM 'string'
       OR length(p_observation_changes->>'lessonNote')>10000))
  OR (p_mode='schedule' AND (jsonb_array_length(p_attendance)<>0 OR
      (p_observation_changes-'lessonNote')<>'{}'::jsonb))
  OR (p_mode='schedule' AND p_calendar_review IS NOT NULL)
  OR (p_mode='complete' AND (jsonb_array_length(p_attendance)<>cardinality(ids)
    OR p_duration_resolution IS DISTINCT FROM 'specified'::public.coaching_default_resolution
    OR p_duration IS NULL OR jsonb_typeof(p_calendar_review) IS DISTINCT FROM 'object'
    OR (p_calendar_review-ARRAY['teacherDay','teacherTimezone','venueDay','venueTimezone','localStart','offsetMinutes'])<>'{}'::jsonb
    OR jsonb_typeof(p_calendar_review->'teacherDay') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_calendar_review->'teacherTimezone') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_calendar_review->'venueDay') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_calendar_review->'venueTimezone') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_calendar_review->'localStart') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_calendar_review->'offsetMinutes') IS DISTINCT FROM 'number'
    OR (p_calendar_review->>'offsetMinutes') !~ '^-?[0-9]{1,3}$'
    OR (p_calendar_review->>'offsetMinutes')::integer NOT BETWEEN -840 AND 840)) THEN
  RAISE EXCEPTION 'INVALID_RECOVERY_OUTCOME' USING ERRCODE='22023';
 END IF;
 IF p_mode='complete' THEN
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_attendance) LOOP
   IF jsonb_typeof(row_value) IS DISTINCT FROM 'object'
    OR jsonb_typeof(row_value->'studentId') IS DISTINCT FROM 'string'
    OR jsonb_typeof(row_value->'status') IS DISTINCT FROM 'string'
    OR row_value->>'status' NOT IN ('present','late','excused')
    OR (row_value ? 'note' AND jsonb_typeof(row_value->'note') IS DISTINCT FROM 'string')
    OR (row_value ? 'expectedUpdatedAt' AND jsonb_typeof(row_value->'expectedUpdatedAt') NOT IN ('null','string')) THEN
    RAISE EXCEPTION 'INVALID_RECOVERY_ATTENDANCE' USING ERRCODE='22023';
   END IF;
   v_student:=(row_value->>'studentId')::uuid;
   IF v_student=ANY(attendance_ids) OR NOT v_student=ANY(ids) THEN
    RAISE EXCEPTION 'RECOVERY_ATTENDANCE_ROSTER_MISMATCH' USING ERRCODE='23514';
   END IF;
   attendance_ids:=array_append(attendance_ids,v_student);
   IF row_value->>'status' IN ('present','late') THEN attended_count:=attended_count+1; END IF;
   IF row_value ? 'expectedUpdatedAt' AND row_value->'expectedUpdatedAt'<>'null'::jsonb THEN
    RAISE EXCEPTION 'RECOVERY_ATTENDANCE_ALREADY_MARKED' USING ERRCODE='23514';
   END IF;
   normalized:=normalized||jsonb_build_array(row_value||jsonb_build_object(
    'note',coalesce(row_value->>'note',''),'expectedUpdatedAt',NULL));
  END LOOP;
  IF attended_count=0 OR cardinality(attendance_ids)<>cardinality(ids) THEN
   RAISE EXCEPTION 'COMPLETED_RECOVERY_NEEDS_ATTENDED_LEARNER' USING ERRCODE='23514';
  END IF;
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('workplace',p_workplace,'students',to_jsonb(ids),
  'reactivations',p_reactivations,'mode',p_mode,'title',btrim(p_title),'startsAt',p_starts_at,
  'durationResolution',p_duration_resolution,'duration',p_duration,'location',to_jsonb(p_location),
  'attendance',normalized,'observations',p_observation_changes,'calendarReview',p_calendar_review,'reason',btrim(p_reason)));
 prior:=public.ccp_coaching_begin_command('coaching.student.archivedRecovery',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=p_workplace AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'WORKPLACE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=w.timezone) THEN
  RAISE EXCEPTION 'INVALID_WORKPLACE_TIMEZONE' USING ERRCODE='22023';
 END IF;
 SELECT timezone INTO teacher_zone FROM public.teacher_settings WHERE teacher_id=t FOR SHARE;
 -- Match the application and teacher_settings column default for new
 -- coaches who have never persisted settings. An invalid saved timezone
 -- remains an error; an absent settings row is not an invalid timezone.
 teacher_zone:=coalesce(teacher_zone,'America/Chicago');
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=teacher_zone) THEN
  RAISE EXCEPTION 'RECOVERY_CALENDAR_UNAVAILABLE' USING ERRCODE='23514';
 END IF;
 now_at:=clock_timestamp();
 teacher_day:=(now_at AT TIME ZONE teacher_zone)::date;
 venue_day:=(now_at AT TIME ZONE w.timezone)::date;
 IF p_mode='schedule' THEN
  IF p_starts_at<=now_at THEN RAISE EXCEPTION 'RECOVERY_SESSION_MUST_BE_FUTURE' USING ERRCODE='23514'; END IF;
 ELSE
  end_at:=p_starts_at+p_duration*interval '1 minute';
  IF (p_calendar_review->>'teacherDay',p_calendar_review->>'teacherTimezone',
      p_calendar_review->>'venueDay',p_calendar_review->>'venueTimezone')
   IS DISTINCT FROM (teacher_day::text,teacher_zone,venue_day::text,w.timezone) THEN
   RAISE EXCEPTION 'COMPLETED_RECOVERY_PREVIEW_CHANGED' USING ERRCODE='23505';
  END IF;
  reviewed_local:=(p_calendar_review->>'localStart')::timestamp;
  IF NOT isfinite(reviewed_local) THEN
   RAISE EXCEPTION 'COMPLETED_RECOVERY_UNREVIEWED_LOCAL_TIME' USING ERRCODE='22023'; END IF;
  instants:=public.ccp_canonical_wall_instants(reviewed_local,w.timezone);
  IF cardinality(instants)<>1 OR instants[1] IS DISTINCT FROM p_starts_at
   OR reviewed_local-(p_starts_at AT TIME ZONE 'UTC') IS DISTINCT FROM
       make_interval(mins=>(p_calendar_review->>'offsetMinutes')::integer)
   OR cardinality(public.ccp_canonical_wall_instants(end_at AT TIME ZONE w.timezone,w.timezone))<>1
   OR extract(epoch FROM ((end_at AT TIME ZONE w.timezone)-reviewed_local))<>p_duration*60 THEN
   RAISE EXCEPTION 'COMPLETED_RECOVERY_UNREVIEWED_LOCAL_TIME' USING ERRCODE='22023';
  END IF;
  IF end_at>now_at OR (p_starts_at AT TIME ZONE w.timezone)::date<>
    (now_at AT TIME ZONE w.timezone)::date OR (end_at AT TIME ZONE w.timezone)::date<>
    (now_at AT TIME ZONE w.timezone)::date OR (p_starts_at AT TIME ZONE teacher_zone)::date<>
    (now_at AT TIME ZONE teacher_zone)::date OR (end_at AT TIME ZONE teacher_zone)::date<>
    (now_at AT TIME ZONE teacher_zone)::date THEN
   RAISE EXCEPTION 'COMPLETED_RECOVERY_SAME_DAY_ONLY' USING ERRCODE='23514';
  END IF;
  IF EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=t
    AND s.status IN ('scheduled','completed')
    AND tstzrange(s.starts_at,s.starts_at+s.duration_minutes*interval '1 minute','[)')
     && tstzrange(p_starts_at,end_at,'[)')) THEN
   RAISE EXCEPTION 'COMPLETED_RECOVERY_SCHEDULE_OVERLAP' USING ERRCODE='23P01';
  END IF;
 END IF;
 local_day:=(p_starts_at AT TIME ZONE w.timezone)::date;
 PERFORM 1 FROM public.students WHERE teacher_id=t AND id=ANY(ids) ORDER BY id FOR UPDATE;
 IF (SELECT count(*) FROM public.students WHERE teacher_id=t AND id=ANY(ids))<>cardinality(ids) THEN
  RAISE EXCEPTION 'RECOVERY_STUDENT_NOT_OWNED' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO archived_ids
 FROM public.students WHERE teacher_id=t AND id=ANY(ids) AND archived_at IS NOT NULL;
 IF cardinality(archived_ids)=0 OR jsonb_array_length(p_reactivations)<>cardinality(archived_ids) THEN
  RAISE EXCEPTION 'RECOVERY_REQUIRES_EXACT_ARCHIVED_STUDENT_REVIEW' USING ERRCODE='23514';
 END IF;
 IF p_mode='complete' AND cardinality(ids)>1 AND cardinality(archived_ids)=cardinality(ids) THEN
  RAISE EXCEPTION 'COMPLETED_RECOVERY_REQUIRES_MIXED_ROSTER' USING ERRCODE='22023'; END IF;
 FOR row_value IN SELECT value FROM jsonb_array_elements(p_reactivations) LOOP
  IF jsonb_typeof(row_value) IS DISTINCT FROM 'object'
   OR (row_value-ARRAY['studentId','expectedUpdatedAt'])<>'{}'::jsonb
   OR jsonb_typeof(row_value->'studentId') IS DISTINCT FROM 'string'
   OR jsonb_typeof(row_value->'expectedUpdatedAt') IS DISTINCT FROM 'string' THEN
   RAISE EXCEPTION 'INVALID_REACTIVATION_REVIEW' USING ERRCODE='22023';
  END IF;
  v_student:=(row_value->>'studentId')::uuid;
  expected_revision:=(row_value->>'expectedUpdatedAt')::timestamptz;
  IF v_student<>ALL(archived_ids) OR v_student=ANY(reviewed_ids) OR NOT isfinite(expected_revision) THEN
   RAISE EXCEPTION 'UNREVIEWED_REACTIVATION' USING ERRCODE='22023';
  END IF;
  SELECT * INTO student_row FROM public.students WHERE teacher_id=t AND id=v_student;
  IF student_row.archived_at IS NULL OR student_row.updated_at IS DISTINCT FROM expected_revision THEN
   RAISE EXCEPTION 'LIFECYCLE_REVISION_CONFLICT' USING ERRCODE='23505';
  END IF;
  IF p_mode='complete' AND p_starts_at<student_row.archived_at THEN
   RAISE EXCEPTION 'COMPLETED_RECOVERY_PRE_ARCHIVE_HISTORY' USING ERRCODE='23514';
  END IF;
  IF p_mode='complete' AND NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e
   WHERE e.teacher_id=t AND e.student_id=student_row.id AND e.workplace_id=p_workplace
    AND e.cancelled_at IS NULL AND e.starts_on IS NOT NULL
    AND e.starts_on<=(student_row.archived_at AT TIME ZONE teacher_zone)::date
    AND e.ends_on IS NOT NULL AND e.ends_on<=teacher_day) THEN
   RAISE EXCEPTION 'WORKPLACE_NOT_PREVIOUSLY_VERIFIED' USING ERRCODE='42501'; END IF;
  reviewed_ids:=array_append(reviewed_ids,v_student);
 END LOOP;
 IF ARRAY(SELECT u.id FROM unnest(reviewed_ids) AS u(id) ORDER BY u.id) IS DISTINCT FROM archived_ids THEN
  RAISE EXCEPTION 'RECOVERY_REACTIVATION_SET_MISMATCH' USING ERRCODE='23514';
 END IF;
 FOR v_student IN SELECT unnest(ids) LOOP
  IF NOT v_student=ANY(archived_ids) AND NOT EXISTS(
   SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=t AND e.workplace_id=p_workplace
    AND e.student_id=v_student AND e.cancelled_at IS NULL
    AND (e.starts_on IS NULL OR e.starts_on<=local_day) AND (e.ends_on IS NULL OR e.ends_on>=local_day)) THEN
   RAISE EXCEPTION 'ACTIVE_RECOVERY_STUDENT_NOT_ENROLLED' USING ERRCODE='23514';
  END IF;
 END LOOP;
 FOR row_value IN SELECT value FROM jsonb_array_elements(p_reactivations)
  ORDER BY (value->>'studentId')::uuid LOOP
  child_request:=md5(p_request::text||':reactivate:'||(row_value->>'studentId'))::uuid;
  PERFORM public.ccp_student_lifecycle_commit((row_value->>'studentId')::uuid,'reactivate',
   (row_value->>'expectedUpdatedAt')::timestamptz,ARRAY[p_workplace],child_request,btrim(p_reason),true);
 END LOOP;
 IF cardinality(ids)=1 THEN
  session_row:=public.ccp_coaching_create_schedule_session(t,p_workplace,ids[1],NULL,NULL,NULL,NULL,
   p_starts_at,btrim(p_title),p_location,p_duration_resolution,p_duration,p_request);
 ELSE
  session_row:=public.ccp_coaching_create_schedule_session(t,p_workplace,NULL,NULL,ids,NULL,NULL,
   p_starts_at,btrim(p_title),p_location,p_duration_resolution,p_duration,p_request);
 END IF;
 IF p_mode='schedule' AND p_observation_changes ? 'lessonNote' THEN
  UPDATE public.teaching_sessions SET lesson_note=p_observation_changes->>'lessonNote',updated_at=clock_timestamp()
   WHERE teacher_id=t AND id=session_row.id RETURNING * INTO session_row;
 END IF;
 IF p_mode='complete' THEN
  close_result:=public.ccp_coaching_commit_lesson_observations(session_row.id,session_row.updated_at,
   p_observation_changes||jsonb_build_object('status','completed'),normalized,gen_random_uuid(),true);
  SELECT * INTO STRICT session_row FROM public.teaching_sessions
   WHERE teacher_id=t AND id=session_row.id;
  IF (clock_timestamp() AT TIME ZONE teacher_zone)::date<>teacher_day OR
     (clock_timestamp() AT TIME ZONE w.timezone)::date<>venue_day THEN
   RAISE EXCEPTION 'COMPLETED_RECOVERY_PREVIEW_CHANGED' USING ERRCODE='23505'; END IF;
 END IF;
 receipt:=jsonb_build_object('session',to_jsonb(session_row),'mode',p_mode,
  'reactivatedStudentIds',to_jsonb(archived_ids),'attendance',CASE WHEN p_mode='complete' THEN normalized ELSE NULL END,
  'creditPolicy','existing_entitlements_retained_no_automatic_spend_or_expiry_change',
  'oneTransaction',true,'close',close_result,'calendarReview',p_calendar_review);
 RETURN public.ccp_coaching_finish_command('coaching.student.archivedRecovery',p_request,h,receipt);
END;
$archived_recovery$;
REVOKE ALL ON FUNCTION public.ccp_coaching_archived_student_recovery(
 uuid,uuid[],jsonb,text,text,timestamptz,public.coaching_default_resolution,integer,
 public.coaching_location,jsonb,jsonb,uuid,text,boolean,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_archived_student_recovery(
 uuid,uuid[],jsonb,text,text,timestamptz,public.coaching_default_resolution,integer,
 public.coaching_location,jsonb,jsonb,uuid,text,boolean,jsonb)
 TO authenticated;

-- Combined close and explicitly reviewed material-content revision.
-- Any failure rolls back the lesson, attendance, and all material evidence.
CREATE FUNCTION public.ccp_coaching_daily_complete_with_material(
 p_session uuid,p_workplace uuid,p_context_workplace uuid,p_expected_revision timestamptz,
 p_lesson_note text,p_attendance jsonb,p_material uuid,p_material_revision bigint,
 p_taught_students uuid[],p_occurred_on date,p_request uuid,p_confirmed boolean,
 p_content_revision bigint,p_instructor_observation jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $daily_material$
DECLARE
 t uuid:=auth.uid(); h text; prior jsonb; selected_workplace uuid;
 s public.teaching_sessions%ROWTYPE; material_revision bigint; content_revision bigint;
 item jsonb; student uuid; seen uuid[]:=ARRAY[]::uuid[];
 normalized jsonb:='[]'::jsonb; close_result jsonb; receipt jsonb;
 link_id uuid; evidence_id uuid; evidence_ids uuid[]:=ARRAY[]::uuid[];
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_session IS NULL OR p_workplace IS NULL
  OR p_expected_revision IS NULL OR p_request IS NULL OR p_material IS NULL
  OR coalesce(p_material_revision,0)<1 OR coalesce(p_content_revision,0)<1 OR p_occurred_on IS NULL
  OR jsonb_typeof(p_instructor_observation) IS DISTINCT FROM 'object'
  OR (p_instructor_observation-ARRAY['instructorOutcome','instructorOutcomeNote'])<>'{}'::jsonb
  OR (p_instructor_observation ? 'instructorOutcome')<>(p_instructor_observation ? 'instructorOutcomeNote')
  OR p_lesson_note IS NOT NULL AND length(p_lesson_note)>10000
  OR jsonb_typeof(p_attendance) IS DISTINCT FROM 'array'
  OR p_taught_students IS NULL OR cardinality(p_taught_students) NOT BETWEEN 1 AND 50
  OR array_position(p_taught_students,NULL) IS NOT NULL
  OR cardinality(p_taught_students)<>(SELECT count(DISTINCT x) FROM unnest(p_taught_students) x) THEN
  RAISE EXCEPTION 'INVALID_DAILY_MATERIAL_CLOSE' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_attendance) NOT BETWEEN 1 AND 50 THEN
  RAISE EXCEPTION 'INVALID_DAILY_ATTENDANCE_ROSTER' USING ERRCODE='22023';
 END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_attendance) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object'
   OR jsonb_typeof(item->'studentId') IS DISTINCT FROM 'string'
   OR jsonb_typeof(item->'status') IS DISTINCT FROM 'string'
   OR item->>'status' NOT IN ('present','late','absent','excused')
   OR (item ? 'note' AND jsonb_typeof(item->'note') IS DISTINCT FROM 'string')
   OR (item ? 'expectedUpdatedAt' AND jsonb_typeof(item->'expectedUpdatedAt') NOT IN ('null','string')) THEN
   RAISE EXCEPTION 'INVALID_DAILY_ATTENDANCE_ROW' USING ERRCODE='22023';
  END IF;
  student:=(item->>'studentId')::uuid;
  IF student=ANY(seen) THEN RAISE EXCEPTION 'DUPLICATE_DAILY_ATTENDANCE' USING ERRCODE='22023'; END IF;
  seen:=array_append(seen,student);
  IF NOT (item ? 'expectedUpdatedAt') THEN
   RAISE EXCEPTION 'DAILY_CLOSE_REQUIRES_ATTENDANCE_REVISION' USING ERRCODE='23514';
  END IF;
  -- The shared lesson writer checks each exact reviewed revision, including
  -- null for a genuinely unmarked participant. Do not erase prior observations.
  normalized:=normalized||jsonb_build_array(item||jsonb_build_object(
   'note',coalesce(item->>'note','')));
 END LOOP;
 IF EXISTS(SELECT 1 FROM unnest(p_taught_students) AS u(id) WHERE NOT u.id=ANY(seen)
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(normalized) AS a(value)
    WHERE (a.value->>'studentId')::uuid=u.id AND a.value->>'status' IN ('present','late'))) THEN
  RAISE EXCEPTION 'MATERIAL_EVIDENCE_REQUIRES_ATTENDEE' USING ERRCODE='23514';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'workplace',p_workplace,
  'contextWorkplace',p_context_workplace,'revision',p_expected_revision,'lessonNote',p_lesson_note,
  'attendance',normalized,'material',p_material,'materialRevision',p_material_revision,
  'taughtStudents',p_taught_students,'occurredOn',p_occurred_on,
  'contentRevision',p_content_revision,'instructorObservation',p_instructor_observation));
 prior:=public.ccp_coaching_begin_command('coaching.daily.completeWithMaterial',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT selected_workplace_id INTO selected_workplace FROM public.teachers
  WHERE id=t FOR UPDATE;
 IF NOT FOUND OR selected_workplace IS DISTINCT FROM p_context_workplace THEN
  RAISE EXCEPTION 'STALE_WORKPLACE_CONTEXT' USING ERRCODE='23505';
 END IF;
 IF selected_workplace IS NOT NULL AND (selected_workplace<>p_workplace OR NOT EXISTS(
  SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=selected_workplace AND archived_at IS NULL)) THEN
  RAISE EXCEPTION 'STALE_WORKPLACE_CONTEXT' USING ERRCODE='23505';
 END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session
  AND workplace_id=p_workplace FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.status<>'scheduled' OR s.starts_at+s.duration_minutes*interval '1 minute'>clock_timestamp()
  OR s.updated_at IS DISTINCT FROM p_expected_revision THEN
  RAISE EXCEPTION 'DAILY_LESSON_NOT_ACTIONABLE' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.session_attendance WHERE teacher_id=t AND session_id=p_session
  AND status IN ('student_cancelled','teacher_cancelled')) THEN
  RAISE EXCEPTION 'LESSON_CANCELLATION_REVIEW_REQUIRED' USING ERRCODE='23514';
 END IF;
 BEGIN
  SELECT revision,current_content_revision INTO material_revision,content_revision FROM public.learning_materials
   WHERE teacher_id=t AND id=p_material AND archived_at IS NULL FOR SHARE NOWAIT;
 EXCEPTION WHEN lock_not_available THEN
  RAISE EXCEPTION 'DAILY_MATERIAL_REVIEW_BUSY' USING ERRCODE='55P03';
 END;
 IF NOT FOUND THEN RAISE EXCEPTION 'MATERIAL_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF material_revision IS DISTINCT FROM p_material_revision OR content_revision IS DISTINCT FROM p_content_revision THEN
  RAISE EXCEPTION 'STALE_DAILY_MATERIAL_REVISION' USING ERRCODE='23505';
 END IF;
 -- This workflow reviews the originally booked lesson day. It must not
 -- silently relabel a historical lesson or infer an actual delivery date.
 IF (s.starts_at AT TIME ZONE s.local_timezone)::date IS DISTINCT FROM p_occurred_on THEN
  RAISE EXCEPTION 'MATERIAL_DATE_MISMATCH' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.material_links WHERE teacher_id=t AND session_id=p_session
   AND material_id=p_material AND student_id IS NULL) THEN
  RAISE EXCEPTION 'MATERIAL_ALREADY_LINKED' USING ERRCODE='23505'; END IF;
 close_result:=public.ccp_coaching_commit_lesson_observations(
  p_session,p_expected_revision,
  (CASE WHEN p_lesson_note IS NULL THEN jsonb_build_object('status','completed')
       ELSE jsonb_build_object('status','completed','lessonNote',p_lesson_note) END)||p_instructor_observation,
  normalized,gen_random_uuid(),true);
 -- The teacher confirms the exact current content was used, even when
 -- recording a past lesson. An explicit revision is distinct from an
 -- automatic retrospective inference by the reference trigger.
 INSERT INTO public.material_links(teacher_id,material_id,session_id,request_id,material_content_revision,content_revision_origin)
 VALUES(t,p_material,p_session,md5(p_request::text||':material-link')::uuid,p_content_revision,'pinned')
 RETURNING id INTO link_id;
 FOR student IN SELECT id FROM unnest(p_taught_students) AS u(id) ORDER BY id LOOP
  INSERT INTO public.material_teaching_evidence(teacher_id,student_id,workplace_id,session_id,material_id,
   stage,occurred_on,note,request_id,material_content_revision,content_revision_origin)
  VALUES(t,student,p_workplace,p_session,p_material,'taught',p_occurred_on,'',
   md5(p_request::text||':material-evidence:'||student::text)::uuid,p_content_revision,'pinned')
  RETURNING id INTO evidence_id;
  evidence_ids:=array_append(evidence_ids,evidence_id);
 END LOOP;
 receipt:=jsonb_build_object('sessionId',p_session,'workplaceId',p_workplace,'status','completed',
  'attendanceCount',jsonb_array_length(normalized),'materialId',p_material,
  'materialRevision',p_material_revision,'contentRevision',p_content_revision,'linkId',link_id,
  'evidenceIds',to_jsonb(evidence_ids),'oneTransaction',true,'inferredMastery',false,
  'instructorOutcome',close_result->'session'->>'instructor_outcome',
  'instructorOutcomeNote',close_result->'session'->>'instructor_outcome_note');
 RETURN public.ccp_coaching_finish_command('coaching.daily.completeWithMaterial',p_request,h,receipt);
END;
$daily_material$;
REVOKE ALL ON FUNCTION public.ccp_coaching_daily_complete_with_material(
 uuid,uuid,uuid,timestamptz,text,jsonb,uuid,bigint,uuid[],date,uuid,boolean,bigint,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_daily_complete_with_material(
 uuid,uuid,uuid,timestamptz,text,jsonb,uuid,bigint,uuid[],date,uuid,boolean,bigint,jsonb)
 TO authenticated;

-- Scoped contact cancellation is implemented separately in portal-cancellation.sql.

-- Explicit, revision-checked reschedule of a materialized future session.
-- The frozen roster and original series/date identity never change.
CREATE FUNCTION public.ccp_coaching_session_schedule_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $session_schedule_guard$
BEGIN
 IF TG_OP='UPDATE' AND
  (NEW.teacher_id,NEW.workplace_id,NEW.student_id,NEW.group_id,NEW.roster_mode,
   NEW.slot_id,NEW.source_series_id,NEW.slot_occurrence_date)
   IS DISTINCT FROM
  (OLD.teacher_id,OLD.workplace_id,OLD.student_id,OLD.group_id,OLD.roster_mode,
   OLD.slot_id,OLD.source_series_id,OLD.slot_occurrence_date) THEN
  RAISE EXCEPTION 'SESSION_OCCURRENCE_IDENTITY_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND
  (NEW.starts_at,NEW.duration_minutes,NEW.local_timezone,NEW.planned_location,
   NEW.planned_location_source,NEW.planned_location_source_id,NEW.planned_location_source_revision,
   NEW.planned_duration_source,NEW.planned_duration_source_id,NEW.planned_duration_source_revision,
   NEW.rescheduled_from_date)
   IS DISTINCT FROM
  (OLD.starts_at,OLD.duration_minutes,OLD.local_timezone,OLD.planned_location,
   OLD.planned_location_source,OLD.planned_location_source_id,OLD.planned_location_source_revision,
   OLD.planned_duration_source,OLD.planned_duration_source_id,OLD.planned_duration_source_revision,
   OLD.rescheduled_from_date) THEN
  IF current_setting('ccp.reviewed_reschedule_session',true) IS DISTINCT FROM NEW.id::text
   OR OLD.status<>'scheduled' OR NEW.status<>'scheduled'
   OR OLD.starts_at<=clock_timestamp() OR NEW.starts_at<=clock_timestamp() THEN
   RAISE EXCEPTION 'SESSION_RESCHEDULE_REVIEW_REQUIRED' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END;
$session_schedule_guard$;
REVOKE ALL ON FUNCTION public.ccp_coaching_session_schedule_guard()
 FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER coaching_session_schedule_guard
 BEFORE UPDATE OF starts_at,duration_minutes,local_timezone,planned_location,
  planned_location_source,planned_location_source_id,planned_location_source_revision,
  planned_duration_source,planned_duration_source_id,planned_duration_source_revision,
  rescheduled_from_date,slot_id,source_series_id,slot_occurrence_date
 ON public.teaching_sessions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_session_schedule_guard();
-- Replace the legacy schedule guard in the assembled baseline; retaining
-- both would apply the obsolete boolean-location contract.

CREATE FUNCTION public.ccp_coaching_reschedule_scheduled_session(
 p_session uuid,p_expected_revision timestamptz,p_new_start timestamptz,
 p_reviewed_local_start timestamp,p_reviewed_offset_minutes integer,
 p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,
 p_duration integer,p_reason text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $reviewed_reschedule$
DECLARE
 t uuid:=auth.uid(); h text; prior jsonb; s public.teaching_sessions%ROWTYPE;
 w public.workplaces%ROWTYPE; ctx record; target_day date; target_offset integer;
 learner uuid; receipt jsonb; new_revision timestamptz;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_session IS NULL OR p_expected_revision IS NULL
  OR p_new_start IS NULL OR NOT isfinite(p_new_start)
  OR p_reviewed_local_start IS NULL OR NOT isfinite(p_reviewed_local_start)
  OR p_reviewed_offset_minutes NOT BETWEEN -840 AND 840
  OR NOT public.ccp_coaching_duration_default_valid(p_duration_resolution,p_duration)
  OR (p_location IS DISTINCT FROM NULL AND NOT public.ccp_coaching_location_valid(p_location))
  OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 OR p_request IS NULL THEN
  RAISE EXCEPTION 'RESCHEDULE_REQUIRES_EXPLICIT_REVIEW' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'revision',p_expected_revision,
  'newStart',p_new_start,'localStart',p_reviewed_local_start,'offset',p_reviewed_offset_minutes,
  'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,
  'duration',p_duration,'reason',btrim(p_reason)));
 prior:=public.ccp_coaching_begin_command('coaching.session.reschedule',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF p_new_start<=clock_timestamp() THEN RAISE EXCEPTION 'RESCHEDULE_REQUIRES_FUTURE_START' USING ERRCODE='23514'; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.updated_at IS DISTINCT FROM p_expected_revision OR s.status<>'scheduled'
  OR s.starts_at<=clock_timestamp() THEN
  RAISE EXCEPTION 'STALE_OR_NONRESCHEDULABLE_SESSION' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.session_attendance WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.ccp_session_attendance_audit WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.session_notes WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.ccp_session_note_audit WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.ccp_delivery_outbox WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.invoice_items i JOIN public.financial_obligations f ON f.teacher_id=i.teacher_id AND f.id=i.obligation_id WHERE i.teacher_id=t AND f.session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.financial_obligations WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.credit_redemptions WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.chess_observations WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.material_teaching_evidence WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.material_links WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.session_roster_corrections WHERE teacher_id=t AND session_id=s.id)
  OR EXISTS(SELECT 1 FROM public.teaching_sessions m WHERE m.teacher_id=t AND m.makeup_for_session_id=s.id) THEN
  RAISE EXCEPTION 'RESCHEDULE_HAS_DOMAIN_EVIDENCE' USING ERRCODE='23514';
 END IF;
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=s.workplace_id AND archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'WORKPLACE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=w.timezone) THEN
  RAISE EXCEPTION 'INVALID_WORKPLACE_TIMEZONE' USING ERRCODE='22023';
 END IF;
 target_day:=(p_new_start AT TIME ZONE w.timezone)::date;
 target_offset:=round(extract(epoch FROM
  ((p_new_start AT TIME ZONE w.timezone)-(p_new_start AT TIME ZONE 'UTC')))/60)::integer;
 IF p_reviewed_local_start IS DISTINCT FROM (p_new_start AT TIME ZONE w.timezone)
  OR p_reviewed_offset_minutes IS DISTINCT FROM target_offset THEN
  RAISE EXCEPTION 'RESCHEDULE_REVIEWED_LOCAL_TIME_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF s.roster_mode='ad_hoc' THEN
  FOR learner IN SELECT student_id FROM public.session_participants
   WHERE teacher_id=t AND session_id=s.id ORDER BY student_id LOOP
   PERFORM public.ccp_coaching_validate_schedule_scope(t,s.workplace_id,learner,NULL,target_day);
  END LOOP;
 ELSE
  PERFORM public.ccp_coaching_validate_schedule_scope(t,s.workplace_id,s.student_id,s.group_id,target_day);
 END IF;
 SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(t,s.workplace_id,s.student_id,s.group_id,
  s.slot_id,target_day,p_location,p_duration_resolution,p_duration,30);
 PERFORM public.ccp_coaching_assert_schedule_clear(t,s.id,s.source_series_id,s.slot_occurrence_date,
  p_new_start,ctx.duration_minutes);
 PERFORM set_config('ccp.reviewed_reschedule_session',s.id::text,true);
 UPDATE public.teaching_sessions SET starts_at=p_new_start,duration_minutes=ctx.duration_minutes,
  local_timezone=w.timezone,planned_location=ctx.location,
  planned_location_source=ctx.location_source,planned_location_source_id=ctx.location_source_id,
  planned_location_source_revision=ctx.location_source_revision,
  planned_duration_source=ctx.duration_source,planned_duration_source_id=ctx.duration_source_id,
  planned_duration_source_revision=ctx.duration_source_revision,
  rescheduled_from_date=coalesce(rescheduled_from_date,
   CASE WHEN (s.starts_at AT TIME ZONE s.local_timezone)::date<>target_day
    THEN (s.starts_at AT TIME ZONE s.local_timezone)::date END),
  updated_at=clock_timestamp()
 WHERE teacher_id=t AND id=s.id RETURNING updated_at INTO new_revision;
 receipt:=jsonb_build_object('sessionId',s.id,'startsAt',p_new_start,
  'durationMinutes',ctx.duration_minutes,'plannedLocation',to_jsonb(ctx.location),
  'updatedAt',new_revision,'preservedRoster',true,'reason',btrim(p_reason));
 RETURN public.ccp_coaching_finish_command('coaching.session.reschedule',p_request,h,receipt);
END;
$reviewed_reschedule$;
REVOKE ALL ON FUNCTION public.ccp_coaching_reschedule_scheduled_session(
 uuid,timestamptz,timestamptz,timestamp,integer,public.coaching_location,
 public.coaching_default_resolution,integer,text,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_reschedule_scheduled_session(
 uuid,timestamptz,timestamptz,timestamp,integer,public.coaching_location,
 public.coaching_default_resolution,integer,text,uuid,boolean)
 TO authenticated;


-- One completed ad-hoc group: freeze the exact owner roster, capture the
-- explicit observations, snapshot terms, and commit a single request receipt.
-- No inferred delivery mode, actual duration, mastery, or financial posting.
CREATE FUNCTION public.ccp_coaching_capture_completed_group(
 p_workplace uuid,p_student_ids uuid[],p_start timestamptz,p_title text,
 p_location public.coaching_location,p_duration integer,p_lesson_note text,
 p_attendance jsonb,p_observation_changes jsonb,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $completed_group$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; s public.teaching_sessions%ROWTYPE;
 closed jsonb; ids uuid[];
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_student_ids IS NULL
  OR cardinality(p_student_ids) NOT BETWEEN 2 AND 50
  OR array_position(p_student_ids,NULL) IS NOT NULL
  OR cardinality(p_student_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_student_ids) x)
  OR p_lesson_note IS NULL OR length(p_lesson_note)>10000
  OR p_duration IS NULL OR p_duration NOT BETWEEN 15 AND 480
  OR jsonb_typeof(p_attendance) IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_attendance)<>cardinality(p_student_ids)
  OR jsonb_typeof(p_observation_changes) IS DISTINCT FROM 'object'
  OR (p_observation_changes-ARRAY['actualStart','actualStartOrigin','actualDuration',
    'actualDurationOrigin','actualLocation','actualLocationOrigin','instructorOutcome','instructorOutcomeNote','financialServiceDateBasis'])<>'{}'::jsonb THEN
  RAISE EXCEPTION 'INVALID_COMPLETED_GROUP_REVIEW' USING ERRCODE='22023';
 END IF;
 ids:=ARRAY(SELECT x FROM unnest(p_student_ids) x ORDER BY x);
 h:=public.ccp_coaching_command_hash(jsonb_build_object('workplace',p_workplace,
  'students',ids,'start',p_start,'title',p_title,'location',to_jsonb(p_location),
  'duration',p_duration,'note',p_lesson_note,'attendance',p_attendance,
  'observations',p_observation_changes));
 prior:=public.ccp_coaching_begin_command('coaching.session.captureCompletedGroup',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions sess
   WHERE sess.teacher_id=t AND sess.status='completed'
    AND sess.starts_at<p_start+make_interval(mins=>p_duration)
    AND sess.starts_at+make_interval(mins=>sess.duration_minutes)>p_start
    AND EXISTS(SELECT 1 FROM public.agent_tool_receipts rr
      WHERE rr.teacher_id=t AND rr.operation='coaching.student.archivedRecovery'
       AND rr.receipt->>'mode'='complete' AND rr.receipt->'session'->>'id'=sess.id::text)) THEN
  RAISE EXCEPTION 'COMPLETED_ARCHIVED_RECOVERY_SCHEDULE_OVERLAP' USING ERRCODE='23P01';
 END IF;
 s:=public.ccp_coaching_create_schedule_session(t,p_workplace,NULL,NULL,ids,NULL,NULL,p_start,
  p_title,p_location,'specified',p_duration,p_request);
 closed:=public.ccp_coaching_commit_lesson_observations(s.id,s.updated_at,
  p_observation_changes||jsonb_build_object('status','completed','lessonNote',p_lesson_note),
  p_attendance,gen_random_uuid(),true);
 RETURN public.ccp_coaching_finish_command('coaching.session.captureCompletedGroup',p_request,h,
  jsonb_build_object('session',closed->'session','attendance',closed->'attendance','oneTransaction',true));
END;
$completed_group$;
REVOKE ALL ON FUNCTION public.ccp_coaching_capture_completed_group(
 uuid,uuid[],timestamptz,text,public.coaching_location,integer,text,jsonb,jsonb,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_capture_completed_group(
 uuid,uuid[],timestamptz,text,public.coaching_location,integer,text,jsonb,jsonb,uuid,boolean)
 TO authenticated;
