-- Inactive construction input; reuses existing material links and evidence.
CREATE FUNCTION public.ccp_coaching_daily_complete_with_materials(
 p_session uuid,p_workplace uuid,p_context_workplace uuid,p_expected_revision timestamptz,
 p_lesson_note text,p_attendance jsonb,p_materials jsonb,p_occurred_on date,p_request uuid,p_confirmed boolean,
 p_instructor_observation jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path='' SET TimeZone='UTC' AS $daily_material$
DECLARE
 t uuid:=auth.uid(); h text; prior jsonb; selected_workplace uuid;
 s public.teaching_sessions%ROWTYPE; material_revision bigint; content_revision bigint;
 item jsonb; student uuid; seen uuid[]:=ARRAY[]::uuid[];
 normalized jsonb:='[]'::jsonb; close_result jsonb; receipt jsonb;
 link_id uuid; evidence_id uuid; evidence_ids uuid[]; m jsonb; learner jsonb; mid uuid; mids uuid[]:='{}'; learners uuid[]; material_result jsonb:='[]'::jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_session IS NULL OR p_workplace IS NULL
  OR p_expected_revision IS NULL OR p_request IS NULL OR p_occurred_on IS NULL
  OR jsonb_typeof(p_materials) IS DISTINCT FROM 'array'
  OR jsonb_typeof(p_instructor_observation) IS DISTINCT FROM 'object'
  OR (p_instructor_observation-ARRAY['instructorOutcome','instructorOutcomeNote'])<>'{}'::jsonb
  OR (p_instructor_observation ? 'instructorOutcome')<>(p_instructor_observation ? 'instructorOutcomeNote')
  OR p_lesson_note IS NOT NULL AND length(p_lesson_note)>10000
  OR jsonb_typeof(p_attendance) IS DISTINCT FROM 'array'
 THEN
  RAISE EXCEPTION 'INVALID_DAILY_MATERIAL_CLOSE' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_attendance) NOT BETWEEN 1 AND 50 OR jsonb_array_length(p_materials) NOT BETWEEN 1 AND 10 OR octet_length(p_materials::text)>250000 THEN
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
 -- Each material has a unique reviewed identity and content revision and a
 -- separate note per explicitly taught, present/late frozen learner.
 FOR m IN SELECT value FROM jsonb_array_elements(p_materials) LOOP
  IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR NOT m ?& ARRAY['materialId','materialRevision','contentRevision','learners']
   OR (m-ARRAY['materialId','materialRevision','contentRevision','learners'])<>'{}'::jsonb
   OR jsonb_typeof(m->'materialId') IS DISTINCT FROM 'string'
   OR jsonb_typeof(m->'materialRevision') IS DISTINCT FROM 'string' OR (m->>'materialRevision') !~ '^[1-9][0-9]{0,18}$'
   OR jsonb_typeof(m->'contentRevision') IS DISTINCT FROM 'string' OR (m->>'contentRevision') !~ '^[1-9][0-9]{0,18}$'
   OR jsonb_typeof(m->'learners') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_MATERIAL_SELECTION' USING ERRCODE='22023'; END IF;
  mid:=(m->>'materialId')::uuid;
  IF mid=ANY(mids) OR jsonb_array_length(m->'learners') NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'DUPLICATE_OR_EMPTY_MATERIAL' USING ERRCODE='22023'; END IF;
  mids:=array_append(mids,mid);
  learners:='{}';
  FOR learner IN SELECT value FROM jsonb_array_elements(m->'learners') LOOP
   IF jsonb_typeof(learner) IS DISTINCT FROM 'object' OR NOT learner ?& ARRAY['studentId','note']
    OR (learner-ARRAY['studentId','note'])<>'{}'::jsonb OR jsonb_typeof(learner->'studentId') IS DISTINCT FROM 'string'
    OR jsonb_typeof(learner->'note') IS DISTINCT FROM 'string' OR length(learner->>'note')>2000
    THEN RAISE EXCEPTION 'INVALID_MATERIAL_LEARNER' USING ERRCODE='22023'; END IF;
   student:=(learner->>'studentId')::uuid;
   IF student=ANY(learners) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(normalized) a WHERE (a->>'studentId')::uuid=student AND a->>'status' IN ('present','late'))
    THEN RAISE EXCEPTION 'MATERIAL_EVIDENCE_REQUIRES_ATTENDEE' USING ERRCODE='23514'; END IF;
   learners:=array_append(learners,student);
  END LOOP;
 END LOOP;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'workplace',p_workplace,
  'contextWorkplace',p_context_workplace,'revision',p_expected_revision,'lessonNote',p_lesson_note,
  'attendance',normalized,'materials',p_materials,'occurredOn',p_occurred_on,'instructorObservation',p_instructor_observation));
 prior:=public.ccp_coaching_begin_command('coaching.daily.completeWithMaterials',p_request,h);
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
 IF (s.starts_at AT TIME ZONE s.local_timezone)::date IS DISTINCT FROM p_occurred_on THEN
  RAISE EXCEPTION 'MATERIAL_DATE_MISMATCH' USING ERRCODE='22023'; END IF;
 -- Lock and validate all reviewed content before changing any lesson record.
 FOR m IN SELECT value FROM jsonb_array_elements(p_materials) ORDER BY value->>'materialId' LOOP
  mid:=(m->>'materialId')::uuid;
  BEGIN
   SELECT revision,current_content_revision INTO material_revision,content_revision FROM public.learning_materials
    WHERE teacher_id=t AND id=mid AND archived_at IS NULL FOR SHARE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'DAILY_MATERIAL_REVIEW_BUSY' USING ERRCODE='55P03'; END;
  IF NOT FOUND THEN RAISE EXCEPTION 'MATERIAL_NOT_OWNED' USING ERRCODE='42501'; END IF;
  IF material_revision IS DISTINCT FROM (m->>'materialRevision')::bigint OR content_revision IS DISTINCT FROM (m->>'contentRevision')::bigint
   THEN RAISE EXCEPTION 'STALE_DAILY_MATERIAL_REVISION' USING ERRCODE='40001'; END IF;
  IF EXISTS(SELECT 1 FROM public.material_links WHERE teacher_id=t AND session_id=p_session AND material_id=mid AND student_id IS NULL)
   OR EXISTS(SELECT 1 FROM public.material_teaching_evidence e WHERE e.teacher_id=t AND e.session_id=p_session AND e.material_id=mid AND e.stage='taught' AND e.voided_at IS NULL
    AND EXISTS(SELECT 1 FROM jsonb_array_elements(m->'learners') j WHERE (j->>'studentId')::uuid=e.student_id))
   THEN RAISE EXCEPTION 'MATERIAL_ALREADY_RECORDED' USING ERRCODE='23505'; END IF;
 END LOOP;
 close_result:=public.ccp_coaching_commit_lesson_observations(
  p_session,p_expected_revision,
  (CASE WHEN p_lesson_note IS NULL THEN jsonb_build_object('status','completed')
       ELSE jsonb_build_object('status','completed','lessonNote',p_lesson_note) END)||p_instructor_observation,
  normalized,gen_random_uuid(),true);
 -- One canonical lesson closure, then all pinned links/evidence in the same
 -- transaction. Any insert failure rolls back closure, finance and draft consumption.
 FOR m IN SELECT value FROM jsonb_array_elements(p_materials) LOOP
  mid:=(m->>'materialId')::uuid;
  content_revision:=(m->>'contentRevision')::bigint;
  evidence_ids:='{}';
  INSERT INTO public.material_links(teacher_id,material_id,session_id,request_id,material_content_revision,content_revision_origin)
  VALUES(t,mid,p_session,md5(p_request::text||':material-link:'||mid::text)::uuid,content_revision,'pinned') RETURNING id INTO link_id;
  FOR learner IN SELECT value FROM jsonb_array_elements(m->'learners') ORDER BY value->>'studentId' LOOP
   student:=(learner->>'studentId')::uuid;
   INSERT INTO public.material_teaching_evidence(teacher_id,student_id,workplace_id,session_id,material_id,stage,occurred_on,note,request_id,material_content_revision,content_revision_origin)
   VALUES(t,student,p_workplace,p_session,mid,'taught',p_occurred_on,learner->>'note',
    md5(p_request::text||':material-evidence:'||mid::text||':'||student::text)::uuid,content_revision,'pinned') RETURNING id INTO evidence_id;
   evidence_ids:=array_append(evidence_ids,evidence_id);
  END LOOP;
  material_result:=material_result||jsonb_build_array(jsonb_build_object('materialId',mid,'materialRevision',m->>'materialRevision','contentRevision',m->>'contentRevision','linkId',link_id,'evidenceIds',to_jsonb(evidence_ids)));
 END LOOP;
 receipt:=jsonb_build_object('sessionId',p_session,'workplaceId',p_workplace,'status','completed','attendanceCount',jsonb_array_length(normalized),
  'materials',material_result,'oneTransaction',true,'inferredMastery',false,
  'instructorOutcome',close_result->'session'->>'instructor_outcome','instructorOutcomeNote',close_result->'session'->>'instructor_outcome_note');
 RETURN public.ccp_coaching_finish_command('coaching.daily.completeWithMaterials',p_request,h,receipt);
END;
$daily_material$;
REVOKE ALL ON FUNCTION public.ccp_coaching_daily_complete_with_materials(uuid,uuid,uuid,timestamptz,text,jsonb,jsonb,date,uuid,boolean,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_daily_complete_with_materials(uuid,uuid,uuid,timestamptz,text,jsonb,jsonb,date,uuid,boolean,jsonb) TO authenticated;
