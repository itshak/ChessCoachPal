-- Invoice document revision history and issue/void contracts. No amount
-- supplied by a browser is a financial obligation. A line references the
-- one posted native obligation and copies only its display evidence.
ALTER TABLE public.invoice_items DROP CONSTRAINT invoice_items_invoice_id_obligation_id_key;

CREATE TABLE public.invoice_document_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 invoice_id uuid NOT NULL,
 revision bigint NOT NULL CHECK(revision>=1),
 document_status text NOT NULL CHECK(document_status IN ('draft','sent','void')),
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 snapshot_hash text NOT NULL CHECK(snapshot_hash ~ '^[0-9a-f]{64}$'),
 render_payload jsonb NOT NULL CHECK(jsonb_typeof(render_payload)='object'),
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,teacher_id),
 UNIQUE(invoice_id,revision),
 UNIQUE(invoice_id,revision,teacher_id,snapshot_hash),
 UNIQUE(teacher_id,request_id),
 FOREIGN KEY(invoice_id,teacher_id) REFERENCES public.invoices(id,teacher_id) ON DELETE RESTRICT
);
ALTER TABLE public.invoice_document_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoice_document_revisions FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.invoice_document_revisions FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
GRANT SELECT ON public.invoice_document_revisions TO authenticated,service_role;
CREATE TRIGGER coaching_invoice_revision_immutable BEFORE UPDATE OR DELETE ON public.invoice_document_revisions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();

CREATE FUNCTION public.ccp_coaching_invoice_line_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $line_immutable$
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 IF TG_OP='DELETE' THEN
  IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=OLD.teacher_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'INVOICE_LINE_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF OLD.released_at IS NOT NULL OR NEW.released_at IS NULL OR
  (to_jsonb(NEW)-'released_at') IS DISTINCT FROM (to_jsonb(OLD)-'released_at') THEN
  RAISE EXCEPTION 'INVOICE_LINE_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$line_immutable$;
CREATE TRIGGER coaching_invoice_line_immutable BEFORE UPDATE OR DELETE ON public.invoice_items
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_invoice_line_immutable();

-- Rendering evidence is explicit and excludes provider credentials, email
-- addresses and unrelated teacher settings. A delivered claim refers to
-- the immutable approved revision, never to the mutable current balance.
CREATE FUNCTION public.ccp_coaching_invoice_render_payload(p_teacher uuid,p_invoice uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public SET TimeZone='UTC' AS $render_payload$
 SELECT coalesce(
  (SELECT r.render_payload FROM public.invoice_delivery_claims c JOIN public.invoice_document_revisions r
    ON r.teacher_id=c.teacher_id AND r.invoice_id=c.invoice_id AND r.revision=c.document_revision AND r.snapshot_hash=c.document_hash
    WHERE c.teacher_id=i.teacher_id AND c.invoice_id=i.id AND c.state='delivered'),
  jsonb_build_object('format',1,'businessName',coalesce(s.business_name,''),'familyName',b.display_name,
   'locale',CASE WHEN c.preferred_locale IN ('en','he','ru') THEN c.preferred_locale ELSE 'en' END,
   'issueOn',(statement_timestamp() AT TIME ZONE coalesce(s.timezone,'America/Chicago'))::date,
   'currency',i.currency,'currencyExponent',public.ccp_currency_exponent(i.currency),
   'paymentInstructions',coalesce(s.payment_instructions,''),'paymentProvider',coalesce(s.payment_provider,'manual'),
   'paymentQrCode',CASE WHEN coalesce(s.payment_provider,'manual')='manual' THEN s.payment_qr_code END))
 FROM public.invoices i JOIN public.billing_accounts b ON b.teacher_id=i.teacher_id AND b.id=i.billing_account_id
 LEFT JOIN public.contacts c ON c.teacher_id=b.teacher_id AND c.id=b.contact_id
 LEFT JOIN public.teacher_settings s ON s.teacher_id=i.teacher_id
 WHERE i.teacher_id=p_teacher AND i.id=p_invoice
$render_payload$;
REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_render_payload(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_invoice_snapshot(p_teacher uuid,p_invoice uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public SET TimeZone='UTC' AS $invoice_snapshot$
 SELECT jsonb_build_object('format',1,'invoiceId',i.id,'accountId',i.billing_account_id,'currency',i.currency,
  'periodStart',i.period_start,'periodEnd',i.period_end,'status',i.document_status,'revision',i.revision,'notes',i.notes,
  'sentAt',i.sent_at,'voidedAt',i.voided_at,'balance',to_jsonb(b),
  'renderHash',public.ccp_coaching_command_hash(public.ccp_coaching_invoice_render_payload(i.teacher_id,i.id)),
  'pendingSources',coalesce((SELECT jsonb_agg(jsonb_build_object('lineId',d.id,'sourceKey',d.source_key,
   'recipe',d.recipe,'calculation',d.calculation,'previewHash',d.source_hash,'displayMinor',d.display_amount_minor)
   ORDER BY d.sort_order,d.id) FROM public.invoice_draft_sources d WHERE d.teacher_id=i.teacher_id AND d.invoice_id=i.id AND d.released_at IS NULL),'[]'::jsonb),
  'previewTotalMinor',b.net_due+coalesce((SELECT sum(d.display_amount_minor) FROM public.invoice_draft_sources d
   WHERE d.teacher_id=i.teacher_id AND d.invoice_id=i.id AND d.released_at IS NULL),0),
  'previewOutstandingMinor',b.outstanding+coalesce((SELECT sum(d.display_amount_minor) FROM public.invoice_draft_sources d
   WHERE d.teacher_id=i.teacher_id AND d.invoice_id=i.id AND d.released_at IS NULL),0),
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('lineId',l.id,'obligationId',l.obligation_id,
   'description',l.description,'displayMinor',l.display_amount_minor,'sourceHash',f.source_hash,
   'netDue',public.ccp_coaching_net_obligation(l.teacher_id,l.obligation_id),
   'netAllocated',public.ccp_coaching_obligation_allocated(l.teacher_id,l.obligation_id)) ORDER BY l.sort_order,l.id)
   FROM public.invoice_items l JOIN public.financial_obligations f ON f.teacher_id=l.teacher_id AND f.id=l.obligation_id
   WHERE l.teacher_id=i.teacher_id AND l.invoice_id=i.id AND l.released_at IS NULL),'[]'::jsonb))
 FROM public.invoices i CROSS JOIN LATERAL public.ccp_coaching_invoice_balance(i.teacher_id,i.id) b
 WHERE i.teacher_id=p_teacher AND i.id=p_invoice
$invoice_snapshot$;

CREATE FUNCTION public.ccp_coaching_capture_invoice_revision(p_teacher uuid,p_invoice uuid,p_request uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $capture_invoice$
DECLARE snap jsonb; saved uuid; render jsonb;
BEGIN
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 snap:=public.ccp_coaching_invoice_snapshot(p_teacher,p_invoice);
 IF snap IS NULL THEN RAISE EXCEPTION 'INVOICE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 render:=public.ccp_coaching_invoice_render_payload(p_teacher,p_invoice);
 IF public.ccp_coaching_command_hash(render) IS DISTINCT FROM snap->>'renderHash' THEN
  RAISE EXCEPTION 'INVOICE_RENDER_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 INSERT INTO public.invoice_document_revisions(teacher_id,invoice_id,revision,document_status,snapshot,snapshot_hash,render_payload,request_id)
 VALUES(p_teacher,p_invoice,(snap->>'revision')::bigint,snap->>'status',snap,public.ccp_coaching_command_hash(snap),render,p_request)
 RETURNING id INTO saved;
 RETURN saved;
END;
$capture_invoice$;

CREATE FUNCTION public.ccp_coaching_preview_invoice(p_invoice uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $invoice_preview$
DECLARE snap jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 snap:=public.ccp_coaching_invoice_snapshot(auth.uid(),p_invoice);
 IF snap IS NULL THEN RAISE EXCEPTION 'INVOICE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 RETURN snap||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(snap));
END;
$invoice_preview$;

CREATE FUNCTION public.ccp_coaching_revise_invoice(
 p_invoice uuid,p_expected_hash text,p_obligations uuid[],p_notes text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $revise_invoice$
DECLARE t uuid:=auth.uid(); h text; replay jsonb; inv public.invoices%ROWTYPE; f public.financial_obligations%ROWTYPE;
 snap jsonb; o uuid; net bigint; n integer:=0;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_hash IS NULL OR p_expected_hash !~ '^[0-9a-f]{64}$'
  OR p_obligations IS NULL OR cardinality(p_obligations) NOT BETWEEN 1 AND 500 OR array_position(p_obligations,NULL) IS NOT NULL
  OR cardinality(p_obligations)<>(SELECT count(DISTINCT x) FROM unnest(p_obligations) x) OR p_notes IS NULL OR length(p_notes)>5000 THEN
  RAISE EXCEPTION 'INVALID_INVOICE_REVISION' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('invoice',p_invoice,'preview',p_expected_hash,'obligations',p_obligations,'notes',p_notes));
 replay:=public.ccp_coaching_begin_command('coaching.invoice.revise',p_request,h);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 SELECT * INTO inv FROM public.invoices WHERE teacher_id=t AND id=p_invoice;
 IF NOT FOUND OR inv.document_status<>'draft' OR public.ccp_coaching_checkout_open(t,p_invoice)
  OR EXISTS(SELECT 1 FROM public.invoice_draft_sources WHERE teacher_id=t AND invoice_id=p_invoice AND released_at IS NULL) THEN
  RAISE EXCEPTION 'INVOICE_NOT_EDITABLE' USING ERRCODE='23514'; END IF;
 snap:=public.ccp_coaching_invoice_snapshot(t,p_invoice);
 IF public.ccp_coaching_command_hash(snap) IS DISTINCT FROM p_expected_hash THEN RAISE EXCEPTION 'STALE_INVOICE_PREVIEW' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.invoice_items item WHERE item.teacher_id=t AND item.invoice_id=p_invoice AND item.released_at IS NULL
   AND NOT item.obligation_id=ANY(p_obligations) AND public.ccp_coaching_obligation_allocated(t,item.obligation_id)>0) THEN
  RAISE EXCEPTION 'PAID_OBLIGATION_CANNOT_BE_REMOVED' USING ERRCODE='23514'; END IF;
 UPDATE public.invoice_items SET released_at=clock_timestamp() WHERE teacher_id=t AND invoice_id=p_invoice AND released_at IS NULL;
 FOREACH o IN ARRAY p_obligations LOOP
  SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=t AND id=o AND billing_account_id=inv.billing_account_id AND currency=inv.currency;
  IF NOT FOUND OR f.period_start<inv.period_start OR f.period_end>inv.period_end THEN
   RAISE EXCEPTION 'INVOICE_OBLIGATION_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
  net:=public.ccp_coaching_net_obligation(t,o);
  IF net IS NULL OR net<=0 THEN RAISE EXCEPTION 'INVOICE_OBLIGATION_NOT_PAYABLE' USING ERRCODE='23514'; END IF;
  n:=n+1;
  INSERT INTO public.invoice_items(teacher_id,invoice_id,obligation_id,billing_account_id,currency,description,display_amount_minor,sort_order)
   VALUES(t,inv.id,f.id,inv.billing_account_id,inv.currency,f.kind::text||' · '||f.period_start::text||
    CASE WHEN f.period_end<>f.period_start THEN ' – '||f.period_end::text ELSE '' END,net,n);
 END LOOP;
 UPDATE public.invoices SET notes=p_notes,revision=revision+1,updated_at=clock_timestamp() WHERE teacher_id=t AND id=inv.id;
 PERFORM public.ccp_coaching_capture_invoice_revision(t,inv.id,p_request);
 RETURN public.ccp_coaching_finish_command('coaching.invoice.revise',p_request,h,public.ccp_coaching_invoice_snapshot(t,inv.id));
END;
$revise_invoice$;

-- Approve delivery of the reviewed document and exact current balances.
-- The trusted transport claim rechecks the recipient and only verified
-- completion sets sent_at. Approval itself remains private.
CREATE FUNCTION public.ccp_coaching_issue_invoice(
 p_invoice uuid,p_expected_hash text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $issue_invoice$
DECLARE t uuid:=auth.uid(); h text; replay jsonb; inv public.invoices%ROWTYPE; snap jsonb;
 recipient jsonb; claim public.invoice_delivery_claims%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_hash IS NULL OR p_expected_hash !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'INVALID_INVOICE_ISSUE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('invoice',p_invoice,'preview',p_expected_hash));
 replay:=public.ccp_coaching_begin_command('coaching.invoice.issue',p_request,h);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 SELECT * INTO inv FROM public.invoices WHERE teacher_id=t AND id=p_invoice;
 IF NOT FOUND OR inv.document_status<>'draft' THEN RAISE EXCEPTION 'INVOICE_NOT_ISSUABLE' USING ERRCODE='23514'; END IF;
 snap:=public.ccp_coaching_invoice_snapshot(t,p_invoice);
 IF public.ccp_coaching_command_hash(snap) IS DISTINCT FROM p_expected_hash THEN RAISE EXCEPTION 'STALE_INVOICE_PREVIEW' USING ERRCODE='23514'; END IF;
 PERFORM public.ccp_coaching_promote_invoice_sources(t,inv.id);
 snap:=public.ccp_coaching_invoice_snapshot(t,inv.id);
 IF jsonb_array_length(snap->'items')=0 OR EXISTS(SELECT 1 FROM public.invoice_items item
  WHERE item.teacher_id=t AND item.invoice_id=p_invoice AND item.released_at IS NULL
  AND item.display_amount_minor IS DISTINCT FROM public.ccp_coaching_net_obligation(t,item.obligation_id)) THEN
  RAISE EXCEPTION 'INVOICE_DOCUMENT_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 recipient:=public.ccp_coaching_invoice_recipient(t,inv.id);
 IF public.ccp_coaching_delivery_fenced(t,inv.id) THEN RAISE EXCEPTION 'INVOICE_DELIVERY_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 UPDATE public.invoice_delivery_claims SET state='superseded',resolved_at=clock_timestamp()
 WHERE teacher_id=t AND invoice_id=inv.id AND state='approved';
 UPDATE public.invoices SET revision=revision+1,updated_at=clock_timestamp() WHERE teacher_id=t AND id=inv.id RETURNING * INTO inv;
 PERFORM public.ccp_coaching_capture_invoice_revision(t,inv.id,p_request);
 snap:=public.ccp_coaching_invoice_snapshot(t,inv.id);
 INSERT INTO public.invoice_delivery_claims(teacher_id,invoice_id,recipient_contact_id,recipient_revision,recipient_hash,document_revision,document_hash,request_id)
 VALUES(t,inv.id,(recipient->>'contactId')::uuid,(recipient->>'revision')::bigint,public.ccp_coaching_command_hash(recipient),
  inv.revision,public.ccp_coaching_command_hash(snap),p_request) RETURNING * INTO claim;
 RETURN public.ccp_coaching_finish_command('coaching.invoice.issue',p_request,h,jsonb_build_object('invoice',snap,'deliveryClaimId',claim.id,'deliveryState',claim.state));
END;
$issue_invoice$;

REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_line_immutable() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_capture_invoice_revision(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_invoice(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_invoice(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_revise_invoice(uuid,text,uuid[],text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_revise_invoice(uuid,text,uuid[],text,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_issue_invoice(uuid,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_issue_invoice(uuid,text,uuid,boolean) TO authenticated;
