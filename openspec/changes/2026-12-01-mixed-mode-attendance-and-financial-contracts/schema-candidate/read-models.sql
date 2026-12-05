-- Read models of the new monetary and entitlement authority. The original
-- reporting and lifecycle RPCs are replaced, not retained as legacy readers.
-- No cash/entitlement/obligation mutation occurs in any of these functions.
CREATE FUNCTION public.ccp_coaching_obligation_read(
 p_workplace uuid,p_from date,p_to date,p_currency text,p_account uuid DEFAULT NULL,p_recorded_as_of timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $obligation_read$
DECLARE t uuid:=auth.uid(); result jsonb; valid boolean;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_workplace IS NULL OR p_from IS NULL OR p_to IS NULL OR
  NOT isfinite(p_from) OR NOT isfinite(p_to) OR p_from>p_to OR p_to-p_from>366
  OR public.ccp_currency_exponent(p_currency) IS NULL
  OR (p_recorded_as_of IS NOT NULL AND (NOT isfinite(p_recorded_as_of) OR p_recorded_as_of>statement_timestamp())) THEN
  RAISE EXCEPTION 'INVALID_FINANCIAL_REPORT_SCOPE' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=p_workplace)
  OR (p_account IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.billing_accounts WHERE teacher_id=t AND id=p_account)) THEN
  RAISE EXCEPTION 'FINANCIAL_REPORT_SCOPE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 WITH roots AS (
  SELECT f.*,coalesce(original.kind,f.kind) AS source_kind,
    CASE WHEN coalesce(original.kind,f.kind)='participant_charge'
       AND s.student_id IS NOT NULL AND s.group_id IS NULL AND s.roster_mode='standard'
       THEN true ELSE false END AS private_earning
   FROM public.financial_obligations f
   LEFT JOIN public.financial_obligations original ON original.teacher_id=f.teacher_id AND original.id=f.adjusts_obligation_id
   LEFT JOIN public.teaching_sessions s ON s.teacher_id=f.teacher_id AND s.id=f.session_id
   WHERE f.teacher_id=t AND f.workplace_id=p_workplace AND f.currency=p_currency
    AND f.period_start>=p_from AND f.period_end<=p_to
    AND (p_account IS NULL OR f.billing_account_id=p_account)
    AND (p_recorded_as_of IS NULL OR f.created_at<=p_recorded_as_of)
 ), recorded_reversals AS MATERIALIZED (
  -- A grouped correction/refund is one logical recorded operation, not
  -- independently visible rows. Include it only when the entire group
  -- is recorded by the requested cutoff. Economic dates are a separate
  -- cash-flow dimension, not a historical recording-time filter.
  SELECT r.* FROM public.financial_reversals r
  WHERE r.teacher_id=t AND (p_recorded_as_of IS NULL OR
   (r.created_at<=p_recorded_as_of AND NOT EXISTS(
    SELECT 1 FROM public.financial_reversals later WHERE later.teacher_id=t
     AND later.operation_request_id=r.operation_request_id AND later.created_at>p_recorded_as_of)))
 ), corrections AS (
  SELECT r.obligation_id,sum(r.amount_cents)::numeric AS amount
  FROM recorded_reversals r JOIN roots f ON f.id=r.obligation_id
  WHERE r.kind='obligation_correction' GROUP BY r.obligation_id
 ), allocation_reversals AS (
  SELECT r.allocation_id,sum(r.amount_cents)::numeric AS amount
  FROM recorded_reversals r WHERE r.kind='allocation_reversal' GROUP BY r.allocation_id
 ), allocated AS (
  SELECT a.obligation_id,sum(a.amount_cents-coalesce(rv.amount,0))::numeric AS amount,
   bool_and(a.amount_cents>=coalesce(rv.amount,0)) AS valid
  FROM roots f JOIN public.payment_allocations a ON a.teacher_id=f.teacher_id AND a.obligation_id=f.id
  JOIN public.received_payments p ON p.teacher_id=a.teacher_id AND p.id=a.received_payment_id
  LEFT JOIN allocation_reversals rv ON rv.allocation_id=a.id
  WHERE p_recorded_as_of IS NULL OR (a.created_at<=p_recorded_as_of AND p.created_at<=p_recorded_as_of)
  GROUP BY a.obligation_id
 ), balances AS (
  SELECT r.source_kind,r.private_earning,r.amount_cents::numeric AS gross,
   r.amount_cents-coalesce(c.amount,0) AS net,
   coalesce(a.amount,0) AS allocated,coalesce(a.valid,true) AS valid
   FROM roots r LEFT JOIN corrections c ON c.obligation_id=r.id
    LEFT JOIN allocated a ON a.obligation_id=r.id
 ), totals AS (
  SELECT source_kind,count(*) AS n,sum(gross) AS gross,sum(net) AS net,sum(allocated) AS allocated
  FROM balances GROUP BY source_kind
 ), earnings AS (
  -- Private participant charges are a classification of their single
  -- receivable. No independent debt or synthetic payment is created.
  SELECT count(*) AS n,coalesce(sum(gross),0) AS gross,coalesce(sum(net),0) AS net,
   coalesce(sum(allocated),0) AS allocated
   FROM balances WHERE source_kind IN ('coach_earning','period_compensation') OR private_earning
 ), categories AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind',k.kind,'obligationCount',coalesce(x.n,0),
   'grossPostedMinor',coalesce(x.gross,0),'correctedPostedMinor',coalesce(x.net,0),
   'correctionMinor',coalesce(x.gross-x.net,0),'netAllocatedMinor',coalesce(x.allocated,0),
   'outstandingMinor',coalesce(x.net-x.allocated,0)) ORDER BY k.ordinal),'[]'::jsonb) AS items
  FROM (VALUES ('coach_earning',1),('period_compensation',2),('participant_charge',3),
   ('participant_period',4),('package_purchase',5)) AS k(kind,ordinal)
  LEFT JOIN totals x ON x.source_kind::text=k.kind
 ), all_totals AS (
  SELECT count(*) AS n,coalesce(sum(gross),0) AS gross,coalesce(sum(net),0) AS net,
    coalesce(sum(allocated),0) AS allocated,
    coalesce(bool_and(b.valid AND net BETWEEN 0 AND gross AND allocated BETWEEN 0 AND net
      AND source_kind<>'adjustment'),true) AS valid
  FROM balances b
 )
 SELECT a.valid AND a.gross<=9007199254740991 AND a.n<=9007199254740991,
 jsonb_build_object('workplaceId',p_workplace,'from',p_from,'to',p_to,'currency',p_currency,'billingAccountId',p_account,
  'settlementBasis',CASE WHEN p_recorded_as_of IS NULL THEN 'current' ELSE 'recorded_as_of' END,
  'recordedAsOf',p_recorded_as_of,'categories',c.items,
  'totals',jsonb_build_object('obligationCount',a.n,'grossPostedMinor',a.gross,'correctionMinor',a.gross-a.net,
   'correctedPostedMinor',a.net,'netAllocatedMinor',a.allocated,'outstandingMinor',a.net-a.allocated),
  'teachingEarnings',jsonb_build_object('obligationCount',e.n,'grossPostedMinor',e.gross,
   'correctionMinor',e.gross-e.net,'correctedPostedMinor',e.net,'netAllocatedMinor',e.allocated,'outstandingMinor',e.net-e.allocated),
  'unallocatedCashIncluded',false)
 INTO valid,result FROM all_totals a CROSS JOIN earnings e CROSS JOIN categories c;
 IF valid IS DISTINCT FROM true THEN RAISE EXCEPTION 'FINANCIAL_REPORT_UNAVAILABLE' USING ERRCODE='22003'; END IF;
 RETURN result;
END;
$obligation_read$;

CREATE FUNCTION public.ccp_coaching_credit_preview(p_package uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $credit_preview$
DECLARE t uuid:=auth.uid(); p public.credit_packages%ROWTYPE; b record;
 redeemed bigint; returned bigint; adjustments bigint; result jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.credit_packages WHERE teacher_id=t AND id=p_package;
 IF NOT FOUND THEN RAISE EXCEPTION 'PACKAGE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.ccp_coaching_credit_balance(t,p.id);
 SELECT coalesce(sum(r.quantity),0) INTO redeemed FROM public.credit_redemptions r WHERE r.teacher_id=t AND r.package_id=p.id;
 SELECT coalesce(sum(r.quantity),0) INTO returned FROM public.credit_redemption_returns rr
  JOIN public.credit_redemptions r ON r.teacher_id=rr.teacher_id AND r.id=rr.redemption_id
  WHERE r.teacher_id=t AND r.package_id=p.id;
 SELECT coalesce(sum(a.quantity_delta),0) INTO adjustments FROM public.credit_adjustment_events a WHERE a.teacher_id=t AND a.package_id=p.id;
 IF p.quantity+adjustments-redeemed+returned IS DISTINCT FROM b.quantity_remaining THEN
  RAISE EXCEPTION 'CREDIT_LEDGER_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 result:=jsonb_build_object('packageId',p.id,'studentId',p.student_id,'workplaceId',p.workplace_id,
  'billingAccountId',p.billing_account_id,'currency',p.currency,'unitKind',p.unit_kind,'lessonScope',p.lesson_scope,
  'groupId',p.group_id,'originalQuantity',p.quantity,'redeemedQuantity',redeemed,'returnedQuantity',returned,
  'adjustmentQuantity',adjustments,'remainingQuantity',b.quantity_remaining,
  'fundedQuantity',b.spendable_quantity,'purchaseObligationId',p.purchase_obligation_id,
  'purchaseDueMinor',b.purchase_due,'allocatedFundingMinor',b.allocated_funding,'fullyFunded',b.fully_funded,
  'startsOn',p.starts_on,'expiresOn',b.effective_expires_on,'durationBasis',p.duration_basis,'blockMinutes',p.block_minutes,
  'studentArchived',EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p.student_id AND archived_at IS NOT NULL),
  'fundingPolicy',p.funding_policy,'deductionQuantity',p.deduction_quantity,
  'requiredDurationMinutes',p.required_duration_minutes,'rounding',p.block_rounding,
  'cancellationDeduction',p.cancellation_deduction_quantity,
  'noShow',p.consume_no_show,'timelyCancel',p.consume_timely_cancel,'lateCancel',p.consume_late_cancel,
  'teacherCancel',p.consume_teacher_cancel,'makeup',p.consume_makeup,
  'fundingAllocations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'paymentId',a.received_payment_id,
   'netMinor',a.amount_cents-coalesce((SELECT sum(r.amount_cents) FROM public.financial_reversals r
    WHERE r.teacher_id=t AND r.kind='allocation_reversal' AND r.allocation_id=a.id),0),
   'provenance',cash.provenance) ORDER BY a.created_at,a.id)
   FROM public.payment_allocations a JOIN public.received_payments cash ON cash.teacher_id=a.teacher_id AND cash.id=a.received_payment_id
   WHERE a.teacher_id=t AND a.obligation_id=p.purchase_obligation_id),'[]'::jsonb));
 RETURN result||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(result));
END;
$credit_preview$;

REVOKE ALL ON FUNCTION public.ccp_coaching_obligation_read(uuid,date,date,text,uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_obligation_read(uuid,date,date,text,uuid,timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_credit_preview(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_credit_preview(uuid) TO authenticated;


-- Consistent owner-scoped inventories for native finance editors and MCP.
CREATE FUNCTION public.ccp_coaching_list_agreements(p_workplace uuid,p_agreement uuid,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $list_agreements$
DECLARE t uuid:=auth.uid(); total bigint; items jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
  RAISE EXCEPTION 'INVALID_PAGE' USING ERRCODE='22023'; END IF;
 IF p_workplace IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=p_workplace)
  OR p_agreement IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.compensation_agreements WHERE teacher_id=t AND id=p_agreement) THEN
  RAISE EXCEPTION 'AGREEMENT_SCOPE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO total FROM public.compensation_agreements a WHERE a.teacher_id=t
  AND (p_workplace IS NULL OR a.workplace_id=p_workplace) AND (p_agreement IS NULL OR a.id=p_agreement);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'workplaceId',a.workplace_id,'studentId',a.student_id,
  'groupId',a.group_id,'seriesId',a.series_id,'sessionId',a.exact_session_id,'role',a.agreement_role,'revision',a.revision,'status',a.status,
  'versions',coalesce((SELECT jsonb_agg((to_jsonb(v)-ARRAY['teacher_id','approval_request_id','request_hash'])||
   jsonb_build_object('closedOn',cl.ends_on,'components',coalesce((SELECT jsonb_agg(to_jsonb(c)-'teacher_id' ORDER BY c.ordinal)
    FROM public.compensation_agreement_components c WHERE c.teacher_id=t AND c.version_id=v.id),'[]'::jsonb)) ORDER BY v.revision DESC)
   FROM public.compensation_agreement_versions v LEFT JOIN public.compensation_version_closures cl
    ON cl.teacher_id=v.teacher_id AND cl.version_id=v.id WHERE v.teacher_id=t AND v.agreement_id=a.id),'[]'::jsonb)) ORDER BY a.created_at DESC,a.id),'[]'::jsonb)
 INTO items FROM (SELECT * FROM public.compensation_agreements a WHERE a.teacher_id=t
  AND (p_workplace IS NULL OR a.workplace_id=p_workplace) AND (p_agreement IS NULL OR a.id=p_agreement)
  ORDER BY a.created_at DESC,a.id OFFSET p_offset LIMIT p_limit) a;
 RETURN jsonb_build_object('agreements',items,'total',total,'offset',p_offset,'limit',p_limit);
END;
$list_agreements$;
CREATE FUNCTION public.ccp_coaching_list_packages(p_student uuid,p_workplace uuid,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $list_packages$
DECLARE t uuid:=auth.uid(); total bigint; items jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
  RAISE EXCEPTION 'INVALID_PAGE' USING ERRCODE='22023'; END IF;
 IF p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p_student)
  OR p_workplace IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=p_workplace) THEN
  RAISE EXCEPTION 'PACKAGE_SCOPE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO total FROM public.credit_packages p WHERE p.teacher_id=t
  AND (p_student IS NULL OR p.student_id=p_student) AND (p_workplace IS NULL OR p.workplace_id=p_workplace);
 SELECT coalesce(jsonb_agg(public.ccp_coaching_credit_preview(p.id) ORDER BY p.created_at DESC,p.id),'[]'::jsonb) INTO items
 FROM (SELECT * FROM public.credit_packages p WHERE p.teacher_id=t
  AND (p_student IS NULL OR p.student_id=p_student) AND (p_workplace IS NULL OR p.workplace_id=p_workplace)
  ORDER BY p.created_at DESC,p.id OFFSET p_offset LIMIT p_limit) p;
 RETURN jsonb_build_object('packages',items,'total',total,'offset',p_offset,'limit',p_limit);
END;
$list_packages$;
CREATE FUNCTION public.ccp_coaching_finance_options(p_workplace uuid,p_student uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $finance_options$
DECLARE t uuid:=auth.uid(); result jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_workplace IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=p_workplace)
 OR p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p_student) THEN
  RAISE EXCEPTION 'FINANCE_SCOPE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object(
  'workplaces',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id) FROM
    (SELECT id,name,currency,timezone FROM public.workplaces WHERE teacher_id=t AND archived_at IS NULL
     AND (p_workplace IS NULL OR id=p_workplace) ORDER BY name,id LIMIT 1001) x),'[]'::jsonb),
  'students',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id) FROM
    (SELECT id,name,archived_at FROM public.students WHERE teacher_id=t AND (p_student IS NULL OR id=p_student)
     ORDER BY name,id LIMIT 1001) x),'[]'::jsonb),
  'groups',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id) FROM
    (SELECT id,name,workplace_id FROM public.class_groups WHERE teacher_id=t
     AND (p_workplace IS NULL OR workplace_id=p_workplace) ORDER BY name,id LIMIT 1001) x),'[]'::jsonb),
  'accounts',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.display_name,x.id) FROM
    (SELECT id,display_name FROM public.billing_accounts WHERE teacher_id=t AND status='active'
     ORDER BY display_name,id LIMIT 1001) x),'[]'::jsonb),
  'series',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.start_date,x.id) FROM
    (SELECT id,workplace_id,student_id,group_id,day_of_week,start_time,start_date FROM public.lesson_slots
     WHERE teacher_id=t AND series_id=id AND (p_workplace IS NULL OR workplace_id=p_workplace)
     ORDER BY start_date,id LIMIT 1001) x),'[]'::jsonb),
  'sessions',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.starts_at DESC,x.id) FROM
    (SELECT s.id,s.workplace_id,s.title,s.starts_at,s.local_timezone,s.status,
      (SELECT sp.current_financial_decision_id FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=s.id AND sp.student_id=p_student) AS current_decision_id,
      coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'kind',c.kind,'amountMinor',c.amount_minor) ORDER BY c.ordinal)
       FROM public.compensation_agreement_components c WHERE c.teacher_id=t AND c.eligibility='teacher_selected'
       AND c.version_id=(SELECT f.version_id FROM public.session_financial_terms_snapshots f
        WHERE f.teacher_id=t AND f.session_id=s.id AND f.student_id=p_student AND f.role='participant_charge'
        ORDER BY f.review_revision DESC LIMIT 1)),'[]'::jsonb) AS extras
     FROM public.teaching_sessions s
     WHERE s.teacher_id=t AND (p_workplace IS NULL OR s.workplace_id=p_workplace)
     AND s.status IN ('completed','cancelled')
     AND (p_student IS NULL OR EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=s.id AND sp.student_id=p_student))
     ORDER BY s.starts_at DESC,s.id LIMIT 1001) x),'[]'::jsonb),
  'periodObligations',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.period_start DESC,x.id) FROM
    (SELECT f.id,f.workplace_id,f.student_id,f.group_id,f.period_start,f.period_end,f.currency,
      coalesce((SELECT a.amount_minor FROM public.period_liability_assessments a WHERE a.teacher_id=t AND a.id=f.period_assessment_id),public.ccp_coaching_net_obligation(t,f.id)) AS amount_minor
     FROM public.financial_obligations f WHERE f.teacher_id=t AND f.kind='participant_period'
      AND (f.period_assessment_id IS NULL OR f.billing_account_id::text=f.calculation_snapshot->>'accountId')
      AND p_student IS NOT NULL AND (f.student_id=p_student OR f.group_id IS NOT NULL)
      AND (p_workplace IS NULL OR f.workplace_id=p_workplace)
      AND public.ccp_coaching_net_obligation(t,f.id)>0 ORDER BY f.period_start DESC,f.id LIMIT 1001) x),'[]'::jsonb)
 ) INTO result;
 IF EXISTS(SELECT 1 FROM jsonb_each(result) j WHERE jsonb_array_length(j.value)>1000) THEN
  RAISE EXCEPTION 'FINANCE_SELECTION_SCOPE_TOO_LARGE' USING ERRCODE='22023'; END IF;
 RETURN result;
END;
$finance_options$;
REVOKE ALL ON FUNCTION public.ccp_coaching_list_agreements(uuid,uuid,integer,integer),public.ccp_coaching_list_packages(uuid,uuid,integer,integer),public.ccp_coaching_finance_options(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_list_agreements(uuid,uuid,integer,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_list_packages(uuid,uuid,integer,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_finance_options(uuid,uuid) TO authenticated;


-- Select only posted native obligations for an exact payer/currency/period.
-- Current invoice lines remain selectable; lines on other live documents do not.
CREATE FUNCTION public.ccp_coaching_invoice_choices(p_invoice uuid,p_account uuid,p_currency text,p_start date,p_end date,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $invoice_choices$
DECLARE t uuid:=auth.uid(); total bigint; rows jsonb;
BEGIN
 IF t IS NULL OR NOT EXISTS(SELECT 1 FROM public.billing_accounts b WHERE b.teacher_id=t AND b.id=p_account) THEN
  RAISE EXCEPTION 'INVOICE_ACCOUNT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_invoice IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.invoices i WHERE i.teacher_id=t AND i.id=p_invoice
  AND (i.billing_account_id,i.currency,i.period_start,i.period_end)=(p_account,p_currency,p_start,p_end)) THEN
  RAISE EXCEPTION 'INVOICE_SCOPE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' OR p_start IS NULL OR p_end IS NULL OR p_end<p_start
  OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_offset IS NULL OR p_offset<0 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
  RAISE EXCEPTION 'INVALID_INVOICE_SELECTION' USING ERRCODE='22023'; END IF;
 WITH eligible AS (
  SELECT f.id,f.kind,f.student_id,f.group_id,f.workplace_id,f.period_start,f.period_end,f.currency,
   public.ccp_coaching_net_obligation(t,f.id) AS "netDue",
   public.ccp_coaching_obligation_allocated(t,f.id) AS "netAllocated"
  FROM public.financial_obligations f WHERE f.teacher_id=t AND f.billing_account_id=p_account AND f.currency=p_currency
   AND f.period_start>=p_start AND f.period_end<=p_end AND public.ccp_coaching_net_obligation(t,f.id)>0
   AND NOT EXISTS(SELECT 1 FROM public.invoice_items l WHERE l.teacher_id=t AND l.obligation_id=f.id AND l.released_at IS NULL
    AND l.invoice_id IS DISTINCT FROM p_invoice)
 ), page AS (SELECT * FROM eligible ORDER BY period_start,id OFFSET p_offset LIMIT p_limit)
 SELECT (SELECT count(*) FROM eligible),coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY period_start,id) FROM page),'[]'::jsonb) INTO total,rows;
 RETURN jsonb_build_object('obligations',rows,'total',total,'offset',p_offset,'limit',p_limit);
END;
$invoice_choices$;
REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_choices(uuid,uuid,text,date,date,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_invoice_choices(uuid,uuid,text,date,date,integer,integer) TO authenticated;


-- Native period discovery: enumerate exact immutable coach versions and
-- run the same evaluator used by posting. Failed financial evidence is
-- visible as a blocked item, never silently assumed zero or posted.
CREATE FUNCTION public.ccp_coaching_review_periods(p_workplace uuid,p_start date,p_end date,p_currency text,p_account uuid,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $review_periods$
DECLARE t uuid:=auth.uid(); row_v record; calc jsonb; items jsonb:='[]'::jsonb; total bigint; blocked text;
BEGIN
 IF t IS NULL OR NOT EXISTS(SELECT 1 FROM public.workplaces w WHERE w.teacher_id=t AND w.id=p_workplace)
 OR (p_account IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.billing_accounts b WHERE b.teacher_id=t AND b.id=p_account)) THEN
  RAISE EXCEPTION 'PERIOD_SCOPE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_end<p_start OR p_end-p_start>366
 OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' OR p_offset IS NULL OR p_offset<0 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
  RAISE EXCEPTION 'INVALID_PERIOD_SCOPE' USING ERRCODE='22023'; END IF;
 WITH candidates AS (
  SELECT v.id,v.agreement_id,v.revision,v.billing_account_id,a.group_id FROM public.compensation_agreement_versions v
  JOIN public.compensation_agreements a ON a.teacher_id=v.teacher_id AND a.id=v.agreement_id
  LEFT JOIN public.compensation_version_closures cl ON cl.teacher_id=v.teacher_id AND cl.version_id=v.id
  WHERE v.teacher_id=t AND v.workplace_id=p_workplace AND v.currency=p_currency AND v.agreement_role='coach_earning'
   AND v.model='coach_compensation' AND a.exact_session_id IS NULL
   AND v.effective_from<=p_start AND p_end<=least(coalesce(v.effective_to,'infinity'::date),coalesce(cl.ends_on,'infinity'::date))
   AND (p_account IS NULL OR v.billing_account_id=p_account)
   AND EXISTS(SELECT 1 FROM public.compensation_agreement_components c WHERE c.teacher_id=t AND c.version_id=v.id
    AND c.kind IN ('fixed_period','fixed_course','revenue_share'))
   AND NOT EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=t
    AND f.source_key='coach-period:'||a.id::text||':'||p_start::text||':'||p_end::text)
 ) SELECT count(*) INTO total FROM candidates;
 FOR row_v IN
  SELECT v.id,v.agreement_id,v.revision,v.billing_account_id,a.group_id FROM public.compensation_agreement_versions v
  JOIN public.compensation_agreements a ON a.teacher_id=v.teacher_id AND a.id=v.agreement_id
  LEFT JOIN public.compensation_version_closures cl ON cl.teacher_id=v.teacher_id AND cl.version_id=v.id
  WHERE v.teacher_id=t AND v.workplace_id=p_workplace AND v.currency=p_currency AND v.agreement_role='coach_earning'
   AND v.model='coach_compensation' AND a.exact_session_id IS NULL
   AND v.effective_from<=p_start AND p_end<=least(coalesce(v.effective_to,'infinity'::date),coalesce(cl.ends_on,'infinity'::date))
   AND (p_account IS NULL OR v.billing_account_id=p_account)
   AND EXISTS(SELECT 1 FROM public.compensation_agreement_components c WHERE c.teacher_id=t AND c.version_id=v.id
    AND c.kind IN ('fixed_period','fixed_course','revenue_share'))
   AND NOT EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=t
    AND f.source_key='coach-period:'||a.id::text||':'||p_start::text||':'||p_end::text)
  ORDER BY v.id OFFSET p_offset LIMIT p_limit
 LOOP
  calc:=NULL;blocked:=NULL;
  IF NOT EXISTS(SELECT 1 FROM public.billing_accounts b WHERE b.teacher_id=t AND b.id=row_v.billing_account_id AND b.status='active') THEN
   blocked:='PAYER_NOT_ACTIVE';
  ELSE
   BEGIN
    calc:=public.ccp_coaching_calculate_period(t,row_v.id,NULL,row_v.group_id,p_start,p_end);
   EXCEPTION WHEN check_violation THEN blocked:=SQLERRM;
   END;
  END IF;
  items:=items||jsonb_build_array(jsonb_build_object('versionId',row_v.id,'agreementId',row_v.agreement_id,
   'revision',row_v.revision,'billingAccountId',row_v.billing_account_id,'groupId',row_v.group_id,
   'status',CASE WHEN blocked IS NULL THEN 'review_required' ELSE 'blocked' END,'blockedReason',blocked,
   'amountMinor',CASE WHEN calc IS NOT NULL THEN (calc->>'amountMinor')::bigint ELSE NULL END,
   'previewHash',CASE WHEN calc IS NOT NULL THEN public.ccp_coaching_command_hash(calc) ELSE NULL END));
 END LOOP;
 RETURN jsonb_build_object('workplaceId',p_workplace,'periodStart',p_start,'periodEnd',p_end,'currency',p_currency,
  'billingAccountId',p_account,'total',total,'offset',p_offset,'limit',p_limit,'items',items);
END;
$review_periods$;
REVOKE ALL ON FUNCTION public.ccp_coaching_review_periods(uuid,date,date,text,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_review_periods(uuid,date,date,text,uuid,integer,integer) TO authenticated;


-- Guest finance uses a single MVCC snapshot of the live grant, exact invoice
-- attribution, monetary balances and provider handoff. This RPC is private
-- to the trusted portal server; a teacher JWT cannot invoke it.
CREATE FUNCTION public.ccp_coaching_portal_invoices(p_secret text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $portal_invoices$
DECLARE g public.portal_access_grants%ROWTYPE; today date; result jsonb;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR auth.role() IS DISTINCT FROM 'service_role'
 OR p_secret IS NULL OR p_secret !~ '^[A-Za-z0-9_-]{43}$' THEN
  RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 SELECT * INTO g FROM public.portal_access_grants WHERE token_digest=encode(extensions.digest(p_secret,'sha256'),'hex')
  AND revoked_at IS NULL AND expires_at>statement_timestamp() AND 'finance'=ANY(permissions) AND billing_account_id IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 -- Current grant authority follows the teacher's enrollment calendar,
 -- not the lesson venue's civil day. Projection still uses venue dates.
 SELECT (statement_timestamp() AT TIME ZONE coalesce(ts.timezone,'UTC'))::date INTO today
 FROM public.workplaces w LEFT JOIN public.teacher_settings ts ON ts.teacher_id=w.teacher_id
 WHERE w.teacher_id=g.teacher_id AND w.id=g.workplace_id AND w.archived_at IS NULL;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.students s WHERE s.teacher_id=g.teacher_id AND s.id=g.student_id AND s.archived_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM public.contacts c WHERE c.teacher_id=g.teacher_id AND c.id=g.contact_id AND c.status='active')
 OR NOT EXISTS(SELECT 1 FROM public.student_contacts c WHERE c.teacher_id=g.teacher_id AND c.student_id=g.student_id
  AND c.contact_id=g.contact_id AND c.active_to IS NULL AND (c.active_from IS NULL OR c.active_from<=(statement_timestamp() AT TIME ZONE 'UTC')::date))
 OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=g.teacher_id AND e.student_id=g.student_id
  AND e.workplace_id=g.workplace_id AND e.cancelled_at IS NULL AND NOT e.start_date_unknown AND e.starts_on<=today AND (e.ends_on IS NULL OR e.ends_on>=today))
 OR NOT EXISTS(SELECT 1 FROM public.billing_accounts b WHERE b.teacher_id=g.teacher_id AND b.id=g.billing_account_id AND b.status='active')
 THEN RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 WITH visible AS (
  SELECT i.* FROM public.invoices i
  WHERE i.teacher_id=g.teacher_id AND i.billing_account_id=g.billing_account_id AND i.document_status='sent' AND i.sent_at IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM public.invoice_draft_sources d WHERE d.teacher_id=i.teacher_id AND d.invoice_id=i.id AND d.released_at IS NULL)
   AND EXISTS(SELECT 1 FROM public.invoice_items l WHERE l.teacher_id=i.teacher_id AND l.invoice_id=i.id AND l.released_at IS NULL)
   AND NOT EXISTS(
    SELECT 1 FROM public.invoice_items l
    LEFT JOIN public.financial_obligations f ON f.teacher_id=l.teacher_id AND f.id=l.obligation_id
    LEFT JOIN public.financial_obligations root ON root.teacher_id=f.teacher_id AND root.id=f.adjusts_obligation_id
    WHERE l.teacher_id=i.teacher_id AND l.invoice_id=i.id AND l.released_at IS NULL
    AND (f.id IS NULL OR f.student_id IS DISTINCT FROM g.student_id OR f.workplace_id IS DISTINCT FROM g.workplace_id
     OR f.billing_account_id IS DISTINCT FROM g.billing_account_id OR f.currency IS DISTINCT FROM i.currency
     OR coalesce(root.kind,f.kind) NOT IN ('participant_charge','participant_period','package_purchase')
     OR (f.adjusts_obligation_id IS NOT NULL AND (root.id IS NULL OR root.student_id IS DISTINCT FROM g.student_id
      OR root.workplace_id IS DISTINCT FROM g.workplace_id OR root.billing_account_id IS DISTINCT FROM g.billing_account_id))
    ))
  ORDER BY i.period_end DESC,i.id LIMIT 12
 ), balances AS (
  SELECT v.*,b.net_due,b.net_allocated,b.outstanding,b.settled,
   NOT EXISTS(SELECT 1 FROM public.invoice_items l JOIN public.financial_obligations f ON f.teacher_id=l.teacher_id AND f.id=l.obligation_id
    WHERE l.teacher_id=v.teacher_id AND l.invoice_id=v.id AND l.released_at IS NULL AND f.kind<>'package_purchase') AS package_only
  FROM visible v CROSS JOIN LATERAL public.ccp_coaching_invoice_balance(v.teacher_id,v.id) b
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id,'periodStart',b.period_start,'periodEnd',b.period_end,
  'status',CASE WHEN b.settled THEN 'paid' ELSE 'sent' END,
  'kind',CASE WHEN b.package_only THEN 'prepaid_purchase' ELSE 'lesson_invoice' END,
  'subtotalCents',b.net_due,'paidCents',b.net_allocated,'currency',b.currency,
  'checkoutUrl',CASE WHEN b.outstanding>0 THEN (SELECT a.checkout_url FROM public.invoice_checkout_attempts a
    WHERE a.teacher_id=b.teacher_id AND a.invoice_id=b.id AND a.billing_account_id=b.billing_account_id
    AND a.currency=b.currency AND a.state='open' AND a.invoice_revision=b.revision AND a.expected_amount_minor=b.outstanding) ELSE NULL END
  ) ORDER BY b.period_end DESC,b.id),'[]'::jsonb) INTO result
 FROM balances b WHERE b.net_due BETWEEN 0 AND 9007199254740991 AND b.net_allocated BETWEEN 0 AND b.net_due;
 RETURN result;
END;
$portal_invoices$;
REVOKE ALL ON FUNCTION public.ccp_coaching_portal_invoices(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_portal_invoices(text) TO service_role;


-- A recurring intent is not a materialized lesson. Forecast only future
-- unoccupied dates, using the same local-time/default/roster rules as the writer.
-- No private address, meeting secret, notes or finance appears in this projection.
CREATE FUNCTION public.ccp_coaching_project_calendar(p_teacher uuid,p_workplace uuid,p_student uuid,p_from date,p_to date,p_teacher_details boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $project_calendar$
DECLARE rule public.lesson_slots%ROWTYPE; on_date date; start_at timestamptz; zone text; ctx record; learners jsonb;
 rows jsonb:='[]'::jsonb; blocked jsonb:='[]'::jsonb; n int:=0;
BEGIN
 IF p_from IS NULL OR p_to IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_to) OR p_to<p_from OR p_to-p_from>366 THEN
  RAISE EXCEPTION 'INVALID_CALENDAR_WINDOW' USING ERRCODE='22023'; END IF;
 FOR rule IN SELECT r.* FROM public.lesson_slots r JOIN public.workplaces w ON w.teacher_id=r.teacher_id AND w.id=r.workplace_id
  WHERE r.teacher_id=p_teacher AND r.active AND w.archived_at IS NULL AND (p_workplace IS NULL OR r.workplace_id=p_workplace)
  AND r.start_date<=p_to AND (r.end_date IS NULL OR r.end_date>=p_from)
  AND (p_student IS NULL OR r.student_id=p_student OR EXISTS(SELECT 1 FROM public.group_enrollments g
   WHERE g.teacher_id=p_teacher AND g.group_id=r.group_id AND g.student_id=p_student
    AND g.cancelled_at IS NULL AND (g.starts_on IS NULL OR g.starts_on<=p_to)
    AND (g.ends_on IS NULL OR g.ends_on>=p_from)))
  ORDER BY r.id
 LOOP
  SELECT w.timezone INTO zone FROM public.workplaces w WHERE w.teacher_id=p_teacher AND w.id=rule.workplace_id;
  FOR on_date IN SELECT greatest(p_from,rule.start_date,CASE WHEN p_teacher_details THEN p_from ELSE (statement_timestamp() AT TIME ZONE zone)::date END)+i
   FROM generate_series(0,least(p_to,coalesce(rule.end_date,p_to))-greatest(p_from,rule.start_date,CASE WHEN p_teacher_details THEN p_from ELSE (statement_timestamp() AT TIME ZONE zone)::date END)) i
  LOOP
   IF extract(dow FROM on_date)<>rule.day_of_week OR EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=p_teacher
    AND s.source_series_id=rule.series_id AND s.slot_occurrence_date=on_date)
    OR EXISTS(SELECT 1 FROM public.slot_occurrence_exceptions e WHERE e.teacher_id=p_teacher AND e.series_id=rule.series_id
    AND e.original_occurrence_on=on_date AND e.revoked_at IS NULL) THEN CONTINUE; END IF;
   n:=n+1;
   IF n>5000 THEN RAISE EXCEPTION 'CALENDAR_PROJECTION_LIMIT' USING ERRCODE='22023'; END IF;
   BEGIN
    start_at:=public.ccp_coaching_rule_start(rule,on_date);
    IF NOT p_teacher_details AND start_at<=statement_timestamp() THEN CONTINUE; END IF;
    PERFORM public.ccp_coaching_validate_schedule_scope(p_teacher,rule.workplace_id,rule.student_id,rule.group_id,on_date);
    SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(p_teacher,rule.workplace_id,rule.student_id,rule.group_id,rule.id,on_date,NULL,'inherit',NULL,30);
    PERFORM public.ccp_coaching_assert_schedule_clear(p_teacher,NULL,rule.series_id,on_date,start_at,ctx.duration_minutes);
    SELECT coalesce(jsonb_agg(jsonb_build_object('studentId',st.id,'name',st.name) ORDER BY st.id),'[]'::jsonb) INTO learners
    FROM public.students st WHERE st.teacher_id=p_teacher AND st.archived_at IS NULL AND (p_student IS NULL OR st.id=p_student)
    AND (st.id=rule.student_id OR EXISTS(SELECT 1 FROM public.group_enrollments g WHERE g.teacher_id=p_teacher
     AND g.workplace_id=rule.workplace_id AND g.group_id=rule.group_id AND g.student_id=st.id
     AND g.cancelled_at IS NULL AND (g.starts_on IS NULL OR g.starts_on<=on_date)
     AND (g.ends_on IS NULL OR g.ends_on>=on_date)))
    AND EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=p_teacher AND e.workplace_id=rule.workplace_id
     AND e.student_id=st.id AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<=on_date) AND (e.ends_on IS NULL OR e.ends_on>=on_date));
    IF jsonb_array_length(learners)=0 THEN CONTINUE; END IF;
    rows:=rows||jsonb_build_array(jsonb_build_object('seriesId',rule.series_id,'slotId',rule.id,'on',on_date,
     'startsAt',start_at,'durationMinutes',ctx.duration_minutes,'workplaceId',rule.workplace_id,'timezone',zone,
     'projected',true,'participants',learners)
     ||CASE WHEN p_teacher_details THEN jsonb_build_object('slotRevision',rule.updated_at,'title',
      CASE WHEN rule.group_id IS NULL THEN 'Private lesson' ELSE 'Group lesson' END) ELSE '{}'::jsonb END);
   EXCEPTION WHEN check_violation OR invalid_parameter_value OR insufficient_privilege OR exclusion_violation THEN
    IF p_student IS NULL THEN
     blocked:=blocked||jsonb_build_array(jsonb_build_object('seriesId',rule.series_id,'on',on_date,'reason',SQLERRM));
    END IF;
   END;
  END LOOP;
 END LOOP;
 -- Stable chronological ordering across segments; UUID order is not calendar order.
 RETURN jsonb_build_object('occurrences',(
  SELECT coalesce(jsonb_agg(v ORDER BY (v->>'startsAt')::timestamptz,v->>'seriesId',v->>'slotId',v->>'on'),'[]'::jsonb)
  FROM jsonb_array_elements(rows) v
 ),'blocked',(
  SELECT coalesce(jsonb_agg(v ORDER BY v->>'on',v->>'seriesId',v->>'reason'),'[]'::jsonb)
  FROM jsonb_array_elements(blocked) v
 ));
END;
$project_calendar$;
REVOKE ALL ON FUNCTION public.ccp_coaching_project_calendar(uuid,uuid,uuid,date,date,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_preview_calendar(p_workplace uuid,p_student uuid,p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $preview_calendar$
DECLARE t uuid:=auth.uid();
BEGIN
 IF t IS NULL OR (p_workplace IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=p_workplace))
 OR (p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p_student)) THEN
  RAISE EXCEPTION 'CALENDAR_SCOPE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 RETURN public.ccp_coaching_project_calendar(t,p_workplace,p_student,p_from,p_to,true);
END;
$preview_calendar$;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_calendar(uuid,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_calendar(uuid,uuid,date,date) TO authenticated;

-- Bearer feeds can expand future rules but never impersonate the teacher or
-- materialize a lesson. Recheck the token within the projection snapshot.
CREATE FUNCTION public.ccp_coaching_feed_projection(p_secret text,p_portal boolean,p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $feed_projection$
DECLARE t uuid; g public.portal_access_grants%ROWTYPE; today date;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR auth.role() IS DISTINCT FROM 'service_role'
 OR p_portal IS NULL OR p_secret IS NULL THEN RAISE EXCEPTION 'CALENDAR_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF NOT p_portal THEN
  SELECT id INTO t FROM public.teachers WHERE calendar_token=p_secret;
  IF NOT FOUND THEN RAISE EXCEPTION 'CALENDAR_NOT_FOUND' USING ERRCODE='42501'; END IF;
  RETURN public.ccp_coaching_project_calendar(t,NULL,NULL,p_from,p_to);
 END IF;
 IF p_secret !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'CALENDAR_NOT_FOUND' USING ERRCODE='42501'; END IF;
 SELECT * INTO g FROM public.portal_access_grants WHERE token_digest=encode(extensions.digest(p_secret,'sha256'),'hex')
  AND revoked_at IS NULL AND expires_at>statement_timestamp() AND 'calendar'=ANY(permissions);
 IF NOT FOUND THEN RAISE EXCEPTION 'CALENDAR_NOT_FOUND' USING ERRCODE='42501'; END IF;
 -- Current grant authority follows the teacher's enrollment calendar,
 -- not the lesson venue's civil day. Projection still uses venue dates.
 SELECT (statement_timestamp() AT TIME ZONE coalesce(ts.timezone,'UTC'))::date INTO today
 FROM public.workplaces w LEFT JOIN public.teacher_settings ts ON ts.teacher_id=w.teacher_id
 WHERE w.teacher_id=g.teacher_id AND w.id=g.workplace_id AND w.archived_at IS NULL;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.students s WHERE s.teacher_id=g.teacher_id AND s.id=g.student_id AND s.archived_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM public.contacts c WHERE c.teacher_id=g.teacher_id AND c.id=g.contact_id AND c.status='active')
 OR NOT EXISTS(SELECT 1 FROM public.student_contacts c WHERE c.teacher_id=g.teacher_id AND c.student_id=g.student_id AND c.contact_id=g.contact_id
  AND c.active_to IS NULL AND (c.active_from IS NULL OR c.active_from<=(statement_timestamp() AT TIME ZONE 'UTC')::date))
 OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=g.teacher_id AND e.student_id=g.student_id
  AND e.workplace_id=g.workplace_id AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<=today) AND (e.ends_on IS NULL OR e.ends_on>=today))
 OR (g.billing_account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.billing_accounts b WHERE b.teacher_id=g.teacher_id AND b.id=g.billing_account_id AND b.status='active'))
 THEN RAISE EXCEPTION 'CALENDAR_NOT_FOUND' USING ERRCODE='42501'; END IF;
 RETURN public.ccp_coaching_project_calendar(g.teacher_id,g.workplace_id,g.student_id,p_from,p_to);
END;
$feed_projection$;
REVOKE ALL ON FUNCTION public.ccp_coaching_feed_projection(text,boolean,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_feed_projection(text,boolean,date,date) TO service_role;
