-- Fresh-schema transactional money commands. Assemble after
-- settlement-invariants.sql. No legacy invoice payment authority or
-- direct authenticated table writes. Call only from shared web/MCP service.
-- This source is not an independently executable migration.

CREATE FUNCTION public.ccp_coaching_command_hash(p_payload jsonb)
RETURNS text LANGUAGE sql IMMUTABLE STRICT
SET search_path=pg_catalog,public AS $hash$
 SELECT encode(extensions.digest(p_payload::text,'sha256'),'hex')
$hash$;

CREATE FUNCTION public.ccp_coaching_begin_command(
 p_operation text,p_request uuid,p_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $begin$
DECLARE t uuid:=auth.uid(); r public.agent_tool_receipts%ROWTYPE;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_request IS NULL OR p_hash IS NULL OR p_operation IS NULL THEN
  RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023';
 END IF;
 PERFORM public.ccp_coaching_lock_owner(t);
 SELECT * INTO r FROM public.agent_tool_receipts WHERE teacher_id=t AND idempotency_key=p_request;
 IF FOUND THEN
  IF r.operation IS DISTINCT FROM p_operation OR r.request_hash IS DISTINCT FROM p_hash THEN
   RAISE EXCEPTION 'REQUEST_CONFLICT' USING ERRCODE='23505';
  END IF;
  RETURN r.receipt||jsonb_build_object('replayed',true);
 END IF;
 RETURN NULL;
END;
$begin$;

CREATE FUNCTION public.ccp_coaching_finish_command(
 p_operation text,p_request uuid,p_hash text,p_receipt jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $finish$
BEGIN
 INSERT INTO public.agent_tool_receipts(teacher_id,idempotency_key,operation,request_hash,receipt)
 VALUES(auth.uid(),p_request,p_operation,p_hash,p_receipt);
 RETURN p_receipt||jsonb_build_object('replayed',false);
END;
$finish$;

-- Explicit confirmation records real-world money. Provider provenance is
-- deliberately absent from this authenticated teacher command.
CREATE FUNCTION public.ccp_coaching_record_receipt(
 p_account uuid,p_currency text,p_amount_minor bigint,p_received_at timestamptz,
 p_method public.coaching_payment_method,p_method_label text,p_reference text,
 p_note text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $receipt$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; row_saved public.received_payments%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_account IS NULL OR p_currency IS NULL
    OR p_currency !~ '^[A-Z]{3}$' OR p_amount_minor IS NULL
    OR p_amount_minor NOT BETWEEN 1 AND 1000000000 OR p_received_at IS NULL
    OR NOT isfinite(p_received_at) OR p_method IS NULL OR p_note IS NULL
    OR length(p_note)>1000 OR length(p_reference)>240 OR length(p_method_label)>120 THEN
  RAISE EXCEPTION 'INVALID_RECEIPT_CONFIRMATION' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('account',p_account,'currency',p_currency,
    'amount',p_amount_minor,'receivedAt',p_received_at,'method',p_method,'methodLabel',p_method_label,
    'reference',p_reference,'note',p_note));
 prior:=public.ccp_coaching_begin_command('coaching.receipt.record',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF p_received_at>clock_timestamp()+interval '5 minutes' THEN
  RAISE EXCEPTION 'RECEIPT_TIME_IN_FUTURE' USING ERRCODE='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.billing_accounts WHERE id=p_account AND teacher_id=t AND status='active') THEN
  RAISE EXCEPTION 'BILLING_ACCOUNT_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.received_payments(teacher_id,billing_account_id,currency,amount_cents,received_at,
   method,method_label,provenance,external_reference,note,request_id,request_hash)
 VALUES(t,p_account,p_currency,p_amount_minor,p_received_at,p_method,p_method_label,
   'teacher_confirmed',p_reference,p_note,p_request,h) RETURNING * INTO row_saved;
 RETURN public.ccp_coaching_finish_command('coaching.receipt.record',p_request,h,
   jsonb_build_object('payment',to_jsonb(row_saved)));
END;
$receipt$;

CREATE FUNCTION public.ccp_coaching_allocate_receipt(
 p_payment uuid,p_obligation uuid,p_amount_minor bigint,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $allocate$
DECLARE t uuid:=auth.uid(); h text; prior jsonb;
 p public.received_payments%ROWTYPE; f public.financial_obligations%ROWTYPE;
 row_saved public.payment_allocations%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_payment IS NULL OR p_obligation IS NULL
  OR p_amount_minor IS NULL OR p_amount_minor NOT BETWEEN 1 AND 1000000000 THEN
  RAISE EXCEPTION 'INVALID_ALLOCATION_CONFIRMATION' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('payment',p_payment,'obligation',p_obligation,'amount',p_amount_minor));
 prior:=public.ccp_coaching_begin_command('coaching.receipt.allocate',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO p FROM public.received_payments WHERE id=p_payment AND teacher_id=t;
 IF NOT FOUND THEN RAISE EXCEPTION 'RECEIPT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO f FROM public.financial_obligations WHERE id=p_obligation AND teacher_id=t;
 IF NOT FOUND THEN RAISE EXCEPTION 'OBLIGATION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF (p.billing_account_id,p.currency) IS DISTINCT FROM (f.billing_account_id,f.currency) THEN
  RAISE EXCEPTION 'ALLOCATION_COUNTERPARTY_CURRENCY_MISMATCH' USING ERRCODE='23514';
 END IF;
 INSERT INTO public.payment_allocations(teacher_id,billing_account_id,currency,received_payment_id,obligation_id,amount_cents,request_id)
 VALUES(t,p.billing_account_id,p.currency,p.id,f.id,p_amount_minor,p_request) RETURNING * INTO row_saved;
 RETURN public.ccp_coaching_finish_command('coaching.receipt.allocate',p_request,h,
   jsonb_build_object('allocation',to_jsonb(row_saved)));
END;
$allocate$;

-- Internal reversal primitive. A coordinated package refund or participant
-- correction may use this within the same owner-locked transaction. The
-- generic public command below deliberately cannot bypass those workflows.
CREATE FUNCTION public.ccp_coaching_append_reversal(
 p_teacher uuid,p_kind text,p_target uuid,p_amount_minor bigint,p_reason text,p_request uuid,p_hash text,p_effective_at timestamptz,p_operation_request uuid
) RETURNS public.financial_reversals LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $append_reversal$
DECLARE row_saved public.financial_reversals%ROWTYPE;
BEGIN
 IF p_teacher IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 INSERT INTO public.financial_reversals(teacher_id,kind,allocation_id,received_payment_id,obligation_id,
   amount_cents,request_id,request_hash,reason,effective_at,operation_request_id)
 VALUES(p_teacher,p_kind,CASE WHEN p_kind='allocation_reversal' THEN p_target END,
   CASE WHEN p_kind='payment_refund' THEN p_target END,
   CASE WHEN p_kind='obligation_correction' THEN p_target END,p_amount_minor,p_request,p_hash,p_reason,p_effective_at,p_operation_request)
 RETURNING * INTO row_saved;
 RETURN row_saved;
END;
$append_reversal$;

CREATE FUNCTION public.ccp_coaching_reverse_finance(
 p_kind text,p_target uuid,p_amount_minor bigint,p_reason text,p_request uuid,p_confirmed boolean,p_effective_at timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $reverse$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; f public.financial_obligations%ROWTYPE;
 row_saved public.financial_reversals%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_kind IS NULL OR p_kind NOT IN ('allocation_reversal','payment_refund','obligation_correction')
  OR p_target IS NULL OR p_amount_minor IS NULL OR p_amount_minor NOT BETWEEN 1 AND 1000000000
  OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000
  OR (p_kind='payment_refund' AND p_effective_at IS NULL)
  OR (p_effective_at IS NOT NULL AND NOT isfinite(p_effective_at)) THEN
  RAISE EXCEPTION 'INVALID_REVERSAL_CONFIRMATION' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('kind',p_kind,'target',p_target,'amount',p_amount_minor,'reason',p_reason,'effectiveAt',p_effective_at));
 prior:=public.ccp_coaching_begin_command('coaching.finance.reverse',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF p_kind='allocation_reversal' THEN
  SELECT f0.* INTO f FROM public.payment_allocations a JOIN public.financial_obligations f0
   ON f0.teacher_id=a.teacher_id AND f0.id=a.obligation_id WHERE a.teacher_id=t AND a.id=p_target;
  IF NOT FOUND THEN RAISE EXCEPTION 'ALLOCATION_NOT_OWNED' USING ERRCODE='42501'; END IF;
  IF f.kind='package_purchase' THEN RAISE EXCEPTION 'PACKAGE_FUNDING_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
 ELSIF p_kind='obligation_correction' THEN
  SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=t AND id=p_target;
  IF NOT FOUND THEN RAISE EXCEPTION 'OBLIGATION_NOT_OWNED' USING ERRCODE='42501'; END IF;
  IF f.kind='package_purchase' THEN RAISE EXCEPTION 'PACKAGE_FUNDING_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
  IF f.period_assessment_id IS NOT NULL THEN RAISE EXCEPTION 'PERIOD_SPLIT_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.participant_financial_decisions d
     JOIN public.session_participants sp ON sp.teacher_id=d.teacher_id AND sp.current_financial_decision_id=d.id
     WHERE d.teacher_id=t AND (d.obligation_id=f.id OR d.included_period_obligation_id=f.id OR d.id=f.liability_decision_id)) THEN
   RAISE EXCEPTION 'PARTICIPANT_FINANCIAL_CORRECTION_REQUIRED' USING ERRCODE='23514';
  END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.received_payments WHERE id=p_target AND teacher_id=t) THEN
   RAISE EXCEPTION 'RECEIPT_NOT_OWNED' USING ERRCODE='42501';
  END IF;
  IF EXISTS(SELECT 1 FROM public.received_payments WHERE id=p_target AND teacher_id=t AND provenance='provider_verified') THEN
   RAISE EXCEPTION 'VERIFIED_PROVIDER_REFUND_REQUIRED' USING ERRCODE='23514';
  END IF;
  IF EXISTS(SELECT 1 FROM public.payment_allocations a JOIN public.financial_obligations f0
     ON f0.teacher_id=a.teacher_id AND f0.id=a.obligation_id
     WHERE a.teacher_id=t AND a.received_payment_id=p_target AND f0.kind='package_purchase') THEN
   RAISE EXCEPTION 'PACKAGE_FUNDING_CORRECTION_REQUIRED' USING ERRCODE='23514';
  END IF;
 END IF;
 row_saved:=public.ccp_coaching_append_reversal(t,p_kind,p_target,p_amount_minor,p_reason,p_request,h,coalesce(p_effective_at,clock_timestamp()),p_request);
 RETURN public.ccp_coaching_finish_command('coaching.finance.reverse',p_request,h,
   jsonb_build_object('reversal',to_jsonb(row_saved)));
END;
$reverse$;

-- Invoice documents select existing canonical obligations. No calculated
-- charge, receipt, payment or entitlement is generated by document creation.
CREATE FUNCTION public.ccp_coaching_create_invoice_document(
 p_account uuid,p_currency text,p_start date,p_end date,p_obligations uuid[],
 p_notes text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $create_invoice$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; f public.financial_obligations%ROWTYPE;
 inv public.invoices%ROWTYPE; o uuid; n integer:=0; net bigint; lines jsonb:='[]'::jsonb; item public.invoice_items%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_account IS NULL OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$'
  OR p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_end<p_start
  OR p_obligations IS NULL OR cardinality(p_obligations) NOT BETWEEN 1 AND 500
  OR array_position(p_obligations,NULL) IS NOT NULL OR cardinality(p_obligations)<>(SELECT count(DISTINCT x) FROM unnest(p_obligations) x)
  OR p_notes IS NULL OR length(p_notes)>5000 THEN
  RAISE EXCEPTION 'INVALID_INVOICE_DOCUMENT' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('account',p_account,'currency',p_currency,
  'start',p_start,'end',p_end,'obligations',p_obligations,'notes',p_notes));
 prior:=public.ccp_coaching_begin_command('coaching.invoice.create',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.billing_accounts WHERE id=p_account AND teacher_id=t AND status='active') THEN
  RAISE EXCEPTION 'BILLING_ACCOUNT_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.invoices(teacher_id,billing_account_id,currency,period_start,period_end,notes)
 VALUES(t,p_account,p_currency,p_start,p_end,p_notes) RETURNING * INTO inv;
 FOREACH o IN ARRAY p_obligations LOOP
  SELECT * INTO f FROM public.financial_obligations WHERE id=o AND teacher_id=t
   AND billing_account_id=p_account AND currency=p_currency;
  IF NOT FOUND OR f.period_start<p_start OR f.period_end>p_end THEN
   RAISE EXCEPTION 'INVOICE_OBLIGATION_SCOPE_MISMATCH' USING ERRCODE='23514';
  END IF;
  net:=public.ccp_coaching_net_obligation(t,f.id);
  IF net IS NULL OR net<=0 THEN RAISE EXCEPTION 'INVOICE_OBLIGATION_NOT_PAYABLE' USING ERRCODE='23514'; END IF;
  n:=n+1;
  INSERT INTO public.invoice_items(teacher_id,invoice_id,obligation_id,billing_account_id,currency,description,display_amount_minor,sort_order)
  VALUES(t,inv.id,f.id,p_account,p_currency,
   f.kind::text||' · '||f.period_start::text||CASE WHEN f.period_end<>f.period_start THEN ' – '||f.period_end::text ELSE '' END,
   net,n) RETURNING * INTO item;
  lines:=lines||jsonb_build_array(to_jsonb(item));
 END LOOP;
 PERFORM public.ccp_coaching_capture_invoice_revision(t,inv.id,p_request);
 RETURN public.ccp_coaching_finish_command('coaching.invoice.create',p_request,h,
  jsonb_build_object('invoice',to_jsonb(inv),'items',lines,'balance',(SELECT to_jsonb(b) FROM public.ccp_coaching_invoice_balance(t,inv.id) b)));
END;
$create_invoice$;

-- Release document links, not debts. No new document may silently detach a
-- sent invoice or erase its original line snapshots.
CREATE FUNCTION public.ccp_coaching_void_invoice_document(
 p_invoice uuid,p_expected_revision bigint,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $void_invoice$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; inv public.invoices%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_invoice IS NULL OR p_expected_revision IS NULL OR p_expected_revision<1 THEN
  RAISE EXCEPTION 'INVALID_INVOICE_VOID' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('invoice',p_invoice,'revision',p_expected_revision));
 prior:=public.ccp_coaching_begin_command('coaching.invoice.void',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO inv FROM public.invoices WHERE id=p_invoice AND teacher_id=t FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF inv.revision<>p_expected_revision OR inv.document_status='void' THEN
  RAISE EXCEPTION 'STALE_INVOICE_REVISION' USING ERRCODE='23514';
 END IF;
 IF public.ccp_coaching_checkout_open(t,inv.id) THEN
  RAISE EXCEPTION 'CHECKOUT_CANCELLATION_REQUIRED' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.invoice_items item WHERE item.teacher_id=t AND item.invoice_id=inv.id AND item.released_at IS NULL
   AND public.ccp_coaching_obligation_allocated(t,item.obligation_id)>0) THEN
  RAISE EXCEPTION 'PAID_DOCUMENT_CANNOT_VOID' USING ERRCODE='23514'; END IF;
 UPDATE public.invoice_items SET released_at=clock_timestamp()
 WHERE teacher_id=t AND invoice_id=inv.id AND released_at IS NULL;
 UPDATE public.invoice_draft_sources SET released_at=clock_timestamp()
 WHERE teacher_id=t AND invoice_id=inv.id AND released_at IS NULL;
 UPDATE public.invoices SET document_status='void',voided_at=clock_timestamp(),
  revision=revision+1,updated_at=clock_timestamp() WHERE teacher_id=t AND id=inv.id RETURNING * INTO inv;
 PERFORM public.ccp_coaching_capture_invoice_revision(t,inv.id,p_request);
 RETURN public.ccp_coaching_finish_command('coaching.invoice.void',p_request,h,
  jsonb_build_object('invoice',to_jsonb(inv)));
END;
$void_invoice$;

REVOKE ALL ON FUNCTION public.ccp_coaching_command_hash(jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_begin_command(text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_finish_command(text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_append_reversal(uuid,text,uuid,bigint,text,uuid,text,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_record_receipt(uuid,text,bigint,timestamptz,public.coaching_payment_method,text,text,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_record_receipt(uuid,text,bigint,timestamptz,public.coaching_payment_method,text,text,text,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_allocate_receipt(uuid,uuid,bigint,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_allocate_receipt(uuid,uuid,bigint,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_reverse_finance(text,uuid,bigint,text,uuid,boolean,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_reverse_finance(text,uuid,bigint,text,uuid,boolean,timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_create_invoice_document(uuid,text,date,date,uuid[],text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_create_invoice_document(uuid,text,date,date,uuid[],text,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_void_invoice_document(uuid,bigint,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_void_invoice_document(uuid,bigint,uuid,boolean) TO authenticated;

-- Remaining integration: trusted provider-verified receipt ingestion and
-- checkout cancellation/delivery state, invoice revisions and portal scope,
-- complete atomic participant and package funding corrections, erasure.
