-- Invoice drafts can contain unposted calculations. A saved preview is
-- evidence of the proposed charge, never a debt, credit deduction or cash.
CREATE TABLE public.invoice_draft_sources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 invoice_id uuid NOT NULL,
 billing_account_id uuid NOT NULL,
 currency text NOT NULL,
 source_key text NOT NULL CHECK(length(source_key) BETWEEN 12 AND 240),
 sort_order integer NOT NULL CHECK(sort_order>0),
 recipe jsonb NOT NULL CHECK(jsonb_typeof(recipe)='object'),
 calculation jsonb NOT NULL CHECK(jsonb_typeof(calculation)='object'),
 source_hash text NOT NULL CHECK(source_hash ~ '^[0-9a-f]{64}$'),
 display_amount_minor bigint NOT NULL CHECK(display_amount_minor BETWEEN 1 AND 1000000000),
 released_at timestamptz,
 promoted_line_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,teacher_id),
 FOREIGN KEY(invoice_id,teacher_id,billing_account_id,currency)
  REFERENCES public.invoices(id,teacher_id,billing_account_id,currency) ON DELETE RESTRICT,
 FOREIGN KEY(promoted_line_id,teacher_id) REFERENCES public.invoice_items(id,teacher_id) ON DELETE RESTRICT,
 CHECK(promoted_line_id IS NULL OR released_at IS NOT NULL)
);
CREATE UNIQUE INDEX invoice_draft_source_once ON public.invoice_draft_sources(teacher_id,invoice_id,source_key) WHERE released_at IS NULL;
CREATE INDEX invoice_draft_source_history ON public.invoice_draft_sources(teacher_id,invoice_id,sort_order,created_at);
ALTER TABLE public.invoice_draft_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoice_draft_sources FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.invoice_draft_sources FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
GRANT SELECT ON public.invoice_draft_sources TO authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_invoice_draft_source_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $draft_source_guard$
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN
  IF NEW.source_hash IS DISTINCT FROM public.ccp_coaching_command_hash(NEW.calculation)
    OR (NEW.promoted_line_id IS NOT NULL AND NOT EXISTS(
     SELECT 1 FROM public.invoice_items i WHERE i.teacher_id=NEW.teacher_id AND i.invoice_id=NEW.invoice_id
      AND i.id=NEW.promoted_line_id AND i.display_amount_minor=NEW.display_amount_minor)) THEN
   RAISE EXCEPTION 'RESTORED_DRAFT_SOURCE_MISMATCH' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN
  IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=OLD.teacher_id) OR
   public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'INVOICE_DRAFT_SOURCE_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.released_at IS NOT NULL OR NEW.released_at IS NULL OR
   (to_jsonb(NEW)-ARRAY['released_at','promoted_line_id']) IS DISTINCT FROM
   (to_jsonb(OLD)-ARRAY['released_at','promoted_line_id']) THEN
   RAISE EXCEPTION 'INVOICE_DRAFT_SOURCE_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  IF NEW.promoted_line_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.invoice_items i WHERE i.teacher_id=NEW.teacher_id AND i.invoice_id=NEW.invoice_id
   AND i.id=NEW.promoted_line_id AND i.display_amount_minor=NEW.display_amount_minor) THEN
   RAISE EXCEPTION 'DRAFT_PROMOTION_LINE_MISMATCH' USING ERRCODE='23514';
  END IF;
 ELSE
  IF NEW.released_at IS NOT NULL OR NEW.source_hash IS DISTINCT FROM public.ccp_coaching_command_hash(NEW.calculation)
   OR NOT EXISTS(SELECT 1 FROM public.invoices WHERE teacher_id=NEW.teacher_id AND id=NEW.invoice_id AND document_status='draft') THEN
   RAISE EXCEPTION 'INVALID_INVOICE_DRAFT_SOURCE' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END;
$draft_source_guard$;
CREATE TRIGGER coaching_invoice_draft_source_guard BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_draft_sources
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_invoice_draft_source_guard();

-- Recipes contain source identities, never an amount. Exact source hashes
-- are calculated using the ordinary settlement preview authorities.
CREATE FUNCTION public.ccp_coaching_invoice_source_calculate(p_teacher uuid,p_recipe jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $invoice_source$
DECLARE typ text; role public.coaching_agreement_role; sid uuid; learner uuid; extras uuid[];
 calc jsonb; v_source_key text; amount bigint; first_on date; last_on date; origin uuid;
BEGIN
 IF p_teacher IS NULL OR jsonb_typeof(p_recipe) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'INVALID_DRAFT_RECIPE' USING ERRCODE='22023'; END IF;
 typ:=p_recipe->>'kind';
 IF typ IN ('occurrence','coverage') THEN
  IF (p_recipe-CASE WHEN typ='occurrence' THEN ARRAY['kind','sessionId','studentId','role','selectedExtras']
   ELSE ARRAY['kind','sessionId','studentId','packageId','periodObligationId','selectedExtras','allowResidual','packagePortions'] END)<>'{}'::jsonb
   OR jsonb_typeof(p_recipe->'selectedExtras') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'INVALID_DRAFT_RECIPE' USING ERRCODE='22023'; END IF;
  sid:=(p_recipe->>'sessionId')::uuid;learner:=(p_recipe->>'studentId')::uuid;
  SELECT coalesce(array_agg(x.value::uuid ORDER BY x.ordinality),ARRAY[]::uuid[]) INTO extras
   FROM jsonb_array_elements_text(p_recipe->'selectedExtras') WITH ORDINALITY x(value,ordinality);
  IF typ='occurrence' THEN
   role:=(p_recipe->>'role')::public.coaching_agreement_role;
   calc:=public.ccp_coaching_calculate_occurrence(p_teacher,sid,learner,role,extras);
   IF role='participant_charge' AND calc->>'model'<>'per_lesson' THEN
    RAISE EXCEPTION 'DRAFT_REQUIRES_COVERAGE_RECIPE' USING ERRCODE='23514'; END IF;
   amount:=(calc->>'amountMinor')::bigint;
  ELSE
   IF jsonb_typeof(p_recipe->'allowResidual') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'INVALID_DRAFT_RECIPE' USING ERRCODE='22023'; END IF;
   role:='participant_charge';
   calc:=public.ccp_coaching_calculate_coverage(p_teacher,sid,learner,(p_recipe->>'packageId')::uuid,
    (p_recipe->>'periodObligationId')::uuid,extras,(p_recipe->>'allowResidual')::boolean,p_recipe->'packagePortions');
   amount:=(calc->>'residualMinor')::bigint;
  END IF;
  first_on:=(calc->>'serviceOn')::date;last_on:=first_on;
  v_source_key:=CASE WHEN role='coach_earning' THEN 'coach:'||sid::text ELSE 'participant:'||sid::text||':'||learner::text END;
  IF learner IS NOT NULL AND EXISTS(SELECT 1 FROM public.session_participants WHERE teacher_id=p_teacher AND session_id=sid
   AND student_id=learner AND current_financial_decision_id IS NOT NULL) THEN RAISE EXCEPTION 'PARTICIPANT_ALREADY_SETTLED' USING ERRCODE='23514'; END IF;
 ELSIF typ='period' THEN
  IF (p_recipe-ARRAY['kind','versionId','studentId','groupId','periodStart','periodEnd','slices'])<>'{}'::jsonb THEN RAISE EXCEPTION 'INVALID_DRAFT_RECIPE' USING ERRCODE='22023'; END IF;
  first_on:=(p_recipe->>'periodStart')::date;last_on:=(p_recipe->>'periodEnd')::date;
  calc:=public.ccp_coaching_calculate_period(p_teacher,(p_recipe->>'versionId')::uuid,(p_recipe->>'studentId')::uuid,
   (p_recipe->>'groupId')::uuid,first_on,last_on,p_recipe->'slices');
  v_source_key:=calc->>'sourceKey';amount:=(calc->>'amountMinor')::bigint;
 ELSE RAISE EXCEPTION 'INVALID_DRAFT_RECIPE' USING ERRCODE='22023'; END IF;
 IF amount IS NULL OR amount NOT BETWEEN 1 AND 1000000000 OR calc->>'accountId' IS NULL OR v_source_key IS NULL THEN
  RAISE EXCEPTION 'NO_PAYABLE_DRAFT_SOURCE' USING ERRCODE='23514'; END IF;
 IF typ='period' AND EXISTS(SELECT 1 FROM public.period_liability_assessments a JOIN public.financial_obligations o
  ON o.teacher_id=a.teacher_id AND o.period_assessment_id=a.id
  WHERE a.teacher_id=p_teacher AND a.source_key=v_source_key AND public.ccp_coaching_net_obligation(p_teacher,o.id)>0) THEN
  RAISE EXCEPTION 'SOURCE_ALREADY_POSTED_SELECT_OBLIGATION' USING ERRCODE='23514'; END IF;
 SELECT id INTO origin FROM public.financial_obligations WHERE teacher_id=p_teacher AND financial_obligations.source_key=v_source_key;
 IF origin IS NOT NULL AND (typ='period' OR EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=p_teacher
   AND (f.id=origin OR f.adjusts_obligation_id=origin) AND public.ccp_coaching_net_obligation(p_teacher,f.id)>0)) THEN
  RAISE EXCEPTION 'SOURCE_ALREADY_POSTED_SELECT_OBLIGATION' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('sourceKey',v_source_key,'accountId',calc->>'accountId','currency',calc->>'currency',
  'periodStart',first_on,'periodEnd',last_on,'amountMinor',amount,'calculation',calc,
  'previewHash',public.ccp_coaching_command_hash(calc));
END;
$invoice_source$;

CREATE FUNCTION public.ccp_coaching_preview_invoice_source(p_recipe jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $preview_source$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 RETURN public.ccp_coaching_invoice_source_calculate(auth.uid(),p_recipe);
END;
$preview_source$;

-- Both create and revise a saved draft. Posted obligations remain the only
-- authority for already received money. Unposted source recipes are saved
-- with a verified calculation, and can be replaced without posting debt.
CREATE FUNCTION public.ccp_coaching_save_invoice_draft(
 p_invoice uuid,p_expected_hash text,p_account uuid,p_currency text,p_start date,p_end date,
 p_obligations uuid[],p_sources jsonb,p_notes text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $save_draft$
DECLARE t uuid:=auth.uid(); h text; replay jsonb; inv public.invoices%ROWTYPE; f public.financial_obligations%ROWTYPE;
 x jsonb; calc jsonb; o uuid; net bigint; n integer:=0; keys text[]:=ARRAY[]::text[];
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_account IS NULL OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$'
 OR p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_end<p_start
 OR p_notes IS NULL OR length(p_notes)>5000 OR p_obligations IS NULL OR array_position(p_obligations,NULL) IS NOT NULL
 OR cardinality(p_obligations)<>(SELECT count(DISTINCT z) FROM unnest(p_obligations) z)
 OR jsonb_typeof(p_sources) IS DISTINCT FROM 'array' OR
 (p_invoice IS NULL)<>(p_expected_hash IS NULL) THEN RAISE EXCEPTION 'INVALID_DRAFT_SAVE' USING ERRCODE='22023'; END IF;
 IF cardinality(p_obligations)+jsonb_array_length(p_sources) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'INVALID_DRAFT_LINE_COUNT' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_array(p_invoice,p_expected_hash,p_account,p_currency,p_start,p_end,p_obligations,p_sources,p_notes));
 replay:=public.ccp_coaching_begin_command('coaching.invoice.saveDraft',p_request,h);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.billing_accounts WHERE teacher_id=t AND id=p_account AND status='active') THEN
  RAISE EXCEPTION 'BILLING_ACCOUNT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_invoice IS NULL THEN
  INSERT INTO public.invoices(teacher_id,billing_account_id,currency,period_start,period_end,notes)
  VALUES(t,p_account,p_currency,p_start,p_end,p_notes) RETURNING * INTO inv;
 ELSE
  SELECT * INTO inv FROM public.invoices WHERE teacher_id=t AND id=p_invoice;
  IF NOT FOUND OR inv.document_status<>'draft' OR public.ccp_coaching_checkout_open(t,inv.id)
    OR (inv.billing_account_id,inv.currency,inv.period_start,inv.period_end) IS DISTINCT FROM (p_account,p_currency,p_start,p_end)
    OR public.ccp_coaching_command_hash(public.ccp_coaching_invoice_snapshot(t,inv.id)) IS DISTINCT FROM p_expected_hash THEN
   RAISE EXCEPTION 'STALE_OR_UNEDITABLE_DRAFT' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.invoice_items i WHERE i.teacher_id=t AND i.invoice_id=inv.id AND i.released_at IS NULL
   AND NOT i.obligation_id=ANY(p_obligations) AND public.ccp_coaching_obligation_allocated(t,i.obligation_id)>0) THEN
   RAISE EXCEPTION 'PAID_OBLIGATION_CANNOT_BE_REMOVED' USING ERRCODE='23514'; END IF;
  UPDATE public.invoice_items SET released_at=clock_timestamp() WHERE teacher_id=t AND invoice_id=inv.id AND released_at IS NULL;
  UPDATE public.invoice_draft_sources SET released_at=clock_timestamp() WHERE teacher_id=t AND invoice_id=inv.id AND released_at IS NULL;
  UPDATE public.invoices SET notes=p_notes,revision=revision+1,updated_at=clock_timestamp() WHERE teacher_id=t AND id=inv.id RETURNING * INTO inv;
 END IF;
 FOREACH o IN ARRAY p_obligations LOOP
  SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=t AND id=o AND billing_account_id=p_account AND currency=p_currency
   AND period_start>=p_start AND period_end<=p_end;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_OBLIGATION_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
  net:=public.ccp_coaching_net_obligation(t,o);
  IF net<=0 THEN RAISE EXCEPTION 'INVOICE_OBLIGATION_NOT_PAYABLE' USING ERRCODE='23514'; END IF;
  n:=n+1;
  INSERT INTO public.invoice_items(teacher_id,invoice_id,obligation_id,billing_account_id,currency,description,display_amount_minor,sort_order)
   VALUES(t,inv.id,o,p_account,p_currency,f.kind::text||' · '||f.period_start::text,net,n);
 END LOOP;
 FOR x IN SELECT value FROM jsonb_array_elements(p_sources) LOOP
  IF jsonb_typeof(x) IS DISTINCT FROM 'object' OR (x-ARRAY['recipe','previewHash'])<>'{}'::jsonb THEN RAISE EXCEPTION 'INVALID_DRAFT_SOURCE' USING ERRCODE='22023'; END IF;
  calc:=public.ccp_coaching_invoice_source_calculate(t,x->'recipe');
  IF calc->>'previewHash' IS DISTINCT FROM x->>'previewHash' OR (calc->>'accountId')::uuid IS DISTINCT FROM p_account
   OR calc->>'currency' IS DISTINCT FROM p_currency OR (calc->>'periodStart')::date<p_start OR (calc->>'periodEnd')::date>p_end
   OR calc->>'sourceKey'=ANY(keys) THEN RAISE EXCEPTION 'STALE_OR_MISMATCHED_DRAFT_SOURCE' USING ERRCODE='23514'; END IF;
  keys:=array_append(keys,calc->>'sourceKey');n:=n+1;
  INSERT INTO public.invoice_draft_sources(teacher_id,invoice_id,billing_account_id,currency,source_key,sort_order,recipe,calculation,source_hash,display_amount_minor)
   VALUES(t,inv.id,p_account,p_currency,calc->>'sourceKey',n,x->'recipe',calc->'calculation',calc->>'previewHash',(calc->>'amountMinor')::bigint);
 END LOOP;
 PERFORM public.ccp_coaching_capture_invoice_revision(t,inv.id,p_request);
 RETURN public.ccp_coaching_finish_command('coaching.invoice.saveDraft',p_request,h,public.ccp_coaching_invoice_snapshot(t,inv.id));
END;
$save_draft$;

-- Call only from a confirmed top-level invoice command with an owner lock
-- and exact document preview. All source postings and document links are
-- rolled back together on any stale input, coverage or ledger error.
CREATE FUNCTION public.ccp_coaching_promote_invoice_sources(p_teacher uuid,p_invoice uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $promote_sources$
DECLARE d public.invoice_draft_sources%ROWTYPE; calc jsonb; result jsonb; recipe jsonb; extras uuid[];
 o public.financial_obligations%ROWTYPE; line_id uuid;
BEGIN
 IF p_teacher IS DISTINCT FROM auth.uid() OR p_teacher IS NULL THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 FOR d IN SELECT * FROM public.invoice_draft_sources WHERE teacher_id=p_teacher AND invoice_id=p_invoice AND released_at IS NULL ORDER BY sort_order,id LOOP
  recipe:=d.recipe;calc:=public.ccp_coaching_invoice_source_calculate(p_teacher,recipe);
  IF calc->>'previewHash' IS DISTINCT FROM d.source_hash OR (calc->>'amountMinor')::bigint IS DISTINCT FROM d.display_amount_minor THEN
   RAISE EXCEPTION 'STALE_INVOICE_DRAFT_SOURCE' USING ERRCODE='23514'; END IF;
  IF recipe->>'kind' IN ('occurrence','coverage') THEN
   SELECT coalesce(array_agg(x.value::uuid ORDER BY x.ordinality),ARRAY[]::uuid[]) INTO extras
    FROM jsonb_array_elements_text(recipe->'selectedExtras') WITH ORDINALITY x(value,ordinality);
  END IF;
  CASE recipe->>'kind'
   WHEN 'occurrence' THEN
    result:=public.ccp_coaching_post_occurrence((recipe->>'sessionId')::uuid,(recipe->>'studentId')::uuid,
      (recipe->>'role')::public.coaching_agreement_role,extras,d.source_hash,gen_random_uuid(),true);
   WHEN 'coverage' THEN
    result:=public.ccp_coaching_commit_coverage((recipe->>'sessionId')::uuid,(recipe->>'studentId')::uuid,
      (recipe->>'packageId')::uuid,(recipe->>'periodObligationId')::uuid,extras,(recipe->>'allowResidual')::boolean,d.source_hash,gen_random_uuid(),true,recipe->'packagePortions');
    result:=jsonb_build_object('obligation',result->'residualObligation');
   WHEN 'period' THEN
    result:=public.ccp_coaching_post_period((recipe->>'versionId')::uuid,(recipe->>'studentId')::uuid,
      (recipe->>'groupId')::uuid,(recipe->>'periodStart')::date,(recipe->>'periodEnd')::date,d.source_hash,gen_random_uuid(),true,recipe->'slices');
   ELSE RAISE EXCEPTION 'INVALID_DRAFT_RECIPE' USING ERRCODE='23514';
  END CASE;
  SELECT * INTO o FROM public.financial_obligations WHERE teacher_id=p_teacher AND id=(result->'obligation'->>'id')::uuid;
  IF NOT FOUND OR o.amount_cents<>d.display_amount_minor OR o.billing_account_id<>d.billing_account_id OR o.currency<>d.currency THEN
   RAISE EXCEPTION 'DRAFT_POSTING_MISMATCH' USING ERRCODE='23514'; END IF;
  INSERT INTO public.invoice_items(teacher_id,invoice_id,obligation_id,billing_account_id,currency,description,display_amount_minor,sort_order)
   VALUES(p_teacher,p_invoice,o.id,o.billing_account_id,o.currency,o.kind::text||' · '||o.period_start::text,o.amount_cents,d.sort_order)
   RETURNING id INTO line_id;
  UPDATE public.invoice_draft_sources SET released_at=clock_timestamp(),promoted_line_id=line_id WHERE teacher_id=p_teacher AND id=d.id;
 END LOOP;
END;
$promote_sources$;

-- Explicit received money on a saved draft or sent document. Line identity
-- is the reviewed posted item ID or pending recipe ID, not a guessed payer.
CREATE FUNCTION public.ccp_coaching_record_invoice_payment(
 p_invoice uuid,p_expected_hash text,p_amount bigint,p_received_at timestamptz,p_method public.coaching_payment_method,
 p_method_label text,p_reference text,p_note text,p_allocations jsonb,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $invoice_payment$
DECLARE t uuid:=auth.uid(); h text; replay jsonb; inv public.invoices%ROWTYPE; snap jsonb;
 x jsonb; line_id uuid; canonical_line uuid; obligation uuid; seen uuid[]:=ARRAY[]::uuid[];
 amount bigint; total numeric:=0; paid jsonb; payment_id uuid; allocations jsonb:='[]'::jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_hash IS NULL OR p_expected_hash !~ '^[0-9a-f]{64}$'
 OR p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 1000000000 OR jsonb_typeof(p_allocations) IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'INVALID_INVOICE_PAYMENT' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_allocations) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'EXPLICIT_INVOICE_ALLOCATIONS_REQUIRED' USING ERRCODE='22023'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_allocations) LOOP
  IF jsonb_typeof(x) IS DISTINCT FROM 'object' OR (x-ARRAY['lineId','amountMinor'])<>'{}'::jsonb
   OR jsonb_typeof(x->'lineId') IS DISTINCT FROM 'string' OR jsonb_typeof(x->'amountMinor') IS DISTINCT FROM 'number' THEN
   RAISE EXCEPTION 'INVALID_INVOICE_ALLOCATION' USING ERRCODE='22023'; END IF;
  line_id:=(x->>'lineId')::uuid;amount:=(x->>'amountMinor')::bigint;
  IF line_id=ANY(seen) OR amount NOT BETWEEN 1 AND 1000000000 THEN RAISE EXCEPTION 'INVALID_INVOICE_ALLOCATION' USING ERRCODE='22023'; END IF;
  seen:=array_append(seen,line_id);total:=total+amount;
 END LOOP;
 IF total<>p_amount THEN RAISE EXCEPTION 'INVOICE_ALLOCATION_SUM_MISMATCH' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_array(p_invoice,p_expected_hash,p_amount,p_received_at,p_method,p_method_label,p_reference,p_note,p_allocations));
 replay:=public.ccp_coaching_begin_command('coaching.invoice.recordPayment',p_request,h);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 SELECT * INTO inv FROM public.invoices WHERE teacher_id=t AND id=p_invoice;
 IF NOT FOUND OR inv.document_status='void' OR public.ccp_coaching_checkout_open(t,inv.id) THEN RAISE EXCEPTION 'INVOICE_NOT_PAYABLE' USING ERRCODE='23514'; END IF;
 snap:=public.ccp_coaching_invoice_snapshot(t,inv.id);
 IF public.ccp_coaching_command_hash(snap) IS DISTINCT FROM p_expected_hash THEN RAISE EXCEPTION 'STALE_INVOICE_PREVIEW' USING ERRCODE='23514'; END IF;
 FOREACH line_id IN ARRAY seen LOOP
  IF NOT EXISTS(SELECT 1 FROM public.invoice_items WHERE teacher_id=t AND invoice_id=inv.id AND id=line_id AND released_at IS NULL)
   AND NOT EXISTS(SELECT 1 FROM public.invoice_draft_sources WHERE teacher_id=t AND invoice_id=inv.id AND id=line_id AND released_at IS NULL) THEN
   RAISE EXCEPTION 'INVOICE_LINE_NOT_CURRENT' USING ERRCODE='23514'; END IF;
 END LOOP;
 PERFORM public.ccp_coaching_promote_invoice_sources(t,inv.id);
 paid:=public.ccp_coaching_record_receipt(inv.billing_account_id,inv.currency,p_amount,p_received_at,p_method,p_method_label,p_reference,p_note,gen_random_uuid(),true);
 payment_id:=(paid->'payment'->>'id')::uuid;
 FOR x IN SELECT value FROM jsonb_array_elements(p_allocations) LOOP
  line_id:=(x->>'lineId')::uuid;amount:=(x->>'amountMinor')::bigint;
  SELECT promoted_line_id INTO canonical_line FROM public.invoice_draft_sources WHERE teacher_id=t AND invoice_id=inv.id AND id=line_id;
  SELECT i.obligation_id INTO obligation FROM public.invoice_items i WHERE i.teacher_id=t AND i.invoice_id=inv.id AND i.id=coalesce(canonical_line,line_id) AND i.released_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_LINE_NOT_CURRENT' USING ERRCODE='23514'; END IF;
  allocations:=allocations||jsonb_build_array(public.ccp_coaching_allocate_receipt(payment_id,obligation,amount,gen_random_uuid(),true));
 END LOOP;
 UPDATE public.invoices SET revision=revision+1,updated_at=clock_timestamp() WHERE teacher_id=t AND id=inv.id;
 PERFORM public.ccp_coaching_capture_invoice_revision(t,inv.id,p_request);
 RETURN public.ccp_coaching_finish_command('coaching.invoice.recordPayment',p_request,h,
  jsonb_build_object('invoice',public.ccp_coaching_invoice_snapshot(t,inv.id),'payment',paid->'payment','allocations',allocations));
END;
$invoice_payment$;

REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_draft_source_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_source_calculate(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_invoice_source(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_invoice_source(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_save_invoice_draft(uuid,text,uuid,text,date,date,uuid[],jsonb,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_save_invoice_draft(uuid,text,uuid,text,date,date,uuid[],jsonb,text,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_promote_invoice_sources(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_record_invoice_payment(uuid,text,bigint,timestamptz,public.coaching_payment_method,text,text,text,jsonb,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_record_invoice_payment(uuid,text,bigint,timestamptz,public.coaching_payment_method,text,text,text,jsonb,uuid,boolean) TO authenticated;
