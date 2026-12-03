-- Agreement version write transactions for the clean schema. Scope is
-- immutable; price changes create new dated versions, never update terms.
-- No older model/rate arguments are accepted.

CREATE FUNCTION public.ccp_coaching_save_agreement_version(
 p_agreement uuid,p_expected_revision bigint,p_workplace uuid,p_student uuid,p_group uuid,p_series uuid,p_session uuid,
 p_role public.coaching_agreement_role,p_payer_mode public.coaching_payer_mode,p_account uuid,
 p_currency text,p_model public.coaching_agreement_model,p_from date,p_to date,p_period_start date,p_period_end date,
 p_note text,p_credit_policy text,p_attended boolean,p_no_show boolean,p_timely_cancel boolean,
 p_late_cancel boolean,p_teacher_cancel boolean,p_makeup boolean,p_components jsonb,
 p_close_previous uuid,p_request uuid,p_confirmed boolean,
 p_instructor_policy jsonb DEFAULT '{"worked":true,"availability":false}'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $save_agreement$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; a public.compensation_agreements%ROWTYPE;
 v public.compensation_agreement_versions%ROWTYPE; c public.compensation_agreement_components%ROWTYPE;
 old_v public.compensation_agreement_versions%ROWTYPE; x jsonb; n integer:=0; parts jsonb:='[]'::jsonb;
 snapshot jsonb; closure_day date; previous public.compensation_agreement_components%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_revision IS NULL OR p_expected_revision<0 OR
  (p_agreement IS NULL)<>(p_expected_revision=0) OR p_workplace IS NULL OR p_role IS NULL OR p_payer_mode IS NULL
  OR p_model IS NULL OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' OR p_from IS NULL OR NOT isfinite(p_from)
  OR (p_to IS NOT NULL AND (NOT isfinite(p_to) OR p_to<p_from))
  OR (p_period_start IS NOT NULL AND NOT isfinite(p_period_start)) OR (p_period_end IS NOT NULL AND NOT isfinite(p_period_end))
  OR p_note IS NULL OR length(p_note)>5000 OR num_nonnulls(p_attended,p_no_show,p_timely_cancel,p_late_cancel,p_teacher_cancel,p_makeup)<>6
  OR p_components IS NULL OR jsonb_typeof(p_components)<>'array'
  OR jsonb_typeof(p_instructor_policy) IS DISTINCT FROM 'object'
  OR (p_instructor_policy-ARRAY['worked','availability'])<>'{}'::jsonb
  OR jsonb_typeof(p_instructor_policy->'worked') IS DISTINCT FROM 'boolean'
  OR jsonb_typeof(p_instructor_policy->'availability') IS DISTINCT FROM 'boolean' THEN
  RAISE EXCEPTION 'INVALID_AGREEMENT_CONFIRMATION' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_components)>12 OR (p_agreement IS NULL AND p_close_previous IS NOT NULL) THEN
  RAISE EXCEPTION 'INVALID_AGREEMENT_COMPONENTS' USING ERRCODE='22023';
 END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_components) LOOP
  IF jsonb_typeof(x)<>'object' OR (x-ARRAY['kind','role','eligibility','thresholdQuantity',
   'extraAllQualifyingConfirmed','amountMinor','rateBasisPoints','revenueBasis','periodCadence','hourlyBasis','previousComponentId'])<>'{}'::jsonb
   OR jsonb_typeof(x->'kind') IS DISTINCT FROM 'string'
   OR jsonb_typeof(x->'role') IS DISTINCT FROM 'string'
   OR jsonb_typeof(x->'eligibility') IS DISTINCT FROM 'string'
   OR jsonb_typeof(x->'extraAllQualifyingConfirmed') IS DISTINCT FROM 'boolean'
   OR (x ? 'previousComponentId' AND jsonb_typeof(x->'previousComponentId') NOT IN ('null','string'))
   OR (x ? 'amountMinor' AND jsonb_typeof(x->'amountMinor') NOT IN ('null','number'))
   OR (x ? 'thresholdQuantity' AND jsonb_typeof(x->'thresholdQuantity') NOT IN ('null','number'))
   OR (x ? 'rateBasisPoints' AND jsonb_typeof(x->'rateBasisPoints') NOT IN ('null','number'))
   OR (x ? 'hourlyBasis' AND jsonb_typeof(x->'hourlyBasis') NOT IN ('null','string'))
   OR (x ? 'periodCadence' AND jsonb_typeof(x->'periodCadence') NOT IN ('null','string'))
   OR (x ? 'revenueBasis' AND jsonb_typeof(x->'revenueBasis') NOT IN ('null','string')) THEN
   RAISE EXCEPTION 'INVALID_AGREEMENT_COMPONENT_SHAPE' USING ERRCODE='22023';
  END IF;
 END LOOP;
 snapshot:=jsonb_build_object('agreement',p_agreement,'revision',p_expected_revision,
  'workplace',p_workplace,'student',p_student,'group',p_group,'series',p_series,'session',p_session,
  'role',p_role,'payerMode',p_payer_mode,'account',p_account,'currency',p_currency,'model',p_model,
  'effectiveFrom',p_from,'effectiveTo',p_to,'periodStart',p_period_start,'periodEnd',p_period_end,'note',p_note,
  'creditPolicy',p_credit_policy,'billAttended',p_attended,'billNoShow',p_no_show,'billTimelyCancel',p_timely_cancel,
  'billLateCancel',p_late_cancel,'billTeacherCancel',p_teacher_cancel,'billMakeup',p_makeup,
  'components',p_components,'closePrevious',p_close_previous,'instructorPolicy',p_instructor_policy);
 h:=public.ccp_coaching_command_hash(snapshot);
 prior:=public.ccp_coaching_begin_command('coaching.agreement.saveVersion',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=p_workplace AND currency=p_currency) THEN
  RAISE EXCEPTION 'AGREEMENT_CURRENCY_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF p_student IS NOT NULL AND NOT public.ccp_finance_enrollment_period_lock(t,p_student,p_workplace,p_from,p_to) THEN
  RAISE EXCEPTION 'STUDENT_COMPENSATION_OUTSIDE_ENROLLMENT' USING ERRCODE='23503'; END IF;
 IF p_account IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.billing_accounts
  WHERE teacher_id=t AND id=p_account AND status='active') THEN
  RAISE EXCEPTION 'BILLING_ACCOUNT_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501';
 END IF;
 IF p_agreement IS NULL THEN
  INSERT INTO public.compensation_agreements(teacher_id,workplace_id,student_id,group_id,series_id,exact_session_id,agreement_role)
  VALUES(t,p_workplace,p_student,p_group,p_series,p_session,p_role) RETURNING * INTO a;
 ELSE
  SELECT * INTO a FROM public.compensation_agreements WHERE teacher_id=t AND id=p_agreement FOR UPDATE;
  IF NOT FOUND OR a.status<>'active' THEN RAISE EXCEPTION 'AGREEMENT_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
  IF a.revision<>p_expected_revision THEN RAISE EXCEPTION 'STALE_AGREEMENT_REVISION' USING ERRCODE='23514'; END IF;
  IF (a.workplace_id,a.student_id,a.group_id,a.series_id,a.exact_session_id,a.agreement_role)
    IS DISTINCT FROM (p_workplace,p_student,p_group,p_series,p_session,p_role) THEN
   RAISE EXCEPTION 'AGREEMENT_SCOPE_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  IF p_close_previous IS NOT NULL THEN
   SELECT * INTO old_v FROM public.compensation_agreement_versions
    WHERE teacher_id=t AND id=p_close_previous AND agreement_id=a.id;
   closure_day:=p_from-1;
   IF NOT FOUND OR closure_day<old_v.effective_from OR (old_v.effective_to IS NOT NULL AND closure_day>old_v.effective_to)
    OR EXISTS(SELECT 1 FROM public.compensation_version_closures WHERE teacher_id=t AND version_id=old_v.id) THEN
    RAISE EXCEPTION 'INVALID_PREVIOUS_AGREEMENT_CLOSURE' USING ERRCODE='23514';
   END IF;
   IF EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=t AND f.agreement_version_id=old_v.id
    AND f.period_end>closure_day) OR EXISTS(SELECT 1 FROM public.participant_financial_decisions d JOIN public.teaching_sessions s
    ON s.teacher_id=d.teacher_id AND s.id=d.session_id WHERE d.teacher_id=t AND d.agreement_version_id=old_v.id
    AND public.ccp_coaching_service_date(s)>closure_day) OR EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots snap
     WHERE snap.teacher_id=t AND snap.version_id=old_v.id AND snap.service_on>closure_day) THEN
    RAISE EXCEPTION 'AGREEMENT_CLOSURE_CONFLICTS_WITH_HISTORY' USING ERRCODE='23514';
   END IF;
   INSERT INTO public.compensation_version_closures(version_id,teacher_id,ends_on,reason,request_id)
    VALUES(old_v.id,t,closure_day,'Superseded by explicitly approved new dated version',gen_random_uuid());
  END IF;
  UPDATE public.compensation_agreements SET revision=revision+1,updated_at=clock_timestamp()
   WHERE teacher_id=t AND id=a.id RETURNING * INTO a;
 END IF;
 INSERT INTO public.compensation_agreement_versions(teacher_id,agreement_id,workplace_id,agreement_role,revision,
   billing_account_id,payer_mode,currency,model,effective_from,effective_to,period_start,period_end,terms_note,
   credit_selection_policy,bill_instructor_work,bill_instructor_availability,bill_attended,bill_no_show,bill_timely_student_cancel,bill_late_student_cancel,
   bill_teacher_cancel,bill_makeup,approval_request_id,request_hash)
 VALUES(t,a.id,a.workplace_id,a.agreement_role,a.revision,p_account,p_payer_mode,p_currency,p_model,
   p_from,p_to,p_period_start,p_period_end,p_note,p_credit_policy,(p_instructor_policy->>'worked')::boolean,(p_instructor_policy->>'availability')::boolean,p_attended,p_no_show,p_timely_cancel,
   p_late_cancel,p_teacher_cancel,p_makeup,p_request,h) RETURNING * INTO v;
 FOR x IN SELECT value FROM jsonb_array_elements(p_components) LOOP
  n:=n+1;
  previous:=NULL;
  IF x->>'previousComponentId' IS NOT NULL THEN
   SELECT cp.* INTO previous FROM public.compensation_agreement_components cp
   JOIN public.compensation_agreement_versions pv ON pv.teacher_id=cp.teacher_id AND pv.id=cp.version_id
   WHERE cp.teacher_id=t AND cp.id=(x->>'previousComponentId')::uuid AND pv.agreement_id=a.id
    AND pv.effective_from<v.effective_from;
   IF NOT FOUND THEN RAISE EXCEPTION 'COMPONENT_PREDECESSOR_NOT_OWNED_OR_EARLIER' USING ERRCODE='23514'; END IF;
  END IF;
  INSERT INTO public.compensation_agreement_components(teacher_id,version_id,component_key,previous_component_id,ordinal,kind,component_role,hourly_basis,eligibility,
   threshold_quantity,extra_all_qualifying_confirmed,amount_minor,rate_basis_points,revenue_basis,period_cadence)
  VALUES(t,v.id,coalesce(previous.component_key,gen_random_uuid()),previous.id,n,(x->>'kind')::public.coaching_component_kind,(x->>'role')::public.coaching_component_role,
   (x->>'hourlyBasis')::public.coaching_hourly_basis,(x->>'eligibility')::public.coaching_component_eligibility,(x->>'thresholdQuantity')::integer,
   (x->>'extraAllQualifyingConfirmed')::boolean,(x->>'amountMinor')::bigint,(x->>'rateBasisPoints')::integer,
   (x->>'revenueBasis')::public.coaching_revenue_basis,(x->>'periodCadence')::public.coaching_period_cadence)
  RETURNING * INTO c;
  parts:=parts||jsonb_build_array(to_jsonb(c));
 END LOOP;
 PERFORM public.ccp_coaching_validate_agreement_version(t,v.id);
 RETURN public.ccp_coaching_finish_command('coaching.agreement.saveVersion',p_request,h,
  jsonb_build_object('agreement',to_jsonb(a),'version',to_jsonb(v),'components',parts));
END;
$save_agreement$;

-- Resolution is scoped independently per financial role and service date.
-- Archived headers remain readable for historical dates; closure events
-- rather than current labels define their effective terms.
CREATE FUNCTION public.ccp_coaching_effective_occurrence_agreement(
 p_teacher uuid,p_session uuid,p_student uuid,p_role public.coaching_agreement_role
) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $effective_agreement$
DECLARE s public.teaching_sessions%ROWTYPE; d date; v_id uuid; v_count bigint;
BEGIN
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=p_teacher AND id=p_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_role='coach_earning' AND p_student IS NOT NULL THEN RAISE EXCEPTION 'COACH_SCOPE_IS_OCCURRENCE' USING ERRCODE='22023'; END IF;
 IF p_role='participant_charge' AND (p_student IS NULL OR NOT EXISTS(SELECT 1 FROM public.session_participants
   WHERE teacher_id=p_teacher AND session_id=p_session AND student_id=p_student)) THEN
  RAISE EXCEPTION 'PARTICIPANT_NOT_IN_FROZEN_ROSTER' USING ERRCODE='42501';
 END IF;
 d:=public.ccp_coaching_service_date(s);
 WITH matching AS (
  SELECT v.id,CASE WHEN a.exact_session_id IS NOT NULL THEN 500
    WHEN a.series_id IS NOT NULL THEN 400
    WHEN a.group_id IS NOT NULL THEN 300
    WHEN a.student_id IS NOT NULL THEN 200 ELSE 100 END AS priority
  FROM public.compensation_agreement_versions v JOIN public.compensation_agreements a
    ON a.teacher_id=v.teacher_id AND a.id=v.agreement_id
  LEFT JOIN public.compensation_version_closures cl ON cl.teacher_id=v.teacher_id AND cl.version_id=v.id
  WHERE v.teacher_id=p_teacher AND a.workplace_id=s.workplace_id AND a.agreement_role=p_role
    AND v.effective_from<=d AND d<=least(coalesce(v.effective_to,'infinity'::date),coalesce(cl.ends_on,'infinity'::date))
    AND (a.exact_session_id IS NULL OR a.exact_session_id=s.id)
    AND (a.series_id IS NULL OR a.series_id=s.source_series_id)
    AND (a.group_id IS NULL OR a.group_id=s.group_id)
    AND (a.student_id IS NULL OR a.student_id=CASE WHEN p_role='participant_charge' THEN p_student ELSE s.student_id END)
 ), ranked AS (SELECT id,dense_rank() OVER(ORDER BY priority DESC) AS rank FROM matching)
 SELECT count(*),(array_agg(id ORDER BY id))[1] INTO v_count,v_id FROM ranked WHERE rank=1;
 IF v_count>1 THEN RAISE EXCEPTION 'AMBIGUOUS_EFFECTIVE_AGREEMENT' USING ERRCODE='23514'; END IF;
 RETURN v_id;
END;
$effective_agreement$;

REVOKE ALL ON FUNCTION public.ccp_coaching_effective_occurrence_agreement(uuid,uuid,uuid,public.coaching_agreement_role) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_save_agreement_version(uuid,bigint,uuid,uuid,uuid,uuid,uuid,public.coaching_agreement_role,public.coaching_payer_mode,uuid,text,public.coaching_agreement_model,date,date,date,date,text,text,boolean,boolean,boolean,boolean,boolean,boolean,jsonb,uuid,uuid,boolean,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_save_agreement_version(uuid,bigint,uuid,uuid,uuid,uuid,uuid,public.coaching_agreement_role,public.coaching_payer_mode,uuid,text,public.coaching_agreement_model,date,date,date,date,text,text,boolean,boolean,boolean,boolean,boolean,boolean,jsonb,uuid,uuid,boolean,jsonb) TO authenticated;


CREATE FUNCTION public.ccp_coaching_close_agreement_version(
 p_agreement uuid,p_version uuid,p_expected_revision bigint,p_ends_on date,p_reason text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $close_version$
DECLARE t uuid:=auth.uid(); a public.compensation_agreements%ROWTYPE; v public.compensation_agreement_versions%ROWTYPE;
 h text; prior jsonb; closure public.compensation_version_closures%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_revision IS NULL OR p_expected_revision<1
 OR p_ends_on IS NULL OR NOT isfinite(p_ends_on) OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 THEN
  RAISE EXCEPTION 'INVALID_AGREEMENT_CLOSURE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_array(p_agreement,p_version,p_expected_revision,p_ends_on,p_reason));
 prior:=public.ccp_coaching_begin_command('coaching.agreement.closeVersion',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO a FROM public.compensation_agreements WHERE teacher_id=t AND id=p_agreement FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'AGREEMENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF a.revision<>p_expected_revision THEN RAISE EXCEPTION 'STALE_AGREEMENT_REVISION' USING ERRCODE='23514'; END IF;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=t AND agreement_id=a.id AND id=p_version;
 IF NOT FOUND THEN RAISE EXCEPTION 'AGREEMENT_VERSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_ends_on<(SELECT (clock_timestamp() AT TIME ZONE w.timezone)::date FROM public.workplaces w WHERE w.teacher_id=t AND w.id=a.workplace_id) THEN
  RAISE EXCEPTION 'RETROACTIVE_AGREEMENT_CLOSURE_FORBIDDEN' USING ERRCODE='23514'; END IF;
 IF p_ends_on<v.effective_from OR (v.effective_to IS NOT NULL AND p_ends_on>v.effective_to)
 OR EXISTS(SELECT 1 FROM public.compensation_version_closures WHERE teacher_id=t AND version_id=v.id) THEN
  RAISE EXCEPTION 'INVALID_AGREEMENT_CLOSURE' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=t AND f.agreement_version_id=v.id AND f.period_end>p_ends_on)
 OR EXISTS(SELECT 1 FROM public.participant_financial_decisions d JOIN public.teaching_sessions s ON s.teacher_id=d.teacher_id AND s.id=d.session_id
  WHERE d.teacher_id=t AND d.agreement_version_id=v.id AND public.ccp_coaching_service_date(s)>p_ends_on)
 OR EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots snap WHERE snap.teacher_id=t AND snap.version_id=v.id AND snap.service_on>p_ends_on) THEN
  RAISE EXCEPTION 'AGREEMENT_CLOSURE_CONFLICTS_WITH_HISTORY' USING ERRCODE='23514'; END IF;
 INSERT INTO public.compensation_version_closures(version_id,teacher_id,ends_on,reason,request_id)
 VALUES(v.id,t,p_ends_on,btrim(p_reason),p_request) RETURNING * INTO closure;
 UPDATE public.compensation_agreements SET revision=revision+1,updated_at=clock_timestamp() WHERE teacher_id=t AND id=a.id RETURNING * INTO a;
 RETURN public.ccp_coaching_finish_command('coaching.agreement.closeVersion',p_request,h,
  jsonb_build_object('agreementId',a.id,'revision',a.revision,'versionId',v.id,'endsOn',closure.ends_on,'reason',closure.reason));
END;
$close_version$;
REVOKE ALL ON FUNCTION public.ccp_coaching_close_agreement_version(uuid,uuid,bigint,date,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_close_agreement_version(uuid,uuid,bigint,date,text,uuid,boolean) TO authenticated;
