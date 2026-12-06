-- Invoice delivery is an approved external side effect, not a payment.
-- A draft stays private until the trusted transport records success.
CREATE TABLE public.invoice_delivery_claims (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 invoice_id uuid NOT NULL,
 recipient_contact_id uuid NOT NULL,
 recipient_revision bigint NOT NULL CHECK(recipient_revision>0),
 recipient_hash text NOT NULL CHECK(recipient_hash ~ '^[0-9a-f]{64}$'),
 document_revision bigint NOT NULL CHECK(document_revision>0),
 document_hash text NOT NULL CHECK(document_hash ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'approved' CHECK(state IN ('approved','sending','delivered','failed','uncertain','superseded')),
 request_id uuid NOT NULL,
 attempt_id uuid,
 claimed_at timestamptz,
 resolved_at timestamptz,
 transport_reference text CHECK(length(transport_reference)<=240),
 pdf_sha256 text CHECK(pdf_sha256 ~ '^[0-9a-f]{64}$'),
 pdf_base64 text CHECK(length(pdf_base64) BETWEEN 12 AND 2796204),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,teacher_id),
 UNIQUE(teacher_id,request_id),
 UNIQUE(attempt_id),
 FOREIGN KEY(invoice_id,teacher_id) REFERENCES public.invoices(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(invoice_id,document_revision,teacher_id,document_hash) REFERENCES public.invoice_document_revisions(invoice_id,revision,teacher_id,snapshot_hash) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(recipient_contact_id,teacher_id) REFERENCES public.contacts(id,teacher_id) ON DELETE RESTRICT,
 CHECK((state IN ('approved','superseded') AND attempt_id IS NULL AND claimed_at IS NULL)
  OR (state IN ('sending','delivered','failed','uncertain') AND attempt_id IS NOT NULL AND claimed_at IS NOT NULL)),
 CHECK((state IN ('delivered','failed','superseded') AND resolved_at IS NOT NULL)
  OR (state IN ('approved','sending','uncertain') AND resolved_at IS NULL)),
 CHECK((state='delivered')=(transport_reference IS NOT NULL)),
 CHECK((pdf_sha256 IS NULL)=(pdf_base64 IS NULL)),
 CHECK(state<>'delivered' OR pdf_base64 IS NOT NULL),
 CHECK(pdf_base64 IS NULL OR (state IN ('sending','uncertain','failed','delivered')
  AND octet_length(decode(pdf_base64,'base64'))<=2097152
  AND substring(decode(pdf_base64,'base64') FROM 1 FOR 5)=convert_to('%PDF-','UTF8')
  AND pdf_sha256=encode(extensions.digest(decode(pdf_base64,'base64'),'sha256'),'hex')))
);
CREATE UNIQUE INDEX invoice_delivery_one_active ON public.invoice_delivery_claims(teacher_id,invoice_id)
 WHERE state IN ('approved','sending','uncertain','delivered');
ALTER TABLE public.invoice_delivery_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoice_delivery_claims FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.invoice_delivery_claims FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
GRANT SELECT ON public.invoice_delivery_claims TO authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_delivery_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $delivery_guard$
BEGIN
 IF TG_OP='DELETE' THEN
  IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=OLD.teacher_id) OR
   public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'DELIVERY_EVIDENCE_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF (to_jsonb(NEW)-ARRAY['state','attempt_id','claimed_at','resolved_at','transport_reference','pdf_sha256','pdf_base64'])
  IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','attempt_id','claimed_at','resolved_at','transport_reference','pdf_sha256','pdf_base64'])
  OR (OLD.pdf_base64 IS NOT NULL AND (NEW.pdf_base64,NEW.pdf_sha256) IS DISTINCT FROM (OLD.pdf_base64,OLD.pdf_sha256))
  OR (OLD.pdf_base64 IS NULL AND NEW.pdf_base64 IS NOT NULL AND NOT (OLD.state='sending' AND NEW.state='sending'))
  OR NOT ((OLD.state='sending' AND NEW.state='sending' AND OLD.pdf_base64 IS NULL AND NEW.pdf_base64 IS NOT NULL
       AND (NEW.resolved_at,NEW.transport_reference) IS NOT DISTINCT FROM (OLD.resolved_at,OLD.transport_reference))
    OR (OLD.state='approved' AND NEW.state IN ('sending','superseded'))
    OR (OLD.state='sending' AND NEW.state IN ('delivered','failed','uncertain'))
    OR (OLD.state='uncertain' AND NEW.state IN ('delivered','failed')))
  OR (OLD.attempt_id IS NOT NULL AND (NEW.attempt_id,NEW.claimed_at) IS DISTINCT FROM (OLD.attempt_id,OLD.claimed_at)) THEN
  RAISE EXCEPTION 'INVALID_DELIVERY_TRANSITION' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$delivery_guard$;
CREATE TRIGGER coaching_invoice_delivery_guard BEFORE UPDATE OR DELETE ON public.invoice_delivery_claims
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_delivery_guard();

-- Contact authorization remains distinct from payer identity. Every
-- student-specific line must have current explicit messaging permission.
-- Aggregate institutional compensation/collective period lines contain no
-- pupil identities or attendance details and require the explicit
-- organization account contact, not an inferred guardian.
CREATE FUNCTION public.ccp_coaching_invoice_recipient(p_teacher uuid,p_invoice uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $invoice_recipient$
DECLARE a public.billing_accounts%ROWTYPE; c public.contacts%ROWTYPE; links jsonb; day_on date;
BEGIN
 SELECT b.* INTO a FROM public.invoices i JOIN public.billing_accounts b ON b.teacher_id=i.teacher_id AND b.id=i.billing_account_id
 WHERE i.teacher_id=p_teacher AND i.id=p_invoice AND b.status='active';
 IF NOT FOUND OR a.contact_id IS NULL THEN RAISE EXCEPTION 'EXPLICIT_INVOICE_CONTACT_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO c FROM public.contacts WHERE teacher_id=p_teacher AND id=a.contact_id AND status='active';
 IF NOT FOUND OR c.email IS NULL OR btrim(c.email) !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
  RAISE EXCEPTION 'INVOICE_CONTACT_EMAIL_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT (clock_timestamp() AT TIME ZONE coalesce((SELECT timezone FROM public.teacher_settings WHERE teacher_id=p_teacher),'UTC'))::date INTO day_on;
 IF NOT EXISTS(SELECT 1 FROM public.invoice_items i WHERE i.teacher_id=p_teacher AND i.invoice_id=p_invoice AND i.released_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.invoice_draft_sources ds WHERE ds.teacher_id=p_teacher AND ds.invoice_id=p_invoice AND ds.released_at IS NULL) THEN
  RAISE EXCEPTION 'EMPTY_INVOICE' USING ERRCODE='23514'; END IF;
 WITH learners AS (
  SELECT o.student_id FROM public.invoice_items i JOIN public.financial_obligations o ON o.teacher_id=i.teacher_id AND o.id=i.obligation_id
   WHERE i.teacher_id=p_teacher AND i.invoice_id=p_invoice AND i.released_at IS NULL
  UNION SELECT (ds.calculation->>'studentId')::uuid FROM public.invoice_draft_sources ds
   WHERE ds.teacher_id=p_teacher AND ds.invoice_id=p_invoice AND ds.released_at IS NULL
 ) SELECT coalesce(jsonb_agg(jsonb_build_object('id',sc.id,'revision',sc.revision,'studentId',sc.student_id)
  ORDER BY sc.id),'[]'::jsonb) INTO links FROM public.student_contacts sc
 WHERE sc.teacher_id=p_teacher AND sc.contact_id=c.id AND sc.may_receive_messages
  AND (sc.active_from IS NULL OR sc.active_from<=day_on) AND (sc.active_to IS NULL OR sc.active_to>=day_on)
  AND sc.student_id IN (SELECT student_id FROM learners);
 IF EXISTS(
  SELECT 1 FROM (
   SELECT o.student_id FROM public.invoice_items i JOIN public.financial_obligations o ON o.teacher_id=i.teacher_id AND o.id=i.obligation_id
    WHERE i.teacher_id=p_teacher AND i.invoice_id=p_invoice AND i.released_at IS NULL
   UNION SELECT (ds.calculation->>'studentId')::uuid FROM public.invoice_draft_sources ds
    WHERE ds.teacher_id=p_teacher AND ds.invoice_id=p_invoice AND ds.released_at IS NULL
  ) learner WHERE (learner.student_id IS NULL AND a.account_kind<>'organization')
   OR (learner.student_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(links) j WHERE j->>'studentId'=learner.student_id::text))
 ) THEN RAISE EXCEPTION 'INVOICE_RECIPIENT_SCOPE_NOT_AUTHORIZED' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('contactId',c.id,'revision',c.revision,'email',btrim(c.email),
  'locale',coalesce(c.preferred_locale,'en'),'accountId',a.id,'accountRevision',a.revision,'permissions',links);
END;
$invoice_recipient$;

CREATE FUNCTION public.ccp_coaching_delivery_fenced(p_teacher uuid,p_invoice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $delivery_fence$
 SELECT EXISTS(SELECT 1 FROM public.invoice_delivery_claims WHERE teacher_id=p_teacher AND invoice_id=p_invoice AND state IN ('sending','uncertain'))
$delivery_fence$;

CREATE FUNCTION public.ccp_coaching_invoice_delivery_fence()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $delivery_fence_trigger$
DECLARE t uuid; v_invoice_id uuid; v_obligation_id uuid;
BEGIN
 IF TG_TABLE_NAME='invoices' THEN t:=OLD.teacher_id;v_invoice_id:=OLD.id;
 ELSIF TG_TABLE_NAME='invoice_items' THEN
  IF TG_OP='INSERT' THEN t:=NEW.teacher_id;v_invoice_id:=NEW.invoice_id; ELSE t:=OLD.teacher_id;v_invoice_id:=OLD.invoice_id; END IF;
 ELSIF TG_TABLE_NAME='invoice_draft_sources' THEN
  IF TG_OP='INSERT' THEN t:=NEW.teacher_id;v_invoice_id:=NEW.invoice_id; ELSE t:=OLD.teacher_id;v_invoice_id:=OLD.invoice_id; END IF;
 ELSE
  t:=NEW.teacher_id;
  IF TG_TABLE_NAME='payment_allocations' THEN v_obligation_id:=NEW.obligation_id;
  ELSIF NEW.kind='obligation_correction' THEN v_obligation_id:=NEW.obligation_id;
  ELSIF NEW.kind='allocation_reversal' THEN SELECT a.obligation_id INTO v_obligation_id FROM public.payment_allocations a WHERE a.teacher_id=t AND a.id=NEW.allocation_id;
  END IF;
  IF v_obligation_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.invoice_items i
    WHERE i.teacher_id=t AND i.obligation_id=v_obligation_id AND i.released_at IS NULL
      AND public.ccp_coaching_delivery_fenced(t,i.invoice_id)) THEN
   RAISE EXCEPTION 'INVOICE_DELIVERY_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 END IF;
 IF v_invoice_id IS NOT NULL AND public.ccp_coaching_delivery_fenced(t,v_invoice_id) THEN
  RAISE EXCEPTION 'INVOICE_DELIVERY_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$delivery_fence_trigger$;
CREATE TRIGGER coaching_delivery_invoice_fence BEFORE UPDATE OR DELETE ON public.invoices
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_invoice_delivery_fence();
CREATE TRIGGER coaching_delivery_line_fence BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_items
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_invoice_delivery_fence();
CREATE TRIGGER coaching_delivery_source_fence BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_draft_sources
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_invoice_delivery_fence();
CREATE TRIGGER coaching_delivery_allocation_fence BEFORE INSERT ON public.payment_allocations
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_invoice_delivery_fence();
CREATE TRIGGER coaching_delivery_reversal_fence BEFORE INSERT ON public.financial_reversals
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_invoice_delivery_fence();

-- Approved revision, recipient and balance are rechecked under the owner
-- lock before the trusted sender obtains the one-use transport attempt.
CREATE FUNCTION public.ccp_coaching_claim_invoice_delivery(p_teacher uuid,p_claim uuid,p_attempt uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $claim_delivery$
DECLARE claim public.invoice_delivery_claims%ROWTYPE; snap jsonb; recipient jsonb;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_teacher IS NULL OR p_attempt IS NULL THEN
  RAISE EXCEPTION 'TRUSTED_DELIVERY_SERVICE_REQUIRED' USING ERRCODE='42501'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT * INTO claim FROM public.invoice_delivery_claims WHERE teacher_id=p_teacher AND id=p_claim;
 IF NOT FOUND OR claim.state<>'approved' THEN RAISE EXCEPTION 'DELIVERY_ALREADY_CLAIMED_OR_UNAVAILABLE' USING ERRCODE='23514'; END IF;
 snap:=public.ccp_coaching_invoice_snapshot(p_teacher,claim.invoice_id);
 recipient:=public.ccp_coaching_invoice_recipient(p_teacher,claim.invoice_id);
 IF snap->>'status'<>'draft' OR public.ccp_coaching_command_hash(snap) IS DISTINCT FROM claim.document_hash
  OR public.ccp_coaching_command_hash(recipient) IS DISTINCT FROM claim.recipient_hash THEN
  RAISE EXCEPTION 'STALE_INVOICE_DELIVERY_APPROVAL' USING ERRCODE='23514'; END IF;
 UPDATE public.invoice_delivery_claims SET state='sending',attempt_id=p_attempt,claimed_at=clock_timestamp()
 WHERE teacher_id=p_teacher AND id=p_claim RETURNING * INTO claim;
 RETURN jsonb_build_object('claimId',claim.id,'attemptId',p_attempt,'invoiceId',claim.invoice_id,'revision',claim.document_revision,
  'documentHash',claim.document_hash,'recipientHash',claim.recipient_hash,'recipient',recipient,'balance',snap->'balance');
END;
$claim_delivery$;

-- Stage exact bounded PDF bytes BEFORE invoking external transport. A crash
-- or uncertain result cannot lose the attachment required for reconciliation.
CREATE FUNCTION public.ccp_coaching_stage_invoice_pdf(
 p_teacher uuid,p_claim uuid,p_attempt uuid,p_pdf_base64 text,p_pdf_sha256 text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $stage_invoice_pdf$
DECLARE claim public.invoice_delivery_claims%ROWTYPE;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_teacher IS NULL OR p_attempt IS NULL THEN
  RAISE EXCEPTION 'TRUSTED_DELIVERY_SERVICE_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_pdf_base64 IS NULL OR length(p_pdf_base64) NOT BETWEEN 12 AND 2796204
  OR p_pdf_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' OR p_pdf_sha256 IS NULL OR p_pdf_sha256 !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'INVALID_INVOICE_PDF_EVIDENCE' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT * INTO claim FROM public.invoice_delivery_claims WHERE teacher_id=p_teacher AND id=p_claim AND attempt_id=p_attempt;
 IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_ATTEMPT_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF claim.state<>'sending' THEN RAISE EXCEPTION 'DELIVERY_NOT_SENDING' USING ERRCODE='23514'; END IF;
 IF claim.pdf_base64 IS NOT NULL THEN
  IF (claim.pdf_base64,claim.pdf_sha256) IS DISTINCT FROM (p_pdf_base64,p_pdf_sha256) THEN
   RAISE EXCEPTION 'DELIVERY_PDF_ALREADY_STAGED' USING ERRCODE='23514'; END IF;
  RETURN jsonb_build_object('claimId',claim.id,'pdfSha256',claim.pdf_sha256,'replayed',true);
 END IF;
 UPDATE public.invoice_delivery_claims SET pdf_base64=p_pdf_base64,pdf_sha256=p_pdf_sha256
 WHERE teacher_id=p_teacher AND id=p_claim;
 RETURN jsonb_build_object('claimId',claim.id,'pdfSha256',p_pdf_sha256,'replayed',false);
END;
$stage_invoice_pdf$;
REVOKE ALL ON FUNCTION public.ccp_coaching_stage_invoice_pdf(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_stage_invoice_pdf(uuid,uuid,uuid,text,text) TO service_role;

-- Only verified transport evidence changes the invoice's sent timestamp.
-- An unknown transport outcome must remain fenced, never retry blindly.
CREATE FUNCTION public.ccp_coaching_resolve_invoice_delivery(
 p_teacher uuid,p_claim uuid,p_attempt uuid,p_outcome text,p_transport_reference text,p_pdf_sha256 text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $resolve_delivery$
DECLARE claim public.invoice_delivery_claims%ROWTYPE; inv public.invoices%ROWTYPE; result jsonb;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_teacher IS NULL OR p_attempt IS NULL THEN
  RAISE EXCEPTION 'TRUSTED_DELIVERY_SERVICE_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_outcome IS NULL OR p_outcome NOT IN ('delivered','failed','uncertain')
  OR (p_outcome='delivered' AND (p_transport_reference IS NULL OR length(btrim(p_transport_reference)) NOT BETWEEN 1 AND 240))
  OR (p_outcome='delivered' AND (p_pdf_sha256 IS NULL OR p_pdf_sha256 !~ '^[0-9a-f]{64}$'))
  OR (p_outcome<>'delivered' AND (p_transport_reference IS NOT NULL OR p_pdf_sha256 IS NOT NULL)) THEN RAISE EXCEPTION 'INVALID_DELIVERY_EVIDENCE' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT * INTO claim FROM public.invoice_delivery_claims WHERE teacher_id=p_teacher AND id=p_claim AND attempt_id=p_attempt;
 IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_ATTEMPT_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF p_outcome='delivered' AND (claim.pdf_base64 IS NULL OR claim.pdf_sha256 IS DISTINCT FROM p_pdf_sha256) THEN
  RAISE EXCEPTION 'DELIVERY_PDF_NOT_STAGED_OR_MISMATCHED' USING ERRCODE='23514'; END IF;
 IF claim.state=p_outcome AND claim.transport_reference IS NOT DISTINCT FROM p_transport_reference THEN
  RETURN jsonb_build_object('claimId',claim.id,'state',claim.state,'replayed',true); END IF;
 IF claim.state NOT IN ('sending','uncertain') THEN RAISE EXCEPTION 'DELIVERY_ALREADY_RESOLVED' USING ERRCODE='23514'; END IF;
 UPDATE public.invoice_delivery_claims SET state=p_outcome,transport_reference=p_transport_reference,
  resolved_at=CASE WHEN p_outcome<>'uncertain' THEN clock_timestamp() END WHERE teacher_id=p_teacher AND id=p_claim;
 IF p_outcome='delivered' THEN
  UPDATE public.invoices SET document_status='sent',sent_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp()
   WHERE teacher_id=p_teacher AND id=claim.invoice_id AND document_status='draft' AND revision=claim.document_revision RETURNING * INTO inv;
  IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_DOCUMENT_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
  PERFORM public.ccp_coaching_capture_invoice_revision(p_teacher,inv.id,p_attempt);
 END IF;
 RETURN jsonb_build_object('claimId',claim.id,'state',p_outcome,'replayed',false);
END;
$resolve_delivery$;
REVOKE ALL ON FUNCTION public.ccp_coaching_delivery_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_recipient(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_delivery_fenced(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_delivery_fence() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_claim_invoice_delivery(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_claim_invoice_delivery(uuid,uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_resolve_invoice_delivery(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_resolve_invoice_delivery(uuid,uuid,uuid,text,text,text) TO service_role;


CREATE FUNCTION public.ccp_coaching_review_invoice_delivery(p_invoice uuid,p_include_recipient boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $review_delivery$
DECLARE t uuid:=auth.uid(); snap jsonb; recipient jsonb; pending public.invoice_draft_sources%ROWTYPE; calc jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_include_recipient IS NULL THEN RAISE EXCEPTION 'INVALID_RECIPIENT_PREVIEW' USING ERRCODE='22023'; END IF;
 snap:=public.ccp_coaching_invoice_snapshot(t,p_invoice);
 IF snap IS NULL THEN RAISE EXCEPTION 'INVOICE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF snap->>'status'<>'draft' OR public.ccp_coaching_delivery_fenced(t,p_invoice) OR public.ccp_coaching_checkout_open(t,p_invoice) THEN
  RAISE EXCEPTION 'INVOICE_DELIVERY_RECONCILIATION_REQUIRED' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.invoice_items i WHERE i.teacher_id=t AND i.invoice_id=p_invoice AND i.released_at IS NULL
  AND i.display_amount_minor IS DISTINCT FROM public.ccp_coaching_net_obligation(t,i.obligation_id)) THEN
  RAISE EXCEPTION 'INVOICE_DOCUMENT_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 FOR pending IN SELECT * FROM public.invoice_draft_sources WHERE teacher_id=t AND invoice_id=p_invoice AND released_at IS NULL LOOP
  calc:=public.ccp_coaching_invoice_source_calculate(t,pending.recipe);
  IF calc->>'previewHash' IS DISTINCT FROM pending.source_hash OR (calc->>'amountMinor')::bigint IS DISTINCT FROM pending.display_amount_minor THEN
   RAISE EXCEPTION 'STALE_INVOICE_DRAFT_SOURCE' USING ERRCODE='23514'; END IF;
 END LOOP;
 recipient:=public.ccp_coaching_invoice_recipient(t,p_invoice);
 RETURN jsonb_build_object('invoice',snap||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(snap)),
  'recipient',CASE WHEN p_include_recipient THEN recipient ELSE NULL END,
  'recipientHash',CASE WHEN p_include_recipient THEN public.ccp_coaching_command_hash(recipient) ELSE NULL END,
  'recipientCount',1);
END;
$review_delivery$;
REVOKE ALL ON FUNCTION public.ccp_coaching_review_invoice_delivery(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_review_invoice_delivery(uuid,boolean) TO authenticated;

-- Least-privilege table ACL hardening: PostgreSQL RLS does not govern TRUNCATE
-- or MAINTAIN, and cluster init grants ALL ON TABLES to anon and authenticated
-- by default. Revoke all anonymous table grants, revoke TRUNCATE/MAINTAIN/
-- REFERENCES/TRIGGER from authenticated across all public tables, and remove
-- direct authenticated privileges on service-only OAuth/receipt tables plus
-- unintended direct DML on session_notes and teachers.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON ALL TABLES IN SCHEMA public FROM PUBLIC,anon,authenticated;
REVOKE ALL ON TABLE
 public.agent_oauth_clients,
 public.agent_oauth_codes,
 public.agent_oauth_grants,
 public.agent_tool_receipts
FROM PUBLIC,anon,authenticated;
REVOKE INSERT,UPDATE,DELETE ON TABLE public.session_notes FROM PUBLIC,anon,authenticated;
REVOKE INSERT,DELETE ON TABLE public.teachers FROM PUBLIC,anon,authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLES FROM authenticated;

