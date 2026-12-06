-- Rewritten canonical identity/lifecycle contracts from pinned predecessor.
-- All historical credit balances come from the native entitlement ledger.
CREATE OR REPLACE FUNCTION public.agent_coaching_mutate(
  p_operation text,
  p_payload jsonb,
  p_expected_updated_at timestamptz,
  p_idempotency_key uuid,
  p_client_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_teacher uuid := auth.uid();
  v_hash text;
  v_saved public.agent_tool_receipts%ROWTYPE;
  v_receipt jsonb;
  v_id uuid;
  v_workplace uuid;
  v_student uuid;
  v_group uuid;
  v_start timestamptz;
  v_duration integer;
  v_revision timestamptz;
  v_existing_status text;
  v_membership public.group_enrollments%ROWTYPE;
  v_enrollment_day date;
  v_enrollment public.workplace_enrollments%ROWTYPE;
BEGIN
  IF v_teacher IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF p_idempotency_key IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object'
     OR p_client_id IS NULL OR length(p_client_id) > 200 OR length(p_client_id) < 1 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;
  IF p_operation NOT IN (
    'workplaces.create','workplaces.update','workplaces.enroll',
    'students.create','students.update','groups.create','groups.update',
    'groups.enroll','groups.unenroll'
  ) THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  IF p_operation IN ('workplaces.update','students.update','groups.update')
     AND p_expected_updated_at IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  IF p_operation NOT IN ('workplaces.update','students.update','groups.update')
     AND p_expected_updated_at IS NOT NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;

  PERFORM public.ccp_coaching_lock_owner(v_teacher);
  -- The unique (teacher_id, idempotency_key) row lock serializes racing retries.
  -- The entire transaction rolls back on validation/conflict/permission failures.
  -- Browser and delegated MCP use ONE request identity. Client ID is audit
  -- provenance, not a distinguishing field in the logical business request:
  -- otherwise a retry of the same approved UUID across surfaces conflicts.
  v_hash := md5(jsonb_build_array(p_operation,p_payload,p_expected_updated_at)::text);
  INSERT INTO public.agent_tool_receipts(teacher_id,idempotency_key,operation,request_hash,receipt)
  VALUES(v_teacher,p_idempotency_key,p_operation,v_hash,'{}'::jsonb)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO v_saved FROM public.agent_tool_receipts
    WHERE teacher_id = v_teacher AND idempotency_key = p_idempotency_key;
    IF NOT FOUND OR v_saved.operation <> p_operation OR v_saved.request_hash <> v_hash
    THEN RAISE EXCEPTION 'CONFLICT'; END IF;
    RETURN v_saved.receipt;
  END IF;

  IF p_operation IN ('workplaces.create','workplaces.update')
     AND p_payload ? 'cancellationWindowHours'
     AND p_payload->'cancellationWindowHours' <> 'null'::jsonb
     AND (jsonb_typeof(p_payload->'cancellationWindowHours') IS DISTINCT FROM 'number'
       OR (p_payload->>'cancellationWindowHours') !~ '^[0-9]{1,4}$'
       OR CASE WHEN (p_payload->>'cancellationWindowHours') ~ '^[0-9]{1,4}$'
         THEN (p_payload->>'cancellationWindowHours')::integer > 8760 ELSE false END) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;
  IF p_operation = 'workplaces.create' THEN
    INSERT INTO public.workplaces(teacher_id,name,timezone,currency,locale,policy,cancellation_window_hours)
    VALUES(v_teacher,p_payload->>'name',p_payload->>'timezone',p_payload->>'currency',
           p_payload->>'locale',p_payload->'policy',(p_payload->>'cancellationWindowHours')::integer)
    RETURNING id,updated_at INTO v_id,v_revision;

  ELSIF p_operation = 'workplaces.update' THEN
    IF (p_payload ? 'operationalType' AND jsonb_typeof(p_payload->'operationalType') NOT IN ('string','null'))
       OR (p_payload ? 'coachingContactId' AND jsonb_typeof(p_payload->'coachingContactId') NOT IN ('string','null'))
       OR (p_payload ? 'coachingNotes' AND (jsonb_typeof(p_payload->'coachingNotes') <> 'string' OR length(p_payload->>'coachingNotes') > 5000))
    THEN RAISE EXCEPTION 'INVALID_WORKPLACE_METADATA' USING ERRCODE='22023'; END IF;
    IF p_payload->>'coachingContactId' IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM public.contacts WHERE id=(p_payload->>'coachingContactId')::uuid AND teacher_id=v_teacher AND status='active'
    ) THEN RAISE EXCEPTION 'CONTACT_NOT_OWNED_OR_ACTIVE' USING ERRCODE='42501'; END IF;
    UPDATE public.workplaces SET
      name = COALESCE(p_payload->>'name',name),
      timezone = COALESCE(p_payload->>'timezone',timezone),
      currency = COALESCE(p_payload->>'currency',currency),
      locale = COALESCE(p_payload->>'locale',locale),
      policy = COALESCE(p_payload->'policy',policy),
      operational_type = CASE WHEN p_payload ? 'operationalType' THEN btrim(p_payload->>'operationalType') ELSE operational_type END,
      coaching_contact_id = CASE WHEN p_payload ? 'coachingContactId' THEN (p_payload->>'coachingContactId')::uuid ELSE coaching_contact_id END,
      coaching_notes = CASE WHEN p_payload ? 'coachingNotes' THEN p_payload->>'coachingNotes' ELSE coaching_notes END,
      cancellation_window_hours = CASE WHEN p_payload ? 'cancellationWindowHours'
        THEN (p_payload->>'cancellationWindowHours')::integer ELSE cancellation_window_hours END
    WHERE id = (p_payload->>'workplaceId')::uuid AND teacher_id = v_teacher
      AND updated_at = p_expected_updated_at
    RETURNING id,updated_at INTO v_id,v_revision;
    IF NOT FOUND THEN RAISE EXCEPTION 'CONFLICT_OR_NOT_FOUND'; END IF;

  ELSIF p_operation = 'students.create' THEN
    INSERT INTO public.students(teacher_id,name,level)
    VALUES(v_teacher,p_payload->>'name',p_payload->>'level')
    RETURNING id,updated_at INTO v_id,v_revision;

  ELSIF p_operation = 'students.update' THEN
    UPDATE public.students SET
      name = COALESCE(p_payload->>'name',name),
      level = CASE WHEN p_payload ? 'level' THEN p_payload->>'level' ELSE level END
    WHERE id = (p_payload->>'studentId')::uuid AND teacher_id = v_teacher
      AND archived_at IS NULL AND updated_at = p_expected_updated_at
    RETURNING id,updated_at INTO v_id,v_revision;
    IF NOT FOUND THEN RAISE EXCEPTION 'CONFLICT_OR_NOT_FOUND'; END IF;

  ELSIF p_operation = 'workplaces.enroll' THEN
    v_workplace := (p_payload->>'workplaceId')::uuid;
    v_student := (p_payload->>'studentId')::uuid;
    SELECT (statement_timestamp() AT TIME ZONE timezone)::date INTO v_enrollment_day
    FROM public.workplaces WHERE id=v_workplace AND teacher_id=v_teacher AND archived_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
    PERFORM 1 FROM public.students WHERE id=v_student AND teacher_id=v_teacher AND archived_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
    SELECT * INTO v_enrollment FROM public.workplace_enrollments e
    WHERE e.teacher_id=v_teacher AND e.workplace_id=v_workplace AND e.student_id=v_student
      AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<=v_enrollment_day)
      AND (e.ends_on IS NULL OR e.ends_on>=v_enrollment_day);
    IF NOT FOUND THEN
      IF EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=v_teacher
        AND e.workplace_id=v_workplace AND e.student_id=v_student AND e.cancelled_at IS NULL
        AND e.starts_on>v_enrollment_day) THEN
        RAISE EXCEPTION 'FUTURE_ENROLLMENT_CONFLICT' USING ERRCODE='23514';
      END IF;
      INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,source)
      VALUES(v_teacher,v_workplace,v_student,v_enrollment_day,'manual') RETURNING * INTO v_enrollment;
    END IF;
    v_id := v_student;

  ELSIF p_operation = 'groups.create' THEN
    v_workplace := (p_payload->>'workplaceId')::uuid;
    PERFORM 1 FROM public.workplaces WHERE id=v_workplace AND teacher_id=v_teacher;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
    INSERT INTO public.class_groups(teacher_id,workplace_id,name)
    VALUES(v_teacher,v_workplace,p_payload->>'name')
    RETURNING id,updated_at INTO v_id,v_revision;

  ELSIF p_operation = 'groups.update' THEN
    UPDATE public.class_groups SET name = p_payload->>'name'
    WHERE id=(p_payload->>'groupId')::uuid AND teacher_id=v_teacher
      AND workplace_id=(p_payload->>'workplaceId')::uuid
      AND updated_at=p_expected_updated_at
    RETURNING id,updated_at INTO v_id,v_revision;
    IF NOT FOUND THEN RAISE EXCEPTION 'CONFLICT_OR_NOT_FOUND'; END IF;

  ELSIF p_operation IN ('groups.enroll','groups.unenroll') THEN
    IF p_payload->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'GROUP_MEMBERSHIP_REQUIRES_CONFIRMATION' USING ERRCODE='22023'; END IF;
    IF p_operation='groups.enroll' THEN
      v_membership:=public.ccp_coaching_join_group(v_teacher,(p_payload->>'groupId')::uuid,
       (p_payload->>'studentId')::uuid,(p_payload->>'startsOn')::date,(p_payload->>'endsOn')::date);
    ELSE
      v_membership:=public.ccp_coaching_close_group(v_teacher,(p_payload->>'membershipId')::uuid,
       (p_payload->>'expectedRevision')::bigint,p_payload->>'mode',(p_payload->>'endsOn')::date,p_payload->>'reason');
    END IF;
    v_id:=v_membership.group_id;
    v_revision:=v_membership.updated_at;
  END IF;

  -- Never persist notes, student names, OAuth credentials or arbitrary payloads in receipts.
  v_receipt := jsonb_build_object('operation',p_operation,'entityId',v_id,
    'revision',v_revision,'timestamp',clock_timestamp(),
    'actorId',v_teacher,'clientId',p_client_id,'idempotencyKey',p_idempotency_key);
  IF v_enrollment.id IS NOT NULL THEN
    v_receipt:=v_receipt||jsonb_build_object('membershipId',v_enrollment.id,'workplace_id',v_workplace,'student_id',v_student,'startsOn',v_enrollment.starts_on,'endsOn',v_enrollment.ends_on);
  END IF;
  IF v_membership.id IS NOT NULL THEN
    v_receipt:=v_receipt||jsonb_build_object('membership',to_jsonb(v_membership));
  END IF;
  UPDATE public.agent_tool_receipts SET receipt=v_receipt
  WHERE teacher_id=v_teacher AND idempotency_key=p_idempotency_key;
  RETURN v_receipt;
END;
$$;
CREATE OR REPLACE FUNCTION public.ccp_student_lifecycle_preview(
 p_student_id uuid
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $ccp_student_lifecycle_preview$
DECLARE
 v_teacher uuid:=auth.uid();
 v_timezone text;v_today date;v_now timestamptz;
 v_student public.students%ROWTYPE;
 v_groups integer;v_slots integer;v_future integer;
 v_current jsonb;v_future_periods jsonb;v_previous jsonb;
 v_credits jsonb;
BEGIN
 IF v_teacher IS NULL OR p_student_id IS NULL THEN
  RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_student FROM public.students
 WHERE teacher_id=v_teacher AND id=p_student_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501';END IF;
 SELECT timezone INTO v_timezone FROM public.teacher_settings
 WHERE teacher_id=v_teacher;
 v_now:=statement_timestamp();
 v_today:=(v_now AT TIME ZONE coalesce(v_timezone,'UTC'))::date;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'membershipId',e.id,'workplaceId',e.workplace_id,
  'startsOn',e.starts_on,'endsOn',e.ends_on,'revision',e.revision)
  ORDER BY e.workplace_id,e.starts_on),'[]'::jsonb)
 INTO v_current FROM public.workplace_enrollments e
 JOIN public.workplaces w ON w.id=e.workplace_id AND w.teacher_id=e.teacher_id
 WHERE e.teacher_id=v_teacher AND e.student_id=p_student_id
   AND e.cancelled_at IS NULL
   AND (e.starts_on IS NULL OR e.starts_on<=(v_now AT TIME ZONE w.timezone)::date)
   AND (e.ends_on IS NULL OR e.ends_on>=(v_now AT TIME ZONE w.timezone)::date);
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'membershipId',e.id,'workplaceId',e.workplace_id,
  'startsOn',e.starts_on,'endsOn',e.ends_on,'revision',e.revision)
  ORDER BY e.workplace_id,e.starts_on),'[]'::jsonb)
 INTO v_future_periods FROM public.workplace_enrollments e
 JOIN public.workplaces w ON w.id=e.workplace_id AND w.teacher_id=e.teacher_id
 WHERE e.teacher_id=v_teacher AND e.student_id=p_student_id
   AND e.cancelled_at IS NULL AND e.starts_on>(v_now AT TIME ZONE w.timezone)::date;
 SELECT coalesce(jsonb_agg(DISTINCT e.workplace_id),'[]'::jsonb)
 INTO v_previous FROM public.workplace_enrollments e
 JOIN public.workplaces w ON w.id=e.workplace_id AND w.teacher_id=e.teacher_id
 WHERE e.teacher_id=v_teacher AND e.student_id=p_student_id
   AND e.cancelled_at IS NULL
   -- A cancelled future period is not proof that the learner ever attended
   -- this workplace; suggestions must be historical, not guessed.
   AND (e.starts_on IS NULL OR e.starts_on<=(v_now AT TIME ZONE w.timezone)::date);
 SELECT count(*)::integer INTO v_groups FROM public.group_enrollments g
 JOIN public.workplaces w ON w.id=g.workplace_id AND w.teacher_id=g.teacher_id
 WHERE g.teacher_id=v_teacher AND g.student_id=p_student_id AND g.cancelled_at IS NULL
   AND (g.ends_on IS NULL OR g.ends_on>=(v_now AT TIME ZONE w.timezone)::date);
 SELECT count(*)::integer INTO v_slots FROM public.lesson_slots l
 JOIN public.workplaces w ON w.id=l.workplace_id AND w.teacher_id=l.teacher_id
 WHERE l.teacher_id=v_teacher AND l.student_id=p_student_id AND l.active
   AND (l.end_date IS NULL OR l.end_date>=(v_now AT TIME ZONE w.timezone)::date);
 SELECT count(DISTINCT sess.id)::integer INTO v_future
 FROM public.teaching_sessions sess
 WHERE sess.teacher_id=v_teacher AND sess.status='scheduled'
  AND sess.starts_at>=v_now
  AND (sess.student_id=p_student_id OR EXISTS(
   SELECT 1 FROM public.session_participants sp
    WHERE sp.teacher_id=v_teacher AND sp.session_id=sess.id
      AND sp.student_id=p_student_id));
 SELECT coalesce(jsonb_agg(public.ccp_coaching_credit_preview(cp.id) ORDER BY cp.starts_on,cp.id),'[]'::jsonb)
 INTO v_credits FROM public.credit_packages cp
 WHERE cp.teacher_id=v_teacher AND cp.student_id=p_student_id;
 RETURN jsonb_build_object(
  'studentId',p_student_id,'archived',v_student.archived_at IS NOT NULL,
  'archivedAt',v_student.archived_at,'expectedUpdatedAt',v_student.updated_at,
  'teacherLocalToday',v_today,'currentMemberships',v_current,
  'futureMemberships',v_future_periods,'previousWorkplaceIds',v_previous,
  'activeGroupMemberships',v_groups,'activeRecurringSlots',v_slots,
  'futureSessions',v_future,'creditPackages',v_credits,
  'canArchive',(v_student.archived_at IS NULL AND
    v_groups=0 AND v_slots=0 AND v_future=0),
  'canReactivate',v_student.archived_at IS NOT NULL,
  'creditPolicy','hold_without_refund_transfer_or_expiry_change',
  'commitPolicy','current_memberships_closed_future_memberships_cancelled');
END;
$ccp_student_lifecycle_preview$;
CREATE OR REPLACE FUNCTION public.ccp_student_lifecycle_commit(
 p_student_id uuid,p_mode text,p_expected_updated_at timestamptz,
 p_selected_workplaces uuid[],p_request_id uuid,p_reason text,
 p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $ccp_student_lifecycle_commit$
DECLARE
 v_teacher uuid:=auth.uid();
 v_local_today date;v_now timestamptz;v_student public.students%ROWTYPE;
 v_saved public.agent_tool_receipts%ROWTYPE;
 v_hash text;v_result jsonb;
 v_workplace uuid;v_groups integer;v_slots integer;v_future integer;
 v_active integer;v_cancelled integer;
BEGIN
 IF v_teacher IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501';END IF;
 IF p_student_id IS NULL OR p_request_id IS NULL OR
   p_mode NOT IN ('archive','reactivate') OR p_mode IS NULL OR
   p_expected_updated_at IS NULL OR p_confirmed IS DISTINCT FROM true OR
   p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 OR
   (p_mode='archive' AND coalesce(cardinality(p_selected_workplaces),0)<>0) OR
   coalesce(cardinality(p_selected_workplaces),0)>50 THEN
   RAISE EXCEPTION 'LIFECYCLE_REQUIRES_REVIEW' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM public.teachers WHERE id=v_teacher FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501';END IF;
 v_hash:=md5(jsonb_build_array(p_student_id,p_mode,p_expected_updated_at,
  p_selected_workplaces,p_reason,p_confirmed)::text);
 SELECT * INTO v_saved FROM public.agent_tool_receipts
 WHERE teacher_id=v_teacher AND idempotency_key=p_request_id;
 IF FOUND THEN
  IF v_saved.operation<>'student.lifecycle' OR v_saved.request_hash<>v_hash THEN
   RAISE EXCEPTION 'LIFECYCLE_REQUEST_CONFLICT' USING ERRCODE='23505';
  END IF;
  RETURN v_saved.receipt||jsonb_build_object('replayed',true);
 END IF;
 SELECT * INTO v_student FROM public.students
 WHERE teacher_id=v_teacher AND id=p_student_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501';END IF;
 IF v_student.updated_at<>p_expected_updated_at THEN
  RAISE EXCEPTION 'LIFECYCLE_REVISION_CONFLICT' USING ERRCODE='23505';
 END IF;
 v_now:=clock_timestamp();
 -- Every interval is a civil date at its own workplace, never the
 -- teacher's reporting timezone. Capture one instant for the transaction.
 -- Lock the periods BEFORE checking scheduling conflicts. Group/session guards
 -- take SHARE locks on the same rows; no concurrent child can sneak past the
 -- blocker scan and survive after the period is closed.
 PERFORM 1 FROM public.workplace_enrollments e
 WHERE e.teacher_id=v_teacher AND e.student_id=p_student_id
   AND e.cancelled_at IS NULL
 ORDER BY e.id FOR UPDATE;
 IF p_mode='archive' THEN
  IF v_student.archived_at IS NOT NULL THEN
   RAISE EXCEPTION 'STUDENT_ALREADY_ARCHIVED' USING ERRCODE='23505';
  END IF;
  SELECT count(*)::integer INTO v_groups FROM public.group_enrollments g
   JOIN public.workplaces w ON w.id=g.workplace_id AND w.teacher_id=g.teacher_id
   WHERE g.teacher_id=v_teacher AND g.student_id=p_student_id AND g.cancelled_at IS NULL
    AND (g.ends_on IS NULL OR g.ends_on>=(v_now AT TIME ZONE w.timezone)::date);
  SELECT count(*)::integer INTO v_slots FROM public.lesson_slots l
   JOIN public.workplaces w ON w.id=l.workplace_id AND w.teacher_id=l.teacher_id
   WHERE l.teacher_id=v_teacher AND l.student_id=p_student_id AND l.active
    AND (l.end_date IS NULL OR l.end_date>=(v_now AT TIME ZONE w.timezone)::date);
  SELECT count(DISTINCT sess.id)::integer INTO v_future
   FROM public.teaching_sessions sess
   WHERE sess.teacher_id=v_teacher AND sess.status='scheduled'
    AND sess.starts_at>=v_now
    AND (sess.student_id=p_student_id OR EXISTS(
     SELECT 1 FROM public.session_participants sp
      WHERE sp.teacher_id=v_teacher AND sp.session_id=sess.id
       AND sp.student_id=p_student_id));
  IF v_groups>0 OR v_slots>0 OR v_future>0 THEN
   RAISE EXCEPTION 'FUTURE_COMMITMENTS' USING ERRCODE='23503';
  END IF;
  UPDATE public.workplace_enrollments e
   SET cancelled_at=v_now,cancel_reason=btrim(p_reason)
   FROM public.workplaces w
   WHERE w.id=e.workplace_id AND w.teacher_id=e.teacher_id
    AND e.teacher_id=v_teacher AND e.student_id=p_student_id
    AND e.cancelled_at IS NULL AND e.starts_on>=(v_now AT TIME ZONE w.timezone)::date
    AND (e.ends_on IS NULL OR e.ends_on>=(v_now AT TIME ZONE w.timezone)::date);
  GET DIAGNOSTICS v_cancelled=ROW_COUNT;
  UPDATE public.workplace_enrollments e
   SET ends_on=(v_now AT TIME ZONE w.timezone)::date-1,end_reason=btrim(p_reason)
   FROM public.workplaces w
   WHERE w.id=e.workplace_id AND w.teacher_id=e.teacher_id
    AND e.teacher_id=v_teacher AND e.student_id=p_student_id
    AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<(v_now AT TIME ZONE w.timezone)::date)
    AND (e.ends_on IS NULL OR e.ends_on>=(v_now AT TIME ZONE w.timezone)::date);
  GET DIAGNOSTICS v_active=ROW_COUNT;
  UPDATE public.students SET archived_at=clock_timestamp()
  WHERE teacher_id=v_teacher AND id=p_student_id
  RETURNING * INTO v_student;
  v_result:=jsonb_build_object(
   'studentId',p_student_id,'mode',p_mode,'archived',true,
   'closedPeriods',v_active,'cancelledPeriods',v_cancelled,
   'creditPolicy','hold_without_refund_transfer_or_expiry_change',
   'expectedUpdatedAt',v_student.updated_at);
 ELSE
  IF v_student.archived_at IS NULL THEN
   RAISE EXCEPTION 'STUDENT_NOT_ARCHIVED' USING ERRCODE='23505';
  END IF;
  IF (SELECT count(*) FROM unnest(coalesce(p_selected_workplaces,'{}'::uuid[])) x)
    <> (SELECT count(DISTINCT x) FROM unnest(coalesce(p_selected_workplaces,'{}'::uuid[])) x)
  THEN RAISE EXCEPTION 'DUPLICATE_WORKPLACE_SELECTION' USING ERRCODE='22023';
  END IF;
  -- Historical evidence must exist for every selected workplace. The
  -- student-to-workplace link is NOT inferred from attendance materials.
  FOREACH v_workplace IN ARRAY coalesce(p_selected_workplaces,'{}'::uuid[]) LOOP
   SELECT (v_now AT TIME ZONE w.timezone)::date INTO v_local_today FROM public.workplaces w
     WHERE w.id=v_workplace AND w.teacher_id=v_teacher AND w.archived_at IS NULL;
   IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e
     WHERE e.workplace_id=v_workplace AND e.teacher_id=v_teacher
      AND e.student_id=p_student_id AND e.cancelled_at IS NULL
      AND (e.starts_on IS NULL OR e.starts_on<=v_local_today)) THEN
    RAISE EXCEPTION 'WORKPLACE_NOT_PREVIOUSLY_VERIFIED'
     USING ERRCODE='42501';
   END IF;
   IF EXISTS(SELECT 1 FROM public.workplace_enrollments e
     WHERE e.workplace_id=v_workplace AND e.teacher_id=v_teacher
      AND e.student_id=p_student_id AND e.cancelled_at IS NULL
      AND (e.ends_on IS NULL OR e.ends_on>=v_local_today)) THEN
    RAISE EXCEPTION 'WORKPLACE_OVERLAP' USING ERRCODE='23505';
   END IF;
  END LOOP;
  UPDATE public.students SET archived_at=NULL
  WHERE teacher_id=v_teacher AND id=p_student_id RETURNING * INTO v_student;
  FOREACH v_workplace IN ARRAY coalesce(p_selected_workplaces,'{}'::uuid[]) LOOP
   INSERT INTO public.workplace_enrollments
    (teacher_id,student_id,workplace_id,starts_on,source)
   SELECT v_teacher,p_student_id,w.id,(v_now AT TIME ZONE w.timezone)::date,'manual'
   FROM public.workplaces w WHERE w.id=v_workplace AND w.teacher_id=v_teacher AND w.archived_at IS NULL;
  END LOOP;
  v_result:=jsonb_build_object(
   'studentId',p_student_id,'mode',p_mode,'archived',false,
   'restoredWorkplaces',to_jsonb(coalesce(p_selected_workplaces,'{}'::uuid[])),
   'creditPolicy','hold_released_no_automatic_redemption_or_expiry_extension',
   'expectedUpdatedAt',v_student.updated_at);
 END IF;
 INSERT INTO public.agent_tool_receipts
 (teacher_id,idempotency_key,operation,request_hash,receipt)
 VALUES(v_teacher,p_request_id,'student.lifecycle',v_hash,v_result);
 RETURN v_result||jsonb_build_object('replayed',false);
END;
$ccp_student_lifecycle_commit$;
CREATE OR REPLACE FUNCTION public.ccp_workplace_enrollment_end_preview(
 p_workplace_id uuid,p_student_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $ccp_enrollment_end_preview$
DECLARE
 v_teacher uuid:=auth.uid();v_timezone text;v_today date;
 v_row public.workplace_enrollments%ROWTYPE;
 v_groups integer;v_future integer;v_slots integer;v_group_reviews jsonb;
BEGIN
 IF v_teacher IS NULL OR p_workplace_id IS NULL OR p_student_id IS NULL THEN
   RAISE EXCEPTION 'INVALID_ENROLLMENT_PREVIEW' USING ERRCODE='42501';
 END IF;
 SELECT timezone INTO v_timezone FROM public.workplaces
   WHERE teacher_id=v_teacher AND id=p_workplace_id;
 v_today:=(clock_timestamp() AT TIME ZONE coalesce(v_timezone,'UTC'))::date;
 SELECT * INTO v_row FROM public.workplace_enrollments e
 WHERE e.teacher_id=v_teacher AND e.workplace_id=p_workplace_id
   AND e.student_id=p_student_id AND e.cancelled_at IS NULL
   AND (e.starts_on IS NULL OR e.starts_on<=v_today)
   AND (e.ends_on IS NULL OR e.ends_on>=v_today)
 ORDER BY e.starts_on DESC NULLS LAST LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACTIVE_ENROLLMENT_NOT_FOUND'
   USING ERRCODE='42501';END IF;
 v_group_reviews:=public.ccp_coaching_group_closure_plan(v_teacher,v_row.id,v_today);
 v_groups:=jsonb_array_length(v_group_reviews);
 SELECT count(*)::integer INTO v_future
 FROM public.teaching_sessions sess
 WHERE sess.teacher_id=v_teacher AND sess.workplace_id=p_workplace_id
   AND sess.status='scheduled' AND sess.starts_at>=clock_timestamp()
   AND (sess.student_id=p_student_id OR EXISTS(
     SELECT 1 FROM public.session_participants sp
      WHERE sp.teacher_id=v_teacher AND sp.session_id=sess.id
        AND sp.student_id=p_student_id));
 SELECT count(*)::integer INTO v_slots FROM public.lesson_slots
 WHERE teacher_id=v_teacher AND student_id=p_student_id
   AND active AND (end_date IS NULL OR end_date>=v_today) AND (workplace_id=p_workplace_id);
 RETURN jsonb_build_object(
  'membershipId',v_row.id,'workplaceId',p_workplace_id,'studentId',p_student_id,
  'startsOn',v_row.starts_on,'revision',v_row.revision,
  'activeGroups',v_groups,'futureSessions',v_future,'activeSlots',v_slots,
  'canEnd',(v_groups=0 AND v_future=0 AND v_slots=0),
  'canEndAfterGroupReview',(v_future=0 AND v_slots=0),'affectedGroupMemberships',v_group_reviews,
  'creditPolicy','hold_without_refund_transfer_or_expiry_change',
  'endOn',CASE WHEN v_row.starts_on IS NULL OR v_row.starts_on<v_today
     THEN v_today-1 ELSE v_today END,
  'sameDayCancellation',v_row.starts_on>=v_today);
END;
$ccp_enrollment_end_preview$;
CREATE OR REPLACE FUNCTION public.ccp_workplace_enrollment_end_commit(
 p_workplace_id uuid,p_student_id uuid,p_expected_revision bigint,
 p_request_id uuid,p_reason text,p_confirmed boolean,p_group_reviews jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $ccp_enrollment_end_commit$
DECLARE
 v_teacher uuid:=auth.uid();v_timezone text;v_today date;
 v_row public.workplace_enrollments%ROWTYPE;
 v_saved public.agent_tool_receipts%ROWTYPE;
 v_hash text;v_result jsonb;v_group_reviews jsonb;v_group_review jsonb;
BEGIN
 IF v_teacher IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'
   USING ERRCODE='42501';END IF;
 IF p_workplace_id IS NULL OR p_student_id IS NULL OR p_expected_revision IS NULL
  OR p_expected_revision<1 OR p_request_id IS NULL
  OR p_confirmed IS DISTINCT FROM true OR p_reason IS NULL
  OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000
  OR jsonb_typeof(p_group_reviews) IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'ENROLLMENT_END_REQUIRES_REVIEW'
      USING ERRCODE='22023';
 END IF;
 v_hash:=md5(jsonb_build_array('membership.end',p_workplace_id,p_student_id,
   p_expected_revision,p_reason,p_confirmed,p_group_reviews)::text);
 PERFORM public.ccp_coaching_lock_owner(v_teacher);
 SELECT * INTO v_saved FROM public.agent_tool_receipts
 WHERE teacher_id=v_teacher AND idempotency_key=p_request_id;
 IF FOUND THEN
   IF v_saved.operation<>'membership.end' OR v_saved.request_hash<>v_hash THEN
     RAISE EXCEPTION 'MEMBERSHIP_REQUEST_CONFLICT' USING ERRCODE='23505';
   END IF;
   RETURN v_saved.receipt||jsonb_build_object('replayed',true);
 END IF;
 SELECT timezone INTO v_timezone FROM public.workplaces
   WHERE teacher_id=v_teacher AND id=p_workplace_id;
 v_today:=(clock_timestamp() AT TIME ZONE coalesce(v_timezone,'UTC'))::date;
 SELECT * INTO v_row FROM public.workplace_enrollments e
 WHERE e.teacher_id=v_teacher AND e.workplace_id=p_workplace_id
   AND e.student_id=p_student_id AND e.cancelled_at IS NULL
   AND (e.starts_on IS NULL OR e.starts_on<=v_today)
   AND (e.ends_on IS NULL OR e.ends_on>=v_today)
 ORDER BY e.starts_on DESC NULLS LAST LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACTIVE_ENROLLMENT_NOT_FOUND'
   USING ERRCODE='42501'; END IF;
 IF v_row.revision<>p_expected_revision THEN
   RAISE EXCEPTION 'MEMBERSHIP_REVISION_CONFLICT' USING ERRCODE='23505';
 END IF;
 v_group_reviews:=public.ccp_coaching_group_closure_plan(v_teacher,v_row.id,v_today);
 IF p_group_reviews IS DISTINCT FROM v_group_reviews THEN
  RAISE EXCEPTION 'REVIEW_AFFECTED_GROUP_MEMBERSHIPS' USING ERRCODE='23505'; END IF;
 IF EXISTS(SELECT 1 FROM public.lesson_slots
   WHERE teacher_id=v_teacher AND student_id=p_student_id
     AND workplace_id=p_workplace_id AND active AND (end_date IS NULL OR end_date>=v_today))
 OR EXISTS(SELECT 1 FROM public.teaching_sessions sess
   WHERE sess.teacher_id=v_teacher AND sess.workplace_id=p_workplace_id
    AND sess.status='scheduled' AND sess.starts_at>=clock_timestamp()
    AND (sess.student_id=p_student_id OR EXISTS (
      SELECT 1 FROM public.session_participants sp
      WHERE sp.teacher_id=v_teacher AND sp.session_id=sess.id
        AND sp.student_id=p_student_id))) THEN
   RAISE EXCEPTION 'FUTURE_COMMITMENTS' USING ERRCODE='23503';
 END IF;
 FOR v_group_review IN SELECT value FROM jsonb_array_elements(v_group_reviews) LOOP
  PERFORM public.ccp_coaching_close_group(v_teacher,(v_group_review->>'membershipId')::uuid,
    (v_group_review->>'expectedRevision')::bigint,v_group_review->>'mode',
    (v_group_review->>'endsOn')::date,p_reason);
 END LOOP;
 IF v_row.starts_on IS NOT NULL AND v_row.starts_on>=v_today THEN
   UPDATE public.workplace_enrollments SET
     cancelled_at=clock_timestamp(),cancel_reason=p_reason
    WHERE id=v_row.id AND teacher_id=v_teacher RETURNING * INTO v_row;
 ELSE
   UPDATE public.workplace_enrollments SET
     ends_on=v_today-1,end_reason=p_reason
    WHERE id=v_row.id AND teacher_id=v_teacher RETURNING * INTO v_row;
 END IF;
 v_result:=jsonb_build_object('membershipId',v_row.id,
  'workplaceId',v_row.workplace_id,'studentId',v_row.student_id,
  'revision',v_row.revision,'endsOn',v_row.ends_on,
  'cancelledAt',v_row.cancelled_at,'removed',true,'closedGroupMemberships',v_group_reviews,
  'creditPolicy','hold_without_refund_transfer_or_expiry_change');
 INSERT INTO public.agent_tool_receipts
 (teacher_id,idempotency_key,operation,request_hash,receipt)
 VALUES(v_teacher,p_request_id,'membership.end',v_hash,v_result);
 RETURN v_result||jsonb_build_object('replayed',false);
END;
$ccp_enrollment_end_commit$;
REVOKE ALL ON FUNCTION public.agent_coaching_mutate(text,jsonb,timestamptz,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.agent_coaching_mutate(text,jsonb,timestamptz,uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_student_lifecycle_preview(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_student_lifecycle_preview(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_student_lifecycle_commit(uuid,text,timestamptz,uuid[],uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_student_lifecycle_commit(uuid,text,timestamptz,uuid[],uuid,text,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_workplace_enrollment_end_preview(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_workplace_enrollment_end_preview(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_workplace_enrollment_end_commit(uuid,uuid,bigint,uuid,text,boolean,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_workplace_enrollment_end_commit(uuid,uuid,bigint,uuid,text,boolean,jsonb) TO authenticated;
