-- Construction-stage cross-source financial invariants. All public business
-- commands must acquire the owner lock before reading/mutating evidence.
-- These guards supplement, not replace, the eventual request/replay writers.

CREATE FUNCTION public.ccp_coaching_validate_finance_totals()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $finance_totals$
DECLARE v_payment uuid; v_obligation uuid; v_allocation uuid; v_net bigint; v_allocated bigint;
BEGIN
 IF TG_TABLE_NAME='payment_allocations' THEN
  v_payment:=NEW.received_payment_id; v_obligation:=NEW.obligation_id;
 ELSE
  v_payment:=NEW.received_payment_id; v_obligation:=NEW.obligation_id; v_allocation:=NEW.allocation_id;
  IF v_allocation IS NOT NULL THEN
   SELECT a.received_payment_id,a.obligation_id INTO v_payment,v_obligation
   FROM public.payment_allocations a WHERE a.id=v_allocation AND a.teacher_id=NEW.teacher_id;
   IF public.ccp_coaching_net_allocation(NEW.teacher_id,v_allocation)<0 THEN
    RAISE EXCEPTION 'FINANCIAL_ALLOCATION_REVERSAL_EXCEEDS_BALANCE' USING ERRCODE='23514';
   END IF;
  END IF;
 END IF;
 IF v_payment IS NOT NULL THEN
  v_net:=public.ccp_coaching_net_receipt(NEW.teacher_id,v_payment);
  v_allocated:=public.ccp_coaching_receipt_allocated(NEW.teacher_id,v_payment);
  IF v_net IS NULL OR v_net<0 OR v_allocated<0 OR v_allocated>v_net THEN
   RAISE EXCEPTION 'FINANCIAL_RECEIPT_BALANCE_INVALID' USING ERRCODE='23514';
  END IF;
 END IF;
 IF v_obligation IS NOT NULL THEN
  v_net:=public.ccp_coaching_net_obligation(NEW.teacher_id,v_obligation);
  v_allocated:=public.ccp_coaching_obligation_allocated(NEW.teacher_id,v_obligation);
  IF v_net IS NULL OR v_net<0 OR v_allocated<0 OR v_allocated>v_net THEN
   RAISE EXCEPTION 'FINANCIAL_OBLIGATION_BALANCE_INVALID' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='financial_reversals' AND EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=NEW.teacher_id AND f.id=v_obligation AND f.liability_decision_id IS NOT NULL) THEN
   PERFORM public.ccp_coaching_validate_participant_decisions(f.teacher_id,f.session_id,f.student_id)
    FROM public.financial_obligations f WHERE f.teacher_id=NEW.teacher_id AND f.id=v_obligation;
  END IF;
 END IF;
 RETURN NEW;
END;
$finance_totals$;
CREATE CONSTRAINT TRIGGER coaching_allocation_totals_validate AFTER INSERT ON public.payment_allocations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_finance_totals();
CREATE CONSTRAINT TRIGGER coaching_reversal_totals_validate AFTER INSERT ON public.financial_reversals
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_finance_totals();

CREATE FUNCTION public.ccp_coaching_service_date(p_session public.teaching_sessions)
RETURNS date LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $service_date$
 SELECT CASE
  WHEN (p_session).financial_service_date_basis='planned' THEN ((p_session).starts_at AT TIME ZONE (p_session).local_timezone)::date
  WHEN (p_session).actual_start_origin IN ('teacher_observed','teacher_confirmed_planned') THEN
   CASE WHEN (p_session).financial_service_date_basis='actual' OR
    ((p_session).actual_starts_at AT TIME ZONE (p_session).local_timezone)::date=((p_session).starts_at AT TIME ZONE (p_session).local_timezone)::date
    THEN ((p_session).actual_starts_at AT TIME ZONE (p_session).local_timezone)::date END
  ELSE ((p_session).starts_at AT TIME ZONE (p_session).local_timezone)::date END
$service_date$;

-- Effective payer identity and terms are distinct. A shared group rate can
-- resolve different learners' dated payers without duplicating agreements.
CREATE FUNCTION public.ccp_coaching_resolve_participant_payer(
 p_teacher uuid,p_version uuid,p_student uuid,p_on date
) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $participant_payer$
DECLARE v public.compensation_agreement_versions%ROWTYPE; v_payer uuid; v_count integer;
BEGIN
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE id=p_version AND teacher_id=p_teacher;
 IF NOT FOUND OR v.agreement_role<>'participant_charge' THEN RAISE EXCEPTION 'PARTICIPANT_TERMS_REQUIRED' USING ERRCODE='23514'; END IF;
 IF v.payer_mode='none' THEN RETURN NULL; END IF;
 IF v.payer_mode IN ('exact','collective') THEN RETURN v.billing_account_id; END IF;
 IF v.payer_mode<>'assignment' OR p_student IS NULL THEN
  RAISE EXCEPTION 'EXPLICIT_PAYER_REQUIRED' USING ERRCODE='23514';
 END IF;
 SELECT count(*)::int,(array_agg(b.billing_account_id ORDER BY b.id))[1] INTO v_count,v_payer
 FROM public.student_billing_assignments b JOIN public.billing_accounts a
  ON a.id=b.billing_account_id AND a.teacher_id=b.teacher_id
 WHERE b.teacher_id=p_teacher AND b.workplace_id=v.workplace_id AND b.student_id=p_student
  AND b.effective_from<=p_on AND (b.effective_to IS NULL OR b.effective_to>=p_on) AND a.status='active';
 IF v_count<>1 THEN RETURN NULL; END IF;
 RETURN v_payer;
END;
$participant_payer$;

CREATE FUNCTION public.ccp_coaching_obligation_source_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $obligation_source$
DECLARE v public.compensation_agreement_versions%ROWTYPE; a public.compensation_agreements%ROWTYPE;
 s public.teaching_sessions%ROWTYPE; original public.financial_obligations%ROWTYPE;
 v_day date; v_end date; v_closed date; v_key text; reviewed_period jsonb; period_assessment public.period_liability_assessments%ROWTYPE; split_decision public.participant_financial_decisions%ROWTYPE; split_part jsonb;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
 IF NEW.kind='adjustment' THEN
  SELECT * INTO original FROM public.financial_obligations WHERE id=NEW.adjusts_obligation_id AND teacher_id=NEW.teacher_id;
  IF NOT FOUND OR original.kind='adjustment' OR
   (NEW.workplace_id,NEW.billing_account_id,NEW.currency,NEW.session_id,NEW.student_id,NEW.group_id,NEW.period_start,NEW.period_end)
    IS DISTINCT FROM
   (original.workplace_id,original.billing_account_id,original.currency,original.session_id,original.student_id,original.group_id,original.period_start,original.period_end) THEN
   RAISE EXCEPTION 'ADJUSTMENT_SOURCE_MISMATCH' USING ERRCODE='23514';
  END IF;
  v_key:='adjustment:'||NEW.approval_request_id::text;
 ELSIF NEW.kind='package_purchase' THEN
  v_key:='package:'||NEW.source_package_id::text;
 ELSE
  SELECT * INTO v FROM public.compensation_agreement_versions WHERE id=NEW.agreement_version_id AND teacher_id=NEW.teacher_id;
  IF NOT FOUND OR v.model IN ('unpaid','waived') THEN RAISE EXCEPTION 'PAYABLE_TERMS_REQUIRED' USING ERRCODE='23514'; END IF;
  SELECT * INTO a FROM public.compensation_agreements WHERE id=v.agreement_id AND teacher_id=NEW.teacher_id;
  SELECT ends_on INTO v_closed FROM public.compensation_version_closures WHERE version_id=v.id AND teacher_id=v.teacher_id;
  v_end:=least(coalesce(v.effective_to,'infinity'::date),coalesce(v_closed,'infinity'::date));
  IF ((NEW.kind NOT IN ('period_compensation','participant_period')) AND
     (NEW.period_start<v.effective_from OR NEW.period_end>v_end)) OR NEW.workplace_id<>v.workplace_id OR NEW.currency<>v.currency THEN
   RAISE EXCEPTION 'OBLIGATION_TERMS_SCOPE_MISMATCH' USING ERRCODE='23514';
  END IF;
  IF NEW.kind IN ('period_compensation','participant_period') THEN
   reviewed_period:=public.ccp_coaching_calculate_period(NEW.teacher_id,v.id,NEW.student_id,NEW.group_id,NEW.period_start,NEW.period_end,NEW.calculation_snapshot->'reviewedSlices');
   IF NEW.period_assessment_id IS NOT NULL THEN
    SELECT * INTO period_assessment FROM public.period_liability_assessments WHERE teacher_id=NEW.teacher_id AND id=NEW.period_assessment_id;
    reviewed_period:=public.ccp_coaching_review_liability_portions(NEW.teacher_id,reviewed_period,(reviewed_period->>'amountMinor')::bigint,
     period_assessment.calculation_snapshot->'liabilityPortions');
    SELECT x INTO split_part FROM jsonb_array_elements(reviewed_period->'liabilityPortions') x WHERE x->>'billingAccountId'=NEW.billing_account_id::text;
    IF period_assessment.id IS NULL OR split_part IS NULL OR NEW.calculation_snapshot IS DISTINCT FROM reviewed_period
     OR period_assessment.calculation_snapshot IS DISTINCT FROM reviewed_period
     OR NEW.amount_cents IS DISTINCT FROM (split_part->>'amountMinor')::bigint
     OR NEW.source_hash IS DISTINCT FROM public.ccp_coaching_command_hash(reviewed_period) THEN
     RAISE EXCEPTION 'PERIOD_SPLIT_ASSESSMENT_MISMATCH' USING ERRCODE='23514'; END IF;
   ELSIF NEW.calculation_snapshot IS DISTINCT FROM reviewed_period OR
    NEW.source_hash IS DISTINCT FROM public.ccp_coaching_command_hash(reviewed_period) OR
    NEW.amount_cents IS DISTINCT FROM (reviewed_period->>'amountMinor')::bigint OR
    NEW.billing_account_id IS DISTINCT FROM (reviewed_period->>'accountId')::uuid THEN
    RAISE EXCEPTION 'PERIOD_APPROVED_CALCULATION_REQUIRED' USING ERRCODE='23514'; END IF;
   -- Period identity is stable across versions, irrespective of chosen
   -- service slices or payer. No overlapping original period debt.
   IF EXISTS(SELECT 1 FROM public.financial_obligations f JOIN public.compensation_agreement_versions pv
     ON pv.teacher_id=f.teacher_id AND pv.id=f.agreement_version_id
     WHERE f.teacher_id=NEW.teacher_id AND pv.agreement_id=v.agreement_id AND f.kind=NEW.kind
      AND f.student_id IS NOT DISTINCT FROM NEW.student_id AND f.group_id IS NOT DISTINCT FROM NEW.group_id
      AND (NEW.period_assessment_id IS NULL OR f.period_assessment_id IS DISTINCT FROM NEW.period_assessment_id)
      AND (f.period_assessment_id IS NULL OR public.ccp_coaching_net_obligation(f.teacher_id,f.id)>0)
      AND daterange(f.period_start,f.period_end,'[]') && daterange(NEW.period_start,NEW.period_end,'[]')) THEN
    RAISE EXCEPTION 'PERIOD_SOURCE_ALREADY_POSTED' USING ERRCODE='23514'; END IF;
  ELSIF NEW.kind='coach_earning' THEN
   IF v.agreement_role<>'coach_earning' OR v.payer_mode<>'coach_counterparty' OR NEW.billing_account_id<>v.billing_account_id THEN
    RAISE EXCEPTION 'COACH_COUNTERPARTY_MISMATCH' USING ERRCODE='23514';
   END IF;
  ELSIF NEW.liability_decision_id IS NOT NULL THEN
   SELECT * INTO split_decision FROM public.participant_financial_decisions WHERE teacher_id=NEW.teacher_id AND id=NEW.liability_decision_id;
   SELECT x INTO split_part FROM jsonb_array_elements(split_decision.calculation_snapshot->'liabilityPortions') x WHERE x->>'billingAccountId'=NEW.billing_account_id::text;
   IF split_decision.kind NOT IN ('split_charge','prepaid_split_residual','included_period_split_addon') OR split_decision.agreement_version_id IS DISTINCT FROM NEW.agreement_version_id
    OR v.agreement_role<>'participant_charge' OR split_part IS NULL
    OR NEW.calculation_snapshot IS DISTINCT FROM split_decision.calculation_snapshot
    OR NEW.source_hash IS DISTINCT FROM public.ccp_coaching_command_hash(split_decision.calculation_snapshot)
    OR NEW.amount_cents IS DISTINCT FROM (split_part->>'amountMinor')::bigint THEN
    RAISE EXCEPTION 'SPLIT_LIABILITY_ASSESSMENT_MISMATCH' USING ERRCODE='23514'; END IF;
  ELSE
   IF v.agreement_role<>'participant_charge' OR NEW.billing_account_id IS DISTINCT FROM
    (CASE WHEN NEW.session_id IS NULL THEN public.ccp_coaching_resolve_participant_payer(NEW.teacher_id,v.id,NEW.student_id,NEW.period_start)
    ELSE public.ccp_coaching_selected_payer(NEW.teacher_id,NEW.session_id,NEW.student_id,v.id) END) THEN
    RAISE EXCEPTION 'PARTICIPANT_PAYER_MISMATCH' USING ERRCODE='23514';
   END IF;
  END IF;
  IF NEW.session_id IS NOT NULL THEN
   SELECT * INTO s FROM public.teaching_sessions WHERE id=NEW.session_id AND teacher_id=NEW.teacher_id;
   IF NOT FOUND OR s.status NOT IN ('completed','cancelled') THEN RAISE EXCEPTION 'FINAL_SESSION_REQUIRED' USING ERRCODE='23514'; END IF;
   v_day:=public.ccp_coaching_service_date(s);
   IF v.id IS DISTINCT FROM public.ccp_coaching_selected_terms(NEW.teacher_id,s.id,NEW.student_id,v.agreement_role) THEN
    RAISE EXCEPTION 'APPROVED_TERMS_SNAPSHOT_REQUIRED' USING ERRCODE='23514';
   END IF;
   IF v_day IS NULL OR NEW.period_start<>v_day OR NEW.period_end<>v_day OR
     (a.exact_session_id IS NOT NULL AND a.exact_session_id<>s.id) OR
     (a.group_id IS NOT NULL AND a.group_id IS DISTINCT FROM s.group_id) OR
     (a.series_id IS NOT NULL AND a.series_id IS DISTINCT FROM s.source_series_id) OR
     (a.student_id IS NOT NULL AND a.student_id IS DISTINCT FROM
       CASE WHEN NEW.kind='participant_charge' THEN NEW.student_id ELSE s.student_id END) THEN
    RAISE EXCEPTION 'OCCURRENCE_TERMS_SCOPE_MISMATCH' USING ERRCODE='23514';
   END IF;
   -- Same private service and counterparty cannot be posted as two debts.
   -- Collective and distinct separately approved workplace services are
   -- evaluated by the final source-selection writer.
   IF s.student_id IS NOT NULL AND s.group_id IS NULL AND EXISTS(
    SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=NEW.teacher_id AND f.session_id=s.id
      AND f.billing_account_id=NEW.billing_account_id AND f.currency=NEW.currency
      AND f.kind IN ('coach_earning','participant_charge') AND f.kind<>NEW.kind
      AND public.ccp_coaching_net_obligation(f.teacher_id,f.id)>0) THEN
    RAISE EXCEPTION 'DUPLICATE_PRIVATE_SERVICE_RECEIVABLE' USING ERRCODE='23514';
   END IF;
   v_key:=CASE WHEN NEW.liability_decision_id IS NOT NULL THEN 'participant-split:'||NEW.liability_decision_id||':'||NEW.billing_account_id
       WHEN NEW.kind='coach_earning' THEN 'coach:'||s.id::text
       ELSE 'participant:'||s.id::text||':'||NEW.student_id::text END;
  ELSIF NEW.kind='period_compensation' THEN
   IF a.exact_session_id IS NOT NULL THEN RAISE EXCEPTION 'EXACT_TERMS_NOT_PERIODIC' USING ERRCODE='23514'; END IF;
   v_key:='coach-period:'||v.agreement_id::text||':'||NEW.period_start::text||':'||NEW.period_end::text;
  ELSE
   IF v.model NOT IN ('monthly','term','custom_fixed') OR
    (a.student_id IS NOT NULL AND a.student_id IS DISTINCT FROM NEW.student_id) OR
    (a.group_id IS NOT NULL AND a.group_id IS DISTINCT FROM NEW.group_id AND NEW.student_id IS NULL) OR
    (v.payer_mode='collective' AND NEW.group_id IS DISTINCT FROM a.group_id) THEN
    RAISE EXCEPTION 'INVALID_PARTICIPANT_PERIOD_SOURCE' USING ERRCODE='23514';
   END IF;
   v_key:=CASE WHEN NEW.period_assessment_id IS NOT NULL THEN 'period-split:'||NEW.period_assessment_id||':'||NEW.billing_account_id
    ELSE 'participant-period:'||v.agreement_id::text||':'||coalesce(NEW.student_id,NEW.group_id)::text||':'||NEW.period_start::text||':'||NEW.period_end::text END;
  END IF;
 END IF;
 IF NEW.source_key IS DISTINCT FROM v_key THEN RAISE EXCEPTION 'CANONICAL_FINANCIAL_SOURCE_KEY_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$obligation_source$;
CREATE TRIGGER coaching_obligation_source_guard BEFORE INSERT ON public.financial_obligations
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_obligation_source_guard();

CREATE FUNCTION public.ccp_coaching_validate_period_liabilities(p_teacher uuid,p_assessment uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $period_liabilities_validate$
DECLARE a public.period_liability_assessments%ROWTYPE; f public.financial_obligations%ROWTYPE;
 part jsonb; n integer; total numeric; net numeric; primary_found boolean:=false;
BEGIN
 SELECT * INTO a FROM public.period_liability_assessments WHERE teacher_id=p_teacher AND id=p_assessment;
 IF NOT FOUND THEN RAISE EXCEPTION 'PERIOD_ASSESSMENT_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT count(*)::int,coalesce(sum(amount_cents),0),coalesce(sum(public.ccp_coaching_net_obligation(p_teacher,id)),0) INTO n,total,net
 FROM public.financial_obligations WHERE teacher_id=p_teacher AND period_assessment_id=a.id;
 IF n NOT BETWEEN 2 AND 8 OR total IS DISTINCT FROM a.amount_minor::numeric OR net NOT IN (0,total)
  OR a.calculation_snapshot->>'kind' IS DISTINCT FROM 'participant_period'
  OR a.calculation_snapshot->>'versionId' IS DISTINCT FROM a.agreement_version_id::text
  OR a.calculation_snapshot->>'workplaceId' IS DISTINCT FROM a.workplace_id::text
  OR a.calculation_snapshot->>'studentId' IS DISTINCT FROM a.student_id::text
  OR a.calculation_snapshot->>'groupId' IS DISTINCT FROM a.group_id::text
  OR a.calculation_snapshot->>'periodStart' IS DISTINCT FROM a.period_start::text
  OR a.calculation_snapshot->>'periodEnd' IS DISTINCT FROM a.period_end::text
  OR a.calculation_snapshot->>'currency' IS DISTINCT FROM a.currency
  OR a.calculation_snapshot->>'sourceKey' IS DISTINCT FROM a.source_key
  OR (a.calculation_snapshot->>'amountMinor')::bigint IS DISTINCT FROM a.amount_minor
  OR a.source_hash IS DISTINCT FROM public.ccp_coaching_command_hash(a.calculation_snapshot)
  OR jsonb_typeof(a.calculation_snapshot->'liabilityPortions') IS DISTINCT FROM 'array'
  OR jsonb_array_length(a.calculation_snapshot->'liabilityPortions')<>n THEN
  RAISE EXCEPTION 'PERIOD_LIABILITY_TOTAL_MISMATCH' USING ERRCODE='23514'; END IF;
 FOR f IN SELECT * FROM public.financial_obligations WHERE teacher_id=p_teacher AND period_assessment_id=a.id LOOP
  SELECT x INTO part FROM jsonb_array_elements(a.calculation_snapshot->'liabilityPortions') x WHERE x->>'billingAccountId'=f.billing_account_id::text;
  IF NOT FOUND OR f.kind<>'participant_period' OR
   (f.agreement_version_id,f.workplace_id,f.student_id,f.group_id,f.period_start,f.period_end,f.currency)
    IS DISTINCT FROM (a.agreement_version_id,a.workplace_id,a.student_id,a.group_id,a.period_start,a.period_end,a.currency)
   OR f.calculation_snapshot IS DISTINCT FROM a.calculation_snapshot OR f.source_hash IS DISTINCT FROM a.source_hash
   OR f.source_key IS DISTINCT FROM ('period-split:'||a.id||':'||f.billing_account_id)
   OR f.amount_cents IS DISTINCT FROM (part->>'amountMinor')::bigint
   OR length(btrim(part->>'reason')) NOT BETWEEN 8 AND 1000
   OR public.ccp_coaching_net_obligation(p_teacher,f.id) IS DISTINCT FROM (CASE WHEN net=0 THEN 0 ELSE f.amount_cents END)::bigint THEN
   RAISE EXCEPTION 'PERIOD_LIABILITY_PORTION_MISMATCH' USING ERRCODE='23514'; END IF;
  primary_found:=primary_found OR f.billing_account_id::text=a.calculation_snapshot->>'accountId';
 END LOOP;
 IF NOT primary_found THEN RAISE EXCEPTION 'PERIOD_PRIMARY_PAYER_REQUIRED' USING ERRCODE='23514'; END IF;
 IF net>0 AND EXISTS(SELECT 1 FROM public.financial_obligations other
  JOIN public.compensation_agreement_versions v ON v.teacher_id=other.teacher_id AND v.id=other.agreement_version_id
  JOIN public.compensation_agreement_versions own ON own.teacher_id=a.teacher_id AND own.id=a.agreement_version_id
  WHERE other.teacher_id=p_teacher AND other.kind='participant_period' AND v.agreement_id=own.agreement_id
   AND other.period_assessment_id IS DISTINCT FROM a.id AND other.student_id IS NOT DISTINCT FROM a.student_id
   AND other.group_id IS NOT DISTINCT FROM a.group_id AND daterange(other.period_start,other.period_end,'[]') && daterange(a.period_start,a.period_end,'[]')
   AND public.ccp_coaching_net_obligation(p_teacher,other.id)>0) THEN
  RAISE EXCEPTION 'PERIOD_SOURCE_ALREADY_POSTED' USING ERRCODE='23514'; END IF;
 IF net=0 AND EXISTS(SELECT 1 FROM public.participant_financial_decisions d
  JOIN public.session_participants sp ON sp.teacher_id=d.teacher_id AND sp.current_financial_decision_id=d.id
  JOIN public.financial_obligations o ON o.teacher_id=d.teacher_id AND o.id=d.included_period_obligation_id
  WHERE d.teacher_id=p_teacher AND o.period_assessment_id=a.id) THEN
  RAISE EXCEPTION 'PERIOD_COVERAGE_REVERSAL_REQUIRED' USING ERRCODE='23514'; END IF;
END;
$period_liabilities_validate$;
CREATE FUNCTION public.ccp_coaching_period_liability_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $period_liability_trigger$
DECLARE assessment uuid;
BEGIN
 IF TG_TABLE_NAME='period_liability_assessments' THEN assessment:=NEW.id;
 ELSIF TG_TABLE_NAME='financial_obligations' THEN assessment:=NEW.period_assessment_id;
 ELSE SELECT period_assessment_id INTO assessment FROM public.financial_obligations WHERE teacher_id=NEW.teacher_id AND id=NEW.obligation_id; END IF;
 IF assessment IS NOT NULL THEN PERFORM public.ccp_coaching_validate_period_liabilities(NEW.teacher_id,assessment); END IF;
 RETURN NEW;
END;
$period_liability_trigger$;
CREATE CONSTRAINT TRIGGER coaching_period_assessment_validate AFTER INSERT ON public.period_liability_assessments
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_period_liability_trigger();
CREATE CONSTRAINT TRIGGER coaching_period_portion_validate AFTER INSERT ON public.financial_obligations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_period_liability_trigger();
CREATE CONSTRAINT TRIGGER coaching_period_reversal_validate AFTER INSERT ON public.financial_reversals
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_period_liability_trigger();
REVOKE ALL ON FUNCTION public.ccp_coaching_validate_period_liabilities(uuid,uuid),public.ccp_coaching_period_liability_trigger() FROM PUBLIC,anon,authenticated,service_role;

-- The frozen roster owns the current decision pointer. The decision,
-- optional receipt/charge, credit movement and reversal must commit as one
-- consistent transaction. Historical decisions remain readable forever.
CREATE FUNCTION public.ccp_coaching_validate_participant_decisions(p_teacher uuid,p_session uuid,p_student uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $participant_validate$
DECLARE sp public.session_participants%ROWTYPE; d public.participant_financial_decisions%ROWTYPE;
 v public.compensation_agreement_versions%ROWTYPE; a public.compensation_agreements%ROWTYPE;
 s public.teaching_sessions%ROWTYPE; f public.financial_obligations%ROWTYPE; r public.credit_redemptions%ROWTYPE;
 v_reversed boolean; v_returned boolean; split_count integer; split_total numeric; split_amount numeric; v_redemption_count bigint; v_sum bigint; v_unit text; v_currency text; v_rule jsonb; v_part jsonb; v_day date; v_closed date; v_active_count integer;
BEGIN
 SELECT * INTO sp FROM public.session_participants WHERE teacher_id=p_teacher AND session_id=p_session AND student_id=p_student;
 IF NOT FOUND THEN RAISE EXCEPTION 'FROZEN_PARTICIPANT_REQUIRED' USING ERRCODE='23503'; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=p_teacher AND id=p_session;
 v_day:=public.ccp_coaching_service_date(s);
 SELECT count(*)::int INTO v_active_count FROM public.participant_financial_decisions x
  WHERE x.teacher_id=p_teacher AND x.session_id=p_session AND x.student_id=p_student
  AND NOT EXISTS(SELECT 1 FROM public.participant_financial_decision_reversals rev WHERE rev.teacher_id=x.teacher_id AND rev.decision_id=x.id);
 IF v_active_count>1 OR (v_active_count=0)<>(sp.current_financial_decision_id IS NULL) THEN
  RAISE EXCEPTION 'PARTICIPANT_CURRENT_DECISION_MISMATCH' USING ERRCODE='23514';
 END IF;
 FOR d IN SELECT * FROM public.participant_financial_decisions x
   WHERE x.teacher_id=p_teacher AND x.session_id=p_session AND x.student_id=p_student LOOP
  SELECT EXISTS(SELECT 1 FROM public.participant_financial_decision_reversals rev WHERE rev.teacher_id=p_teacher AND rev.decision_id=d.id) INTO v_reversed;
  IF v_reversed=(sp.current_financial_decision_id IS NOT DISTINCT FROM d.id) THEN
   RAISE EXCEPTION 'PARTICIPANT_DECISION_REVERSAL_POINTER_MISMATCH' USING ERRCODE='23514';
  END IF;
  -- A prior decision is immutable historical evidence. Do not reinterpret
  -- its scope/date after a properly reviewed teaching correction.
  IF NOT v_reversed THEN
   SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=d.agreement_version_id;
   SELECT * INTO a FROM public.compensation_agreements WHERE teacher_id=p_teacher AND id=v.agreement_id;
   SELECT ends_on INTO v_closed FROM public.compensation_version_closures WHERE teacher_id=p_teacher AND version_id=v.id;
   IF v.id IS DISTINCT FROM public.ccp_coaching_selected_terms(p_teacher,p_session,p_student,'participant_charge') OR
     v.agreement_role<>'participant_charge' OR v.workplace_id<>s.workplace_id OR
     v_day IS NULL OR v_day<v.effective_from OR v_day>least(coalesce(v.effective_to,'infinity'::date),coalesce(v_closed,'infinity'::date)) OR
     (a.student_id IS NOT NULL AND a.student_id<>p_student) OR
     (a.group_id IS NOT NULL AND a.group_id IS DISTINCT FROM s.group_id) OR
     (a.series_id IS NOT NULL AND a.series_id IS DISTINCT FROM s.source_series_id) OR
     (a.exact_session_id IS NOT NULL AND a.exact_session_id<>s.id) OR
     ((d.kind='waived')<>(v.model='waived')) OR
     (d.kind IN ('prepaid','prepaid_residual','prepaid_split_residual') AND v.model<>'prepaid') OR
     (d.kind IN ('included_period','included_period_addon','included_period_split_addon') AND v.model NOT IN ('monthly','term','custom_fixed')) OR
     (d.kind='split_charge' AND v.model<>'per_lesson') OR
     (d.kind='not_billable' AND v.model NOT IN ('per_lesson','prepaid')) THEN
    RAISE EXCEPTION 'PARTICIPANT_DECISION_TERMS_MISMATCH' USING ERRCODE='23514';
   END IF;
  END IF;
  SELECT count(*)::int,coalesce(sum(amount_cents),0) INTO split_count,split_total
   FROM public.financial_obligations WHERE teacher_id=p_teacher AND liability_decision_id=d.id;
  IF d.kind IN ('split_charge','prepaid_split_residual','included_period_split_addon') THEN
   IF split_count NOT BETWEEN 2 AND 8 OR split_total IS DISTINCT FROM (CASE WHEN d.kind='split_charge' THEN d.service_amount_minor ELSE (d.calculation_snapshot->>'residualMinor')::bigint END)::numeric
    OR jsonb_typeof(d.calculation_snapshot->'liabilityPortions') IS DISTINCT FROM 'array'
    OR jsonb_array_length(d.calculation_snapshot->'liabilityPortions')<>split_count
    OR (d.kind='included_period_split_addon' AND split_total IS DISTINCT FROM d.service_amount_minor::numeric)
    OR (d.calculation_snapshot->>'amountMinor')::bigint IS DISTINCT FROM d.service_amount_minor
    OR d.calculation_snapshot->>'role' IS DISTINCT FROM 'participant_charge'
    OR d.calculation_snapshot->>'sessionId' IS DISTINCT FROM p_session::text
    OR d.calculation_snapshot->>'studentId' IS DISTINCT FROM p_student::text
    OR d.calculation_snapshot->>'versionId' IS DISTINCT FROM d.agreement_version_id::text THEN
    RAISE EXCEPTION 'SPLIT_LIABILITY_TOTAL_MISMATCH' USING ERRCODE='23514'; END IF;
   FOR f IN SELECT * FROM public.financial_obligations WHERE teacher_id=p_teacher AND liability_decision_id=d.id LOOP
    SELECT x INTO v_part FROM jsonb_array_elements(d.calculation_snapshot->'liabilityPortions') x WHERE x->>'billingAccountId'=f.billing_account_id::text;
    IF NOT FOUND OR f.kind<>'participant_charge' OR f.agreement_version_id IS DISTINCT FROM d.agreement_version_id
     OR f.currency IS DISTINCT FROM d.calculation_snapshot->>'currency' OR f.workplace_id::text IS DISTINCT FROM d.calculation_snapshot->>'workplaceId'
     OR f.period_start::text IS DISTINCT FROM d.calculation_snapshot->>'serviceOn'
     OR f.period_end<>f.period_start OR f.calculation_snapshot IS DISTINCT FROM d.calculation_snapshot
     OR f.source_hash IS DISTINCT FROM public.ccp_coaching_command_hash(d.calculation_snapshot)
     OR f.source_key IS DISTINCT FROM ('participant-split:'||d.id||':'||f.billing_account_id)
     OR f.amount_cents IS DISTINCT FROM (v_part->>'amountMinor')::bigint
     OR length(btrim(v_part->>'reason')) NOT BETWEEN 8 AND 1000 THEN
     RAISE EXCEPTION 'SPLIT_LIABILITY_PORTION_MISMATCH' USING ERRCODE='23514'; END IF;
    split_amount:=public.ccp_coaching_net_obligation(p_teacher,f.id);
    IF split_amount IS DISTINCT FROM (CASE WHEN v_reversed THEN 0 ELSE f.amount_cents END)::numeric THEN
     RAISE EXCEPTION 'SPLIT_LIABILITY_REVERSAL_MISMATCH' USING ERRCODE='23514'; END IF;
   END LOOP;
   IF NOT EXISTS(SELECT 1 FROM public.financial_obligations x WHERE x.teacher_id=p_teacher AND x.liability_decision_id=d.id AND x.billing_account_id::text=d.calculation_snapshot->>'accountId') THEN
    RAISE EXCEPTION 'SPLIT_PRIMARY_PAYER_REQUIRED' USING ERRCODE='23514'; END IF;
  ELSIF split_count<>0 THEN RAISE EXCEPTION 'UNEXPECTED_SPLIT_LIABILITIES' USING ERRCODE='23514'; END IF;
  IF d.obligation_id IS NOT NULL THEN
   SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=p_teacher AND id=d.obligation_id;
   IF f.session_id IS DISTINCT FROM p_session OR f.student_id IS DISTINCT FROM p_student OR f.kind NOT IN ('participant_charge','adjustment') OR f.agreement_version_id IS DISTINCT FROM d.agreement_version_id OR
     (d.kind IN ('charge','included_period_addon') AND d.service_amount_minor IS DISTINCT FROM f.amount_cents) THEN
    RAISE EXCEPTION 'PARTICIPANT_DECISION_CHARGE_MISMATCH' USING ERRCODE='23514';
   END IF;
   IF v_reversed AND public.ccp_coaching_net_obligation(p_teacher,f.id)<>0 THEN
    RAISE EXCEPTION 'PARTICIPANT_CHARGE_REVERSAL_REQUIRED' USING ERRCODE='23514';
   END IF;
  END IF;
  IF d.included_period_obligation_id IS NOT NULL AND NOT v_reversed THEN
   SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=p_teacher AND id=d.included_period_obligation_id;
   IF f.kind<>'participant_period' OR public.ccp_coaching_net_obligation(p_teacher,f.id)<=0 OR f.workplace_id<>s.workplace_id OR v_day NOT BETWEEN f.period_start AND f.period_end OR
      NOT ((f.student_id IS NOT NULL AND f.student_id=p_student) OR (f.group_id IS NOT NULL AND f.group_id=s.group_id)) OR
      NOT public.ccp_coaching_period_covers_version(f,d.agreement_version_id,v_day) OR
      f.billing_account_id IS DISTINCT FROM public.ccp_coaching_selected_payer(p_teacher,p_session,p_student,d.agreement_version_id) THEN
    RAISE EXCEPTION 'PARTICIPANT_PERIOD_COVERAGE_MISMATCH' USING ERRCODE='23514';
   END IF;
  END IF;
  SELECT count(*),coalesce(sum(quantity),0),min(unit_kind::text),min(currency) INTO v_redemption_count,v_sum,v_unit,v_currency
  FROM public.credit_redemptions WHERE teacher_id=p_teacher AND decision_id=d.id;
  IF (v_redemption_count>0)<>(d.kind IN ('prepaid','prepaid_residual','prepaid_split_residual')) OR v_redemption_count>8
   OR (v_redemption_count>1 AND jsonb_typeof(d.calculation_snapshot->'packagePortions') IS DISTINCT FROM 'array') THEN
   RAISE EXCEPTION 'PARTICIPANT_CREDIT_COVERAGE_MISMATCH' USING ERRCODE='23514'; END IF;
  IF v_redemption_count>0 THEN
   IF jsonb_typeof(d.calculation_snapshot->'packagePortions')='array' AND
     jsonb_array_length(d.calculation_snapshot->'packagePortions')<>v_redemption_count THEN
    RAISE EXCEPTION 'PACKAGE_PORTION_EVIDENCE_MISMATCH' USING ERRCODE='23514'; END IF;
   v_rule:=NULL;
   FOR r IN SELECT * FROM public.credit_redemptions WHERE teacher_id=p_teacher AND decision_id=d.id ORDER BY package_id LOOP
    SELECT EXISTS(SELECT 1 FROM public.credit_redemption_returns ret WHERE ret.teacher_id=p_teacher AND ret.redemption_id=r.id) INTO v_returned;
    IF v_returned<>v_reversed THEN RAISE EXCEPTION 'PARTICIPANT_CREDIT_RETURN_REQUIRED' USING ERRCODE='23514'; END IF;
    IF r.unit_kind::text<>v_unit OR r.currency<>v_currency OR r.currency IS DISTINCT FROM d.calculation_snapshot->>'currency' THEN
     RAISE EXCEPTION 'INCOMPATIBLE_PACKAGE_COVERAGE_RULES' USING ERRCODE='23514'; END IF;
    IF jsonb_typeof(d.calculation_snapshot->'packagePortions')='array' THEN
     SELECT x INTO v_part FROM jsonb_array_elements(d.calculation_snapshot->'packagePortions') x WHERE x->>'packageId'=r.package_id::text;
     IF NOT FOUND OR r.applied_rule_snapshot IS DISTINCT FROM v_part OR (v_part->>'quantity')::bigint IS DISTINCT FROM r.quantity
      OR (v_part->>'requiredQuantity')::bigint IS DISTINCT FROM (d.calculation_snapshot->>'requiredQuantity')::bigint THEN
      RAISE EXCEPTION 'PACKAGE_PORTION_EVIDENCE_MISMATCH' USING ERRCODE='23514'; END IF;
     IF v_rule IS NULL THEN v_rule:=v_part->'coverageRule';
     ELSIF v_unit<>'monetary_minor_unit' AND v_rule IS DISTINCT FROM v_part->'coverageRule' THEN
      RAISE EXCEPTION 'INCOMPATIBLE_PACKAGE_COVERAGE_RULES' USING ERRCODE='23514'; END IF;
    ELSIF r.applied_rule_snapshot IS DISTINCT FROM d.calculation_snapshot OR r.quantity IS DISTINCT FROM (d.calculation_snapshot->>'quantity')::bigint THEN
     RAISE EXCEPTION 'PACKAGE_PORTION_EVIDENCE_MISMATCH' USING ERRCODE='23514';
    END IF;
   END LOOP;
   IF v_unit='monetary_minor_unit' THEN
    IF d.service_amount_minor IS NULL OR
      (d.kind='prepaid' AND v_sum<>d.service_amount_minor) OR
      (d.kind='prepaid_residual' AND (v_sum+f.amount_cents<>d.service_amount_minor OR f.currency<>v_currency)) OR
      (d.kind='prepaid_split_residual' AND v_sum+split_total<>d.service_amount_minor) THEN
     RAISE EXCEPTION 'MONETARY_CREDIT_RESIDUAL_MISMATCH' USING ERRCODE='23514'; END IF;
   ELSIF d.kind IN ('prepaid_residual','prepaid_split_residual') OR v_sum IS DISTINCT FROM (d.calculation_snapshot->>'requiredQuantity')::bigint THEN
    RAISE EXCEPTION 'NONMONETARY_CREDIT_NO_RESIDUAL' USING ERRCODE='23514';
   END IF;
  END IF;
 END LOOP;
END;
$participant_validate$;
CREATE FUNCTION public.ccp_coaching_participant_validate_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $participant_validate_trigger$
DECLARE v_session uuid; v_student uuid; v_decision uuid;
BEGIN
 IF TG_TABLE_NAME='participant_financial_decision_reversals' THEN
  SELECT session_id,student_id INTO v_session,v_student FROM public.participant_financial_decisions WHERE teacher_id=NEW.teacher_id AND id=NEW.decision_id;
 ELSIF TG_TABLE_NAME='credit_redemption_returns' THEN
  SELECT session_id,student_id INTO v_session,v_student FROM public.credit_redemptions WHERE teacher_id=NEW.teacher_id AND id=NEW.redemption_id;
 ELSE v_session:=NEW.session_id;v_student:=NEW.student_id; END IF;
 PERFORM public.ccp_coaching_validate_participant_decisions(NEW.teacher_id,v_session,v_student);
 RETURN NEW;
END;
$participant_validate_trigger$;
CREATE CONSTRAINT TRIGGER coaching_participant_decision_validate AFTER INSERT ON public.participant_financial_decisions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_participant_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_participant_reversal_validate AFTER INSERT ON public.participant_financial_decision_reversals
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_participant_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_participant_pointer_validate AFTER UPDATE OF current_financial_decision_id ON public.session_participants
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_participant_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_participant_credit_validate AFTER INSERT ON public.credit_redemptions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_participant_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_participant_return_validate AFTER INSERT ON public.credit_redemption_returns
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_participant_validate_trigger();

CREATE FUNCTION public.ccp_coaching_participant_obligation_validate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $participant_obligation_validate$
BEGIN
 IF NEW.kind='participant_charge' OR (NEW.kind='adjustment' AND NEW.session_id IS NOT NULL AND NEW.student_id IS NOT NULL) THEN
  IF NOT EXISTS(SELECT 1 FROM public.participant_financial_decisions d WHERE d.teacher_id=NEW.teacher_id AND (d.obligation_id=NEW.id OR (d.id=NEW.liability_decision_id AND d.kind IN ('split_charge','prepaid_split_residual','included_period_split_addon')))) THEN
   RAISE EXCEPTION 'PARTICIPANT_CHARGE_DECISION_REQUIRED' USING ERRCODE='23514';
  END IF;
  PERFORM public.ccp_coaching_validate_participant_decisions(NEW.teacher_id,NEW.session_id,NEW.student_id);
 END IF;
 RETURN NEW;
END;
$participant_obligation_validate$;
CREATE CONSTRAINT TRIGGER coaching_participant_obligation_validate AFTER INSERT ON public.financial_obligations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_participant_obligation_validate();

CREATE TRIGGER coaching_payment_owner_lock BEFORE INSERT ON public.received_payments
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_participant_decision_owner_lock BEFORE INSERT ON public.participant_financial_decisions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_participant_reversal_owner_lock BEFORE INSERT ON public.participant_financial_decision_reversals
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_credit_package_owner_lock BEFORE INSERT ON public.credit_packages
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_credit_redemption_owner_lock BEFORE INSERT ON public.credit_redemptions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_credit_return_owner_lock BEFORE INSERT ON public.credit_redemption_returns
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_credit_adjustment_owner_lock BEFORE INSERT ON public.credit_adjustment_events
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();

REVOKE ALL ON FUNCTION public.ccp_coaching_validate_finance_totals() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_service_date(public.teaching_sessions) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_resolve_participant_payer(uuid,uuid,uuid,date) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_obligation_source_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_validate_participant_decisions(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_participant_validate_trigger() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_participant_obligation_validate() FROM PUBLIC,anon,authenticated,service_role;
-- Still required: exact effective source precedence and amount calculation
-- (including revenue evidence, period cadence, hybrid thresholds); final
-- invoice document
-- state and provider receipt RPCs; typed snapshots, audit, confirmation,
-- idempotent replay, backup/restore and all existing caller replacements.

-- Exact package purchase identity and new redemption eligibility.
CREATE FUNCTION public.ccp_coaching_validate_package_purchase()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $package_purchase_validate$
DECLARE p public.credit_packages%ROWTYPE; f public.financial_obligations%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='financial_obligations' THEN
  IF NEW.kind<>'package_purchase' THEN RETURN NEW; END IF;
  SELECT * INTO p FROM public.credit_packages WHERE teacher_id=NEW.teacher_id AND id=NEW.source_package_id;
  IF NOT FOUND OR p.funding_policy<>'fully_funded' OR p.purchase_obligation_id IS DISTINCT FROM NEW.id THEN
   RAISE EXCEPTION 'EXACT_PACKAGE_PURCHASE_MISMATCH' USING ERRCODE='23514';
  END IF;
 ELSE p:=NEW; END IF;
 IF p.id IS NULL THEN RAISE EXCEPTION 'EXACT_PACKAGE_PURCHASE_REQUIRED' USING ERRCODE='23514'; END IF;
 IF p.funding_policy='free_grant' THEN RETURN NEW; END IF;
 SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=p.teacher_id AND id=p.purchase_obligation_id;
 IF NOT FOUND OR f.kind<>'package_purchase' OR f.source_package_id IS DISTINCT FROM p.id OR
  (f.student_id,f.workplace_id,f.billing_account_id,f.currency)
  IS DISTINCT FROM (p.student_id,p.workplace_id,p.billing_account_id,p.currency) THEN
  RAISE EXCEPTION 'EXACT_PACKAGE_PURCHASE_MISMATCH' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$package_purchase_validate$;
CREATE CONSTRAINT TRIGGER coaching_package_purchase_validate AFTER INSERT ON public.credit_packages
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_package_purchase();
CREATE CONSTRAINT TRIGGER coaching_purchase_package_validate AFTER INSERT ON public.financial_obligations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_package_purchase();

CREATE FUNCTION public.ccp_coaching_validate_new_redemption()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $redemption_validate$
DECLARE p public.credit_packages%ROWTYPE; s public.teaching_sessions%ROWTYPE;
 a public.session_attendance%ROWTYPE; d public.participant_financial_decisions%ROWTYPE;
 v public.compensation_agreement_versions%ROWTYPE; v_day date; v_expiry date;
 v_minutes integer; v_quantity bigint; v_attended boolean; v_group boolean; v_allowed boolean;
BEGIN
 IF public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN
  IF NOT EXISTS(SELECT 1 FROM public.credit_packages restored_package
   JOIN public.teaching_sessions restored_session ON restored_session.teacher_id=restored_package.teacher_id AND restored_session.workplace_id=restored_package.workplace_id
   JOIN public.participant_financial_decisions restored_decision ON restored_decision.teacher_id=restored_session.teacher_id AND restored_decision.session_id=restored_session.id AND restored_decision.student_id=restored_package.student_id
   WHERE restored_package.teacher_id=NEW.teacher_id AND restored_package.id=NEW.package_id AND restored_session.id=NEW.session_id
    AND restored_package.student_id=NEW.student_id AND restored_decision.id=NEW.decision_id) THEN
   RAISE EXCEPTION 'RESTORED_REDEMPTION_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO p FROM public.credit_packages WHERE teacher_id=NEW.teacher_id AND id=NEW.package_id;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=NEW.teacher_id AND id=NEW.session_id;
 SELECT * INTO a FROM public.session_attendance WHERE teacher_id=NEW.teacher_id AND session_id=s.id AND student_id=NEW.student_id;
 IF NOT FOUND OR a.status_origin<>'teacher_observed' OR a.cancellation_policy_snapshot_origin='restored_unverified' THEN
  RAISE EXCEPTION 'REDEMPTION_REQUIRES_VERIFIED_ATTENDANCE' USING ERRCODE='23514';
 END IF;
 SELECT * INTO d FROM public.participant_financial_decisions WHERE teacher_id=NEW.teacher_id AND id=NEW.decision_id;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=NEW.teacher_id AND id=d.agreement_version_id;
 v_day:=public.ccp_coaching_service_date(s);
 v_group:=s.group_id IS NOT NULL OR s.roster_mode='ad_hoc';
 IF s.status NOT IN ('completed','cancelled') OR v.model<>'prepaid' OR p.workplace_id<>s.workplace_id OR
    p.student_id<>NEW.student_id OR p.currency<>v.currency OR p.billing_account_id IS DISTINCT FROM
      public.ccp_coaching_selected_payer(NEW.teacher_id,s.id,NEW.student_id,v.id) OR
    (p.lesson_scope='private' AND v_group) OR (p.lesson_scope='group' AND NOT v_group) OR
    (p.group_id IS NOT NULL AND p.group_id IS DISTINCT FROM s.group_id) OR
    NOT EXISTS(SELECT 1 FROM public.students st WHERE st.id=NEW.student_id AND st.teacher_id=NEW.teacher_id AND st.archived_at IS NULL) OR
    NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=NEW.teacher_id
      AND e.student_id=NEW.student_id AND e.workplace_id=s.workplace_id AND e.cancelled_at IS NULL
      AND NOT e.start_date_unknown AND e.starts_on<=v_day AND (e.ends_on IS NULL OR e.ends_on>=v_day)) THEN
  RAISE EXCEPTION 'CREDIT_PACKAGE_NOT_ELIGIBLE' USING ERRCODE='23514';
 END IF;
 SELECT CASE WHEN p.expires_on IS NULL THEN NULL ELSE greatest(p.expires_on,max(e.new_expires_on)) END
 INTO v_expiry FROM public.credit_adjustment_events e WHERE e.teacher_id=p.teacher_id AND e.package_id=p.id AND e.kind='expiry_extension';
 IF v_day<p.starts_on OR (v_expiry IS NOT NULL AND v_day>v_expiry) THEN
  RAISE EXCEPTION 'CREDIT_PACKAGE_DATE_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF s.makeup_for_session_id IS NOT NULL AND NOT (p.consume_makeup AND v.bill_makeup) THEN
  RAISE EXCEPTION 'MAKEUP_CREDIT_DEDUCTION_NOT_APPROVED' USING ERRCODE='23514';
 END IF;
 v_attended:=a.status IN ('present','late');
 v_allowed:=CASE a.status
  WHEN 'present' THEN v.bill_attended AND s.status='completed'
  WHEN 'late' THEN v.bill_attended AND s.status='completed'
  WHEN 'absent' THEN p.consume_no_show AND v.bill_no_show
  WHEN 'student_cancelled' THEN CASE
    WHEN a.cancellation_was_timely_snapshot IS TRUE THEN p.consume_timely_cancel AND v.bill_timely_student_cancel
    WHEN a.cancellation_was_timely_snapshot IS FALSE THEN p.consume_late_cancel AND v.bill_late_student_cancel
    ELSE false END
  WHEN 'teacher_cancelled' THEN p.consume_teacher_cancel AND v.bill_teacher_cancel
  ELSE false END;
 IF NOT coalesce(v_allowed,false) THEN RAISE EXCEPTION 'CREDIT_DEDUCTION_NOT_APPROVED' USING ERRCODE='23514'; END IF;
 IF p.duration_basis IS NOT NULL THEN
  v_minutes:=CASE
   WHEN NOT v_attended OR p.duration_basis='contracted_duration' THEN s.duration_minutes
   WHEN p.duration_basis='instructor_actual' AND s.actual_duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN s.actual_duration_minutes
   WHEN p.duration_basis='participant_actual' AND a.duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN a.actual_attended_minutes
   ELSE NULL END;
  IF v_minutes IS NULL OR v_minutes<=0 OR (p.required_duration_minutes IS NOT NULL AND p.required_duration_minutes<>v_minutes) THEN
   RAISE EXCEPTION 'CREDIT_DURATION_BASIS_UNAVAILABLE' USING ERRCODE='23514';
  END IF;
 END IF;
 IF p.unit_kind='monetary_minor_unit' THEN
  IF d.service_amount_minor IS NULL OR NEW.quantity>d.service_amount_minor THEN RAISE EXCEPTION 'MONETARY_CREDIT_AMOUNT_MISMATCH' USING ERRCODE='23514'; END IF;
  v_quantity:=NEW.covered_amount_minor;
 ELSIF NOT v_attended THEN v_quantity:=p.cancellation_deduction_quantity;
 ELSIF p.unit_kind='duration_block' THEN
  IF p.block_rounding='exact' AND mod(v_minutes,p.block_minutes)<>0 THEN RAISE EXCEPTION 'CREDIT_DURATION_BLOCK_MISMATCH' USING ERRCODE='23514'; END IF;
  v_quantity:=CASE WHEN p.block_rounding='round_up' THEN (v_minutes+p.block_minutes-1)/p.block_minutes ELSE v_minutes/p.block_minutes END;
 ELSE v_quantity:=p.deduction_quantity;
 END IF;
 IF v_quantity IS NULL OR v_quantity<=0 OR NEW.quantity>v_quantity OR
  (jsonb_typeof(d.calculation_snapshot->'packagePortions') IS DISTINCT FROM 'array' AND NEW.quantity IS DISTINCT FROM v_quantity) OR
  (jsonb_typeof(d.calculation_snapshot->'packagePortions')='array' AND p.unit_kind<>'monetary_minor_unit' AND
   v_quantity IS DISTINCT FROM (d.calculation_snapshot->>'requiredQuantity')::bigint) THEN
  RAISE EXCEPTION 'CREDIT_DEDUCTION_QUANTITY_MISMATCH' USING ERRCODE='23514';
 END IF;
 -- Every consumed paid lot must have fully funded its original purchase.
 -- An explicit free/manual grant has no purchase obligation. A sent
 -- invoice, a transfer or an arbitrary receipt never grants funding.
 IF EXISTS(SELECT 1 FROM public.credit_entitlement_lot_debits b
   JOIN public.credit_entitlement_lots l ON l.id=b.lot_id AND l.teacher_id=b.teacher_id
   WHERE b.teacher_id=NEW.teacher_id AND b.redemption_id=NEW.id AND l.origin_purchase_obligation_id IS NOT NULL
     AND NOT coalesce(public.ccp_coaching_net_obligation(l.teacher_id,l.origin_purchase_obligation_id)>0
      AND public.ccp_coaching_obligation_allocated(l.teacher_id,l.origin_purchase_obligation_id)>=
          public.ccp_coaching_net_obligation(l.teacher_id,l.origin_purchase_obligation_id),false)) THEN
  RAISE EXCEPTION 'CREDIT_ORIGINAL_PURCHASE_NOT_FUNDED' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$redemption_validate$;
CREATE CONSTRAINT TRIGGER coaching_new_redemption_validate AFTER INSERT ON public.credit_redemptions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_validate_new_redemption();
REVOKE ALL ON FUNCTION public.ccp_coaching_validate_package_purchase() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_validate_new_redemption() FROM PUBLIC,anon,authenticated,service_role;
