-- Explicit compatible package coverage; period inclusion and prepaid deduction
-- are not additional independent debts. Assemble after occurrence-posting.
CREATE FUNCTION public.ccp_coaching_calculate_coverage(
 p_teacher uuid,p_session uuid,p_student uuid,p_package uuid,p_period_obligation uuid,
 p_selected_extras uuid[],p_allow_residual boolean,p_package_portions jsonb DEFAULT NULL,p_requested_quantity bigint DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $coverage$
DECLARE calculation jsonb; s public.teaching_sessions%ROWTYPE; a public.session_attendance%ROWTYPE;
 v public.compensation_agreement_versions%ROWTYPE; p public.credit_packages%ROWTYPE; f public.financial_obligations%ROWTYPE;
 b record; day_on date; units bigint; due bigint; minutes integer; total bigint; residual bigint:=0;
 attended boolean; group_lesson boolean; account uuid; required_units bigint;
BEGIN
 IF p_package_portions IS NOT NULL AND p_package_portions<>'null'::jsonb THEN
  IF p_package IS NOT NULL OR p_period_obligation IS NOT NULL OR p_requested_quantity IS NOT NULL THEN
   RAISE EXCEPTION 'EXPLICIT_COVERAGE_SOURCE_REQUIRED' USING ERRCODE='22023'; END IF;
  RETURN public.ccp_coaching_calculate_package_portions(p_teacher,p_session,p_student,p_selected_extras,p_allow_residual,p_package_portions);
 END IF;
 IF p_requested_quantity IS NOT NULL AND (p_package IS NULL OR p_requested_quantity NOT BETWEEN 1 AND 1000000000) THEN
  RAISE EXCEPTION 'INVALID_PACKAGE_PORTION_QUANTITY' USING ERRCODE='22023'; END IF;
 IF p_student IS NULL OR p_allow_residual IS NULL OR num_nonnulls(p_package,p_period_obligation)<>1 THEN
  RAISE EXCEPTION 'EXPLICIT_COVERAGE_SOURCE_REQUIRED' USING ERRCODE='22023'; END IF;
 calculation:=public.ccp_coaching_calculate_occurrence(p_teacher,p_session,p_student,'participant_charge',p_selected_extras);
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=p_teacher AND id=p_session;
 SELECT * INTO a FROM public.session_attendance WHERE teacher_id=p_teacher AND session_id=p_session AND student_id=p_student;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=(calculation->>'versionId')::uuid;
 day_on:=(calculation->>'serviceOn')::date; total:=(calculation->>'amountMinor')::bigint;
 account:=public.ccp_coaching_selected_payer(p_teacher,p_session,p_student,v.id);
 IF account IS NULL THEN RAISE EXCEPTION 'EXPLICIT_PAYER_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 IF p_period_obligation IS NOT NULL THEN
  IF v.model NOT IN ('monthly','term','custom_fixed') OR p_allow_residual THEN
   RAISE EXCEPTION 'PERIOD_COVERAGE_REQUIRES_NO_ADDITIONAL_CHARGE' USING ERRCODE='23514'; END IF;
  SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=p_teacher AND id=p_period_obligation;
  IF NOT FOUND OR f.kind<>'participant_period' OR NOT public.ccp_coaching_period_covers_version(f,v.id,day_on) OR f.billing_account_id IS DISTINCT FROM account
   OR f.currency<>v.currency OR f.workplace_id<>s.workplace_id OR day_on NOT BETWEEN f.period_start AND f.period_end
   OR NOT ((f.student_id IS NOT NULL AND f.student_id=p_student) OR (f.group_id IS NOT NULL AND f.group_id=s.group_id))
   OR public.ccp_coaching_net_obligation(p_teacher,f.id)<=0 THEN
   RAISE EXCEPTION 'PERIOD_COVERAGE_SOURCE_MISMATCH' USING ERRCODE='23514'; END IF;
  RETURN calculation||jsonb_build_object('coverage',CASE WHEN total>0 THEN 'included_period_addon' ELSE 'included_period' END,'periodObligationId',f.id,
   'periodSourceHash',f.source_hash,'periodNetDue',public.ccp_coaching_net_obligation(p_teacher,f.id),'accountId',account,'residualMinor',total);
 END IF;
 IF v.model<>'prepaid' OR (calculation->>'billable')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'PREPAID_BILLABLE_SERVICE_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO p FROM public.credit_packages WHERE teacher_id=p_teacher AND id=p_package;
 group_lesson:=s.group_id IS NOT NULL OR s.roster_mode='ad_hoc';
 IF NOT FOUND OR (p.student_id,p.workplace_id,p.billing_account_id,p.currency) IS DISTINCT FROM (p_student,s.workplace_id,account,v.currency)
  OR (p.lesson_scope='private' AND group_lesson) OR (p.lesson_scope='group' AND NOT group_lesson)
  OR (p.group_id IS NOT NULL AND p.group_id IS DISTINCT FROM s.group_id)
  OR NOT EXISTS(SELECT 1 FROM public.students st WHERE st.teacher_id=p_teacher AND st.id=p_student AND st.archived_at IS NULL)
  OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=p_teacher AND e.student_id=p_student AND e.workplace_id=s.workplace_id
    AND e.cancelled_at IS NULL AND NOT e.start_date_unknown AND e.starts_on<=day_on AND (e.ends_on IS NULL OR e.ends_on>=day_on)) THEN
  RAISE EXCEPTION 'CREDIT_PACKAGE_NOT_ELIGIBLE' USING ERRCODE='23514'; END IF;
 SELECT * INTO b FROM public.ccp_coaching_credit_balance(p_teacher,p.id);
 IF day_on<p.starts_on OR (b.effective_expires_on IS NOT NULL AND day_on>b.effective_expires_on) OR
  (s.makeup_for_session_id IS NOT NULL AND NOT p.consume_makeup) THEN
  RAISE EXCEPTION 'CREDIT_PACKAGE_NOT_ELIGIBLE' USING ERRCODE='23514'; END IF;
 attended:=a.status IN ('present','late');
 IF NOT coalesce(CASE a.status WHEN 'present' THEN true WHEN 'late' THEN true WHEN 'absent' THEN p.consume_no_show
  WHEN 'student_cancelled' THEN CASE WHEN a.cancellation_was_timely_snapshot THEN p.consume_timely_cancel
   WHEN a.cancellation_was_timely_snapshot IS FALSE THEN p.consume_late_cancel ELSE false END
  WHEN 'teacher_cancelled' THEN p.consume_teacher_cancel ELSE false END,false) THEN
  RAISE EXCEPTION 'CREDIT_DEDUCTION_NOT_APPROVED' USING ERRCODE='23514'; END IF;
 IF p.duration_basis IS NOT NULL THEN
  minutes:=CASE WHEN NOT attended OR p.duration_basis='contracted_duration' THEN s.duration_minutes
   WHEN p.duration_basis='instructor_actual' AND s.actual_duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN s.actual_duration_minutes
   WHEN p.duration_basis='participant_actual' AND a.duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN a.actual_attended_minutes END;
  IF minutes IS NULL OR minutes<=0 OR (p.required_duration_minutes IS NOT NULL AND p.required_duration_minutes<>minutes) THEN
   RAISE EXCEPTION 'CREDIT_DURATION_BASIS_UNAVAILABLE' USING ERRCODE='23514'; END IF;
 END IF;
 IF p.unit_kind='monetary_minor_unit' THEN
  IF total<=0 THEN RAISE EXCEPTION 'MONETARY_CREDIT_REQUIRES_PRICE' USING ERRCODE='23514'; END IF;
  units:=coalesce(p_requested_quantity,least(total,b.spendable_quantity));
  IF units>total THEN RAISE EXCEPTION 'PACKAGE_PORTION_EXCEEDS_SERVICE' USING ERRCODE='23514'; END IF;
  residual:=total-units;
  IF residual>0 AND NOT p_allow_residual AND p_requested_quantity IS NULL THEN RAISE EXCEPTION 'RESIDUAL_CHARGE_REQUIRES_APPROVAL' USING ERRCODE='23514'; END IF;
 ELSIF NOT attended THEN units:=p.cancellation_deduction_quantity;
 ELSIF p.unit_kind='duration_block' THEN
  IF p.block_rounding='exact' AND mod(minutes,p.block_minutes)<>0 THEN RAISE EXCEPTION 'CREDIT_DURATION_BLOCK_MISMATCH' USING ERRCODE='23514'; END IF;
  units:=CASE WHEN p.block_rounding='round_up' THEN (minutes+p.block_minutes-1)/p.block_minutes ELSE minutes/p.block_minutes END;
 ELSE units:=p.deduction_quantity;
 END IF;
 required_units:=CASE WHEN p.unit_kind='monetary_minor_unit' THEN total ELSE units END;
 IF p_requested_quantity IS NOT NULL THEN
  IF required_units IS NULL OR p_requested_quantity>required_units THEN RAISE EXCEPTION 'PACKAGE_PORTION_EXCEEDS_SERVICE' USING ERRCODE='23514'; END IF;
  units:=p_requested_quantity;
 END IF;
 IF units IS NULL OR units<=0 OR units>b.spendable_quantity THEN RAISE EXCEPTION 'INSUFFICIENT_ELIGIBLE_CREDIT_UNITS' USING ERRCODE='23514'; END IF;
 RETURN calculation||jsonb_build_object('coverage',CASE WHEN residual>0 THEN 'prepaid_residual' ELSE 'prepaid' END,
  'packageId',p.id,'unitKind',p.unit_kind,'quantity',units,'balance',b.quantity_remaining,'spendable',b.spendable_quantity,
  'expiry',b.effective_expires_on,'accountId',account,'durationBasisMinutes',minutes,
  'requiredQuantity',required_units,'coverageRule',jsonb_build_object('unitKind',p.unit_kind,'deductionQuantity',p.deduction_quantity,
   'blockMinutes',p.block_minutes,'rounding',p.block_rounding,'durationBasis',p.duration_basis,
   'requiredDurationMinutes',p.required_duration_minutes,'cancellationQuantity',p.cancellation_deduction_quantity,
   'attended',attended,'durationBasisMinutes',minutes),
  'coveredMinor',CASE WHEN p.unit_kind='monetary_minor_unit' THEN units END,'residualMinor',residual);
END;
$coverage$;

-- Split a service across at most eight explicitly selected eligible
-- packages. Monetary parts reconcile in minor units; nonmonetary parts
-- require the exact same coverage rule and sum to the full service units.
CREATE FUNCTION public.ccp_coaching_calculate_package_portions(
 p_teacher uuid,p_session uuid,p_student uuid,p_selected_extras uuid[],p_allow_residual boolean,p_portions jsonb
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $package_portions$
DECLARE x jsonb; selected jsonb; result jsonb; parts jsonb:='[]'::jsonb; seen uuid[]:='{}';
 pkg uuid; qty bigint; total bigint:=0; required bigint; typ text; rule jsonb; amount bigint; residual bigint;
BEGIN
 IF p_student IS NULL OR p_allow_residual IS NULL OR jsonb_typeof(p_portions) IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_portions) NOT BETWEEN 2 AND 8 THEN RAISE EXCEPTION 'INVALID_PACKAGE_PORTIONS' USING ERRCODE='22023'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_portions) ORDER BY value->>'packageId' LOOP
  IF jsonb_typeof(x) IS DISTINCT FROM 'object' OR (x-ARRAY['packageId','quantity'])<>'{}'::jsonb
   OR jsonb_typeof(x->'packageId') IS DISTINCT FROM 'string' OR jsonb_typeof(x->'quantity') IS DISTINCT FROM 'number'
   OR (x->>'quantity')::numeric<>trunc((x->>'quantity')::numeric) THEN RAISE EXCEPTION 'INVALID_PACKAGE_PORTION' USING ERRCODE='22023'; END IF;
  pkg:=(x->>'packageId')::uuid;qty:=(x->>'quantity')::bigint;
  IF pkg=ANY(seen) OR qty NOT BETWEEN 1 AND 1000000000 THEN RAISE EXCEPTION 'INVALID_PACKAGE_PORTION' USING ERRCODE='22023'; END IF;
  seen:=array_append(seen,pkg);
  selected:=public.ccp_coaching_calculate_coverage(p_teacher,p_session,p_student,pkg,NULL,p_selected_extras,p_allow_residual,NULL,qty);
  IF result IS NULL THEN
   result:=selected;typ:=selected->>'unitKind';required:=(selected->>'requiredQuantity')::bigint;rule:=selected->'coverageRule';
   amount:=(selected->>'amountMinor')::bigint;
  ELSIF selected->>'unitKind'<>typ OR (selected->>'requiredQuantity')::bigint<>required
   OR (typ<>'monetary_minor_unit' AND selected->'coverageRule' IS DISTINCT FROM rule) THEN
   RAISE EXCEPTION 'INCOMPATIBLE_PACKAGE_COVERAGE_RULES' USING ERRCODE='23514'; END IF;
  total:=total+qty;
  parts:=parts||jsonb_build_array(selected);
 END LOOP;
 IF total>required OR (typ<>'monetary_minor_unit' AND (total<>required OR p_allow_residual)) THEN
  RAISE EXCEPTION 'PACKAGE_PORTIONS_DO_NOT_COVER_EXACT_SERVICE' USING ERRCODE='23514'; END IF;
 residual:=CASE WHEN typ='monetary_minor_unit' THEN amount-total ELSE 0 END;
 IF residual>0 AND NOT p_allow_residual THEN RAISE EXCEPTION 'RESIDUAL_CHARGE_REQUIRES_APPROVAL' USING ERRCODE='23514'; END IF;
 RETURN (result-ARRAY['packageId','quantity','balance','spendable','expiry','coverageRule','requiredQuantity','durationBasisMinutes'])
   ||jsonb_build_object('coverage',CASE WHEN residual>0 THEN 'prepaid_residual' ELSE 'prepaid' END,
    'packagePortions',parts,'requiredQuantity',required,'quantity',total,
    'coveredMinor',CASE WHEN typ='monetary_minor_unit' THEN total END,'residualMinor',residual);
END;
$package_portions$;
REVOKE ALL ON FUNCTION public.ccp_coaching_calculate_package_portions(uuid,uuid,uuid,uuid[],boolean,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_calculate_coverage_liabilities(
 p_teacher uuid,p_session uuid,p_student uuid,p_package uuid,p_period_obligation uuid,p_selected_extras uuid[],
 p_allow_residual boolean,p_package_portions jsonb,p_liability_portions jsonb
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $coverage_liabilities$
DECLARE calc jsonb;
BEGIN
 calc:=public.ccp_coaching_calculate_coverage(p_teacher,p_session,p_student,p_package,p_period_obligation,p_selected_extras,p_allow_residual,p_package_portions);
 IF p_liability_portions IS NULL OR p_liability_portions='null'::jsonb THEN RETURN calc; END IF;
 IF calc->>'coverage' NOT IN ('prepaid_residual','included_period_addon') THEN
  RAISE EXCEPTION 'SPLIT_REQUIRES_PAYABLE_RESIDUAL_OR_ADDON' USING ERRCODE='23514'; END IF;
 RETURN public.ccp_coaching_review_liability_portions(p_teacher,calc,(calc->>'residualMinor')::bigint,p_liability_portions)
  ||jsonb_build_object('coverage',CASE WHEN calc->>'coverage'='prepaid_residual' THEN 'prepaid_split_residual' ELSE 'included_period_split_addon' END);
END;
$coverage_liabilities$;
REVOKE ALL ON FUNCTION public.ccp_coaching_calculate_coverage_liabilities(uuid,uuid,uuid,uuid,uuid,uuid[],boolean,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_preview_coverage(
 p_session uuid,p_student uuid,p_package uuid,p_period_obligation uuid,p_selected_extras uuid[],p_allow_residual boolean,p_package_portions jsonb DEFAULT NULL,p_liability_portions jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $preview_coverage$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 result:=public.ccp_coaching_calculate_coverage_liabilities(auth.uid(),p_session,p_student,p_package,p_period_obligation,p_selected_extras,p_allow_residual,p_package_portions,p_liability_portions);
 RETURN result||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(result));
END;
$preview_coverage$;

CREATE FUNCTION public.ccp_coaching_commit_coverage(
 p_session uuid,p_student uuid,p_package uuid,p_period_obligation uuid,p_selected_extras uuid[],
 p_allow_residual boolean,p_expected_hash text,p_request uuid,p_confirmed boolean,p_package_portions jsonb DEFAULT NULL,p_liability_portions jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $commit_coverage$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; calculation jsonb; f public.financial_obligations%ROWTYPE;
 d public.participant_financial_decisions%ROWTYPE; r public.credit_redemptions%ROWTYPE;
 amount bigint; total bigint; version_id uuid; day_on date; account uuid;
 origin public.financial_obligations%ROWTYPE; k text; obligation_kind public.coaching_obligation_kind; part jsonb; redemptions jsonb:='[]'::jsonb; liabilities jsonb:='[]'::jsonb; split boolean;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_hash IS NULL OR p_expected_hash !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'COVERAGE_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'student',p_student,'package',p_package,
  'periodObligation',p_period_obligation,'extras',p_selected_extras,'allowResidual',p_allow_residual,'preview',p_expected_hash,'packagePortions',p_package_portions,'liabilityPortions',p_liability_portions));
 prior:=public.ccp_coaching_begin_command('coaching.coverage.commit',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 calculation:=public.ccp_coaching_calculate_coverage_liabilities(t,p_session,p_student,p_package,p_period_obligation,p_selected_extras,p_allow_residual,p_package_portions,p_liability_portions);
 IF public.ccp_coaching_command_hash(calculation)<>p_expected_hash THEN RAISE EXCEPTION 'STALE_COVERAGE_PREVIEW' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.session_participants WHERE teacher_id=t AND session_id=p_session AND student_id=p_student AND current_financial_decision_id IS NOT NULL) THEN
  RAISE EXCEPTION 'PARTICIPANT_ALREADY_SETTLED' USING ERRCODE='23514'; END IF;
 amount:=(calculation->>'residualMinor')::bigint;total:=(calculation->>'amountMinor')::bigint;
 version_id:=(calculation->>'versionId')::uuid;day_on:=(calculation->>'serviceOn')::date;account:=(calculation->>'accountId')::uuid;
 split:=coalesce(jsonb_typeof(calculation->'liabilityPortions')='array',false);
 IF amount>0 AND NOT split THEN
  k:='participant:'||p_session::text||':'||p_student::text;obligation_kind:='participant_charge';
  SELECT * INTO origin FROM public.financial_obligations WHERE teacher_id=t AND source_key=k;
  IF FOUND THEN
   IF EXISTS(SELECT 1 FROM public.financial_obligations old WHERE old.teacher_id=t AND (old.id=origin.id OR old.adjusts_obligation_id=origin.id)
     AND public.ccp_coaching_net_obligation(t,old.id)>0) OR
    (origin.billing_account_id,origin.currency,origin.period_start) IS DISTINCT FROM (account,calculation->>'currency',day_on) THEN
    RAISE EXCEPTION 'PRIOR_CHARGE_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
   obligation_kind:='adjustment';k:='adjustment:'||p_request::text;
  END IF;
  INSERT INTO public.financial_obligations(teacher_id,workplace_id,billing_account_id,agreement_version_id,session_id,student_id,
   adjusts_obligation_id,period_start,period_end,kind,amount_cents,currency,source_key,source_hash,calculation_snapshot,approval_request_id)
  VALUES(t,(calculation->>'workplaceId')::uuid,account,version_id,p_session,p_student,origin.id,day_on,day_on,
   obligation_kind,amount,calculation->>'currency',k,p_expected_hash,calculation,p_request) RETURNING * INTO f;
 END IF;
 INSERT INTO public.participant_financial_decisions(teacher_id,session_id,student_id,agreement_version_id,kind,
  service_amount_minor,obligation_id,included_period_obligation_id,request_id,request_hash,calculation_snapshot)
 VALUES(t,p_session,p_student,version_id,(calculation->>'coverage')::public.coaching_settlement_kind,
  nullif(total,0),f.id,p_period_obligation,p_request,h,calculation) RETURNING * INTO d;
 IF split THEN
  IF EXISTS(SELECT 1 FROM public.financial_obligations old WHERE old.teacher_id=t AND old.session_id=p_session
   AND old.student_id=p_student AND public.ccp_coaching_net_obligation(t,old.id)>0) THEN
   RAISE EXCEPTION 'OCCURRENCE_ALREADY_POSTED' USING ERRCODE='23514'; END IF;
  FOR part IN SELECT value FROM jsonb_array_elements(calculation->'liabilityPortions') LOOP
   account:=(part->>'billingAccountId')::uuid;
   INSERT INTO public.financial_obligations(teacher_id,workplace_id,billing_account_id,agreement_version_id,session_id,
    student_id,liability_decision_id,period_start,period_end,kind,amount_cents,currency,source_key,source_hash,calculation_snapshot,approval_request_id)
   VALUES(t,(calculation->>'workplaceId')::uuid,account,version_id,p_session,p_student,d.id,day_on,day_on,'participant_charge',
    (part->>'amountMinor')::bigint,calculation->>'currency','participant-split:'||d.id||':'||account,p_expected_hash,calculation,gen_random_uuid())
   RETURNING * INTO f;
   liabilities:=liabilities||jsonb_build_array(to_jsonb(f));
  END LOOP;
 END IF;
 IF p_package IS NOT NULL OR jsonb_typeof(calculation->'packagePortions')='array' THEN
  FOR part IN SELECT value FROM jsonb_array_elements(coalesce(calculation->'packagePortions',jsonb_build_array(calculation))) LOOP
   INSERT INTO public.credit_redemptions(teacher_id,package_id,decision_id,session_id,student_id,unit_kind,currency,
    quantity,covered_amount_minor,applied_rule_snapshot,request_id,request_hash)
   VALUES(t,(part->>'packageId')::uuid,d.id,p_session,p_student,(part->>'unitKind')::public.coaching_credit_unit,part->>'currency',
    (part->>'quantity')::bigint,CASE WHEN part->>'unitKind'='monetary_minor_unit' THEN (part->>'quantity')::bigint END,
    part,CASE WHEN p_package IS NOT NULL THEN p_request ELSE gen_random_uuid() END,h) RETURNING * INTO r;
   PERFORM public.ccp_coaching_debit_credit_lots(t,r.package_id,r.quantity,r.id,NULL,true,false);
   redemptions:=redemptions||jsonb_build_array(to_jsonb(r));
  END LOOP;
 END IF;
 UPDATE public.session_participants SET current_financial_decision_id=d.id WHERE teacher_id=t AND session_id=p_session AND student_id=p_student;
 RETURN public.ccp_coaching_finish_command('coaching.coverage.commit',p_request,h,
  jsonb_build_object('decision',to_jsonb(d),'redemption',CASE WHEN jsonb_array_length(redemptions)=1 THEN redemptions->0 END,'redemptions',redemptions,
   'residualObligation',CASE WHEN NOT split AND f.id IS NOT NULL THEN to_jsonb(f) END,'residualObligations',liabilities));
END;
$commit_coverage$;
REVOKE ALL ON FUNCTION public.ccp_coaching_calculate_coverage(uuid,uuid,uuid,uuid,uuid,uuid[],boolean,jsonb,bigint) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_coverage(uuid,uuid,uuid,uuid,uuid[],boolean,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_coverage(uuid,uuid,uuid,uuid,uuid[],boolean,jsonb,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_commit_coverage(uuid,uuid,uuid,uuid,uuid[],boolean,text,uuid,boolean,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_commit_coverage(uuid,uuid,uuid,uuid,uuid[],boolean,text,uuid,boolean,jsonb,jsonb) TO authenticated;
