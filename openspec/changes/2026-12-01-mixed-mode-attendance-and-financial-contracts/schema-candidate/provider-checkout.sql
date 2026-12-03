-- Single monetary ledger; checkout attempts are provider/document evidence,
-- never a second payment balance. Only the trusted server verifies Stripe
-- account, signature, payment status and session identity before these RPCs.
CREATE TABLE public.invoice_checkout_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 invoice_id uuid NOT NULL,
 billing_account_id uuid NOT NULL,
 currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 provider_account text NOT NULL CHECK(length(btrim(provider_account)) BETWEEN 1 AND 240),
 checkout_session_id text NOT NULL CHECK(checkout_session_id ~ '^cs_[A-Za-z0-9_]+$' AND length(checkout_session_id)<=255),
 checkout_url text NOT NULL CHECK(checkout_url ~ '^https://checkout[.]stripe[.]com/[^[:space:]]+$' AND length(checkout_url)<=2048),
 expected_amount_minor bigint NOT NULL CHECK(expected_amount_minor BETWEEN 1 AND 1000000000),
 invoice_revision bigint NOT NULL CHECK(invoice_revision>=1),
 state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','expired','completed')),
 received_payment_id uuid,
 resolved_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,teacher_id),
 UNIQUE(teacher_id,provider_account,checkout_session_id),
 UNIQUE(received_payment_id),
 FOREIGN KEY(invoice_id,teacher_id,billing_account_id,currency) REFERENCES public.invoices(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT,
 FOREIGN KEY(received_payment_id,teacher_id,billing_account_id,currency) REFERENCES public.received_payments(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT,
 CHECK((state='open' AND received_payment_id IS NULL AND resolved_at IS NULL)
    OR (state='expired' AND received_payment_id IS NULL AND resolved_at IS NOT NULL)
    OR (state='completed' AND received_payment_id IS NOT NULL AND resolved_at IS NOT NULL))
);
CREATE UNIQUE INDEX invoice_one_open_checkout ON public.invoice_checkout_attempts(teacher_id,invoice_id) WHERE state='open';
ALTER TABLE public.invoice_checkout_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoice_checkout_attempts FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.invoice_checkout_attempts FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
GRANT SELECT ON public.invoice_checkout_attempts TO authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_checkout_attempt_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $attempt_guard$
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 IF TG_OP='DELETE' THEN
  IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=OLD.teacher_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'CHECKOUT_EVIDENCE_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF OLD.state<>'open' OR NEW.state='open' OR
  (to_jsonb(NEW)-ARRAY['state','received_payment_id','resolved_at']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['state','received_payment_id','resolved_at']) THEN
  RAISE EXCEPTION 'CHECKOUT_EVIDENCE_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$attempt_guard$;
CREATE TRIGGER coaching_checkout_attempt_guard BEFORE UPDATE OR DELETE ON public.invoice_checkout_attempts
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_checkout_attempt_guard();

CREATE FUNCTION public.ccp_coaching_checkout_open(p_teacher uuid,p_invoice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $checkout_open$
 SELECT EXISTS(SELECT 1 FROM public.invoice_checkout_attempts WHERE teacher_id=p_teacher AND invoice_id=p_invoice AND state='open')
$checkout_open$;

-- The database claim occurs after the server has created and verified
-- the provider checkout. A competing claim cannot overwrite an open link.
CREATE FUNCTION public.ccp_coaching_claim_verified_checkout(
 p_teacher uuid,p_invoice uuid,p_expected_revision bigint,p_expected_amount bigint,p_provider_account text,
 p_checkout_session text,p_checkout_url text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $claim_checkout$
DECLARE inv public.invoices%ROWTYPE; attempt public.invoice_checkout_attempts%ROWTYPE; balance record;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' OR p_teacher IS NULL THEN RAISE EXCEPTION 'TRUSTED_PROVIDER_SERVICE_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_expected_revision IS NULL OR p_expected_amount IS NULL OR p_expected_amount NOT BETWEEN 1 AND 1000000000 THEN
  RAISE EXCEPTION 'INVALID_CHECKOUT_CLAIM' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT * INTO inv FROM public.invoices WHERE teacher_id=p_teacher AND id=p_invoice;
 IF NOT FOUND OR inv.document_status='void' THEN RAISE EXCEPTION 'INVOICE_NOT_PAYABLE' USING ERRCODE='23514'; END IF;
 SELECT * INTO attempt FROM public.invoice_checkout_attempts WHERE teacher_id=p_teacher AND provider_account=p_provider_account AND checkout_session_id=p_checkout_session;
 IF FOUND THEN
  IF attempt.invoice_id IS DISTINCT FROM inv.id OR attempt.invoice_revision IS DISTINCT FROM p_expected_revision
   OR attempt.expected_amount_minor IS DISTINCT FROM p_expected_amount OR attempt.checkout_url IS DISTINCT FROM p_checkout_url THEN
   RAISE EXCEPTION 'CHECKOUT_REPLAY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN jsonb_build_object('checkout',to_jsonb(attempt),'replayed',true);
 END IF;
 SELECT * INTO balance FROM public.ccp_coaching_invoice_balance(p_teacher,inv.id);
 IF inv.revision<>p_expected_revision OR balance.outstanding IS DISTINCT FROM p_expected_amount OR
   public.ccp_coaching_checkout_open(p_teacher,inv.id) OR public.ccp_coaching_delivery_fenced(p_teacher,inv.id)
   OR EXISTS(SELECT 1 FROM public.invoice_draft_sources ds WHERE ds.teacher_id=p_teacher AND ds.invoice_id=inv.id AND ds.released_at IS NULL) THEN RAISE EXCEPTION 'STALE_OR_COMPETING_CHECKOUT' USING ERRCODE='23514'; END IF;
 INSERT INTO public.invoice_checkout_attempts(teacher_id,invoice_id,billing_account_id,currency,provider_account,
  checkout_session_id,checkout_url,expected_amount_minor,invoice_revision)
 VALUES(p_teacher,inv.id,inv.billing_account_id,inv.currency,p_provider_account,p_checkout_session,p_checkout_url,p_expected_amount,inv.revision)
 RETURNING * INTO attempt;
 RETURN jsonb_build_object('checkout',to_jsonb(attempt),'replayed',false);
END;
$claim_checkout$;

-- A signed successful checkout is one canonical receipt plus allocations.
-- Verified payment-intent identity deduplicates retries and prevents one
-- receipt from funding two different checkout attempts.
CREATE FUNCTION public.ccp_coaching_complete_verified_checkout(
 p_teacher uuid,p_invoice uuid,p_provider_account text,p_checkout_session text,p_payment_intent text,
 p_amount_minor bigint,p_currency text,p_received_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $complete_checkout$
DECLARE attempt public.invoice_checkout_attempts%ROWTYPE; inv public.invoices%ROWTYPE;
 cash public.received_payments%ROWTYPE; line record; available bigint; remaining bigint; applied bigint;
 h text; allocation public.payment_allocations%ROWTYPE; allocations jsonb:='[]'::jsonb;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' OR p_teacher IS NULL THEN RAISE EXCEPTION 'TRUSTED_PROVIDER_SERVICE_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_payment_intent IS NULL OR p_payment_intent !~ '^pi_[A-Za-z0-9_]+$' OR length(p_payment_intent)>240
  OR p_amount_minor IS NULL OR p_amount_minor NOT BETWEEN 1 AND 1000000000 OR p_currency IS NULL
  OR p_received_at IS NULL OR NOT isfinite(p_received_at) THEN RAISE EXCEPTION 'INVALID_VERIFIED_PAYMENT' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT * INTO attempt FROM public.invoice_checkout_attempts WHERE teacher_id=p_teacher AND invoice_id=p_invoice
  AND provider_account=p_provider_account AND checkout_session_id=p_checkout_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'CHECKOUT_NOT_CLAIMED' USING ERRCODE='23514'; END IF;
 IF attempt.currency<>p_currency OR attempt.expected_amount_minor<>p_amount_minor THEN RAISE EXCEPTION 'CHECKOUT_AMOUNT_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 IF attempt.state='completed' THEN
  SELECT * INTO cash FROM public.received_payments WHERE teacher_id=p_teacher AND id=attempt.received_payment_id;
  IF cash.external_reference<>p_payment_intent OR cash.amount_cents<>p_amount_minor OR cash.currency<>p_currency THEN
   RAISE EXCEPTION 'VERIFIED_PAYMENT_REPLAY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN jsonb_build_object('paymentId',cash.id,'checkoutId',attempt.id,'replayed',true);
 END IF;
 IF attempt.state<>'open' THEN RAISE EXCEPTION 'CHECKOUT_STATE_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO inv FROM public.invoices WHERE teacher_id=p_teacher AND id=p_invoice;
 IF NOT FOUND OR inv.document_status='void' THEN RAISE EXCEPTION 'CHECKOUT_STATE_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('provider','stripe','account',p_provider_account,'checkout',p_checkout_session,
  'intent',p_payment_intent,'amount',p_amount_minor,'currency',p_currency,'receivedAt',p_received_at));
 INSERT INTO public.received_payments(teacher_id,billing_account_id,currency,amount_cents,received_at,method,provenance,
  provider,provider_account,external_reference,note,request_id,request_hash)
 VALUES(p_teacher,attempt.billing_account_id,p_currency,p_amount_minor,p_received_at,'card','provider_verified',
  'stripe',p_provider_account,p_payment_intent,'Verified checkout receipt',gen_random_uuid(),h) RETURNING * INTO cash;
 -- Release the checkout fence inside this transaction before allocating.
 UPDATE public.invoice_checkout_attempts SET state='completed',received_payment_id=cash.id,resolved_at=clock_timestamp()
  WHERE teacher_id=p_teacher AND id=attempt.id;
 remaining:=p_amount_minor;
 FOR line IN SELECT item.obligation_id FROM public.invoice_items item WHERE item.teacher_id=p_teacher
  AND item.invoice_id=p_invoice AND item.released_at IS NULL ORDER BY item.sort_order,item.id LOOP
  available:=public.ccp_coaching_net_obligation(p_teacher,line.obligation_id)-public.ccp_coaching_obligation_allocated(p_teacher,line.obligation_id);
  applied:=least(remaining,greatest(available,0));
  IF applied>0 THEN
   INSERT INTO public.payment_allocations(teacher_id,billing_account_id,currency,received_payment_id,obligation_id,amount_cents,request_id)
   VALUES(p_teacher,cash.billing_account_id,p_currency,cash.id,line.obligation_id,applied,gen_random_uuid()) RETURNING * INTO allocation;
   allocations:=allocations||jsonb_build_array(to_jsonb(allocation));
   remaining:=remaining-applied;
  END IF;
  EXIT WHEN remaining=0;
 END LOOP;
 -- A verified receipt is real cash even if an unexpected reconciliation
 -- leaves a surplus. The unallocated balance remains visible for review.
 RETURN jsonb_build_object('paymentId',cash.id,'checkoutId',attempt.id,'allocations',allocations,'unallocatedMinor',remaining,'replayed',false);
END;
$complete_checkout$;

CREATE FUNCTION public.ccp_coaching_expire_verified_checkout(p_teacher uuid,p_provider_account text,p_checkout_session text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $expire_checkout$
DECLARE attempt public.invoice_checkout_attempts%ROWTYPE;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' OR p_teacher IS NULL THEN RAISE EXCEPTION 'TRUSTED_PROVIDER_SERVICE_REQUIRED' USING ERRCODE='42501'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT * INTO attempt FROM public.invoice_checkout_attempts WHERE teacher_id=p_teacher AND provider_account=p_provider_account AND checkout_session_id=p_checkout_session;
 IF NOT FOUND OR attempt.state='completed' THEN RAISE EXCEPTION 'CHECKOUT_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 IF attempt.state='open' THEN
  UPDATE public.invoice_checkout_attempts SET state='expired',resolved_at=clock_timestamp() WHERE teacher_id=p_teacher AND id=attempt.id RETURNING * INTO attempt;
 END IF;
 RETURN jsonb_build_object('checkout',to_jsonb(attempt));
END;
$expire_checkout$;

-- Prevent every ordinary allocation/correction path from changing the
-- invoice balance during an open provider checkout, including direct
-- native obligation allocation (not just invoice-specific commands).
CREATE FUNCTION public.ccp_coaching_fence_open_checkout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $checkout_fence$
DECLARE obligation uuid;
BEGIN
 IF TG_TABLE_NAME='payment_allocations' THEN obligation:=NEW.obligation_id;
 ELSIF NEW.kind='allocation_reversal' THEN SELECT a.obligation_id INTO obligation FROM public.payment_allocations a WHERE a.teacher_id=NEW.teacher_id AND a.id=NEW.allocation_id;
 ELSIF NEW.kind='obligation_correction' THEN obligation:=NEW.obligation_id;
 ELSE RETURN NEW; END IF;
 PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
 IF EXISTS(SELECT 1 FROM public.invoice_items item JOIN public.invoice_checkout_attempts checkout
   ON checkout.teacher_id=item.teacher_id AND checkout.invoice_id=item.invoice_id AND checkout.state='open'
   WHERE item.teacher_id=NEW.teacher_id AND item.obligation_id=obligation AND item.released_at IS NULL) THEN
  RAISE EXCEPTION 'CHECKOUT_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$checkout_fence$;
CREATE TRIGGER coaching_allocation_checkout_fence BEFORE INSERT ON public.payment_allocations
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_fence_open_checkout();
CREATE TRIGGER coaching_reversal_checkout_fence BEFORE INSERT ON public.financial_reversals
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_fence_open_checkout();

REVOKE ALL ON FUNCTION public.ccp_coaching_checkout_attempt_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_checkout_open(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_fence_open_checkout() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_claim_verified_checkout(uuid,uuid,bigint,bigint,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_claim_verified_checkout(uuid,uuid,bigint,bigint,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_complete_verified_checkout(uuid,uuid,text,text,text,bigint,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_complete_verified_checkout(uuid,uuid,text,text,text,bigint,text,timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_expire_verified_checkout(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_expire_verified_checkout(uuid,text,text) TO service_role;
