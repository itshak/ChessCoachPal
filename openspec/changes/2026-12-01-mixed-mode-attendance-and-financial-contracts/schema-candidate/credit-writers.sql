-- Fresh-schema credit commands. The source is part of the single future
-- baseline; it must follow finance-writers.sql and the credit lot guards.
-- No invoice status is consulted and no money is silently recorded.

CREATE FUNCTION public.ccp_coaching_create_credit_package(
 p_student uuid,p_workplace uuid,p_account uuid,p_group uuid,
 p_scope public.coaching_credit_scope,p_unit public.coaching_credit_unit,
 p_quantity bigint,p_deduction bigint,p_block_minutes integer,p_required_duration integer,
 p_duration_basis public.coaching_credit_duration_basis,p_rounding public.coaching_credit_rounding,
 p_currency text,p_price_minor bigint,p_purchase_on date,p_starts_on date,p_expires_on date,
 p_cancellation_deduction bigint,p_no_show boolean,p_timely_cancel boolean,p_late_cancel boolean,
 p_teacher_cancel boolean,p_makeup boolean,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $create_package$
DECLARE t uuid:=auth.uid(); h text; prior jsonb;
 package_id uuid:=gen_random_uuid(); purchase_id uuid; f public.financial_obligations%ROWTYPE;
 p public.credit_packages%ROWTYPE; l public.credit_entitlement_lots%ROWTYPE; snapshot jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR num_nonnulls(p_student,p_workplace,p_account,p_scope,p_unit,p_quantity,
    p_currency,p_price_minor,p_starts_on,p_no_show,p_timely_cancel,p_late_cancel,p_teacher_cancel,p_makeup)<>14
    OR p_quantity NOT BETWEEN 1 AND 1000000000 OR p_price_minor NOT BETWEEN 0 AND 1000000000
    OR p_currency !~ '^[A-Z]{3}$' OR NOT isfinite(p_starts_on)
    OR (p_expires_on IS NOT NULL AND (NOT isfinite(p_expires_on) OR p_expires_on<p_starts_on))
    OR (p_price_minor>0 AND (p_purchase_on IS NULL OR NOT isfinite(p_purchase_on)))
    OR (p_price_minor=0 AND p_purchase_on IS NOT NULL) THEN
  RAISE EXCEPTION 'INVALID_PACKAGE_CONFIRMATION' USING ERRCODE='22023';
 END IF;
 snapshot:=jsonb_build_object('student',p_student,'workplace',p_workplace,'account',p_account,
  'group',p_group,'scope',p_scope,'unit',p_unit,'quantity',p_quantity,'deduction',p_deduction,
  'blockMinutes',p_block_minutes,'requiredDuration',p_required_duration,'durationBasis',p_duration_basis,
  'rounding',p_rounding,'currency',p_currency,'price',p_price_minor,'purchaseOn',p_purchase_on,
  'startsOn',p_starts_on,'expiresOn',p_expires_on,'cancellationDeduction',p_cancellation_deduction,
  'noShow',p_no_show,'timelyCancel',p_timely_cancel,'lateCancel',p_late_cancel,
  'teacherCancel',p_teacher_cancel,'makeup',p_makeup);
 h:=public.ccp_coaching_command_hash(snapshot);
 prior:=public.ccp_coaching_begin_command('coaching.package.create',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.students WHERE id=p_student AND teacher_id=t AND archived_at IS NULL)
  OR NOT EXISTS(SELECT 1 FROM public.workplaces WHERE id=p_workplace AND teacher_id=t AND currency=p_currency)
  OR NOT EXISTS(SELECT 1 FROM public.billing_accounts WHERE id=p_account AND teacher_id=t AND status='active') THEN
  RAISE EXCEPTION 'PACKAGE_SCOPE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=t AND e.student_id=p_student
    AND e.workplace_id=p_workplace AND e.cancelled_at IS NULL AND NOT e.start_date_unknown
    AND e.starts_on<=p_starts_on AND (e.ends_on IS NULL OR e.ends_on>=p_starts_on)) THEN
  RAISE EXCEPTION 'PACKAGE_REQUIRES_DATED_ENROLLMENT' USING ERRCODE='23514';
 END IF;
 IF p_price_minor>0 THEN
  purchase_id:=gen_random_uuid();
  INSERT INTO public.financial_obligations(id,teacher_id,workplace_id,billing_account_id,student_id,
    source_package_id,period_start,period_end,kind,amount_cents,currency,source_key,source_hash,calculation_snapshot,approval_request_id)
  VALUES(purchase_id,t,p_workplace,p_account,p_student,package_id,p_purchase_on,p_purchase_on,
    'package_purchase',p_price_minor,p_currency,'package:'||package_id::text,h,snapshot,p_request) RETURNING * INTO f;
 END IF;
 INSERT INTO public.credit_packages(id,teacher_id,student_id,workplace_id,billing_account_id,group_id,
    lesson_scope,unit_kind,quantity,deduction_quantity,block_minutes,required_duration_minutes,duration_basis,block_rounding,
    currency,funding_policy,purchase_obligation_id,starts_on,expires_on,cancellation_deduction_quantity,
    consume_no_show,consume_timely_cancel,consume_late_cancel,consume_teacher_cancel,consume_makeup,request_id,request_hash)
 VALUES(package_id,t,p_student,p_workplace,p_account,p_group,p_scope,p_unit,p_quantity,p_deduction,
    p_block_minutes,p_required_duration,p_duration_basis,p_rounding,p_currency,
    CASE WHEN p_price_minor=0 THEN 'free_grant' ELSE 'fully_funded' END,purchase_id,p_starts_on,p_expires_on,p_cancellation_deduction,
    p_no_show,p_timely_cancel,p_late_cancel,p_teacher_cancel,p_makeup,p_request,h) RETURNING * INTO p;
 INSERT INTO public.credit_entitlement_lots(teacher_id,package_id,origin_package_id,origin_purchase_obligation_id,
    kind,unit_kind,currency,quantity)
 VALUES(t,p.id,p.id,purchase_id,CASE WHEN purchase_id IS NULL THEN 'initial_free' ELSE 'initial_purchase' END,
    p.unit_kind,p.currency,p.quantity) RETURNING * INTO l;
 RETURN public.ccp_coaching_finish_command('coaching.package.create',p_request,h,
   jsonb_build_object('package',to_jsonb(p),'purchaseObligation',CASE WHEN purchase_id IS NULL THEN NULL ELSE to_jsonb(f) END,
     'initialLot',to_jsonb(l),'balance',(SELECT to_jsonb(b) FROM public.ccp_coaching_credit_balance(t,p.id) b)));
END;
$create_package$;

-- A quantity movement is fully accounted for against the originating lots.
-- Allocation within a selected package is deterministic oldest-lot first;
-- this does not choose a package for the teacher.
CREATE FUNCTION public.ccp_coaching_debit_credit_lots(
 p_teacher uuid,p_package uuid,p_quantity bigint,p_redemption uuid,p_adjustment uuid,
 p_funded_only boolean,p_paid_origin_only boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $debit_lots$
DECLARE l public.credit_entitlement_lots%ROWTYPE; remaining bigint:=p_quantity; available bigint; take bigint;
BEGIN
 IF (p_teacher IS DISTINCT FROM auth.uid() AND NOT (current_setting('role',true)='service_role' AND auth.role()='service_role')) OR p_quantity IS NULL OR p_quantity<1 OR
    num_nonnulls(p_redemption,p_adjustment)<>1 OR p_funded_only IS NULL OR p_paid_origin_only IS NULL THEN
  RAISE EXCEPTION 'INVALID_LOT_DEBIT' USING ERRCODE='22023';
 END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 FOR l IN SELECT * FROM public.credit_entitlement_lots WHERE teacher_id=p_teacher AND package_id=p_package
   AND (NOT p_paid_origin_only OR (origin_package_id=p_package AND origin_purchase_obligation_id IS NOT NULL))
   ORDER BY created_at,id LOOP
  IF p_funded_only AND l.origin_purchase_obligation_id IS NOT NULL AND NOT coalesce(
    public.ccp_coaching_net_obligation(p_teacher,l.origin_purchase_obligation_id)>0 AND
    public.ccp_coaching_obligation_allocated(p_teacher,l.origin_purchase_obligation_id)>=
     public.ccp_coaching_net_obligation(p_teacher,l.origin_purchase_obligation_id),false) THEN CONTINUE; END IF;
  available:=public.ccp_coaching_lot_remaining(p_teacher,l.id);
  IF available<=0 THEN CONTINUE; END IF;
  take:=least(remaining,available);
  INSERT INTO public.credit_entitlement_lot_debits(teacher_id,package_id,lot_id,redemption_id,adjustment_event_id,quantity)
   VALUES(p_teacher,p_package,l.id,p_redemption,p_adjustment,take);
  remaining:=remaining-take;
  EXIT WHEN remaining=0;
 END LOOP;
 IF remaining<>0 THEN RAISE EXCEPTION 'INSUFFICIENT_ELIGIBLE_CREDIT_UNITS' USING ERRCODE='23514'; END IF;
END;
$debit_lots$;

CREATE FUNCTION public.ccp_coaching_adjust_package(
 p_package uuid,p_kind text,p_quantity bigint,p_new_expiry date,p_expected_balance bigint,
 p_reason text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $adjust_package$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; p public.credit_packages%ROWTYPE;
 a public.credit_adjustment_events%ROWTYPE; b record;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_package IS NULL OR p_kind IS NULL OR
   p_kind NOT IN ('manual_grant','forfeiture','expiry_extension') OR
   p_expected_balance IS NULL OR p_expected_balance<0 OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000
   OR (p_kind='expiry_extension' AND (p_quantity IS DISTINCT FROM 0 OR p_new_expiry IS NULL OR NOT isfinite(p_new_expiry)))
   OR (p_kind<>'expiry_extension' AND (p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000000000 OR p_new_expiry IS NOT NULL)) THEN
  RAISE EXCEPTION 'INVALID_CREDIT_ADJUSTMENT' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('package',p_package,'kind',p_kind,'quantity',p_quantity,
    'newExpiry',p_new_expiry,'expectedBalance',p_expected_balance,'reason',p_reason));
 prior:=public.ccp_coaching_begin_command('coaching.package.adjust',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO p FROM public.credit_packages WHERE teacher_id=t AND id=p_package;
 IF NOT FOUND THEN RAISE EXCEPTION 'PACKAGE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.ccp_coaching_credit_balance(t,p.id);
 IF b.quantity_remaining IS DISTINCT FROM p_expected_balance THEN
  RAISE EXCEPTION 'STALE_CREDIT_BALANCE' USING ERRCODE='23514';
 END IF;
 IF p_kind='expiry_extension' AND (b.effective_expires_on IS NULL OR p_new_expiry<=b.effective_expires_on) THEN
  RAISE EXCEPTION 'EXPIRY_MUST_EXTEND_FINITE_EXPIRY' USING ERRCODE='23514';
 END IF;
 IF p_kind='manual_grant' AND NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p.student_id AND archived_at IS NULL) THEN
  RAISE EXCEPTION 'ARCHIVED_STUDENT_REACTIVATION_REQUIRED' USING ERRCODE='23514';
 END IF;
 INSERT INTO public.credit_adjustment_events(teacher_id,student_id,package_id,unit_kind,currency,kind,
    quantity_delta,new_expires_on,approved_request_id,approval_reason,evidence)
 VALUES(t,p.student_id,p.id,p.unit_kind,p.currency,p_kind,
    CASE WHEN p_kind='forfeiture' THEN -p_quantity ELSE p_quantity END,p_new_expiry,p_request,p_reason,
    jsonb_build_object('expectedBalance',p_expected_balance,'previousExpiry',b.effective_expires_on))
 RETURNING * INTO a;
 IF p_kind='manual_grant' THEN
  INSERT INTO public.credit_entitlement_lots(teacher_id,package_id,origin_package_id,created_by_adjustment_id,kind,unit_kind,currency,quantity)
   VALUES(t,p.id,p.id,a.id,'manual_grant',p.unit_kind,p.currency,p_quantity);
 ELSIF p_kind='forfeiture' THEN
  PERFORM public.ccp_coaching_debit_credit_lots(t,p.id,p_quantity,NULL,a.id,false,false);
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.package.adjust',p_request,h,
  jsonb_build_object('adjustment',to_jsonb(a),'balance',(SELECT to_jsonb(x) FROM public.ccp_coaching_credit_balance(t,p.id) x)));
END;
$adjust_package$;

CREATE FUNCTION public.ccp_coaching_transfer_package_units(
 p_source uuid,p_destination uuid,p_quantity bigint,p_expected_source bigint,p_expected_destination bigint,
 p_reason text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $transfer_package$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; src public.credit_packages%ROWTYPE; dst public.credit_packages%ROWTYPE;
 out_event public.credit_adjustment_events%ROWTYPE; in_event public.credit_adjustment_events%ROWTYPE;
 movement uuid:=gen_random_uuid(); d record;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_source IS NULL OR p_destination IS NULL OR p_source=p_destination
  OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000000000 OR p_expected_source IS NULL OR p_expected_source<0
  OR p_expected_destination IS NULL OR p_expected_destination<0 OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 THEN
  RAISE EXCEPTION 'INVALID_CREDIT_TRANSFER' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('source',p_source,'destination',p_destination,'quantity',p_quantity,
    'expectedSource',p_expected_source,'expectedDestination',p_expected_destination,'reason',p_reason));
 prior:=public.ccp_coaching_begin_command('coaching.package.transfer',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO src FROM public.credit_packages WHERE teacher_id=t AND id=p_source;
 SELECT * INTO dst FROM public.credit_packages WHERE teacher_id=t AND id=p_destination;
 IF src.id IS NULL OR dst.id IS NULL THEN RAISE EXCEPTION 'PACKAGE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF (SELECT quantity_remaining FROM public.ccp_coaching_credit_balance(t,src.id)) IS DISTINCT FROM p_expected_source OR
    (SELECT quantity_remaining FROM public.ccp_coaching_credit_balance(t,dst.id)) IS DISTINCT FROM p_expected_destination THEN
  RAISE EXCEPTION 'STALE_CREDIT_BALANCE' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=dst.student_id AND archived_at IS NULL) THEN
  RAISE EXCEPTION 'ARCHIVED_STUDENT_REACTIVATION_REQUIRED' USING ERRCODE='23514';
 END IF;
 INSERT INTO public.credit_adjustment_events(teacher_id,student_id,package_id,unit_kind,currency,kind,quantity_delta,
    transfer_id,approved_request_id,approval_reason,evidence)
 VALUES(t,src.student_id,src.id,src.unit_kind,src.currency,'transfer_out',-p_quantity,movement,p_request,p_reason,
    jsonb_build_object('destination',dst.id,'expectedBalance',p_expected_source)) RETURNING * INTO out_event;
 INSERT INTO public.credit_adjustment_events(teacher_id,student_id,package_id,unit_kind,currency,kind,quantity_delta,
    transfer_id,approved_request_id,approval_reason,evidence)
 VALUES(t,dst.student_id,dst.id,dst.unit_kind,dst.currency,'transfer_in',p_quantity,movement,gen_random_uuid(),p_reason,
    jsonb_build_object('source',src.id,'expectedBalance',p_expected_destination)) RETURNING * INTO in_event;
 PERFORM public.ccp_coaching_debit_credit_lots(t,src.id,p_quantity,NULL,out_event.id,true,false);
 FOR d IN SELECT debit.quantity,l.id,l.origin_lot_id,l.origin_package_id,l.origin_purchase_obligation_id
  FROM public.credit_entitlement_lot_debits debit JOIN public.credit_entitlement_lots l
    ON l.teacher_id=debit.teacher_id AND l.id=debit.lot_id
  WHERE debit.teacher_id=t AND debit.adjustment_event_id=out_event.id ORDER BY l.created_at,l.id LOOP
  INSERT INTO public.credit_entitlement_lots(teacher_id,package_id,origin_package_id,origin_lot_id,source_lot_id,
    origin_purchase_obligation_id,created_by_adjustment_id,kind,unit_kind,currency,quantity)
  VALUES(t,dst.id,d.origin_package_id,coalesce(d.origin_lot_id,d.id),d.id,d.origin_purchase_obligation_id,
    in_event.id,'transfer',dst.unit_kind,dst.currency,d.quantity);
 END LOOP;
 RETURN public.ccp_coaching_finish_command('coaching.package.transfer',p_request,h,
   jsonb_build_object('out',to_jsonb(out_event),'in',to_jsonb(in_event),
     'sourceBalance',(SELECT to_jsonb(b) FROM public.ccp_coaching_credit_balance(t,src.id) b),
     'destinationBalance',(SELECT to_jsonb(b) FROM public.ccp_coaching_credit_balance(t,dst.id) b)));
END;
$transfer_package$;

-- Record a refund already made outside the system. Never call a payment
-- provider here. Provider-originated refunds require a separate verified
-- event writer. All three money reversals and entitlement debit are atomic.
CREATE FUNCTION public.ccp_coaching_record_package_refund(
 p_package uuid,p_funding_allocation uuid,p_quantity bigint,p_amount_minor bigint,p_expected_balance bigint,
 p_reason text,p_request uuid,p_confirmed boolean,p_effective_at timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $package_refund$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; p public.credit_packages%ROWTYPE;
 alloc public.payment_allocations%ROWTYPE; cash public.received_payments%ROWTYPE;
 a public.credit_adjustment_events%ROWTYPE; unalloc public.financial_reversals%ROWTYPE;
 refund public.financial_reversals%ROWTYPE; correction public.financial_reversals%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_package IS NULL OR p_funding_allocation IS NULL OR p_quantity IS NULL
  OR p_quantity NOT BETWEEN 1 AND 1000000000 OR p_amount_minor IS NULL OR p_amount_minor NOT BETWEEN 1 AND 1000000000
  OR p_expected_balance IS NULL OR p_expected_balance<0 OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000
  OR p_effective_at IS NULL OR NOT isfinite(p_effective_at) THEN
  RAISE EXCEPTION 'INVALID_PACKAGE_REFUND' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('package',p_package,'allocation',p_funding_allocation,
    'quantity',p_quantity,'amount',p_amount_minor,'expectedBalance',p_expected_balance,'reason',p_reason,'effectiveAt',p_effective_at));
 prior:=public.ccp_coaching_begin_command('coaching.package.refund',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO p FROM public.credit_packages WHERE teacher_id=t AND id=p_package;
 IF NOT FOUND OR p.purchase_obligation_id IS NULL THEN RAISE EXCEPTION 'PAID_PACKAGE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO alloc FROM public.payment_allocations WHERE teacher_id=t AND id=p_funding_allocation AND obligation_id=p.purchase_obligation_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'EXACT_PACKAGE_FUNDING_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO cash FROM public.received_payments WHERE teacher_id=t AND id=alloc.received_payment_id;
 IF cash.provenance<>'teacher_confirmed' THEN RAISE EXCEPTION 'VERIFIED_PROVIDER_REFUND_REQUIRED' USING ERRCODE='23514'; END IF;
 IF (SELECT quantity_remaining FROM public.ccp_coaching_credit_balance(t,p.id)) IS DISTINCT FROM p_expected_balance THEN
  RAISE EXCEPTION 'STALE_CREDIT_BALANCE' USING ERRCODE='23514';
 END IF;
 unalloc:=public.ccp_coaching_append_reversal(t,'allocation_reversal',alloc.id,p_amount_minor,p_reason,gen_random_uuid(),h,p_effective_at,p_request);
 refund:=public.ccp_coaching_append_reversal(t,'payment_refund',cash.id,p_amount_minor,p_reason,gen_random_uuid(),h,p_effective_at,p_request);
 correction:=public.ccp_coaching_append_reversal(t,'obligation_correction',p.purchase_obligation_id,p_amount_minor,p_reason,gen_random_uuid(),h,p_effective_at,p_request);
 INSERT INTO public.credit_adjustment_events(teacher_id,student_id,package_id,unit_kind,currency,kind,quantity_delta,
   purchase_obligation_id,funding_allocation_id,source_payment_id,refund_reversal_id,approved_request_id,approval_reason,evidence)
 VALUES(t,p.student_id,p.id,p.unit_kind,p.currency,'refund_entitlement',-p_quantity,p.purchase_obligation_id,
   alloc.id,cash.id,refund.id,p_request,p_reason,
   jsonb_build_object('unallocation',unalloc.id,'obligationCorrection',correction.id,'amount',p_amount_minor))
 RETURNING * INTO a;
 PERFORM public.ccp_coaching_debit_credit_lots(t,p.id,p_quantity,NULL,a.id,false,true);
 RETURN public.ccp_coaching_finish_command('coaching.package.refund',p_request,h,
  jsonb_build_object('adjustment',to_jsonb(a),'unallocation',to_jsonb(unalloc),'refund',to_jsonb(refund),
   'obligationCorrection',to_jsonb(correction),'balance',(SELECT to_jsonb(b) FROM public.ccp_coaching_credit_balance(t,p.id) b)));
END;
$package_refund$;

-- Reverse a specific current participant settlement. Allocations are not
-- automatically moved or refunded; the teacher reviews them first. The
-- historical decision and redemption remain immutable.
CREATE FUNCTION public.ccp_coaching_reverse_participant_settlement(
 p_session uuid,p_student uuid,p_expected_decision uuid,p_reason text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $participant_return$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; d public.participant_financial_decisions%ROWTYPE;
 r public.credit_redemptions%ROWTYPE; f public.financial_reversals%ROWTYPE; net bigint; returned uuid[]:='{}'; liability public.financial_obligations%ROWTYPE; reversed_ids uuid[]:='{}';
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_session IS NULL OR p_student IS NULL OR p_expected_decision IS NULL
  OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
  RAISE EXCEPTION 'INVALID_PARTICIPANT_CORRECTION' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'student',p_student,
   'decision',p_expected_decision,'reason',p_reason));
 prior:=public.ccp_coaching_begin_command('coaching.participant.reverse',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT d0.* INTO d FROM public.session_participants sp JOIN public.participant_financial_decisions d0
  ON d0.teacher_id=sp.teacher_id AND d0.id=sp.current_financial_decision_id
  WHERE sp.teacher_id=t AND sp.session_id=p_session AND sp.student_id=p_student AND d0.id=p_expected_decision;
 IF NOT FOUND THEN RAISE EXCEPTION 'STALE_PARTICIPANT_SETTLEMENT' USING ERRCODE='23514'; END IF;
 IF d.obligation_id IS NOT NULL THEN
  IF public.ccp_coaching_obligation_allocated(t,d.obligation_id)<>0 THEN
   RAISE EXCEPTION 'ALLOCATION_CORRECTION_REQUIRED' USING ERRCODE='23514';
  END IF;
  net:=public.ccp_coaching_net_obligation(t,d.obligation_id);
  IF net>0 THEN f:=public.ccp_coaching_append_reversal(t,'obligation_correction',d.obligation_id,net,p_reason,gen_random_uuid(),h,clock_timestamp(),p_request); END IF;
 END IF;
 FOR liability IN SELECT * FROM public.financial_obligations WHERE teacher_id=t AND liability_decision_id=d.id ORDER BY billing_account_id LOOP
  IF public.ccp_coaching_obligation_allocated(t,liability.id)<>0 THEN
   RAISE EXCEPTION 'ALLOCATION_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
  net:=public.ccp_coaching_net_obligation(t,liability.id);
  IF net>0 THEN
   f:=public.ccp_coaching_append_reversal(t,'obligation_correction',liability.id,net,p_reason,gen_random_uuid(),h,clock_timestamp(),p_request);
   reversed_ids:=array_append(reversed_ids,f.id);
  END IF;
 END LOOP;
 FOR r IN SELECT * FROM public.credit_redemptions WHERE teacher_id=t AND decision_id=d.id ORDER BY package_id LOOP
  INSERT INTO public.credit_redemption_returns(redemption_id,teacher_id,request_id,request_hash,reason)
   VALUES(r.id,t,gen_random_uuid(),h,p_reason);
  returned:=array_append(returned,r.id);
 END LOOP;
 INSERT INTO public.participant_financial_decision_reversals(decision_id,teacher_id,reason,request_id)
  VALUES(d.id,t,p_reason,p_request);
 UPDATE public.session_participants SET current_financial_decision_id=NULL
  WHERE teacher_id=t AND session_id=p_session AND student_id=p_student AND current_financial_decision_id=d.id;
 RETURN public.ccp_coaching_finish_command('coaching.participant.reverse',p_request,h,
  jsonb_build_object('decisionId',d.id,'returnedRedemptionId',CASE WHEN cardinality(returned)=1 THEN returned[1] END,'returnedRedemptionIds',returned,'obligationReversalId',CASE WHEN cardinality(reversed_ids)=0 THEN f.id END,'liabilityReversalIds',reversed_ids));
END;
$participant_return$;

REVOKE ALL ON FUNCTION public.ccp_coaching_debit_credit_lots(uuid,uuid,bigint,uuid,uuid,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_create_credit_package(uuid,uuid,uuid,uuid,public.coaching_credit_scope,public.coaching_credit_unit,bigint,bigint,integer,integer,public.coaching_credit_duration_basis,public.coaching_credit_rounding,text,bigint,date,date,date,bigint,boolean,boolean,boolean,boolean,boolean,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_create_credit_package(uuid,uuid,uuid,uuid,public.coaching_credit_scope,public.coaching_credit_unit,bigint,bigint,integer,integer,public.coaching_credit_duration_basis,public.coaching_credit_rounding,text,bigint,date,date,date,bigint,boolean,boolean,boolean,boolean,boolean,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_adjust_package(uuid,text,bigint,date,bigint,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_adjust_package(uuid,text,bigint,date,bigint,text,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_transfer_package_units(uuid,uuid,bigint,bigint,bigint,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_transfer_package_units(uuid,uuid,bigint,bigint,bigint,text,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_record_package_refund(uuid,uuid,bigint,bigint,bigint,text,uuid,boolean,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_record_package_refund(uuid,uuid,bigint,bigint,bigint,text,uuid,boolean,timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_reverse_participant_settlement(uuid,uuid,uuid,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_reverse_participant_settlement(uuid,uuid,uuid,text,uuid,boolean) TO authenticated;
