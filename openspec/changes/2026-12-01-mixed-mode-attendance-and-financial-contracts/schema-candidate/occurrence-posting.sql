-- Construction input for the single clean baseline. All amounts are
-- integer currency minor units. Preview and commit share the same evaluator;
-- no posted amount is accepted merely because a caller supplies it.
-- Assemble after teaching-writers.sql.

CREATE FUNCTION public.ccp_coaching_billable_attendance(
 p_terms public.compensation_agreement_versions,p_attendance public.session_attendance,
 p_session public.teaching_sessions
) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $billable$
 SELECT coalesce((p_attendance).status_origin='teacher_observed'
   AND ((p_session).makeup_for_session_id IS NULL OR (p_terms).bill_makeup)
   AND CASE (p_attendance).status
    WHEN 'present' THEN (p_session).status='completed' AND (p_terms).bill_attended
    WHEN 'late' THEN (p_session).status='completed' AND (p_terms).bill_attended
    WHEN 'absent' THEN (p_terms).bill_no_show
    WHEN 'student_cancelled' THEN
     (p_attendance).cancellation_policy_snapshot_origin='observed' AND
     CASE WHEN (p_attendance).cancellation_was_timely_snapshot
      THEN (p_terms).bill_timely_student_cancel
      WHEN (p_attendance).cancellation_was_timely_snapshot IS FALSE THEN (p_terms).bill_late_student_cancel
      ELSE false END
    WHEN 'teacher_cancelled' THEN (p_terms).bill_teacher_cancel
    ELSE false END,false)
$billable$;

-- Eligibility for instructor work is independent of learner billing.
CREATE FUNCTION public.ccp_coaching_instructor_payable(
 p_terms public.compensation_agreement_versions,p_session public.teaching_sessions
) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $instructor_payable$
 SELECT coalesce((p_session).instructor_outcome_origin='teacher_observed'
  AND ((p_session).makeup_for_session_id IS NULL OR (p_terms).bill_makeup)
  AND CASE (p_session).instructor_outcome
   WHEN 'worked' THEN (p_terms).bill_instructor_work
   WHEN 'available' THEN (p_terms).bill_instructor_availability
   ELSE false END,false)
$instructor_payable$;
REVOKE ALL ON FUNCTION public.ccp_coaching_instructor_payable(public.compensation_agreement_versions,public.teaching_sessions) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_calculate_occurrence(
 p_teacher uuid,p_session uuid,p_student uuid,p_role public.coaching_agreement_role,
 p_selected_extras uuid[]
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $occurrence$
DECLARE s public.teaching_sessions%ROWTYPE; v public.compensation_agreement_versions%ROWTYPE;
 snap public.session_financial_terms_snapshots%ROWTYPE; c public.compensation_agreement_components%ROWTYPE;
 att public.session_attendance%ROWTYPE; earlier record; historical_terms public.compensation_agreement_versions%ROWTYPE; historical_att public.session_attendance%ROWTYPE; eligible boolean; roster_count bigint; marked_count bigint;
 qualifying bigint; attended bigint; minutes bigint; prior_minutes bigint; prior_sessions bigint;
 remaining_minutes bigint; period_from date; selected uuid[]:=ARRAY[]::uuid[];
 payer uuid; amount numeric:=0; component_amount numeric; units bigint;
 breakdown jsonb:='[]'::jsonb; evidence jsonb; prior_evidence jsonb; chosen boolean;
BEGIN
 IF p_role IS NULL OR p_selected_extras IS NULL OR array_position(p_selected_extras,NULL) IS NOT NULL
    OR cardinality(p_selected_extras)>12 OR cardinality(p_selected_extras)<>(SELECT count(DISTINCT x) FROM unnest(p_selected_extras) x)
    OR ((p_role='coach_earning')<>(p_student IS NULL)) THEN
  RAISE EXCEPTION 'INVALID_OCCURRENCE_CALCULATION' USING ERRCODE='22023';
 END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=p_teacher AND id=p_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id AND sp.student_id=p_student) THEN RAISE EXCEPTION 'PARTICIPANT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.status NOT IN ('completed','cancelled') THEN RAISE EXCEPTION 'FINAL_SESSION_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO snap FROM public.session_financial_terms_snapshots
 WHERE teacher_id=p_teacher AND session_id=s.id AND student_id IS NOT DISTINCT FROM p_student AND role=p_role
 ORDER BY review_revision DESC LIMIT 1;
 IF NOT FOUND OR snap.version_id IS NULL OR snap.service_on IS DISTINCT FROM public.ccp_coaching_service_date(s)
 OR (p_student IS NOT NULL AND EXISTS(SELECT 1 FROM public.session_roster_corrections r
  WHERE r.teacher_id=p_teacher AND r.session_id=p_session AND r.created_at>=snap.created_at
  AND r.corrected_students ? p_student::text AND NOT r.previous_students ? p_student::text)) THEN
  RAISE EXCEPTION 'FINANCIAL_TERMS_REVIEW_REQUIRED' USING ERRCODE='23514';
 END IF;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=snap.version_id;
 IF NOT FOUND OR v.agreement_role<>p_role THEN RAISE EXCEPTION 'FINANCIAL_TERMS_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 IF s.group_id IS NOT NULL AND (
  p_role='participant_charge' OR EXISTS(SELECT 1 FROM public.compensation_agreement_components component
   WHERE component.teacher_id=p_teacher AND component.version_id=v.id AND component.kind='per_student'))
  AND EXISTS(SELECT 1 FROM public.session_participants sp
   LEFT JOIN public.group_enrollments g ON g.id=sp.group_membership_id AND g.teacher_id=sp.teacher_id
   WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id AND (p_student IS NULL OR sp.student_id=p_student)
    AND (g.id IS NULL OR g.start_date_unknown OR sp.group_membership_revision IS NULL)) THEN
  RAISE EXCEPTION 'VERIFIED_GROUP_MEMBERSHIP_REQUIRED_FOR_FINANCE' USING ERRCODE='23514'; END IF;
 IF p_role='coach_earning' THEN
  IF s.instructor_outcome_origin<>'teacher_observed' THEN
   RAISE EXCEPTION 'VERIFIED_INSTRUCTOR_OUTCOME_REQUIRED' USING ERRCODE='23514'; END IF;
  SELECT count(*),count(a.id),count(*) FILTER(WHERE public.ccp_coaching_billable_attendance(v,a,s)),
   count(*) FILTER(WHERE a.status IN ('present','late') AND public.ccp_coaching_billable_attendance(v,a,s)),
   jsonb_agg(jsonb_build_object('studentId',sp.student_id,'attendanceId',a.id,'revision',a.updated_at,'status',a.status,
    'billable',public.ccp_coaching_billable_attendance(v,a,s)) ORDER BY sp.student_id)
  INTO roster_count,marked_count,qualifying,attended,evidence
  FROM public.session_participants sp LEFT JOIN public.session_attendance a
   ON a.teacher_id=sp.teacher_id AND a.session_id=sp.session_id AND a.student_id=sp.student_id
  WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id;
  IF EXISTS(SELECT 1 FROM public.compensation_agreement_components cp WHERE cp.teacher_id=p_teacher AND cp.version_id=v.id AND cp.kind='per_student')
   AND (roster_count=0 OR marked_count<>roster_count OR EXISTS(
   SELECT 1 FROM public.session_attendance a WHERE a.teacher_id=p_teacher AND a.session_id=s.id
    AND a.status_origin<>'teacher_observed')) THEN
   RAISE EXCEPTION 'VERIFIED_COMPLETE_ROSTER_REQUIRED' USING ERRCODE='23514';
  END IF;
  qualifying:=CASE WHEN public.ccp_coaching_instructor_payable(v,s) THEN 1 ELSE 0 END;
  payer:=snap.billing_account_id;
 ELSE
  SELECT * INTO att FROM public.session_attendance WHERE teacher_id=p_teacher AND session_id=s.id AND student_id=p_student;
  IF NOT FOUND OR att.status_origin<>'teacher_observed' THEN
   RAISE EXCEPTION 'VERIFIED_PARTICIPANT_ATTENDANCE_REQUIRED' USING ERRCODE='23514'; END IF;
  qualifying:=CASE WHEN public.ccp_coaching_billable_attendance(v,att,s) THEN 1 ELSE 0 END;
  attended:=CASE WHEN qualifying=1 AND att.status IN ('present','late') THEN 1 ELSE 0 END;
  evidence:=jsonb_build_array(jsonb_build_object('studentId',p_student,'attendanceId',att.id,'revision',att.updated_at,
    'status',att.status,'billable',qualifying=1));
  IF v.model<>'waived' AND qualifying>0 THEN payer:=snap.billing_account_id; END IF;
 END IF;
 minutes:=CASE WHEN s.actual_duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN s.actual_duration_minutes END;
 period_from:=date_trunc('month',snap.service_on::timestamp)::date;
 FOR c IN SELECT * FROM public.compensation_agreement_components WHERE teacher_id=p_teacher AND version_id=v.id ORDER BY ordinal LOOP
  -- Period base/revenue components never generate a per-occurrence debt.
  IF c.kind IN ('fixed_period','fixed_course','revenue_share') THEN CONTINUE; END IF;
  IF c.eligibility='teacher_selected' THEN
   IF NOT c.id=ANY(p_selected_extras) THEN CONTINUE; END IF;
   selected:=array_append(selected,c.id);
  END IF;
  IF (c.kind='per_student' AND p_role='coach_earning' AND attended=0) OR (c.kind<>'per_student' AND qualifying=0) OR (p_role='participant_charge' AND qualifying=0) THEN CONTINUE; END IF;
  remaining_minutes:=CASE c.hourly_basis
   WHEN 'participant_actual' THEN CASE WHEN att.duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN att.actual_attended_minutes END
   WHEN 'contracted_duration' THEN s.duration_minutes
   ELSE minutes END; prior_minutes:=0; prior_sessions:=0; prior_evidence:='[]'::jsonb;
  IF c.eligibility IN ('after_period_minutes','after_period_sessions') THEN
   -- Count the same stable component across rate versions using each
   -- occurrence's pinned terms and reviewed financial date. Unknown
   -- evidence blocks rather than silently resetting the threshold.
   FOR earlier IN
    SELECT es.*,q.id AS terms_snapshot_id,q.version_id AS historical_version,q.service_on AS historical_day
    FROM public.teaching_sessions es
    LEFT JOIN LATERAL (SELECT x.id,x.version_id,x.service_on FROM public.session_financial_terms_snapshots x
      WHERE x.teacher_id=es.teacher_id AND x.session_id=es.id AND x.role=p_role
        AND x.student_id IS NOT DISTINCT FROM p_student ORDER BY x.review_revision DESC LIMIT 1) q ON true
    WHERE es.teacher_id=p_teacher AND es.status IN ('completed','cancelled') AND es.id<>s.id
     AND es.workplace_id=s.workplace_id
     AND coalesce(public.ccp_coaching_service_date(es),(es.starts_at AT TIME ZONE es.local_timezone)::date) BETWEEN period_from AND snap.service_on
     AND (coalesce(public.ccp_coaching_service_date(es),(es.starts_at AT TIME ZONE es.local_timezone)::date),
       coalesce(es.actual_starts_at,es.starts_at),es.id)<(snap.service_on,coalesce(s.actual_starts_at,s.starts_at),s.id)
     AND (p_student IS NULL OR EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=es.id AND sp.student_id=p_student))
     AND EXISTS(SELECT 1 FROM public.compensation_agreement_components hc WHERE hc.teacher_id=p_teacher
       AND hc.component_key=c.component_key AND hc.version_id=coalesce(q.version_id,public.ccp_coaching_effective_occurrence_agreement(p_teacher,es.id,p_student,p_role)))
    ORDER BY coalesce(public.ccp_coaching_service_date(es),(es.starts_at AT TIME ZONE es.local_timezone)::date),coalesce(es.actual_starts_at,es.starts_at),es.id
   LOOP
    IF earlier.terms_snapshot_id IS NULL OR earlier.historical_version IS NULL OR
     earlier.historical_day IS DISTINCT FROM public.ccp_coaching_service_date(jsonb_populate_record(NULL::public.teaching_sessions,to_jsonb(earlier))) THEN
     RAISE EXCEPTION 'THRESHOLD_REQUIRES_REVIEWED_HISTORICAL_TERMS' USING ERRCODE='23514'; END IF;
    SELECT * INTO historical_terms FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=earlier.historical_version;
    IF p_role='coach_earning' THEN
     IF earlier.instructor_outcome_origin<>'teacher_observed' THEN
      RAISE EXCEPTION 'THRESHOLD_REQUIRES_VERIFIED_INSTRUCTOR_HISTORY' USING ERRCODE='23514'; END IF;
     eligible:=public.ccp_coaching_instructor_payable(historical_terms,jsonb_populate_record(NULL::public.teaching_sessions,to_jsonb(earlier)));
    ELSE
     SELECT * INTO historical_att FROM public.session_attendance WHERE teacher_id=p_teacher AND session_id=earlier.id AND student_id=p_student;
     IF NOT FOUND OR historical_att.status_origin<>'teacher_observed' THEN
      RAISE EXCEPTION 'THRESHOLD_REQUIRES_VERIFIED_HISTORY' USING ERRCODE='23514'; END IF;
     eligible:=public.ccp_coaching_billable_attendance(historical_terms,historical_att,jsonb_populate_record(NULL::public.teaching_sessions,to_jsonb(earlier)));
    END IF;
    prior_evidence:=prior_evidence||jsonb_build_array(jsonb_build_object('sessionId',earlier.id,'revision',earlier.updated_at,
     'termsSnapshotId',earlier.terms_snapshot_id,'versionId',earlier.historical_version,'serviceOn',earlier.historical_day,
     'eligible',eligible,'actualMinutes',earlier.actual_duration_minutes));
    IF NOT eligible THEN CONTINUE; END IF;
    prior_sessions:=prior_sessions+1;
    IF c.eligibility='after_period_minutes' THEN
     IF earlier.actual_duration_minutes IS NULL OR earlier.actual_duration_origin NOT IN ('teacher_observed','teacher_confirmed_planned') THEN
      RAISE EXCEPTION 'THRESHOLD_REQUIRES_VERIFIED_DURATION' USING ERRCODE='23514'; END IF;
     prior_minutes:=prior_minutes+earlier.actual_duration_minutes;
    END IF;
   END LOOP;
   IF c.eligibility='after_period_sessions' AND prior_sessions<c.threshold_quantity THEN CONTINUE; END IF;
   IF c.eligibility='after_period_minutes' THEN
    IF minutes IS NULL THEN RAISE EXCEPTION 'VERIFIED_DURATION_REQUIRED' USING ERRCODE='23514'; END IF;
    remaining_minutes:=greatest(0,minutes-greatest(0,c.threshold_quantity-prior_minutes));
    IF remaining_minutes=0 THEN CONTINUE; END IF;
   END IF;
  END IF;
  IF c.kind='hourly' THEN
   IF remaining_minutes IS NULL THEN RAISE EXCEPTION 'VERIFIED_DURATION_REQUIRED' USING ERRCODE='23514'; END IF;
   units:=remaining_minutes; component_amount:=c.amount_minor::numeric*units/60;
  ELSIF c.kind='per_student' THEN
   units:=attended;component_amount:=c.amount_minor::numeric*units;
  ELSE
   units:=1;component_amount:=c.amount_minor;
  END IF;
  amount:=amount+component_amount;
  breakdown:=breakdown||jsonb_build_array(jsonb_build_object('componentId',c.id,'componentKey',c.component_key,'kind',c.kind,'eligibility',c.eligibility,
   'units',units,'hourlyBasis',c.hourly_basis,'rateMinor',c.amount_minor,'unroundedMinor',component_amount,'priorMinutes',prior_minutes,
   'priorSessions',prior_sessions,'thresholdPeriodStart',CASE WHEN c.threshold_quantity IS NOT NULL THEN period_from END,'thresholdEvidence',prior_evidence));
 END LOOP;
 IF cardinality(selected)<>cardinality(p_selected_extras) THEN RAISE EXCEPTION 'INVALID_EXPLICIT_EXTRA_SELECTION' USING ERRCODE='23514'; END IF;
 IF round(amount)>1000000000 THEN RAISE EXCEPTION 'AMOUNT_OUT_OF_RANGE' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('format',1,'sessionId',s.id,'sessionRevision',s.updated_at,'studentId',p_student,
  'role',p_role,'termsSnapshotId',snap.id,'versionId',v.id,'model',v.model,'workplaceId',s.workplace_id,
  'accountId',payer,'currency',v.currency,'serviceOn',snap.service_on,'billable',qualifying>0,
  'actualMinutes',minutes,'instructorOutcome',s.instructor_outcome,'instructorOutcomeOrigin',s.instructor_outcome_origin,
  'instructorOutcomeRecordedAt',s.instructor_outcome_recorded_at,'financialServiceDateBasis',s.financial_service_date_basis,'attendance',evidence,'components',breakdown,'amountMinor',round(amount)::bigint);
END;
$occurrence$;

-- An explicit split is an assessment of one service, not another debt.
-- The original pinned payer participates; additional same-owner payers
-- are explicitly selected. Currency and service amount come from terms.
CREATE FUNCTION public.ccp_coaching_review_liability_portions(
 p_teacher uuid,calc jsonb,p_due bigint,p_liability_portions jsonb
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $liabilities$
DECLARE x jsonb; payer uuid; qty bigint; total numeric:=0;
 payers uuid[]:='{}'; portions jsonb:='[]'::jsonb; primary_payer uuid; a public.billing_accounts%ROWTYPE;
BEGIN
 IF p_liability_portions IS NULL OR p_liability_portions='null'::jsonb THEN RETURN calc; END IF;
 IF p_due IS NULL OR p_due<=0 OR calc->>'accountId' IS NULL
  OR jsonb_typeof(p_liability_portions) IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'SPLIT_REQUIRES_PAYABLE_ASSESSMENT' USING ERRCODE='23514'; END IF;
 IF jsonb_array_length(p_liability_portions) NOT BETWEEN 2 AND 8 THEN
  RAISE EXCEPTION 'INVALID_LIABILITY_PORTIONS' USING ERRCODE='22023'; END IF;
 primary_payer:=(calc->>'accountId')::uuid;
 FOR x IN SELECT value FROM jsonb_array_elements(p_liability_portions) ORDER BY value->>'billingAccountId' LOOP
  IF jsonb_typeof(x) IS DISTINCT FROM 'object' OR (x-ARRAY['billingAccountId','amountMinor','reason'])<>'{}'::jsonb
   OR jsonb_typeof(x->'billingAccountId') IS DISTINCT FROM 'string' OR jsonb_typeof(x->'amountMinor') IS DISTINCT FROM 'number'
   OR jsonb_typeof(x->'reason') IS DISTINCT FROM 'string' OR length(btrim(x->>'reason')) NOT BETWEEN 8 AND 1000
   OR (x->>'amountMinor')::numeric<>trunc((x->>'amountMinor')::numeric) THEN
   RAISE EXCEPTION 'INVALID_LIABILITY_PORTION' USING ERRCODE='22023'; END IF;
  payer:=(x->>'billingAccountId')::uuid;qty:=(x->>'amountMinor')::bigint;
  IF payer=ANY(payers) OR qty NOT BETWEEN 1 AND 1000000000 THEN
   RAISE EXCEPTION 'INVALID_LIABILITY_PORTION' USING ERRCODE='22023'; END IF;
  SELECT * INTO a FROM public.billing_accounts WHERE teacher_id=p_teacher AND id=payer AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'BILLING_ACCOUNT_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
  payers:=array_append(payers,payer);total:=total+qty;
  portions:=portions||jsonb_build_array(jsonb_build_object('billingAccountId',payer,'amountMinor',qty,'reason',btrim(x->>'reason')));
 END LOOP;
 IF NOT primary_payer=ANY(payers) OR total IS DISTINCT FROM p_due::numeric THEN
  RAISE EXCEPTION 'LIABILITY_PORTIONS_MUST_RECONCILE_ASSESSMENT' USING ERRCODE='23514'; END IF;
 RETURN calc||jsonb_build_object('liabilityPortions',portions);
END;
$liabilities$;
REVOKE ALL ON FUNCTION public.ccp_coaching_review_liability_portions(uuid,jsonb,bigint,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_calculate_occurrence_liabilities(
 p_teacher uuid,p_session uuid,p_student uuid,p_role public.coaching_agreement_role,p_selected_extras uuid[],p_liability_portions jsonb
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $occurrence_liabilities$
DECLARE calc jsonb;
BEGIN
 calc:=public.ccp_coaching_calculate_occurrence(p_teacher,p_session,p_student,p_role,p_selected_extras);
 IF p_liability_portions IS NULL OR p_liability_portions='null'::jsonb THEN RETURN calc; END IF;
 IF p_role IS DISTINCT FROM 'participant_charge' OR p_student IS NULL OR calc->>'model'<>'per_lesson' THEN
  RAISE EXCEPTION 'SPLIT_REQUIRES_PAYABLE_PER_LESSON_ASSESSMENT' USING ERRCODE='23514'; END IF;
 RETURN public.ccp_coaching_review_liability_portions(p_teacher,calc,(calc->>'amountMinor')::bigint,p_liability_portions)
  ||jsonb_build_object('selectedExtras',to_jsonb(p_selected_extras));
END;
$occurrence_liabilities$;
REVOKE ALL ON FUNCTION public.ccp_coaching_calculate_occurrence_liabilities(uuid,uuid,uuid,public.coaching_agreement_role,uuid[],jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_preview_occurrence(
 p_session uuid,p_student uuid,p_role public.coaching_agreement_role,p_selected_extras uuid[],p_liability_portions jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $preview$
DECLARE t uuid:=auth.uid(); result jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 result:=public.ccp_coaching_calculate_occurrence_liabilities(t,p_session,p_student,p_role,p_selected_extras,p_liability_portions);
 RETURN result||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(result));
END;
$preview$;

-- Reuse the same calculator under the owner lock. A changed preview
-- (including a different attendance revision or terms snapshot) is rejected.
CREATE FUNCTION public.ccp_coaching_post_occurrence(
 p_session uuid,p_student uuid,p_role public.coaching_agreement_role,p_selected_extras uuid[],
 p_expected_hash text,p_request uuid,p_confirmed boolean,p_liability_portions jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $post_occurrence$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; calculation jsonb; f public.financial_obligations%ROWTYPE;
 d public.participant_financial_decisions%ROWTYPE; account_id uuid; amount bigint; version_id uuid; service_day date;
 origin public.financial_obligations%ROWTYPE; key text; kind public.coaching_obligation_kind; replaced_id uuid;
 portion jsonb; obligations jsonb:='[]'::jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_hash IS NULL OR p_expected_hash !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'FINANCIAL_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'student',p_student,'role',p_role,
   'extras',p_selected_extras,'preview',p_expected_hash,'liabilityPortions',p_liability_portions));
 prior:=public.ccp_coaching_begin_command('coaching.occurrence.post',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 calculation:=public.ccp_coaching_calculate_occurrence_liabilities(t,p_session,p_student,p_role,p_selected_extras,p_liability_portions);
 IF public.ccp_coaching_command_hash(calculation)<>p_expected_hash THEN RAISE EXCEPTION 'STALE_FINANCIAL_PREVIEW' USING ERRCODE='23514'; END IF;
 IF p_role='participant_charge' AND calculation->>'model' NOT IN ('per_lesson','waived')
  AND NOT (calculation->>'model'='prepaid' AND (calculation->>'billable')::boolean IS FALSE) THEN
  RAISE EXCEPTION 'ARRANGEMENT_REQUIRES_COVERAGE_COMMAND' USING ERRCODE='23514'; END IF;
 IF p_student IS NOT NULL AND EXISTS(SELECT 1 FROM public.session_participants WHERE teacher_id=t AND session_id=p_session AND student_id=p_student AND current_financial_decision_id IS NOT NULL) THEN
  RAISE EXCEPTION 'PARTICIPANT_ALREADY_SETTLED' USING ERRCODE='23514'; END IF;
 amount:=(calculation->>'amountMinor')::bigint;account_id:=(calculation->>'accountId')::uuid;
 version_id:=(calculation->>'versionId')::uuid;service_day:=(calculation->>'serviceOn')::date;
 IF jsonb_typeof(calculation->'liabilityPortions')='array' THEN
  IF EXISTS(SELECT 1 FROM public.financial_obligations old WHERE old.teacher_id=t AND old.session_id=p_session
   AND old.student_id=p_student AND public.ccp_coaching_net_obligation(t,old.id)>0) THEN
   RAISE EXCEPTION 'OCCURRENCE_ALREADY_POSTED' USING ERRCODE='23514'; END IF;
  INSERT INTO public.participant_financial_decisions(teacher_id,session_id,student_id,agreement_version_id,kind,service_amount_minor,
    request_id,request_hash,calculation_snapshot)
  VALUES(t,p_session,p_student,version_id,'split_charge',amount,p_request,h,calculation) RETURNING * INTO d;
  FOR portion IN SELECT value FROM jsonb_array_elements(calculation->'liabilityPortions') LOOP
   account_id:=(portion->>'billingAccountId')::uuid;
   INSERT INTO public.financial_obligations(teacher_id,workplace_id,billing_account_id,agreement_version_id,session_id,
    student_id,liability_decision_id,period_start,period_end,kind,amount_cents,currency,source_key,source_hash,calculation_snapshot,approval_request_id)
   VALUES(t,(calculation->>'workplaceId')::uuid,account_id,version_id,p_session,p_student,d.id,service_day,service_day,'participant_charge',
    (portion->>'amountMinor')::bigint,calculation->>'currency','participant-split:'||d.id||':'||account_id,p_expected_hash,calculation,gen_random_uuid())
   RETURNING * INTO f;
   obligations:=obligations||jsonb_build_array(to_jsonb(f));
  END LOOP;
  UPDATE public.session_participants SET current_financial_decision_id=d.id WHERE teacher_id=t AND session_id=p_session AND student_id=p_student;
  RETURN public.ccp_coaching_finish_command('coaching.occurrence.post',p_request,h,jsonb_build_object('calculation',calculation,
   'obligation',NULL,'obligations',obligations,'decision',to_jsonb(d)));
 END IF;
 IF amount>0 THEN
  IF account_id IS NULL THEN RAISE EXCEPTION 'EXPLICIT_PAYER_REQUIRED' USING ERRCODE='23514'; END IF;
  kind:=CASE WHEN p_role='coach_earning' THEN 'coach_earning'::public.coaching_obligation_kind ELSE 'participant_charge'::public.coaching_obligation_kind END;
  key:=CASE WHEN p_role='coach_earning' THEN 'coach:'||p_session::text ELSE 'participant:'||p_session::text||':'||p_student::text END;
  SELECT * INTO origin FROM public.financial_obligations WHERE teacher_id=t AND source_key=key;
  IF FOUND THEN
   -- Full reversal before replacement. An adjustment preserves original
   -- source identity, never creates a second original receivable.
   IF EXISTS(SELECT 1 FROM public.financial_obligations old WHERE old.teacher_id=t AND (old.id=origin.id OR old.adjusts_obligation_id=origin.id)
      AND public.ccp_coaching_net_obligation(t,old.id)>0) THEN RAISE EXCEPTION 'OCCURRENCE_ALREADY_POSTED' USING ERRCODE='23514'; END IF;
   IF (origin.billing_account_id,origin.currency,origin.period_start) IS DISTINCT FROM (account_id,calculation->>'currency',service_day) THEN
    RAISE EXCEPTION 'REPLACEMENT_COUNTERPARTY_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
   replaced_id:=origin.id;kind:='adjustment';key:='adjustment:'||p_request::text;
  END IF;
  INSERT INTO public.financial_obligations(teacher_id,workplace_id,billing_account_id,agreement_version_id,session_id,
   student_id,adjusts_obligation_id,period_start,period_end,kind,amount_cents,currency,source_key,source_hash,calculation_snapshot,approval_request_id)
  VALUES(t,(calculation->>'workplaceId')::uuid,account_id,version_id,p_session,p_student,replaced_id,service_day,service_day,kind,
   amount,calculation->>'currency',key,p_expected_hash,calculation,p_request) RETURNING * INTO f;
 END IF;
 IF p_role='participant_charge' THEN
  INSERT INTO public.participant_financial_decisions(teacher_id,session_id,student_id,agreement_version_id,kind,service_amount_minor,
    obligation_id,request_id,request_hash,calculation_snapshot)
  VALUES(t,p_session,p_student,version_id,
    CASE WHEN amount>0 THEN 'charge'::public.coaching_settlement_kind
      WHEN calculation->>'model'='waived' THEN 'waived'::public.coaching_settlement_kind
      ELSE 'not_billable'::public.coaching_settlement_kind END,
    CASE WHEN amount>0 THEN amount END,f.id,p_request,h,calculation) RETURNING * INTO d;
  UPDATE public.session_participants SET current_financial_decision_id=d.id
    WHERE teacher_id=t AND session_id=p_session AND student_id=p_student;
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.occurrence.post',p_request,h,jsonb_build_object('calculation',calculation,
  'obligation',CASE WHEN f.id IS NOT NULL THEN to_jsonb(f) END,'decision',CASE WHEN d.id IS NOT NULL THEN to_jsonb(d) END));
END;
$post_occurrence$;

REVOKE ALL ON FUNCTION public.ccp_coaching_billable_attendance(public.compensation_agreement_versions,public.session_attendance,public.teaching_sessions) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_calculate_occurrence(uuid,uuid,uuid,public.coaching_agreement_role,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_occurrence(uuid,uuid,public.coaching_agreement_role,uuid[],jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_occurrence(uuid,uuid,public.coaching_agreement_role,uuid[],jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_post_occurrence(uuid,uuid,public.coaching_agreement_role,uuid[],text,uuid,boolean,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_post_occurrence(uuid,uuid,public.coaching_agreement_role,uuid[],text,uuid,boolean,jsonb) TO authenticated;

CREATE FUNCTION public.ccp_coaching_threshold_history_fenced(p_session public.teaching_sessions)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $threshold_fence$
 SELECT EXISTS(
  SELECT 1 FROM public.financial_obligations f
  JOIN public.compensation_agreement_versions v ON v.teacher_id=f.teacher_id AND v.id=f.agreement_version_id
  JOIN public.compensation_agreements a ON a.teacher_id=v.teacher_id AND a.id=v.agreement_id
  JOIN public.teaching_sessions later ON later.teacher_id=f.teacher_id AND later.id=f.session_id
  CROSS JOIN LATERAL jsonb_array_elements(f.calculation_snapshot->'components') cp
  WHERE f.teacher_id=(p_session).teacher_id AND f.workplace_id=(p_session).workplace_id AND f.session_id<>(p_session).id
   AND cp->>'thresholdPeriodStart' IS NOT NULL AND public.ccp_coaching_net_obligation(f.teacher_id,f.id)>0
   AND (
    EXISTS(SELECT 1 FROM jsonb_array_elements(cp->'thresholdEvidence') evidence WHERE evidence->>'sessionId'=(p_session).id::text)
    OR (
     (a.exact_session_id IS NULL OR a.exact_session_id=(p_session).id)
     AND (a.series_id IS NULL OR a.series_id=(p_session).source_series_id)
     AND (a.group_id IS NULL OR a.group_id=(p_session).group_id)
     AND (a.student_id IS NULL OR a.student_id=(p_session).student_id OR
       EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=(p_session).teacher_id AND sp.session_id=(p_session).id AND sp.student_id=a.student_id))
     AND coalesce(public.ccp_coaching_service_date(p_session),((p_session).starts_at AT TIME ZONE (p_session).local_timezone)::date)
       BETWEEN (cp->>'thresholdPeriodStart')::date AND f.period_start
     AND (coalesce(public.ccp_coaching_service_date(p_session),((p_session).starts_at AT TIME ZONE (p_session).local_timezone)::date),
       coalesce((p_session).actual_starts_at,(p_session).starts_at),(p_session).id)
      < (f.period_start,coalesce(later.actual_starts_at,later.starts_at),later.id)
    )
   )
 )
$threshold_fence$;
REVOKE ALL ON FUNCTION public.ccp_coaching_threshold_history_fenced(public.teaching_sessions) FROM PUBLIC,anon,authenticated,service_role;
