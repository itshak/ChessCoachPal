-- Periodic base compensation and participant arrangements are posted once
-- per explicit agreement/scope/period, independent of lesson count.
-- Revenue evidence is explicit and cannot originate a cash receipt.

CREATE FUNCTION public.ccp_coaching_validate_period(
 p_teacher uuid,p_version uuid,p_start date,p_end date
) RETURNS void LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $validate_period$
DECLARE v public.compensation_agreement_versions%ROWTYPE; closed date;
BEGIN
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=p_version;
 IF NOT FOUND THEN RAISE EXCEPTION 'AGREEMENT_VERSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT ends_on INTO closed FROM public.compensation_version_closures WHERE teacher_id=p_teacher AND version_id=v.id;
 IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_end<p_start
  OR p_start<v.effective_from OR p_end>least(coalesce(v.effective_to,'infinity'::date),coalesce(closed,'infinity'::date)) THEN
  RAISE EXCEPTION 'INVALID_EFFECTIVE_PERIOD' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.compensation_agreement_components c WHERE c.teacher_id=p_teacher AND c.version_id=v.id
  AND c.period_cadence='calendar_month') AND
  (p_start<>date_trunc('month',p_start::timestamp)::date OR p_end<>(p_start+interval '1 month - 1 day')::date) THEN
  RAISE EXCEPTION 'COMPLETE_CALENDAR_MONTH_REQUIRED' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.compensation_agreement_components c WHERE c.teacher_id=p_teacher AND c.version_id=v.id
  AND c.period_cadence='contract_period') AND (p_start,p_end) IS DISTINCT FROM (v.period_start,v.period_end) THEN
  RAISE EXCEPTION 'EXACT_CONTRACT_PERIOD_REQUIRED' USING ERRCODE='23514'; END IF;
END;
$validate_period$;

CREATE FUNCTION public.ccp_coaching_record_revenue_evidence(
 p_component uuid,p_start date,p_end date,p_allocation uuid,p_external_reference text,
 p_amount_minor bigint,p_note text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $revenue_evidence$
DECLARE t uuid:=auth.uid(); h text; prior jsonb;
 c public.compensation_agreement_components%ROWTYPE; v public.compensation_agreement_versions%ROWTYPE;
 a public.compensation_agreements%ROWTYPE; f public.financial_obligations%ROWTYPE;
 alloc public.payment_allocations%ROWTYPE; cash public.received_payments%ROWTYPE;
 w public.workplaces%ROWTYPE; evidence public.compensation_revenue_evidence%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_component IS NULL OR p_amount_minor IS NULL OR p_amount_minor NOT BETWEEN 0 AND 1000000000
  OR p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 3 AND 1000 OR num_nonnulls(p_allocation,p_external_reference)<>1 THEN
  RAISE EXCEPTION 'INVALID_REVENUE_EVIDENCE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('component',p_component,'start',p_start,'end',p_end,
  'allocation',p_allocation,'externalReference',p_external_reference,'amount',p_amount_minor,'note',p_note));
 prior:=public.ccp_coaching_begin_command('coaching.revenue.recordEvidence',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO c FROM public.compensation_agreement_components WHERE teacher_id=t AND id=p_component;
 IF NOT FOUND OR c.kind<>'revenue_share' THEN RAISE EXCEPTION 'REVENUE_COMPONENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=t AND id=c.version_id;
 SELECT * INTO a FROM public.compensation_agreements WHERE teacher_id=t AND id=v.agreement_id;
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=v.workplace_id;
 PERFORM public.ccp_coaching_validate_period(t,v.id,p_start,p_end);
 IF EXISTS(SELECT 1 FROM public.financial_obligations o WHERE o.teacher_id=t AND o.agreement_version_id=v.id
  AND o.kind='period_compensation' AND o.period_start=p_start AND o.period_end=p_end AND public.ccp_coaching_net_obligation(t,o.id)>0) THEN
  RAISE EXCEPTION 'REVENUE_PERIOD_ALREADY_POSTED' USING ERRCODE='23514'; END IF;
 IF c.revenue_basis='allocated_native_receipts' THEN
  SELECT * INTO alloc FROM public.payment_allocations WHERE teacher_id=t AND id=p_allocation;
  IF NOT FOUND THEN RAISE EXCEPTION 'REVENUE_ALLOCATION_NOT_OWNED' USING ERRCODE='42501'; END IF;
  SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=t AND id=alloc.obligation_id;
  SELECT * INTO cash FROM public.received_payments WHERE teacher_id=t AND id=alloc.received_payment_id;
  -- Only independently owed participant receipts, never the coach's own
  -- compensation or a salary, may be used as native revenue evidence.
  IF p_external_reference IS NOT NULL OR alloc.currency<>v.currency OR f.workplace_id<>v.workplace_id
   OR f.kind NOT IN ('participant_charge','participant_period','package_purchase')
   OR (cash.received_at AT TIME ZONE w.timezone)::date NOT BETWEEN p_start AND p_end
   OR p_amount_minor IS DISTINCT FROM public.ccp_coaching_net_allocation(t,alloc.id)
   OR (a.student_id IS NOT NULL AND f.student_id IS DISTINCT FROM a.student_id)
   OR (a.group_id IS NOT NULL AND NOT (f.group_id IS NOT DISTINCT FROM a.group_id OR EXISTS(
      SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=t AND s.id=f.session_id AND s.group_id=a.group_id)))
   OR (a.series_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=t AND s.id=f.session_id AND s.source_series_id=a.series_id)) THEN
   RAISE EXCEPTION 'REVENUE_ALLOCATION_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
 ELSE
  IF p_allocation IS NOT NULL OR p_external_reference IS NULL OR length(btrim(p_external_reference)) NOT BETWEEN 1 AND 240 THEN
   RAISE EXCEPTION 'VERIFIED_EXTERNAL_REVENUE_REQUIRED' USING ERRCODE='23514'; END IF;
 END IF;
 INSERT INTO public.compensation_revenue_evidence(teacher_id,component_id,period_start,period_end,currency,basis,
   allocation_id,external_reference,verified_amount_minor,verification_note,request_id)
 VALUES(t,c.id,p_start,p_end,v.currency,c.revenue_basis,p_allocation,p_external_reference,p_amount_minor,p_note,p_request)
 RETURNING * INTO evidence;
 RETURN public.ccp_coaching_finish_command('coaching.revenue.recordEvidence',p_request,h,jsonb_build_object('evidence',to_jsonb(evidence)));
END;
$revenue_evidence$;

CREATE FUNCTION public.ccp_coaching_calculate_period(
 p_teacher uuid,p_version uuid,p_student uuid,p_group uuid,p_start date,p_end date,p_slices jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $calculate_period$
DECLARE v public.compensation_agreement_versions%ROWTYPE; a public.compensation_agreements%ROWTYPE;
 c public.compensation_agreement_components%ROWTYPE; payer uuid; total numeric:=0; component_amount numeric;
 revenue numeric; breakdown jsonb:='[]'::jsonb; evidence jsonb; k text; kind public.coaching_obligation_kind;
BEGIN
 IF p_slices IS NOT NULL AND p_slices<>'null'::jsonb THEN
  RETURN public.ccp_coaching_calculate_fixed_period_slices(p_teacher,p_version,p_student,p_group,p_start,p_end,p_slices); END IF;
 PERFORM public.ccp_coaching_validate_period(p_teacher,p_version,p_start,p_end);
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=p_version;
 SELECT * INTO a FROM public.compensation_agreements WHERE teacher_id=p_teacher AND id=v.agreement_id;
 IF a.exact_session_id IS NOT NULL THEN RAISE EXCEPTION 'EXACT_TERMS_NOT_PERIODIC' USING ERRCODE='23514'; END IF;
 IF v.agreement_role='coach_earning' THEN
  IF p_student IS NOT NULL OR p_group IS DISTINCT FROM a.group_id OR v.model<>'coach_compensation' THEN
   RAISE EXCEPTION 'INVALID_COACH_PERIOD_SCOPE' USING ERRCODE='23514'; END IF;
  payer:=v.billing_account_id;kind:='period_compensation';
  k:='coach-period:'||a.id::text||':'||p_start::text||':'||p_end::text;
 ELSE
  IF v.model NOT IN ('monthly','term','custom_fixed') OR num_nonnulls(p_student,p_group)<>1
   OR (a.student_id IS NOT NULL AND a.student_id IS DISTINCT FROM p_student)
   OR (v.payer_mode='collective' AND p_group IS DISTINCT FROM a.group_id)
   OR (v.payer_mode='assignment' AND p_student IS NULL)
   OR (p_group IS NOT NULL AND v.payer_mode<>'collective') THEN
   RAISE EXCEPTION 'INVALID_PARTICIPANT_PERIOD_SCOPE' USING ERRCODE='23514'; END IF;
  IF p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e
   WHERE e.teacher_id=p_teacher AND e.workplace_id=a.workplace_id AND e.student_id=p_student
    AND e.cancelled_at IS NULL AND NOT e.start_date_unknown AND e.starts_on<=p_start AND (e.ends_on IS NULL OR e.ends_on>=p_end)) THEN
   RAISE EXCEPTION 'PERIOD_REQUIRES_DATED_ENROLLMENT' USING ERRCODE='23514'; END IF;
  IF a.group_id IS NOT NULL AND p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.group_enrollments e
   WHERE e.teacher_id=p_teacher AND e.group_id=a.group_id AND e.student_id=p_student
    AND e.cancelled_at IS NULL AND NOT e.start_date_unknown
    AND e.starts_on<=p_start AND (e.ends_on IS NULL OR e.ends_on>=p_end)) THEN
   RAISE EXCEPTION 'PERIOD_REQUIRES_GROUP_MEMBERSHIP' USING ERRCODE='23514'; END IF;
  payer:=public.ccp_coaching_resolve_participant_payer(p_teacher,v.id,p_student,p_start);
  IF v.payer_mode='assignment' AND NOT EXISTS(SELECT 1 FROM public.student_billing_assignments b
   WHERE b.teacher_id=p_teacher AND b.workplace_id=v.workplace_id AND b.student_id=p_student AND b.billing_account_id=payer
    AND b.effective_from<=p_start AND (b.effective_to IS NULL OR b.effective_to>=p_end)) THEN
   RAISE EXCEPTION 'PERIOD_PAYER_CHANGED_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
  kind:='participant_period';
  k:='participant-period:'||a.id::text||':'||coalesce(p_student,p_group)::text||':'||p_start::text||':'||p_end::text;
 END IF;
 IF payer IS NULL THEN RAISE EXCEPTION 'EXPLICIT_PAYER_REQUIRED' USING ERRCODE='23514'; END IF;
 FOR c IN SELECT * FROM public.compensation_agreement_components WHERE teacher_id=p_teacher AND version_id=v.id ORDER BY ordinal LOOP
  IF c.kind NOT IN ('fixed_period','fixed_course','revenue_share') THEN CONTINUE; END IF;
  evidence:=NULL; revenue:=NULL;
  IF c.kind='revenue_share' THEN
   IF EXISTS(SELECT 1 FROM public.compensation_revenue_evidence e WHERE e.teacher_id=p_teacher AND e.component_id=c.id
    AND e.period_start=p_start AND e.period_end=p_end AND e.allocation_id IS NOT NULL
    AND e.verified_amount_minor IS DISTINCT FROM public.ccp_coaching_net_allocation(p_teacher,e.allocation_id)) THEN
    RAISE EXCEPTION 'REVENUE_EVIDENCE_CHANGED_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
   SELECT sum(e.verified_amount_minor),jsonb_agg(to_jsonb(e) ORDER BY e.id) INTO revenue,evidence
   FROM public.compensation_revenue_evidence e WHERE e.teacher_id=p_teacher AND e.component_id=c.id
    AND e.period_start=p_start AND e.period_end=p_end AND e.currency=v.currency AND e.basis=c.revenue_basis;
   IF revenue IS NULL THEN RAISE EXCEPTION 'VERIFIED_REVENUE_EVIDENCE_REQUIRED' USING ERRCODE='23514'; END IF;
   component_amount:=revenue*c.rate_basis_points/10000;
  ELSE component_amount:=c.amount_minor; END IF;
  total:=total+component_amount;
  breakdown:=breakdown||jsonb_build_array(jsonb_build_object('componentId',c.id,'kind',c.kind,'cadence',c.period_cadence,
   'rateMinor',c.amount_minor,'rateBasisPoints',c.rate_basis_points,'revenueMinor',revenue,'evidence',evidence,'unroundedMinor',component_amount));
 END LOOP;
 IF breakdown='[]'::jsonb OR round(total) NOT BETWEEN 0 AND 1000000000 THEN
  RAISE EXCEPTION 'NO_PAYABLE_PERIOD_AMOUNT' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('format',1,'versionId',v.id,'agreementId',a.id,'workplaceId',v.workplace_id,'accountId',payer,'currency',v.currency,
  'studentId',p_student,'groupId',p_group,'periodStart',p_start,'periodEnd',p_end,'kind',kind,'sourceKey',k,
  'components',breakdown,'amountMinor',round(total)::bigint);
END;
$calculate_period$;

CREATE FUNCTION public.ccp_coaching_calculate_period_liabilities(
 p_teacher uuid,p_version uuid,p_student uuid,p_group uuid,p_start date,p_end date,p_slices jsonb,p_liability_portions jsonb
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $period_liabilities$
DECLARE calc jsonb;
BEGIN
 calc:=public.ccp_coaching_calculate_period(p_teacher,p_version,p_student,p_group,p_start,p_end,p_slices);
 IF p_liability_portions IS NULL OR p_liability_portions='null'::jsonb THEN RETURN calc; END IF;
 IF calc->>'kind'<>'participant_period' THEN RAISE EXCEPTION 'SPLIT_REQUIRES_PARTICIPANT_PERIOD' USING ERRCODE='23514'; END IF;
 RETURN public.ccp_coaching_review_liability_portions(p_teacher,calc,(calc->>'amountMinor')::bigint,p_liability_portions);
END;
$period_liabilities$;
REVOKE ALL ON FUNCTION public.ccp_coaching_calculate_period_liabilities(uuid,uuid,uuid,uuid,date,date,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_preview_period(p_version uuid,p_student uuid,p_group uuid,p_start date,p_end date,p_slices jsonb DEFAULT NULL,p_liability_portions jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $preview_period$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 result:=public.ccp_coaching_calculate_period_liabilities(auth.uid(),p_version,p_student,p_group,p_start,p_end,p_slices,p_liability_portions);
 RETURN result||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(result));
END;
$preview_period$;

CREATE FUNCTION public.ccp_coaching_post_period(
 p_version uuid,p_student uuid,p_group uuid,p_start date,p_end date,p_expected_hash text,p_request uuid,p_confirmed boolean,p_slices jsonb DEFAULT NULL,p_liability_portions jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $post_period$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; calculation jsonb; f public.financial_obligations%ROWTYPE;
 assessment public.period_liability_assessments%ROWTYPE; portion jsonb; obligations jsonb:='[]'::jsonb; payer uuid;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_hash IS NULL OR p_expected_hash !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'PERIOD_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('version',p_version,'student',p_student,'group',p_group,
   'start',p_start,'end',p_end,'preview',p_expected_hash,'slices',p_slices,'liabilityPortions',p_liability_portions));
 prior:=public.ccp_coaching_begin_command('coaching.period.post',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 calculation:=public.ccp_coaching_calculate_period_liabilities(t,p_version,p_student,p_group,p_start,p_end,p_slices,p_liability_portions);
 IF public.ccp_coaching_command_hash(calculation)<>p_expected_hash THEN RAISE EXCEPTION 'STALE_PERIOD_PREVIEW' USING ERRCODE='23514'; END IF;
 IF (calculation->>'amountMinor')::bigint=0 THEN
  RETURN public.ccp_coaching_finish_command('coaching.period.post',p_request,h,jsonb_build_object('obligation',NULL,'calculation',calculation,'verifiedZero',true));
 END IF;
 IF jsonb_typeof(calculation->'liabilityPortions')='array' THEN
  INSERT INTO public.period_liability_assessments(teacher_id,agreement_version_id,workplace_id,student_id,group_id,period_start,period_end,
   currency,amount_minor,source_key,source_hash,calculation_snapshot,request_id)
  VALUES(t,p_version,(calculation->>'workplaceId')::uuid,p_student,p_group,p_start,p_end,calculation->>'currency',
   (calculation->>'amountMinor')::bigint,calculation->>'sourceKey',p_expected_hash,calculation,p_request) RETURNING * INTO assessment;
  FOR portion IN SELECT value FROM jsonb_array_elements(calculation->'liabilityPortions') LOOP
   payer:=(portion->>'billingAccountId')::uuid;
   INSERT INTO public.financial_obligations(teacher_id,workplace_id,billing_account_id,agreement_version_id,student_id,group_id,
    period_assessment_id,period_start,period_end,kind,amount_cents,currency,source_key,source_hash,calculation_snapshot,approval_request_id)
   VALUES(t,assessment.workplace_id,payer,p_version,p_student,p_group,assessment.id,p_start,p_end,'participant_period',
    (portion->>'amountMinor')::bigint,assessment.currency,'period-split:'||assessment.id||':'||payer,p_expected_hash,calculation,gen_random_uuid())
   RETURNING * INTO f;
   obligations:=obligations||jsonb_build_array(to_jsonb(f));
  END LOOP;
  RETURN public.ccp_coaching_finish_command('coaching.period.post',p_request,h,jsonb_build_object('obligation',NULL,'obligations',obligations,'assessment',to_jsonb(assessment)));
 END IF;
 INSERT INTO public.financial_obligations(teacher_id,workplace_id,billing_account_id,agreement_version_id,student_id,group_id,
  period_start,period_end,kind,amount_cents,currency,source_key,source_hash,calculation_snapshot,approval_request_id)
 VALUES(t,(calculation->>'workplaceId')::uuid,(calculation->>'accountId')::uuid,p_version,p_student,p_group,p_start,p_end,
  (calculation->>'kind')::public.coaching_obligation_kind,(calculation->>'amountMinor')::bigint,calculation->>'currency',
  calculation->>'sourceKey',p_expected_hash,calculation,p_request) RETURNING * INTO f;
 RETURN public.ccp_coaching_finish_command('coaching.period.post',p_request,h,jsonb_build_object('obligation',to_jsonb(f)));
END;
$post_period$;

REVOKE ALL ON FUNCTION public.ccp_coaching_validate_period(uuid,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_calculate_period(uuid,uuid,uuid,uuid,date,date,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_record_revenue_evidence(uuid,date,date,uuid,text,bigint,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_record_revenue_evidence(uuid,date,date,uuid,text,bigint,text,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_period(uuid,uuid,uuid,date,date,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_period(uuid,uuid,uuid,date,date,jsonb,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_post_period(uuid,uuid,uuid,date,date,text,uuid,boolean,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_post_period(uuid,uuid,uuid,date,date,text,uuid,boolean,jsonb,jsonb) TO authenticated;

CREATE FUNCTION public.ccp_coaching_reverse_period_liabilities(p_assessment uuid,p_reason text,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $reverse_period_liabilities$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; a public.period_liability_assessments%ROWTYPE;
 f public.financial_obligations%ROWTYPE; rev public.financial_reversals%ROWTYPE; ids uuid[]:='{}'; effective timestamptz:=clock_timestamp();
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_assessment IS NULL OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 THEN
  RAISE EXCEPTION 'PERIOD_REVERSAL_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('assessment',p_assessment,'reason',p_reason));
 prior:=public.ccp_coaching_begin_command('coaching.period.reverseSplit',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO a FROM public.period_liability_assessments WHERE teacher_id=t AND id=p_assessment;
 IF NOT FOUND THEN RAISE EXCEPTION 'PERIOD_ASSESSMENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.participant_financial_decisions d JOIN public.session_participants sp
  ON sp.teacher_id=d.teacher_id AND sp.current_financial_decision_id=d.id JOIN public.financial_obligations o
  ON o.teacher_id=d.teacher_id AND o.id=d.included_period_obligation_id WHERE d.teacher_id=t AND o.period_assessment_id=a.id) THEN
  RAISE EXCEPTION 'PERIOD_COVERAGE_REVERSAL_REQUIRED' USING ERRCODE='23514'; END IF;
 FOR f IN SELECT * FROM public.financial_obligations WHERE teacher_id=t AND period_assessment_id=a.id ORDER BY billing_account_id LOOP
  IF public.ccp_coaching_obligation_allocated(t,f.id)<>0 THEN RAISE EXCEPTION 'ALLOCATION_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
  IF public.ccp_coaching_net_obligation(t,f.id)<>f.amount_cents THEN RAISE EXCEPTION 'PERIOD_ASSESSMENT_ALREADY_REVERSED' USING ERRCODE='23514'; END IF;
  rev:=public.ccp_coaching_append_reversal(t,'obligation_correction',f.id,f.amount_cents,p_reason,gen_random_uuid(),h,effective,p_request);
  ids:=array_append(ids,rev.id);
 END LOOP;
 IF cardinality(ids)<2 THEN RAISE EXCEPTION 'PERIOD_ASSESSMENT_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN public.ccp_coaching_finish_command('coaching.period.reverseSplit',p_request,h,jsonb_build_object('assessmentId',a.id,'liabilityReversalIds',ids));
END;
$reverse_period_liabilities$;
REVOKE ALL ON FUNCTION public.ccp_coaching_reverse_period_liabilities(uuid,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_reverse_period_liabilities(uuid,text,uuid,boolean) TO authenticated;
