-- Read models of the new monetary and entitlement authority. The original
-- reporting and lifecycle RPCs are replaced, not retained as legacy readers.
-- No cash/entitlement/obligation mutation occurs in any of these functions.
CREATE FUNCTION public.ccp_coaching_obligation_read(
 p_workplace uuid,p_from date,p_to date,p_currency text,p_account uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $obligation_read$
DECLARE t uuid:=auth.uid(); result jsonb; valid boolean;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_workplace IS NULL OR p_from IS NULL OR p_to IS NULL OR
  NOT isfinite(p_from) OR NOT isfinite(p_to) OR p_from>p_to OR p_to-p_from>366
  OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' THEN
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
 ), balances AS (
  SELECT r.source_kind,r.private_earning,r.amount_cents::numeric AS gross,
   public.ccp_coaching_net_obligation(t,r.id)::numeric AS net,
   public.ccp_coaching_obligation_allocated(t,r.id)::numeric AS allocated
   FROM roots r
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
    coalesce(bool_and(net BETWEEN 0 AND gross AND allocated BETWEEN 0 AND net
      AND source_kind<>'adjustment'),true) AS valid
  FROM balances
 )
 SELECT a.valid AND a.gross<=9007199254740991 AND a.n<=9007199254740991,
 jsonb_build_object('workplaceId',p_workplace,'from',p_from,'to',p_to,'currency',p_currency,'billingAccountId',p_account,
  'settlementBasis','current','categories',c.items,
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
  'fundingPolicy',p.funding_policy);
 RETURN result||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(result));
END;
$credit_preview$;

REVOKE ALL ON FUNCTION public.ccp_coaching_obligation_read(uuid,date,date,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_obligation_read(uuid,date,date,text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_credit_preview(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_credit_preview(uuid) TO authenticated;
