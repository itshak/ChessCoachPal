-- Guard and projection construction inputs for the clean schema candidate.
-- Not installed independently. This file follows relations.sql in the
-- assembled fresh baseline. Public mutation RPCs, audit, erasure and
-- restore integration must be completed before candidate acceptance.

-- Serialize financially consequential operations across all source paths.
-- This is an internal helper: the outer RPC must authenticate auth.uid()
-- and the exact request before passing an owner. No caller grants.
CREATE FUNCTION public.ccp_coaching_lock_owner(p_teacher uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $owner_lock$
BEGIN
 IF p_teacher IS NULL THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_teacher::text,0));
 PERFORM 1 FROM public.teachers WHERE id=p_teacher FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_NOT_FOUND' USING ERRCODE='42501'; END IF;
END;
$owner_lock$;
REVOKE ALL ON FUNCTION public.ccp_coaching_lock_owner(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_slot_root_guard()
RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public,pg_temp AS $slot_root$
DECLARE v_root public.lesson_slots%ROWTYPE;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.teacher_id,NEW.workplace_id,NEW.student_id,NEW.group_id,NEW.series_id)
   IS DISTINCT FROM (OLD.teacher_id,OLD.workplace_id,OLD.student_id,OLD.group_id,OLD.series_id) THEN
  RAISE EXCEPTION 'SERIES_SCOPE_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF NEW.series_id=NEW.id THEN RETURN NEW; END IF;
 SELECT * INTO v_root FROM public.lesson_slots
  WHERE id=NEW.series_id AND teacher_id=NEW.teacher_id AND workplace_id=NEW.workplace_id;
 IF NOT FOUND OR v_root.series_id<>v_root.id OR
    (v_root.student_id,v_root.group_id) IS DISTINCT FROM (NEW.student_id,NEW.group_id) THEN
  RAISE EXCEPTION 'SERIES_ROOT_SCOPE_MISMATCH' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$slot_root$;
CREATE CONSTRAINT TRIGGER coaching_slot_root_guard AFTER INSERT OR UPDATE ON public.lesson_slots
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_slot_root_guard();

CREATE FUNCTION public.ccp_coaching_session_observation_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $session_observation$
DECLARE v_root public.lesson_slots%ROWTYPE; v_slot public.lesson_slots%ROWTYPE;
BEGIN
 PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=NEW.local_timezone) THEN
  RAISE EXCEPTION 'INVALID_SESSION_TIMEZONE' USING ERRCODE='22023';
 END IF;
 IF NEW.source_series_id IS NOT NULL THEN
  SELECT * INTO v_root FROM public.lesson_slots WHERE id=NEW.source_series_id
   AND teacher_id=NEW.teacher_id AND workplace_id=NEW.workplace_id;
  IF NOT FOUND OR v_root.series_id<>v_root.id OR
    (v_root.student_id,v_root.group_id) IS DISTINCT FROM (NEW.student_id,NEW.group_id) THEN
   RAISE EXCEPTION 'OCCURRENCE_SERIES_SCOPE_MISMATCH' USING ERRCODE='23514';
  END IF;
  IF NEW.slot_id IS NOT NULL THEN
   SELECT * INTO v_slot FROM public.lesson_slots WHERE id=NEW.slot_id
    AND teacher_id=NEW.teacher_id AND workplace_id=NEW.workplace_id;
   IF NOT FOUND OR v_slot.series_id<>NEW.source_series_id THEN
    RAISE EXCEPTION 'OCCURRENCE_SEGMENT_SCOPE_MISMATCH' USING ERRCODE='23514';
   END IF;
  END IF;
 END IF;
 IF TG_OP='INSERT' AND NEW.status IN ('completed','cancelled') AND NOT public.ccp_successor_recovery_active(NEW.teacher_id,'restore')
  AND public.ccp_coaching_threshold_history_fenced(NEW) THEN
  RAISE EXCEPTION 'SESSION_FINANCIAL_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.teacher_id,NEW.source_series_id,NEW.slot_occurrence_date)
     IS DISTINCT FROM (OLD.teacher_id,OLD.source_series_id,OLD.slot_occurrence_date) THEN
   RAISE EXCEPTION 'OCCURRENCE_IDENTITY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  -- Financial corrections use the reviewed reversal/reapproval path. A
  -- subsequent mutation must not silently change a posted calculation.
  IF (NEW.starts_at,NEW.duration_minutes,NEW.actual_starts_at,NEW.actual_start_origin,
      NEW.actual_duration_minutes,NEW.actual_duration_origin,NEW.status,NEW.workplace_id,
      NEW.group_id,NEW.student_id,NEW.instructor_outcome,NEW.instructor_outcome_origin,NEW.instructor_outcome_note,NEW.financial_service_date_basis)
     IS DISTINCT FROM
     (OLD.starts_at,OLD.duration_minutes,OLD.actual_starts_at,OLD.actual_start_origin,
      OLD.actual_duration_minutes,OLD.actual_duration_origin,OLD.status,OLD.workplace_id,
      OLD.group_id,OLD.student_id,OLD.instructor_outcome,OLD.instructor_outcome_origin,OLD.instructor_outcome_note,OLD.financial_service_date_basis)
    AND (public.ccp_coaching_threshold_history_fenced(OLD) OR public.ccp_coaching_threshold_history_fenced(NEW) OR EXISTS(SELECT 1 FROM public.financial_obligations f
        WHERE f.teacher_id=OLD.teacher_id AND f.session_id=OLD.id
          AND f.amount_cents>coalesce((SELECT sum(r.amount_cents) FROM public.financial_reversals r
            WHERE r.teacher_id=f.teacher_id AND r.kind='obligation_correction' AND r.obligation_id=f.id),0))
      OR EXISTS(SELECT 1 FROM public.session_participants sp
          WHERE sp.teacher_id=OLD.teacher_id AND sp.session_id=OLD.id
            AND sp.current_financial_decision_id IS NOT NULL)) THEN
   RAISE EXCEPTION 'SESSION_FINANCIAL_CORRECTION_REQUIRED' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END;
$session_observation$;
CREATE TRIGGER coaching_session_observation_guard BEFORE INSERT OR UPDATE ON public.teaching_sessions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_session_observation_guard();

CREATE FUNCTION public.ccp_coaching_attendance_observation_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $attendance_observation$
DECLARE v_session public.teaching_sessions%ROWTYPE; v_teacher uuid; v_session_id uuid; v_student_id uuid;
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 IF TG_OP='DELETE' THEN
  v_teacher:=OLD.teacher_id; v_session_id:=OLD.session_id; v_student_id:=OLD.student_id;
  -- Account erasure cascades only after the explicitly authorized owner
  -- removal. The full erasure dependency order must be reconciled separately.
  IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=v_teacher) THEN RETURN OLD; END IF;
 ELSE
  v_teacher:=NEW.teacher_id; v_session_id:=NEW.session_id; v_student_id:=NEW.student_id;
 END IF;
 PERFORM public.ccp_coaching_lock_owner(v_teacher);
 SELECT * INTO v_session FROM public.teaching_sessions
  WHERE id=v_session_id AND teacher_id=v_teacher;
 IF NOT FOUND THEN
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE='23503';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.teacher_id,NEW.session_id,NEW.student_id)
    IS DISTINCT FROM (OLD.teacher_id,OLD.session_id,OLD.student_id) THEN
  RAISE EXCEPTION 'ATTENDANCE_IDENTITY_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND
   (NEW.status,NEW.status_origin,NEW.actual_attended_minutes,NEW.duration_origin,NEW.notice_at,NEW.cancelled_by,NEW.cancel_reason,
    NEW.cancellation_policy_snapshot_origin,NEW.cancellation_window_hours_snapshot,
    NEW.cancellation_session_starts_at_snapshot,NEW.cancellation_timely_earns_makeup_snapshot,
    NEW.cancellation_late_earns_makeup_snapshot)
    IS DISTINCT FROM
   (OLD.status,OLD.status_origin,OLD.actual_attended_minutes,OLD.duration_origin,OLD.notice_at,OLD.cancelled_by,OLD.cancel_reason,
    OLD.cancellation_policy_snapshot_origin,OLD.cancellation_window_hours_snapshot,
    OLD.cancellation_session_starts_at_snapshot,OLD.cancellation_timely_earns_makeup_snapshot,
    OLD.cancellation_late_earns_makeup_snapshot)) THEN
  IF EXISTS(SELECT 1 FROM public.teaching_sessions m WHERE m.teacher_id=v_teacher
    AND m.makeup_for_session_id=v_session_id AND m.makeup_for_student_id=v_student_id) THEN
   RAISE EXCEPTION 'MAKEUP_SOURCE_ALREADY_USED' USING ERRCODE='23514';
  END IF;
  IF public.ccp_coaching_threshold_history_fenced(v_session) OR EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=v_teacher
    AND sp.session_id=v_session_id AND sp.student_id=v_student_id AND sp.current_financial_decision_id IS NOT NULL)
   OR EXISTS(SELECT 1 FROM public.financial_obligations f
     WHERE f.teacher_id=v_teacher AND f.session_id=v_session_id
       AND (f.student_id=v_student_id OR (f.student_id IS NULL AND f.kind IN ('coach_earning','adjustment')))
       AND f.amount_cents>coalesce((SELECT sum(r.amount_cents) FROM public.financial_reversals r
         WHERE r.teacher_id=f.teacher_id AND r.kind='obligation_correction' AND r.obligation_id=f.id),0)) THEN
   RAISE EXCEPTION 'ATTENDANCE_FINANCIAL_CORRECTION_REQUIRED' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$attendance_observation$;
CREATE TRIGGER coaching_attendance_observation_guard BEFORE INSERT OR UPDATE OR DELETE ON public.session_attendance
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_attendance_observation_guard();

-- Canonical net balance helpers. Invoice status is never consulted.
CREATE FUNCTION public.ccp_coaching_net_allocation(p_teacher uuid,p_allocation uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public AS $net_allocation$
 SELECT a.amount_cents-coalesce((SELECT sum(r.amount_cents) FROM public.financial_reversals r
  WHERE r.teacher_id=a.teacher_id AND r.kind='allocation_reversal' AND r.allocation_id=a.id),0)::bigint
 FROM public.payment_allocations a WHERE a.teacher_id=p_teacher AND a.id=p_allocation
$net_allocation$;
CREATE FUNCTION public.ccp_coaching_net_receipt(p_teacher uuid,p_payment uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public AS $net_receipt$
 SELECT p.amount_cents-coalesce((SELECT sum(r.amount_cents) FROM public.financial_reversals r
  WHERE r.teacher_id=p.teacher_id AND r.kind='payment_refund' AND r.received_payment_id=p.id),0)::bigint
 FROM public.received_payments p WHERE p.teacher_id=p_teacher AND p.id=p_payment
$net_receipt$;
CREATE FUNCTION public.ccp_coaching_net_obligation(p_teacher uuid,p_obligation uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public AS $net_obligation$
 SELECT f.amount_cents-coalesce((SELECT sum(r.amount_cents) FROM public.financial_reversals r
  WHERE r.teacher_id=f.teacher_id AND r.kind='obligation_correction' AND r.obligation_id=f.id),0)::bigint
 FROM public.financial_obligations f WHERE f.teacher_id=p_teacher AND f.id=p_obligation
$net_obligation$;
CREATE FUNCTION public.ccp_coaching_receipt_allocated(p_teacher uuid,p_payment uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public AS $receipt_allocated$
 SELECT coalesce(sum(public.ccp_coaching_net_allocation(p_teacher,a.id)),0)::bigint
 FROM public.payment_allocations a WHERE a.teacher_id=p_teacher AND a.received_payment_id=p_payment
$receipt_allocated$;
CREATE FUNCTION public.ccp_coaching_obligation_allocated(p_teacher uuid,p_obligation uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public AS $obligation_allocated$
 SELECT coalesce(sum(public.ccp_coaching_net_allocation(p_teacher,a.id)),0)::bigint
 FROM public.payment_allocations a WHERE a.teacher_id=p_teacher AND a.obligation_id=p_obligation
$obligation_allocated$;

CREATE FUNCTION public.ccp_coaching_allocation_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $allocation_guard$
DECLARE v_payment bigint; v_obligation bigint;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
 v_payment:=public.ccp_coaching_net_receipt(NEW.teacher_id,NEW.received_payment_id);
 v_obligation:=public.ccp_coaching_net_obligation(NEW.teacher_id,NEW.obligation_id);
 IF v_payment IS NULL OR v_obligation IS NULL THEN RAISE EXCEPTION 'FINANCIAL_SOURCE_NOT_FOUND' USING ERRCODE='23503'; END IF;
 IF NEW.amount_cents>v_payment-public.ccp_coaching_receipt_allocated(NEW.teacher_id,NEW.received_payment_id)
  OR NEW.amount_cents>v_obligation-public.ccp_coaching_obligation_allocated(NEW.teacher_id,NEW.obligation_id) THEN
  RAISE EXCEPTION 'FINANCIAL_ALLOCATION_EXCEEDS_BALANCE' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$allocation_guard$;
CREATE TRIGGER coaching_allocation_guard BEFORE INSERT ON public.payment_allocations
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_allocation_guard();

CREATE FUNCTION public.ccp_coaching_reversal_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $reversal_guard$
DECLARE v_available bigint; received timestamptz;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
 IF NEW.effective_at>clock_timestamp()+interval '5 minutes' THEN
  RAISE EXCEPTION 'FINANCIAL_EFFECTIVE_TIME_IN_FUTURE' USING ERRCODE='22023'; END IF;
 IF NEW.kind='payment_refund' THEN
  SELECT received_at INTO received FROM public.received_payments WHERE teacher_id=NEW.teacher_id AND id=NEW.received_payment_id;
  IF received IS NULL OR NEW.effective_at<received THEN
   RAISE EXCEPTION 'REFUND_PRECEDES_RECEIPT' USING ERRCODE='23514'; END IF;
 END IF;
 CASE NEW.kind
  WHEN 'allocation_reversal' THEN
   v_available:=public.ccp_coaching_net_allocation(NEW.teacher_id,NEW.allocation_id);
  WHEN 'payment_refund' THEN
   v_available:=public.ccp_coaching_net_receipt(NEW.teacher_id,NEW.received_payment_id)
     -public.ccp_coaching_receipt_allocated(NEW.teacher_id,NEW.received_payment_id);
  WHEN 'obligation_correction' THEN
   v_available:=public.ccp_coaching_net_obligation(NEW.teacher_id,NEW.obligation_id)
     -public.ccp_coaching_obligation_allocated(NEW.teacher_id,NEW.obligation_id);
  ELSE RAISE EXCEPTION 'INVALID_REVERSAL_KIND' USING ERRCODE='22023';
 END CASE;
 IF v_available IS NULL OR NEW.amount_cents>v_available THEN
  RAISE EXCEPTION 'FINANCIAL_REVERSAL_EXCEEDS_BALANCE' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$reversal_guard$;
CREATE TRIGGER coaching_reversal_guard BEFORE INSERT ON public.financial_reversals
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_reversal_guard();

-- No cash is created by a credit purchase, and no draft/sent invoice grants
-- credit. These projections are internal building blocks for the later
-- replay-safe package/settlement RPCs, which still need integration.
CREATE FUNCTION public.ccp_coaching_invoice_balance(p_teacher uuid,p_invoice uuid)
RETURNS TABLE(net_due bigint,net_allocated bigint,outstanding bigint,settled boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $invoice_balance$
 WITH values_now AS (
  SELECT coalesce(sum(public.ccp_coaching_net_obligation(i.teacher_id,item.obligation_id)),0)::bigint AS due,
   coalesce(sum(public.ccp_coaching_obligation_allocated(i.teacher_id,item.obligation_id)),0)::bigint AS allocated,
   count(item.id)>0 AS has_items
  FROM public.invoices i LEFT JOIN public.invoice_items item
   ON item.teacher_id=i.teacher_id AND item.invoice_id=i.id AND item.released_at IS NULL
  WHERE i.teacher_id=p_teacher AND i.id=p_invoice GROUP BY i.id
 )
 SELECT due,allocated,greatest(due-allocated,0),has_items AND allocated>=due FROM values_now
$invoice_balance$;

-- Immutable source events. The eventual account-erasure operation must
-- remove the owner in an explicitly reviewed transaction that respects the
-- complete dependent FK graph. Ordinary financial corrections append events.
CREATE FUNCTION public.ccp_coaching_immutable_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $immutable_guard$
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 IF TG_OP='DELETE' AND NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=OLD.teacher_id) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'COACHING_EVIDENCE_IMMUTABLE' USING ERRCODE='23514';
END;
$immutable_guard$;

-- New and replacement relations expose tenant-owned SELECT only. Public
-- mutation routines must be explicitly granted by exact signature later.
-- Do not grant service_role direct DML as a compatibility bypass.
ALTER TABLE public.lesson_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.lesson_slots FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.lesson_slots FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.lesson_slots TO authenticated,service_role;
ALTER TABLE public.teaching_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.teaching_sessions FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.teaching_sessions FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.teaching_sessions TO authenticated,service_role;
ALTER TABLE public.session_participants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.session_participants FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.session_participants FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.session_participants TO authenticated,service_role;
ALTER TABLE public.session_attendance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.session_attendance FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.session_attendance FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.session_attendance TO authenticated,service_role;
ALTER TABLE public.compensation_agreements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.compensation_agreements FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.compensation_agreements FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.compensation_agreements TO authenticated,service_role;
ALTER TABLE public.compensation_agreement_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.compensation_agreement_versions FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.compensation_agreement_versions FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.compensation_agreement_versions TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.compensation_agreement_versions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.compensation_version_closures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.compensation_version_closures FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.compensation_version_closures FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.compensation_version_closures TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.compensation_version_closures FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.compensation_agreement_components ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.compensation_agreement_components FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.compensation_agreement_components FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.compensation_agreement_components TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.compensation_agreement_components FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.compensation_revenue_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.compensation_revenue_evidence FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.compensation_revenue_evidence FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.compensation_revenue_evidence TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.compensation_revenue_evidence FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.period_liability_assessments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.period_liability_assessments FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.period_liability_assessments FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.period_liability_assessments TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.period_liability_assessments FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.financial_obligations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.financial_obligations FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.financial_obligations FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.financial_obligations TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.financial_obligations FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.received_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.received_payments FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.received_payments FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.received_payments TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.received_payments FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_allocations FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.payment_allocations FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.payment_allocations TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.payment_allocations FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.financial_reversals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.financial_reversals FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.financial_reversals FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.financial_reversals TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.financial_reversals FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.invoices FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.invoices FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.invoices TO authenticated,service_role;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.invoice_items FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.invoice_items FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.invoice_items TO authenticated,service_role;
ALTER TABLE public.participant_financial_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.participant_financial_decisions FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.participant_financial_decisions FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.participant_financial_decisions TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.participant_financial_decisions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.participant_financial_decision_reversals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.participant_financial_decision_reversals FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.participant_financial_decision_reversals FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.participant_financial_decision_reversals TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.participant_financial_decision_reversals FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.credit_packages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_packages FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.credit_packages FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.credit_packages TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.credit_packages FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.credit_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_redemptions FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.credit_redemptions FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.credit_redemptions TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.credit_redemptions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.credit_redemption_returns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_redemption_returns FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.credit_redemption_returns FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.credit_redemption_returns TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.credit_redemption_returns FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();
ALTER TABLE public.credit_adjustment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_adjustment_events FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY coaching_owner_read ON public.credit_adjustment_events FOR SELECT TO authenticated USING (teacher_id=(SELECT auth.uid()));
GRANT SELECT ON TABLE public.credit_adjustment_events TO authenticated,service_role;
CREATE TRIGGER coaching_immutable_guard BEFORE UPDATE OR DELETE ON public.credit_adjustment_events FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_immutable_guard();

REVOKE ALL ON FUNCTION public.ccp_coaching_slot_root_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_session_observation_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_attendance_observation_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_allocation_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_reversal_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_immutable_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_net_allocation(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_net_receipt(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_net_obligation(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_receipt_allocated(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_obligation_allocated(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_invoice_balance(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Integration still required: agreement version/component/scope and
-- effective-period checks; deterministic source/coverage decisions and
-- exact package funding/refund provenance across transfers; financial
-- reversal composition with entitlement returns; default resolution;
-- all narrow request/replay/audit RPCs; erasure/export/restore. The caps
-- above are deliberately not presented as complete monetary acceptance.
