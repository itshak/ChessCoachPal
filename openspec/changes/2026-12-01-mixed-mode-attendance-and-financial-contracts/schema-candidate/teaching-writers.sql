-- Canonical lesson closure and observed attendance. The ordinary write
-- path accepts honest unknown values; it cannot fabricate restored evidence
-- or rewrite an already settled financial decision.
-- The baseline must retain its canonical cancellation-policy snapshot and
-- makeup eligibility triggers, adapted to the new row shape.

-- A close-time selection of immutable effective terms is independent of
-- whether a financial obligation has been approved/posted. A null version
-- records unknown terms, not an unpaid or waived arrangement.
CREATE TABLE public.session_financial_terms_snapshots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 session_id uuid NOT NULL,
 student_id uuid,
 role public.coaching_agreement_role NOT NULL,
 version_id uuid,
 billing_account_id uuid,
 service_on date NOT NULL,
 review_revision bigint NOT NULL CHECK(review_revision>=1),
 request_id uuid NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,teacher_id),
 UNIQUE NULLS NOT DISTINCT(teacher_id,session_id,student_id,role,review_revision),
 FOREIGN KEY(session_id,teacher_id) REFERENCES public.teaching_sessions(id,teacher_id) ON DELETE RESTRICT,
 -- A reviewed historical roster correction may remove a current participant,
 -- but never its immutable close-time terms. Owner/student and session FKs
 -- remain restrictive; deferred roster provenance is validated below.
 FOREIGN KEY(student_id,teacher_id) REFERENCES public.students(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(version_id,teacher_id) REFERENCES public.compensation_agreement_versions(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(billing_account_id,teacher_id) REFERENCES public.billing_accounts(id,teacher_id) ON DELETE RESTRICT,
 CHECK(version_id IS NOT NULL OR billing_account_id IS NULL),
 CHECK((role='coach_earning')=(student_id IS NULL))
);
CREATE INDEX session_financial_terms_owner_session_idx
 ON public.session_financial_terms_snapshots(teacher_id,session_id,role,student_id,review_revision DESC);
ALTER TABLE public.session_financial_terms_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.session_financial_terms_snapshots FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.session_financial_terms_snapshots FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.session_financial_terms_snapshots TO authenticated,service_role;
CREATE TRIGGER coaching_terms_immutable BEFORE UPDATE OR DELETE ON public.session_financial_terms_snapshots
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();

CREATE FUNCTION public.ccp_coaching_snapshot_terms_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $snapshot_terms$
DECLARE s public.teaching_sessions%ROWTYPE; next_revision bigint; terms public.compensation_agreement_versions%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
 IF NEW.student_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=NEW.teacher_id AND sp.session_id=NEW.session_id AND sp.student_id=NEW.student_id) THEN RAISE EXCEPTION 'PARTICIPANT_NOT_IN_FROZEN_ROSTER' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE id=NEW.session_id AND teacher_id=NEW.teacher_id;
 IF NOT FOUND OR s.status NOT IN ('completed','cancelled') OR
   NEW.service_on IS DISTINCT FROM public.ccp_coaching_service_date(s) OR
   NEW.version_id IS DISTINCT FROM public.ccp_coaching_effective_occurrence_agreement(NEW.teacher_id,NEW.session_id,NEW.student_id,NEW.role) THEN
  RAISE EXCEPTION 'FINANCIAL_TERMS_SNAPSHOT_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF public.ccp_coaching_threshold_history_fenced(s) THEN RAISE EXCEPTION 'THRESHOLD_FINANCIAL_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
 -- The payer is frozen with the selected immutable version, not resolved
 -- again when a charge or redemption is posted. Missing assignment is
 -- valid evidence and requires later explicit review.
 NEW.billing_account_id:=NULL;
 IF NEW.version_id IS NOT NULL THEN
  SELECT * INTO terms FROM public.compensation_agreement_versions WHERE teacher_id=NEW.teacher_id AND id=NEW.version_id;
  IF terms.agreement_role='coach_earning' THEN NEW.billing_account_id:=terms.billing_account_id;
  ELSIF terms.model<>'waived' THEN NEW.billing_account_id:=public.ccp_coaching_resolve_participant_payer(NEW.teacher_id,terms.id,NEW.student_id,NEW.service_on); END IF;
 END IF;
 SELECT coalesce(max(review_revision),0)+1 INTO next_revision
 FROM public.session_financial_terms_snapshots WHERE teacher_id=NEW.teacher_id AND session_id=NEW.session_id
  AND role=NEW.role AND student_id IS NOT DISTINCT FROM NEW.student_id;
 IF NEW.review_revision<>next_revision THEN RAISE EXCEPTION 'STALE_FINANCIAL_TERMS_REVIEW' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$snapshot_terms$;
CREATE TRIGGER coaching_terms_snapshot_guard BEFORE INSERT ON public.session_financial_terms_snapshots
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_snapshot_terms_guard();

CREATE FUNCTION public.ccp_coaching_selected_terms(
 p_teacher uuid,p_session uuid,p_student uuid,p_role public.coaching_agreement_role
) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $selected_terms$
DECLARE snapshot public.session_financial_terms_snapshots%ROWTYPE;
BEGIN
 SELECT * INTO snapshot FROM public.session_financial_terms_snapshots
 WHERE teacher_id=p_teacher AND session_id=p_session AND student_id IS NOT DISTINCT FROM p_student AND role=p_role
 ORDER BY review_revision DESC LIMIT 1;
 IF NOT FOUND OR (p_student IS NOT NULL AND (
  NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=p_session AND sp.student_id=p_student)
  OR EXISTS(SELECT 1 FROM public.session_roster_corrections r WHERE r.teacher_id=p_teacher AND r.session_id=p_session
    AND r.created_at>=snapshot.created_at AND r.corrected_students ? p_student::text AND NOT r.previous_students ? p_student::text))) THEN
  RAISE EXCEPTION 'FINANCIAL_TERMS_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN snapshot.version_id;
END;
$selected_terms$;

-- Capture exact reviewed terms for all frozen learners and the instructor
-- when a session is first closed. Later agreement creation cannot silently
-- replace that recorded choice.
CREATE FUNCTION public.ccp_coaching_capture_initial_terms(p_teacher uuid,p_session uuid,p_request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $initial_terms$
DECLARE s public.teaching_sessions%ROWTYPE; p record; service_day date;
BEGIN
 IF p_teacher IS DISTINCT FROM auth.uid() OR p_request IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=p_teacher AND id=p_session;
 IF NOT FOUND OR s.status NOT IN ('completed','cancelled') THEN RAISE EXCEPTION 'FINAL_SESSION_REQUIRED' USING ERRCODE='23514'; END IF;
 service_day:=public.ccp_coaching_service_date(s);
 IF service_day IS NULL THEN RETURN; END IF;
 INSERT INTO public.session_financial_terms_snapshots(teacher_id,session_id,role,version_id,service_on,review_revision,request_id,reason)
 VALUES(p_teacher,p_session,'coach_earning',public.ccp_coaching_effective_occurrence_agreement(p_teacher,p_session,NULL,'coach_earning'),
    service_day,1,p_request,'Initial lesson closure');
 FOR p IN SELECT student_id FROM public.session_participants WHERE teacher_id=p_teacher AND session_id=p_session ORDER BY student_id LOOP
  INSERT INTO public.session_financial_terms_snapshots(teacher_id,session_id,student_id,role,version_id,service_on,review_revision,request_id,reason)
  VALUES(p_teacher,p_session,p.student_id,'participant_charge',
   public.ccp_coaching_effective_occurrence_agreement(p_teacher,p_session,p.student_id,'participant_charge'),
   service_day,1,p_request,'Initial lesson closure');
 END LOOP;
END;
$initial_terms$;

-- Audit uses the existing append-only canonical tables, with the full
-- typed row content instead of losing the new observations at readback.
CREATE FUNCTION public.ccp_coaching_audit_attendance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $attendance_audit$
DECLARE t uuid; sid uuid; learner uuid; before_row jsonb; after_row jsonb; actor_role text;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 IF TG_OP='DELETE' THEN
  t:=OLD.teacher_id;sid:=OLD.session_id;learner:=OLD.student_id;
  IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=t) THEN RETURN OLD; END IF;
 ELSE t:=NEW.teacher_id;sid:=NEW.session_id;learner:=NEW.student_id; END IF;
 IF TG_OP<>'INSERT' THEN before_row:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN after_row:=to_jsonb(NEW); END IF;
 actor_role:=CASE WHEN auth.role() IN ('authenticated','service_role') THEN auth.role() ELSE 'system' END;
 INSERT INTO public.ccp_session_attendance_audit(teacher_id,session_id,student_id,action,actor_role,actor_id,before_value,after_value)
 VALUES(t,sid,learner,lower(TG_OP),actor_role,auth.uid(),before_row,after_row);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$attendance_audit$;
CREATE TRIGGER coaching_attendance_audit AFTER INSERT OR UPDATE OR DELETE ON public.session_attendance
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_audit_attendance();

CREATE FUNCTION public.ccp_coaching_audit_session()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $session_audit$
DECLARE old_state jsonb; new_state jsonb;
BEGIN
 old_state:=to_jsonb(OLD)-ARRAY['updated_at'];
 new_state:=to_jsonb(NEW)-ARRAY['updated_at'];
 IF old_state IS DISTINCT FROM new_state THEN
  INSERT INTO public.session_amendment_events(teacher_id,session_id,previous_state,next_state,actor_id,source)
  VALUES(NEW.teacher_id,NEW.id,old_state,new_state,auth.uid(),CASE WHEN auth.uid() IS NULL THEN 'service' ELSE 'authenticated' END);
 END IF;
 RETURN NEW;
END;
$session_audit$;
CREATE TRIGGER coaching_session_audit AFTER UPDATE ON public.teaching_sessions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_audit_session();

CREATE FUNCTION public.ccp_coaching_commit_lesson_observations(
 p_session uuid,p_expected_revision timestamptz,p_changes jsonb,p_attendance jsonb,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $commit_lesson$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; s public.teaching_sessions%ROWTYPE; old_s public.teaching_sessions%ROWTYPE;
 x jsonb; learner uuid; seen uuid[]:=ARRAY[]::uuid[]; expected timestamptz; old_a public.session_attendance%ROWTYPE;
 a public.session_attendance%ROWTYPE; target_status text; attended boolean;
 new_mode public.coaching_participation_mode; new_minutes integer;
 new_delivery_origin public.coaching_observation_origin; new_duration_origin public.coaching_observation_origin;
 new_provider text; new_private_location text; new_left_early boolean;
 new_notice timestamptz; new_location public.coaching_location; saved jsonb:='[]'::jsonb; full_count bigint;
 notify_recipient record; notices_queued integer:=0;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_session IS NULL OR p_expected_revision IS NULL OR
  p_changes IS NULL OR jsonb_typeof(p_changes)<>'object' OR p_attendance IS NULL OR jsonb_typeof(p_attendance)<>'array'
  OR (p_changes-ARRAY['title','lessonNote','status','actualStart','actualStartOrigin','actualDuration','actualDurationOrigin',
    'actualLocation','actualLocationOrigin','instructorOutcome','instructorOutcomeNote','financialServiceDateBasis'])<>'{}'::jsonb THEN
  RAISE EXCEPTION 'INVALID_LESSON_OBSERVATION_COMMAND' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_attendance)>50 OR (p_changes='{}'::jsonb AND jsonb_array_length(p_attendance)=0) THEN
  RAISE EXCEPTION 'INVALID_LESSON_OBSERVATION_COMMAND' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'revision',p_expected_revision,'changes',p_changes,'attendance',p_attendance));
 prior:=public.ccp_coaching_begin_command('coaching.lesson.observe',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.updated_at IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'STALE_SESSION_REVISION' USING ERRCODE='23514'; END IF;
 old_s:=s;
 IF p_changes ? 'status' THEN
  IF jsonb_typeof(p_changes->'status') IS DISTINCT FROM 'string' OR p_changes->>'status' NOT IN ('completed','cancelled')
    OR (s.status<>'scheduled' AND p_changes->>'status'<>s.status) THEN
   RAISE EXCEPTION 'INVALID_LESSON_STATUS_TRANSITION' USING ERRCODE='23514';
  END IF;
  s.status:=p_changes->>'status';
 END IF;
 IF p_changes ? 'title' THEN
  IF jsonb_typeof(p_changes->'title') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'INVALID_TITLE' USING ERRCODE='22023'; END IF;
  s.title:=btrim(p_changes->>'title');
 END IF;
 IF p_changes ? 'lessonNote' THEN
  IF jsonb_typeof(p_changes->'lessonNote') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'INVALID_LESSON_NOTE' USING ERRCODE='22023'; END IF;
  s.lesson_note:=p_changes->>'lessonNote';
 END IF;
 IF (p_changes ? 'actualStart')<>(p_changes ? 'actualStartOrigin') OR
    (p_changes ? 'actualDuration')<>(p_changes ? 'actualDurationOrigin') OR
    (p_changes ? 'actualLocation')<>(p_changes ? 'actualLocationOrigin') THEN
  RAISE EXCEPTION 'OBSERVATION_PROVENANCE_REQUIRED' USING ERRCODE='22023';
 END IF;
 IF p_changes ? 'actualStart' THEN
  IF jsonb_typeof(p_changes->'actualStart') NOT IN ('null','string') OR
    p_changes->>'actualStartOrigin' IS NULL OR p_changes->>'actualStartOrigin' NOT IN ('unknown','teacher_observed','teacher_confirmed_planned') THEN
   RAISE EXCEPTION 'INVALID_ACTUAL_START' USING ERRCODE='22023'; END IF;
  s.actual_starts_at:=(p_changes->>'actualStart')::timestamptz;
  s.actual_start_origin:=(p_changes->>'actualStartOrigin')::public.coaching_observation_origin;
 END IF;
 IF p_changes ? 'actualDuration' THEN
  IF jsonb_typeof(p_changes->'actualDuration') NOT IN ('null','number') OR
    p_changes->>'actualDurationOrigin' IS NULL OR p_changes->>'actualDurationOrigin' NOT IN ('unknown','teacher_observed','teacher_confirmed_planned') THEN
   RAISE EXCEPTION 'INVALID_ACTUAL_DURATION' USING ERRCODE='22023'; END IF;
  s.actual_duration_minutes:=(p_changes->>'actualDuration')::integer;
  s.actual_duration_origin:=(p_changes->>'actualDurationOrigin')::public.coaching_observation_origin;
 END IF;
 IF p_changes ? 'actualLocation' THEN
  IF jsonb_typeof(p_changes->'actualLocation') NOT IN ('null','object') OR
    p_changes->>'actualLocationOrigin' IS NULL OR p_changes->>'actualLocationOrigin' NOT IN ('unknown','teacher_observed','teacher_confirmed_planned') THEN
   RAISE EXCEPTION 'INVALID_ACTUAL_LOCATION' USING ERRCODE='22023'; END IF;
  new_location:=NULL;
  IF jsonb_typeof(p_changes->'actualLocation')='object' THEN
   IF ((p_changes->'actualLocation')-ARRAY['kind','delivery_mode','label','address','remote_platform','meeting_url'])<>'{}'::jsonb THEN
    RAISE EXCEPTION 'INVALID_ACTUAL_LOCATION_FIELDS' USING ERRCODE='22023'; END IF;
   new_location:=jsonb_populate_record(NULL::public.coaching_location,p_changes->'actualLocation');
  END IF;
  s.actual_location:=new_location;
  s.actual_location_origin:=(p_changes->>'actualLocationOrigin')::public.coaching_observation_origin;
 END IF;
 -- Instructor work is never inferred from attendance or the completed flag.
 IF p_changes ? 'instructorOutcome' THEN
  IF jsonb_typeof(p_changes->'instructorOutcome') IS DISTINCT FROM 'string'
   OR p_changes->>'instructorOutcome' NOT IN ('unknown','worked','available','not_performed')
   OR jsonb_typeof(p_changes->'instructorOutcomeNote') IS DISTINCT FROM 'string'
   OR length(p_changes->>'instructorOutcomeNote')>1000
   OR (p_changes->>'instructorOutcome'='unknown' AND p_changes->>'instructorOutcomeNote'<>'') THEN
   RAISE EXCEPTION 'INVALID_INSTRUCTOR_OUTCOME' USING ERRCODE='22023'; END IF;
  s.instructor_outcome:=p_changes->>'instructorOutcome';
  s.instructor_outcome_origin:=CASE WHEN s.instructor_outcome='unknown' THEN 'unknown' ELSE 'teacher_observed' END;
  s.instructor_outcome_note:=p_changes->>'instructorOutcomeNote';
  s.instructor_outcome_recorded_at:=CASE WHEN s.instructor_outcome<>'unknown' THEN clock_timestamp() END;
  s.instructor_outcome_recorded_by:=CASE WHEN s.instructor_outcome<>'unknown' THEN t END;
 ELSIF p_changes ? 'instructorOutcomeNote' THEN
  RAISE EXCEPTION 'INSTRUCTOR_OUTCOME_REQUIRED' USING ERRCODE='22023';
 END IF;
 IF p_changes ? 'financialServiceDateBasis' THEN
  IF jsonb_typeof(p_changes->'financialServiceDateBasis') NOT IN ('null','string')
   OR (p_changes->>'financialServiceDateBasis' IS NOT NULL AND p_changes->>'financialServiceDateBasis' NOT IN ('planned','actual')) THEN
   RAISE EXCEPTION 'INVALID_FINANCIAL_DATE_BASIS' USING ERRCODE='22023'; END IF;
  s.financial_service_date_basis:=p_changes->>'financialServiceDateBasis';
 ELSIF (s.actual_starts_at,s.actual_start_origin) IS DISTINCT FROM (old_s.actual_starts_at,old_s.actual_start_origin) THEN
  s.financial_service_date_basis:=NULL;
 END IF;
 IF old_s.status='scheduled' AND s.status IN ('completed','cancelled') THEN
  SELECT count(*) INTO full_count FROM public.session_participants WHERE teacher_id=t AND session_id=s.id;
  IF full_count=0 OR full_count<>jsonb_array_length(p_attendance) THEN
   RAISE EXCEPTION 'INCOMPLETE_FROZEN_ROSTER' USING ERRCODE='23514';
  END IF;
 END IF;
 -- Session and attendance corrections are one transaction. Deferred
 -- duration validation checks the final state rather than a transient
 -- mismatch while both observations are being changed.
 UPDATE public.teaching_sessions SET title=s.title,lesson_note=s.lesson_note,status=s.status,
  actual_starts_at=s.actual_starts_at,actual_start_origin=s.actual_start_origin,
  actual_duration_minutes=s.actual_duration_minutes,actual_duration_origin=s.actual_duration_origin,
  actual_location=s.actual_location,actual_location_origin=s.actual_location_origin,
  instructor_outcome=s.instructor_outcome,instructor_outcome_origin=s.instructor_outcome_origin,
  instructor_outcome_note=s.instructor_outcome_note,instructor_outcome_recorded_at=s.instructor_outcome_recorded_at,
  instructor_outcome_recorded_by=s.instructor_outcome_recorded_by,
  financial_service_date_basis=s.financial_service_date_basis,updated_at=clock_timestamp()
 WHERE teacher_id=t AND id=p_session RETURNING * INTO s;
 FOR x IN SELECT value FROM jsonb_array_elements(p_attendance) LOOP
  IF jsonb_typeof(x)<>'object' OR (x-ARRAY['studentId','expectedUpdatedAt','status','note','noticeAt','cancelReason',
   'actualMode','attendedMinutes','provider','privateLocationNote','leftEarly','deliveryOrigin','durationOrigin','notifyFamily'])<>'{}'::jsonb
   OR jsonb_typeof(x->'studentId') IS DISTINCT FROM 'string' OR NOT (x ? 'expectedUpdatedAt')
   OR jsonb_typeof(x->'expectedUpdatedAt') NOT IN ('null','string')
   OR jsonb_typeof(x->'status') IS DISTINCT FROM 'string' OR x->>'status' NOT IN ('present','late','absent','excused','student_cancelled','teacher_cancelled')
   OR jsonb_typeof(x->'note') IS DISTINCT FROM 'string'
   OR (x ? 'attendedMinutes' AND jsonb_typeof(x->'attendedMinutes') NOT IN ('null','number'))
   OR (x ? 'notifyFamily' AND jsonb_typeof(x->'notifyFamily')<>'boolean')
   OR (x ? 'leftEarly' AND jsonb_typeof(x->'leftEarly') NOT IN ('null','boolean')) THEN
   RAISE EXCEPTION 'INVALID_ATTENDANCE_OBSERVATION_SHAPE' USING ERRCODE='22023';
  END IF;
  learner:=(x->>'studentId')::uuid;
  IF learner=ANY(seen) THEN
   RAISE EXCEPTION 'INVALID_FROZEN_PARTICIPANT' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.session_participants
     WHERE teacher_id=t AND session_id=s.id AND student_id=learner) THEN
   RAISE EXCEPTION 'FROZEN_PARTICIPANT_NOT_FOUND' USING ERRCODE='42501';
  END IF;
  seen:=array_append(seen,learner);
  expected:=(x->>'expectedUpdatedAt')::timestamptz;
  SELECT * INTO old_a FROM public.session_attendance WHERE teacher_id=t AND session_id=s.id AND student_id=learner;
  IF (old_a.id IS NULL)<>(expected IS NULL) OR old_a.updated_at IS DISTINCT FROM expected THEN
   RAISE EXCEPTION 'STALE_ATTENDANCE_REVISION' USING ERRCODE='23514';
  END IF;
  target_status:=x->>'status';
  IF coalesce((x->>'notifyFamily')::boolean,false) AND target_status<>'teacher_cancelled' THEN
   RAISE EXCEPTION 'CANCELLATION_NOTICE_REQUIRES_TEACHER_CANCELLATION' USING ERRCODE='22023'; END IF;
  attended:=target_status IN ('present','late');
  IF s.status='cancelled' AND attended THEN RAISE EXCEPTION 'CANCELLED_LESSON_CANNOT_HAVE_ATTENDANCE' USING ERRCODE='23514'; END IF;
  IF attended THEN
   -- Omitted actual fields retain the exact prior observation. Explicit
   -- null/unknown is a deliberate correction, never inferred from schedule.
   new_mode:=CASE WHEN x ? 'actualMode' THEN coalesce(x->>'actualMode','unknown')::public.coaching_participation_mode
    WHEN old_a.status IN ('present','late') THEN old_a.actual_delivery_mode ELSE 'unknown' END;
   new_minutes:=CASE WHEN x ? 'attendedMinutes' THEN (x->>'attendedMinutes')::integer
    WHEN old_a.status IN ('present','late') THEN old_a.actual_attended_minutes ELSE NULL END;
   new_delivery_origin:=CASE WHEN x ? 'actualMode' OR x ? 'deliveryOrigin' THEN coalesce(x->>'deliveryOrigin','unknown')::public.coaching_observation_origin
    WHEN old_a.status IN ('present','late') THEN old_a.delivery_origin ELSE 'unknown' END;
   new_duration_origin:=CASE WHEN x ? 'attendedMinutes' OR x ? 'durationOrigin' THEN coalesce(x->>'durationOrigin','unknown')::public.coaching_observation_origin
    WHEN old_a.status IN ('present','late') THEN old_a.duration_origin ELSE 'unknown' END;
   new_provider:=CASE WHEN x ? 'provider' THEN x->>'provider' WHEN old_a.status IN ('present','late') THEN old_a.delivery_provider END;
   new_private_location:=CASE WHEN x ? 'privateLocationNote' THEN x->>'privateLocationNote' WHEN old_a.status IN ('present','late') THEN old_a.private_location_note END;
   new_left_early:=CASE WHEN x ? 'leftEarly' THEN (x->>'leftEarly')::boolean WHEN old_a.status IN ('present','late') THEN old_a.left_early END;
   IF new_delivery_origin='restored_unverified' OR new_duration_origin='restored_unverified' OR
    (new_delivery_origin='teacher_confirmed_planned' AND new_mode::text IS DISTINCT FROM (s.planned_location).delivery_mode::text) OR
    (new_duration_origin='teacher_confirmed_planned' AND new_minutes IS DISTINCT FROM s.duration_minutes) THEN
    RAISE EXCEPTION 'INVALID_ATTENDANCE_OBSERVATION_PROVENANCE' USING ERRCODE='23514';
   END IF;
  ELSE
   IF (x->>'actualMode') IS NOT NULL OR (x->>'attendedMinutes') IS NOT NULL AND (x->>'attendedMinutes')::integer<>0
      OR (x->>'provider') IS NOT NULL OR (x->>'privateLocationNote') IS NOT NULL OR (x->>'leftEarly') IS NOT NULL
      OR coalesce(x->>'deliveryOrigin','unknown')<>'unknown' OR coalesce(x->>'durationOrigin','unknown')<>'unknown' THEN
    RAISE EXCEPTION 'NONATTENDEE_HAS_ACTUAL_DELIVERY' USING ERRCODE='23514'; END IF;
   new_mode:=NULL;new_minutes:=0;new_delivery_origin:='unknown';new_duration_origin:='unknown';
   new_provider:=NULL;new_private_location:=NULL;new_left_early:=NULL;
  END IF;
  new_notice:=(x->>'noticeAt')::timestamptz;
  IF (target_status='student_cancelled' AND (new_notice IS NULL OR NOT isfinite(new_notice))) OR
     (new_notice IS NOT NULL AND NOT isfinite(new_notice)) OR
     (target_status NOT IN ('student_cancelled','teacher_cancelled') AND (new_notice IS NOT NULL OR coalesce(x->>'cancelReason','')<>'')) THEN
   RAISE EXCEPTION 'INVALID_CANCELLATION_EVIDENCE' USING ERRCODE='22023'; END IF;
  INSERT INTO public.session_attendance(teacher_id,session_id,student_id,status,status_origin,note,actual_delivery_mode,
   actual_attended_minutes,delivery_provider,private_location_note,left_early,delivery_origin,duration_origin,
   notice_at,cancelled_by,cancel_reason,marked_at,marked_by,updated_at)
  VALUES(t,s.id,learner,target_status,'teacher_observed',x->>'note',new_mode,new_minutes,new_provider,new_private_location,
   new_left_early,new_delivery_origin,new_duration_origin,new_notice,
   CASE WHEN target_status='student_cancelled' THEN 'student' WHEN target_status='teacher_cancelled' THEN 'teacher' END,
   coalesce(x->>'cancelReason',''),clock_timestamp(),t,clock_timestamp())
  ON CONFLICT(session_id,student_id) DO UPDATE SET status=excluded.status,status_origin=excluded.status_origin,note=excluded.note,reported_contact_id=NULL,reported_grant_id=NULL,
   actual_delivery_mode=excluded.actual_delivery_mode,actual_attended_minutes=excluded.actual_attended_minutes,
   delivery_provider=excluded.delivery_provider,private_location_note=excluded.private_location_note,left_early=excluded.left_early,
   delivery_origin=excluded.delivery_origin,duration_origin=excluded.duration_origin,notice_at=excluded.notice_at,
   cancelled_by=excluded.cancelled_by,cancel_reason=excluded.cancel_reason,marked_at=excluded.marked_at,marked_by=excluded.marked_by,updated_at=excluded.updated_at
  RETURNING * INTO a;
  IF coalesce((x->>'notifyFamily')::boolean,false) THEN
   -- Explicit approval binds a single active, consented contact and exact
   -- observed cancellation. Never include private notes or reasons.
   SELECT c.id AS contact_id,sc.id AS link_id,sc.revision AS link_revision,
      encode(extensions.digest(lower(btrim(c.email)),'sha256'),'hex') AS email_digest, count(*) OVER () AS recipient_count INTO notify_recipient
    FROM public.student_contacts sc JOIN public.contacts c ON c.teacher_id=sc.teacher_id AND c.id=sc.contact_id
    WHERE sc.teacher_id=t AND sc.student_id=learner AND sc.may_receive_messages
      AND sc.active_to IS NULL AND (sc.active_from IS NULL OR sc.active_from<=(statement_timestamp() AT TIME ZONE 'UTC')::date)
      AND c.status='active' AND c.email IS NOT NULL AND btrim(c.email) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' LIMIT 1;
   IF NOT FOUND OR notify_recipient.recipient_count<>1 THEN RAISE EXCEPTION 'CANCELLATION_NOTICE_REQUIRES_ONE_APPROVED_CONTACT' USING ERRCODE='23514'; END IF;
   INSERT INTO public.ccp_delivery_outbox(teacher_id,session_id,student_id,event_key,kind,payload)
   VALUES(t,s.id,learner,'session-cancel:'||p_request::text||':'||learner::text,'session_cancel_contacts',
    jsonb_build_object('sessionId',s.id,'studentId',learner,'approvedBy',t,'requestId',p_request,
      'attendanceUpdatedAt',a.updated_at,'startsAt',s.starts_at,'timezone',s.local_timezone,
      'contactId',notify_recipient.contact_id,'linkId',notify_recipient.link_id,
      'linkRevision',notify_recipient.link_revision,'emailDigest',notify_recipient.email_digest));
   notices_queued:=notices_queued+1;
  END IF;
  saved:=saved||jsonb_build_array(to_jsonb(a));
 END LOOP;
 IF old_s.status='scheduled' AND s.status IN ('completed','cancelled') THEN
  PERFORM public.ccp_coaching_capture_initial_terms(t,s.id,p_request);
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.lesson.observe',p_request,h,jsonb_build_object('session',to_jsonb(s),'attendance',saved)||CASE WHEN notices_queued>0 THEN jsonb_build_object('notificationsQueued',notices_queued) ELSE '{}'::jsonb END);
END;
$commit_lesson$;

-- Validate the final mixed-attendance and instructor duration together.
CREATE FUNCTION public.ccp_coaching_validate_observed_duration()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $observed_duration$
DECLARE t uuid; sid uuid;
BEGIN
 t:=NEW.teacher_id;
 IF TG_TABLE_NAME='teaching_sessions' THEN sid:=NEW.id; ELSE sid:=NEW.session_id; END IF;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions s JOIN public.session_attendance a
    ON a.teacher_id=s.teacher_id AND a.session_id=s.id
    WHERE s.teacher_id=t AND s.id=sid
     AND ((s.actual_duration_minutes IS NOT NULL AND a.actual_attended_minutes>s.actual_duration_minutes)
        OR (s.status='cancelled' AND a.status IN ('present','late')))) THEN
  RAISE EXCEPTION 'INCONSISTENT_SESSION_OBSERVATIONS' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$observed_duration$;
CREATE CONSTRAINT TRIGGER coaching_session_duration_validate AFTER INSERT OR UPDATE ON public.teaching_sessions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_observed_duration();
CREATE CONSTRAINT TRIGGER coaching_attendance_duration_validate AFTER INSERT OR UPDATE ON public.session_attendance
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_observed_duration();
REVOKE ALL ON FUNCTION public.ccp_coaching_validate_observed_duration() FROM PUBLIC,anon,authenticated,service_role;

REVOKE ALL ON FUNCTION public.ccp_coaching_snapshot_terms_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_selected_terms(uuid,uuid,uuid,public.coaching_agreement_role) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_capture_initial_terms(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_audit_attendance() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_audit_session() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_commit_lesson_observations(uuid,timestamptz,jsonb,jsonb,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_commit_lesson_observations(uuid,timestamptz,jsonb,jsonb,uuid,boolean) TO authenticated;

-- Not yet integrated: recurrence/materialization, schedule overlap and
-- correction guards, explicit terms re-review, cancellation/makeup snapshot
-- integration, protected historical import, and combined material evidence
-- transaction. Do not use this file independently against an existing DB.
