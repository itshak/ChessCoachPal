-- Credit provenance construction input. Lots are the internal breakdown
-- of a package's single entitlement ledger, not separate spendable wallets.
-- Transfers preserve the original paid/free source; a refund of a transferred
-- paid lot must first be reviewed and transferred back to its origin package.

ALTER TABLE public.credit_packages ADD CONSTRAINT credit_packages_owner_unit_key UNIQUE(id,teacher_id,unit_kind,currency);
CREATE TABLE public.credit_entitlement_lots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 package_id uuid NOT NULL,
 origin_package_id uuid NOT NULL,
 origin_lot_id uuid,
 source_lot_id uuid,
 origin_purchase_obligation_id uuid,
 created_by_adjustment_id uuid,
 kind text NOT NULL CHECK(kind IN ('initial_purchase','initial_free','manual_grant','transfer')),
 unit_kind public.coaching_credit_unit NOT NULL,
 currency text NOT NULL,
 quantity bigint NOT NULL CHECK(quantity BETWEEN 1 AND 1000000000),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 UNIQUE(id,teacher_id,package_id),
 UNIQUE(id,teacher_id,unit_kind,currency),
 FOREIGN KEY(package_id,teacher_id,unit_kind,currency) REFERENCES public.credit_packages(id,teacher_id,unit_kind,currency) ON DELETE RESTRICT,
 FOREIGN KEY(origin_package_id,teacher_id,unit_kind,currency) REFERENCES public.credit_packages(id,teacher_id,unit_kind,currency) ON DELETE RESTRICT,
 FOREIGN KEY(origin_package_id,teacher_id,origin_purchase_obligation_id) REFERENCES public.credit_packages(id,teacher_id,purchase_obligation_id) ON DELETE RESTRICT,
 FOREIGN KEY(origin_lot_id,teacher_id,unit_kind,currency) REFERENCES public.credit_entitlement_lots(id,teacher_id,unit_kind,currency) ON DELETE RESTRICT,
 FOREIGN KEY(source_lot_id,teacher_id,unit_kind,currency) REFERENCES public.credit_entitlement_lots(id,teacher_id,unit_kind,currency) ON DELETE RESTRICT,
 FOREIGN KEY(created_by_adjustment_id,teacher_id,package_id) REFERENCES public.credit_adjustment_events(id,teacher_id,package_id) ON DELETE RESTRICT,
 CHECK(
  (kind='initial_purchase' AND origin_package_id=package_id AND origin_purchase_obligation_id IS NOT NULL
    AND num_nonnulls(origin_lot_id,source_lot_id,created_by_adjustment_id)=0)
  OR (kind='initial_free' AND origin_package_id=package_id AND num_nonnulls(origin_purchase_obligation_id,origin_lot_id,source_lot_id,created_by_adjustment_id)=0)
  OR (kind='manual_grant' AND origin_package_id=package_id AND created_by_adjustment_id IS NOT NULL AND num_nonnulls(origin_purchase_obligation_id,origin_lot_id,source_lot_id)=0)
  OR (kind='transfer' AND origin_lot_id IS NOT NULL AND source_lot_id IS NOT NULL
    AND created_by_adjustment_id IS NOT NULL AND origin_lot_id<>id AND source_lot_id<>id)
 )
);
CREATE UNIQUE INDEX credit_lots_one_initial ON public.credit_entitlement_lots(teacher_id,package_id) WHERE kind IN ('initial_purchase','initial_free');
CREATE UNIQUE INDEX credit_lots_one_manual_grant ON public.credit_entitlement_lots(teacher_id,created_by_adjustment_id) WHERE kind='manual_grant';
CREATE UNIQUE INDEX credit_lots_one_transfer_source ON public.credit_entitlement_lots(teacher_id,created_by_adjustment_id,source_lot_id) WHERE kind='transfer';
CREATE INDEX credit_lots_owner_package_idx ON public.credit_entitlement_lots(teacher_id,package_id,created_at,id);
CREATE INDEX credit_lots_owner_origin_idx ON public.credit_entitlement_lots(teacher_id,origin_package_id,origin_lot_id);

CREATE TABLE public.credit_entitlement_lot_debits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
 package_id uuid NOT NULL,
 lot_id uuid NOT NULL,
 redemption_id uuid,
 adjustment_event_id uuid,
 quantity bigint NOT NULL CHECK(quantity BETWEEN 1 AND 1000000000),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,teacher_id),
 FOREIGN KEY(lot_id,teacher_id,package_id) REFERENCES public.credit_entitlement_lots(id,teacher_id,package_id) ON DELETE RESTRICT,
 FOREIGN KEY(redemption_id,teacher_id,package_id) REFERENCES public.credit_redemptions(id,teacher_id,package_id) ON DELETE RESTRICT,
 FOREIGN KEY(adjustment_event_id,teacher_id,package_id) REFERENCES public.credit_adjustment_events(id,teacher_id,package_id) ON DELETE RESTRICT,
 CHECK(num_nonnulls(redemption_id,adjustment_event_id)=1)
);
CREATE UNIQUE INDEX credit_lot_redemption_debit_once ON public.credit_entitlement_lot_debits(teacher_id,lot_id,redemption_id) WHERE redemption_id IS NOT NULL;
CREATE UNIQUE INDEX credit_lot_adjustment_debit_once ON public.credit_entitlement_lot_debits(teacher_id,lot_id,adjustment_event_id) WHERE adjustment_event_id IS NOT NULL;
CREATE INDEX credit_lot_debits_owner_lot_idx ON public.credit_entitlement_lot_debits(teacher_id,lot_id);
CREATE INDEX credit_lot_debits_owner_redemption_idx ON public.credit_entitlement_lot_debits(teacher_id,redemption_id) WHERE redemption_id IS NOT NULL;
CREATE INDEX credit_lot_debits_owner_adjustment_idx ON public.credit_entitlement_lot_debits(teacher_id,adjustment_event_id) WHERE adjustment_event_id IS NOT NULL;

CREATE FUNCTION public.ccp_coaching_lot_remaining(p_teacher uuid,p_lot uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public AS $lot_remaining$
 SELECT l.quantity-coalesce((SELECT sum(d.quantity) FROM public.credit_entitlement_lot_debits d
  WHERE d.teacher_id=l.teacher_id AND d.lot_id=l.id AND
    (d.redemption_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.credit_redemption_returns r
      WHERE r.teacher_id=d.teacher_id AND r.redemption_id=d.redemption_id))),0)::bigint
 FROM public.credit_entitlement_lots l WHERE l.teacher_id=p_teacher AND l.id=p_lot
$lot_remaining$;

CREATE FUNCTION public.ccp_coaching_validate_credit_lots(p_teacher uuid,p_package uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $lot_validate$
DECLARE p public.credit_packages%ROWTYPE; v_count bigint; v_quantity bigint;
BEGIN
 SELECT * INTO p FROM public.credit_packages WHERE id=p_package AND teacher_id=p_teacher;
 IF NOT FOUND THEN RAISE EXCEPTION 'CREDIT_PACKAGE_NOT_FOUND' USING ERRCODE='23503'; END IF;
 SELECT count(*),coalesce(sum(l.quantity),0)::bigint INTO v_count,v_quantity
 FROM public.credit_entitlement_lots l WHERE l.teacher_id=p_teacher AND l.package_id=p.id AND
  ((p.funding_policy='fully_funded' AND l.kind='initial_purchase' AND l.origin_purchase_obligation_id=p.purchase_obligation_id)
    OR (p.funding_policy='free_grant' AND l.kind='initial_free'));
 IF v_count<>1 OR v_quantity<>p.quantity THEN RAISE EXCEPTION 'CREDIT_INITIAL_LOT_MISMATCH' USING ERRCODE='23514'; END IF;

 IF EXISTS(SELECT 1 FROM public.credit_entitlement_lots l WHERE l.teacher_id=p_teacher AND l.package_id=p.id
  AND public.ccp_coaching_lot_remaining(p_teacher,l.id)<0) THEN
  RAISE EXCEPTION 'CREDIT_LOT_OVERSPENT' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.credit_redemptions r WHERE r.teacher_id=p_teacher AND r.package_id=p.id
   AND r.quantity<>coalesce((SELECT sum(d.quantity) FROM public.credit_entitlement_lot_debits d
     WHERE d.teacher_id=r.teacher_id AND d.redemption_id=r.id),0)) THEN
  RAISE EXCEPTION 'CREDIT_REDEMPTION_LOT_SUM_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.credit_adjustment_events a WHERE a.teacher_id=p_teacher AND a.package_id=p.id
   AND (
    (a.kind IN ('manual_grant','transfer_in') AND a.quantity_delta<>coalesce((SELECT sum(l.quantity) FROM public.credit_entitlement_lots l WHERE l.teacher_id=a.teacher_id AND l.created_by_adjustment_id=a.id),0))
    OR (a.kind IN ('forfeiture','refund_entitlement','transfer_out') AND -a.quantity_delta<>coalesce((SELECT sum(d.quantity) FROM public.credit_entitlement_lot_debits d WHERE d.teacher_id=a.teacher_id AND d.adjustment_event_id=a.id),0))
    OR (a.kind NOT IN ('manual_grant','transfer_in') AND EXISTS(SELECT 1 FROM public.credit_entitlement_lots l WHERE l.teacher_id=a.teacher_id AND l.created_by_adjustment_id=a.id))
    OR (a.kind NOT IN ('forfeiture','refund_entitlement','transfer_out') AND EXISTS(SELECT 1 FROM public.credit_entitlement_lot_debits d WHERE d.teacher_id=a.teacher_id AND d.adjustment_event_id=a.id))
   )) THEN RAISE EXCEPTION 'CREDIT_ADJUSTMENT_LOT_SUM_MISMATCH' USING ERRCODE='23514'; END IF;

 -- Manual grants never become paid lots. Transfer destinations must inherit
 -- the immediate source lot's original paid/free identity exactly.
 IF EXISTS(SELECT 1 FROM public.credit_entitlement_lots l
   JOIN public.credit_adjustment_events a ON a.id=l.created_by_adjustment_id AND a.teacher_id=l.teacher_id
   WHERE l.teacher_id=p_teacher AND l.package_id=p.id AND
    ((l.kind='manual_grant' AND a.kind<>'manual_grant') OR (l.kind='transfer' AND a.kind<>'transfer_in'))) THEN
  RAISE EXCEPTION 'CREDIT_LOT_EVENT_KIND_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.credit_entitlement_lots l
   JOIN public.credit_entitlement_lots src ON src.id=l.source_lot_id AND src.teacher_id=l.teacher_id
   JOIN public.credit_entitlement_lots root ON root.id=l.origin_lot_id AND root.teacher_id=l.teacher_id
   JOIN public.credit_adjustment_events incoming ON incoming.id=l.created_by_adjustment_id AND incoming.teacher_id=l.teacher_id
   LEFT JOIN public.credit_adjustment_events outgoing ON outgoing.teacher_id=incoming.teacher_id
     AND outgoing.transfer_id=incoming.transfer_id AND outgoing.kind='transfer_out'
   LEFT JOIN public.credit_entitlement_lot_debits debit ON debit.teacher_id=outgoing.teacher_id
     AND debit.adjustment_event_id=outgoing.id AND debit.lot_id=src.id
   WHERE l.teacher_id=p_teacher AND l.package_id=p.id AND l.kind='transfer' AND
     (root.origin_lot_id IS NOT NULL OR l.origin_lot_id<>coalesce(src.origin_lot_id,src.id)
      OR l.origin_package_id<>src.origin_package_id OR l.origin_package_id<>root.origin_package_id
      OR l.origin_purchase_obligation_id IS DISTINCT FROM src.origin_purchase_obligation_id
      OR l.origin_purchase_obligation_id IS DISTINCT FROM root.origin_purchase_obligation_id
      OR outgoing.package_id IS DISTINCT FROM src.package_id OR debit.quantity IS DISTINCT FROM l.quantity)) THEN
  RAISE EXCEPTION 'CREDIT_TRANSFER_PROVENANCE_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.credit_adjustment_events a
   LEFT JOIN public.credit_adjustment_events peer ON peer.teacher_id=a.teacher_id AND peer.transfer_id=a.transfer_id AND peer.kind<>a.kind
   LEFT JOIN public.credit_packages other ON other.teacher_id=peer.teacher_id AND other.id=peer.package_id
   WHERE a.teacher_id=p_teacher AND a.package_id=p.id AND a.kind IN ('transfer_out','transfer_in')
    AND (peer.id IS NULL OR peer.package_id=p.id OR peer.quantity_delta<>-a.quantity_delta
      OR (p.billing_account_id,p.workplace_id,p.unit_kind,p.currency,p.lesson_scope,p.group_id,
          p.required_duration_minutes,p.duration_basis,p.block_minutes,p.block_rounding,p.deduction_quantity)
        IS DISTINCT FROM
         (other.billing_account_id,other.workplace_id,other.unit_kind,other.currency,other.lesson_scope,other.group_id,
          other.required_duration_minutes,other.duration_basis,other.block_minutes,other.block_rounding,other.deduction_quantity))) THEN
  RAISE EXCEPTION 'CREDIT_TRANSFER_SCOPE_MISMATCH' USING ERRCODE='23514';
 END IF;
 -- A refund can debit only paid lots whose original purchase is this exact
 -- package. Cash evidence cannot be borrowed from another package.
 IF EXISTS(SELECT 1 FROM public.credit_entitlement_lot_debits d
   JOIN public.credit_adjustment_events a ON a.id=d.adjustment_event_id AND a.teacher_id=d.teacher_id
   JOIN public.credit_entitlement_lots l ON l.id=d.lot_id AND l.teacher_id=d.teacher_id
   WHERE d.teacher_id=p_teacher AND d.package_id=p.id AND a.kind='refund_entitlement'
    AND (l.origin_package_id<>p.id OR l.origin_purchase_obligation_id IS NULL
      OR l.origin_purchase_obligation_id IS DISTINCT FROM p.purchase_obligation_id)) THEN
  RAISE EXCEPTION 'CREDIT_REFUND_ORIGIN_MISMATCH' USING ERRCODE='23514';
 END IF;
 -- Each refund must be backed by a reversal of the exact funding allocation;
 -- the total linked refund cannot exceed what was unallocated from that
 -- allocation or the original paid quantity's proportional purchase value.
 IF EXISTS(SELECT 1 FROM public.credit_adjustment_events a
   JOIN public.financial_reversals r ON r.id=a.refund_reversal_id AND r.teacher_id=a.teacher_id
   WHERE a.teacher_id=p_teacher AND a.package_id=p.id AND a.kind='refund_entitlement'
   GROUP BY a.funding_allocation_id,a.teacher_id
   HAVING sum(r.amount_cents)>coalesce((SELECT sum(ar.amount_cents) FROM public.financial_reversals ar
    WHERE ar.teacher_id=a.teacher_id AND ar.kind='allocation_reversal' AND ar.allocation_id=a.funding_allocation_id),0)) THEN
  RAISE EXCEPTION 'CREDIT_REFUND_ALLOCATION_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF p.purchase_obligation_id IS NOT NULL AND EXISTS(
   SELECT 1 FROM public.credit_adjustment_events a
   JOIN public.financial_reversals r ON r.id=a.refund_reversal_id AND r.teacher_id=a.teacher_id
   JOIN public.financial_obligations f ON f.id=p.purchase_obligation_id AND f.teacher_id=p.teacher_id
   WHERE a.teacher_id=p_teacher AND a.package_id=p.id AND a.kind='refund_entitlement'
   GROUP BY f.amount_cents
   HAVING sum(r.amount_cents)>floor(f.amount_cents::numeric*sum(-a.quantity_delta)::numeric/p.quantity::numeric)) THEN
  RAISE EXCEPTION 'CREDIT_REFUND_EXCEEDS_FUNDED_QUANTITY' USING ERRCODE='23514';
 END IF;
END;
$lot_validate$;

CREATE FUNCTION public.ccp_coaching_lot_validate_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $lot_validate_trigger$
DECLARE v_package uuid; v_peer uuid;
BEGIN
 IF TG_TABLE_NAME='credit_packages' THEN v_package:=NEW.id;
 ELSIF TG_TABLE_NAME='credit_redemption_returns' THEN
  SELECT package_id INTO v_package FROM public.credit_redemptions WHERE id=NEW.redemption_id AND teacher_id=NEW.teacher_id;
 ELSE v_package:=NEW.package_id; END IF;
 PERFORM public.ccp_coaching_validate_credit_lots(NEW.teacher_id,v_package);
 IF TG_TABLE_NAME='credit_adjustment_events' THEN
  IF NEW.transfer_id IS NOT NULL THEN
   SELECT package_id INTO v_peer FROM public.credit_adjustment_events
    WHERE teacher_id=NEW.teacher_id AND transfer_id=NEW.transfer_id AND id<>NEW.id;
   IF v_peer IS NOT NULL THEN PERFORM public.ccp_coaching_validate_credit_lots(NEW.teacher_id,v_peer); END IF;
  END IF;
 END IF;
 RETURN NEW;
END;
$lot_validate_trigger$;
CREATE CONSTRAINT TRIGGER coaching_package_lots_validate AFTER INSERT ON public.credit_packages
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_lot_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_redemption_lots_validate AFTER INSERT ON public.credit_redemptions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_lot_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_return_lots_validate AFTER INSERT ON public.credit_redemption_returns
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_lot_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_adjustment_lots_validate AFTER INSERT ON public.credit_adjustment_events
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_lot_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_lot_validate AFTER INSERT ON public.credit_entitlement_lots
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_lot_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_lot_debit_validate AFTER INSERT ON public.credit_entitlement_lot_debits
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_lot_validate_trigger();
CREATE TRIGGER coaching_lot_owner_lock BEFORE INSERT ON public.credit_entitlement_lots
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_lot_debit_owner_lock BEFORE INSERT ON public.credit_entitlement_lot_debits
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();

ALTER TABLE public.credit_entitlement_lots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_entitlement_lots FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.credit_entitlement_lots FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.credit_entitlement_lots TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.credit_entitlement_lots
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.credit_entitlement_lot_debits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_entitlement_lot_debits FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.credit_entitlement_lot_debits FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.credit_entitlement_lot_debits TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.credit_entitlement_lot_debits
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();

REVOKE ALL ON FUNCTION public.ccp_coaching_lot_remaining(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_validate_credit_lots(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_lot_validate_trigger() FROM PUBLIC,anon,authenticated,service_role;
-- Still required: the complete replay-safe package, redemption, return,
-- transfer and refund RPCs, including atomic obligation/receipt correction,
-- origin-lot funding checks at spend time, and verified restoration.


-- One entitlement projection derived from the provenance lots and debits.
-- Remaining units and spendable funding are independent; eligibility dates,
-- roster, archived state and exact coverage are checked by the writer/guard.
CREATE FUNCTION public.ccp_coaching_credit_balance(p_teacher uuid,p_package uuid)
RETURNS TABLE(quantity_remaining bigint,spendable_quantity bigint,purchase_due bigint,allocated_funding bigint,fully_funded boolean,effective_expires_on date)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $credit_balance$
 SELECT coalesce(x.remaining,0)::bigint,coalesce(x.spendable,0)::bigint,
  CASE WHEN p.funding_policy='free_grant' THEN 0 ELSE public.ccp_coaching_net_obligation(p.teacher_id,p.purchase_obligation_id) END,
  CASE WHEN p.funding_policy='free_grant' THEN 0 ELSE public.ccp_coaching_obligation_allocated(p.teacher_id,p.purchase_obligation_id) END,
  CASE WHEN p.funding_policy='free_grant' THEN true ELSE coalesce(
    public.ccp_coaching_net_obligation(p.teacher_id,p.purchase_obligation_id)>0 AND
    public.ccp_coaching_obligation_allocated(p.teacher_id,p.purchase_obligation_id)>=public.ccp_coaching_net_obligation(p.teacher_id,p.purchase_obligation_id),false) END,
  CASE WHEN p.expires_on IS NULL THEN NULL ELSE greatest(p.expires_on,(SELECT max(a.new_expires_on)
    FROM public.credit_adjustment_events a WHERE a.teacher_id=p.teacher_id AND a.package_id=p.id AND a.kind='expiry_extension')) END
 FROM public.credit_packages p
 CROSS JOIN LATERAL(
  SELECT sum(public.ccp_coaching_lot_remaining(l.teacher_id,l.id)) AS remaining,
   sum(public.ccp_coaching_lot_remaining(l.teacher_id,l.id)) FILTER(WHERE l.origin_purchase_obligation_id IS NULL OR
    (public.ccp_coaching_net_obligation(l.teacher_id,l.origin_purchase_obligation_id)>0 AND
     public.ccp_coaching_obligation_allocated(l.teacher_id,l.origin_purchase_obligation_id)>=public.ccp_coaching_net_obligation(l.teacher_id,l.origin_purchase_obligation_id))) AS spendable
  FROM public.credit_entitlement_lots l WHERE l.teacher_id=p.teacher_id AND l.package_id=p.id
 ) x WHERE p.teacher_id=p_teacher AND p.id=p_package
$credit_balance$;
REVOKE ALL ON FUNCTION public.ccp_coaching_credit_balance(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
