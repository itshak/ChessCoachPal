-- Bounded, explicitly reviewed fixed-period slices. A contractual period
-- is a calendar month or exact course/contract interval; service intervals
-- and rates may cover a subset. Same payer, currency and stable agreement
-- only. Multiple payers belong to the separate liability split contract.
-- No guessed proration, no automatic omission of an eligible service day.
CREATE FUNCTION public.ccp_coaching_calculate_fixed_period_slices(
 p_teacher uuid,p_version uuid,p_student uuid,p_group uuid,p_start date,p_end date,p_slices jsonb
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $fixed_slices$
DECLARE anchor public.compensation_agreement_versions%ROWTYPE; v public.compensation_agreement_versions%ROWTYPE;
 a public.compensation_agreements%ROWTYPE; c public.compensation_agreement_components%ROWTYPE;
 x jsonb; first_on date; last_on date; closed date; payer uuid; resolved_payer uuid;
 denominator int; days int; mode text; amount numeric; total numeric:=0;
 breakdown jsonb:='[]'::jsonb; covered datemultirange:='{}'::datemultirange;
 expected datemultirange; service_range daterange; kind public.coaching_obligation_kind; k text;
 cadence public.coaching_period_cadence; first_version uuid; component_count int;
BEGIN
 IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end)
  OR p_end<p_start OR p_end-p_start>3660 OR jsonb_typeof(p_slices) IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_slices) NOT BETWEEN 1 AND 64 THEN
  RAISE EXCEPTION 'INVALID_REVIEWED_PERIOD_SLICES' USING ERRCODE='22023'; END IF;
 SELECT * INTO anchor FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=p_version;
 IF NOT FOUND THEN RAISE EXCEPTION 'AGREEMENT_VERSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.compensation_agreements WHERE teacher_id=p_teacher AND id=anchor.agreement_id;
 IF a.exact_session_id IS NOT NULL THEN RAISE EXCEPTION 'EXACT_TERMS_NOT_PERIODIC' USING ERRCODE='23514'; END IF;
 IF anchor.agreement_role='coach_earning' THEN
  IF p_student IS NOT NULL OR p_group IS DISTINCT FROM a.group_id OR anchor.model<>'coach_compensation' THEN
   RAISE EXCEPTION 'INVALID_COACH_PERIOD_SCOPE' USING ERRCODE='23514'; END IF;
  kind:='period_compensation';k:='coach-period:'||a.id||':'||p_start||':'||p_end;
 ELSE
  IF anchor.model NOT IN ('monthly','term','custom_fixed') OR num_nonnulls(p_student,p_group)<>1
   OR (a.student_id IS NOT NULL AND a.student_id IS DISTINCT FROM p_student)
   OR (anchor.payer_mode='collective' AND p_group IS DISTINCT FROM a.group_id)
   OR (p_group IS NOT NULL AND anchor.payer_mode<>'collective') THEN
   RAISE EXCEPTION 'INVALID_PARTICIPANT_PERIOD_SCOPE' USING ERRCODE='23514'; END IF;
  kind:='participant_period';k:='participant-period:'||a.id||':'||coalesce(p_student,p_group)||':'||p_start||':'||p_end;
 END IF;
 -- Each date eligible under any effective fixed-period version must be
 -- accounted for. A student gap/unknown membership cannot be priced.
 SELECT coalesce(range_agg(daterange(d,d,'[]')),'{}'::datemultirange) INTO expected
 FROM (SELECT p_start+i AS d FROM generate_series(0,p_end-p_start) i) calendar
 WHERE EXISTS(SELECT 1 FROM public.compensation_agreement_versions av
   LEFT JOIN public.compensation_version_closures cl ON cl.teacher_id=av.teacher_id AND cl.version_id=av.id
   WHERE av.teacher_id=p_teacher AND av.agreement_id=a.id
    AND d BETWEEN av.effective_from AND least(coalesce(av.effective_to,'infinity'::date),coalesce(cl.ends_on,'infinity'::date))
    AND EXISTS(SELECT 1 FROM public.compensation_agreement_components cp WHERE cp.teacher_id=p_teacher AND cp.version_id=av.id
      AND cp.kind IN ('fixed_period','fixed_course','revenue_share')))
 AND (p_student IS NULL OR EXISTS(SELECT 1 FROM public.workplace_enrollments e
  WHERE e.teacher_id=p_teacher AND e.workplace_id=a.workplace_id AND e.student_id=p_student AND e.cancelled_at IS NULL
   AND NOT e.start_date_unknown AND e.starts_on<=d AND (e.ends_on IS NULL OR e.ends_on>=d)))
 AND (p_student IS NULL OR a.group_id IS NULL OR EXISTS(SELECT 1 FROM public.group_enrollments g
  WHERE g.teacher_id=p_teacher AND g.group_id=a.group_id AND g.student_id=p_student AND g.cancelled_at IS NULL
   AND NOT g.start_date_unknown AND g.starts_on<=d AND (g.ends_on IS NULL OR g.ends_on>=d)));
 denominator:=p_end-p_start+1;
 FOR x IN SELECT value FROM jsonb_array_elements(p_slices) ORDER BY value->>'serviceFrom',value->>'versionId' LOOP
  IF jsonb_typeof(x) IS DISTINCT FROM 'object' OR
   (x-ARRAY['versionId','serviceFrom','serviceTo','mode','amountMinor','reason'])<>'{}'::jsonb
   OR jsonb_typeof(x->'versionId') IS DISTINCT FROM 'string'
   OR jsonb_typeof(x->'serviceFrom') IS DISTINCT FROM 'string' OR jsonb_typeof(x->'serviceTo') IS DISTINCT FROM 'string'
   OR jsonb_typeof(x->'reason') IS DISTINCT FROM 'string' OR length(btrim(x->>'reason')) NOT BETWEEN 8 AND 1000
   OR jsonb_typeof(x->'mode') IS DISTINCT FROM 'string' OR x->>'mode' NOT IN ('fixed_reviewed','calendar_prorate')
   OR jsonb_typeof(x->'amountMinor') NOT IN ('null','number') OR NOT (x?'amountMinor') THEN
   RAISE EXCEPTION 'INVALID_REVIEWED_PERIOD_SLICE' USING ERRCODE='22023'; END IF;
  first_on:=(x->>'serviceFrom')::date;last_on:=(x->>'serviceTo')::date;mode:=x->>'mode';
  SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=(x->>'versionId')::uuid
   AND agreement_id=a.id;
  IF NOT FOUND OR v.currency<>anchor.currency OR v.model<>anchor.model OR v.payer_mode<>anchor.payer_mode THEN
   RAISE EXCEPTION 'PERIOD_SLICE_VERSION_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
  SELECT ends_on INTO closed FROM public.compensation_version_closures WHERE teacher_id=p_teacher AND version_id=v.id;
  IF NOT isfinite(first_on) OR NOT isfinite(last_on) OR first_on<p_start OR last_on>p_end OR last_on<first_on
   OR first_on<v.effective_from OR last_on>least(coalesce(v.effective_to,'infinity'::date),coalesce(closed,'infinity'::date)) THEN
   RAISE EXCEPTION 'PERIOD_SLICE_OUTSIDE_EFFECTIVE_DATES' USING ERRCODE='23514'; END IF;
  service_range:=daterange(first_on,last_on,'[]');
  IF covered && datemultirange(service_range) OR NOT (expected @> service_range) THEN
   RAISE EXCEPTION 'PERIOD_SLICE_OVERLAP_OR_INELIGIBLE_DATES' USING ERRCODE='23514'; END IF;
  covered:=covered+datemultirange(service_range);
  IF first_version IS NULL THEN first_version:=v.id; END IF;
  SELECT count(*) INTO component_count FROM public.compensation_agreement_components cp WHERE cp.teacher_id=p_teacher AND cp.version_id=v.id
   AND cp.kind IN ('fixed_period','fixed_course','revenue_share');
  SELECT * INTO c FROM public.compensation_agreement_components cp WHERE cp.teacher_id=p_teacher AND cp.version_id=v.id AND cp.kind IN ('fixed_period','fixed_course');
  IF component_count<>1 OR NOT FOUND THEN RAISE EXCEPTION 'SLICES_REQUIRE_ONE_FIXED_COMPONENT' USING ERRCODE='23514'; END IF;
  IF cadence IS NULL THEN cadence:=c.period_cadence; END IF;
  IF cadence<>c.period_cadence OR (cadence='calendar_month' AND
   (p_start<>date_trunc('month',p_start::timestamp)::date OR p_end<>(p_start+interval '1 month - 1 day')::date))
   OR (cadence='contract_period' AND (v.period_start,v.period_end) IS DISTINCT FROM (p_start,p_end)) THEN
   RAISE EXCEPTION 'PERIOD_CONTRACT_IDENTITY_MISMATCH' USING ERRCODE='23514'; END IF;
  resolved_payer:=CASE WHEN kind='period_compensation' THEN v.billing_account_id
   ELSE public.ccp_coaching_resolve_participant_payer(p_teacher,v.id,p_student,first_on) END;
  IF resolved_payer IS NULL OR (payer IS NOT NULL AND payer<>resolved_payer)
   OR (v.payer_mode='assignment' AND NOT EXISTS(SELECT 1 FROM public.student_billing_assignments b
    WHERE b.teacher_id=p_teacher AND b.workplace_id=v.workplace_id AND b.student_id=p_student AND b.billing_account_id=resolved_payer
      AND b.effective_from<=first_on AND (b.effective_to IS NULL OR b.effective_to>=last_on))) THEN
   RAISE EXCEPTION 'PERIOD_SLICE_PAYER_CHANGED_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
  payer:=resolved_payer;days:=last_on-first_on+1;
  IF mode='calendar_prorate' THEN
   IF cadence<>'calendar_month' OR x->>'amountMinor' IS NOT NULL THEN
    RAISE EXCEPTION 'EXPLICIT_CALENDAR_PRORATION_REQUIRED' USING ERRCODE='23514'; END IF;
   amount:=c.amount_minor::numeric*days/denominator;
  ELSE
   IF jsonb_typeof(x->'amountMinor') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'REVIEWED_FIXED_AMOUNT_REQUIRED' USING ERRCODE='23514'; END IF;
   amount:=(x->>'amountMinor')::numeric;
   IF amount<>trunc(amount) OR amount NOT BETWEEN 0 AND 1000000000 THEN
    RAISE EXCEPTION 'INVALID_REVIEWED_FIXED_AMOUNT' USING ERRCODE='22023'; END IF;
  END IF;
  total:=total+amount;
  breakdown:=breakdown||jsonb_build_array(jsonb_build_object('versionId',v.id,'componentId',c.id,'kind',c.kind,
   'serviceFrom',first_on,'serviceTo',last_on,'mode',mode,'rateMinor',c.amount_minor,
   'serviceDays',days,'denominator',CASE WHEN mode='calendar_prorate' THEN denominator END,
   'unroundedMinor',amount,'reason',btrim(x->>'reason')));
 END LOOP;
 IF first_version IS DISTINCT FROM p_version OR covered IS DISTINCT FROM expected OR expected='{}'::datemultirange
  OR round(total) NOT BETWEEN 0 AND 1000000000 THEN
  RAISE EXCEPTION 'PERIOD_REVIEW_INCOMPLETE_OR_INVALID_ANCHOR' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('format',2,'versionId',p_version,'agreementId',a.id,'workplaceId',anchor.workplace_id,
  'accountId',payer,'currency',anchor.currency,'studentId',p_student,'groupId',p_group,'periodStart',p_start,'periodEnd',p_end,
  'kind',kind,'sourceKey',k,'reviewedSlices',p_slices,'components',breakdown,'rounding','nearest_minor_at_aggregate','amountMinor',round(total)::bigint);
END;
$fixed_slices$;
REVOKE ALL ON FUNCTION public.ccp_coaching_calculate_fixed_period_slices(uuid,uuid,uuid,uuid,date,date,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_period_covers_version(p_obligation public.financial_obligations,p_version uuid,p_on date)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $period_covers$
 SELECT coalesce(CASE WHEN jsonb_typeof((p_obligation).calculation_snapshot->'reviewedSlices')='array' THEN
  EXISTS(SELECT 1 FROM jsonb_array_elements((p_obligation).calculation_snapshot->'reviewedSlices') x
   WHERE (x->>'versionId')::uuid=p_version AND p_on BETWEEN (x->>'serviceFrom')::date AND (x->>'serviceTo')::date)
 ELSE (p_obligation).agreement_version_id=p_version AND p_on BETWEEN (p_obligation).period_start AND (p_obligation).period_end END,false)
$period_covers$;
REVOKE ALL ON FUNCTION public.ccp_coaching_period_covers_version(public.financial_obligations,uuid,date) FROM PUBLIC,anon,authenticated,service_role;
