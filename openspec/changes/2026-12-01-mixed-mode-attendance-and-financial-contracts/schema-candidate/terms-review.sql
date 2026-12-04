-- Explicit review of previously closed financial terms. No write to
-- existing snapshots; selecting newer terms is an independent decision.
CREATE FUNCTION public.ccp_coaching_selected_payer(
 p_teacher uuid,p_session uuid,p_student uuid,p_version uuid
) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $selected_payer$
DECLARE snap public.session_financial_terms_snapshots%ROWTYPE;
BEGIN
 SELECT * INTO snap FROM public.session_financial_terms_snapshots
 WHERE teacher_id=p_teacher AND session_id=p_session AND student_id IS NOT DISTINCT FROM p_student
 AND role=CASE WHEN p_student IS NULL THEN 'coach_earning'::public.coaching_agreement_role ELSE 'participant_charge'::public.coaching_agreement_role END
 ORDER BY review_revision DESC LIMIT 1;
 IF NOT FOUND OR snap.version_id IS DISTINCT FROM p_version OR p_version IS DISTINCT FROM public.ccp_coaching_selected_terms(p_teacher,p_session,p_student,snap.role) THEN
  RAISE EXCEPTION 'FINANCIAL_TERMS_REVIEW_REQUIRED' USING ERRCODE='23514';
 END IF;
 RETURN snap.billing_account_id;
END;
$selected_payer$;

CREATE FUNCTION public.ccp_coaching_preview_terms_review(
 p_session uuid,p_student uuid,p_role public.coaching_agreement_role
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $terms_preview$
DECLARE t uuid:=auth.uid(); s public.teaching_sessions%ROWTYPE; prior public.session_financial_terms_snapshots%ROWTYPE;
 v public.compensation_agreement_versions%ROWTYPE; next_id uuid; next_payer uuid; d date; result jsonb;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_role IS NULL OR ((p_role='coach_earning')<>(p_student IS NULL)) THEN
  RAISE EXCEPTION 'INVALID_TERMS_SCOPE' USING ERRCODE='22023'; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session;
 IF NOT FOUND OR s.status NOT IN ('completed','cancelled') THEN RAISE EXCEPTION 'FINAL_SESSION_REQUIRED' USING ERRCODE='23514'; END IF;
 d:=public.ccp_coaching_service_date(s);
 IF d IS NULL THEN RAISE EXCEPTION 'FINANCIAL_SERVICE_DATE_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO prior FROM public.session_financial_terms_snapshots WHERE teacher_id=t AND session_id=s.id
  AND student_id IS NOT DISTINCT FROM p_student AND role=p_role ORDER BY review_revision DESC LIMIT 1;
 next_id:=public.ccp_coaching_effective_occurrence_agreement(t,s.id,p_student,p_role);
 IF next_id IS NOT NULL THEN
  SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=t AND id=next_id;
  next_payer:=CASE WHEN p_role='coach_earning' THEN v.billing_account_id
   WHEN v.model='waived' THEN NULL ELSE public.ccp_coaching_resolve_participant_payer(t,v.id,p_student,d) END;
 END IF;
 IF EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=t AND f.session_id=s.id
  AND f.student_id IS NOT DISTINCT FROM p_student AND public.ccp_coaching_net_obligation(t,f.id)>0)
  OR EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=s.id
   AND (p_student IS NULL OR sp.student_id=p_student) AND sp.current_financial_decision_id IS NOT NULL) THEN
  RAISE EXCEPTION 'FINANCIAL_CORRECTION_REQUIRED_BEFORE_TERMS_REVIEW' USING ERRCODE='23514'; END IF;
 result:=jsonb_build_object('sessionId',s.id,'sessionRevision',s.updated_at,'studentId',p_student,'role',p_role,
  'serviceOn',d,'previousSnapshotId',prior.id,'previousVersionId',prior.version_id,'previousPayer',prior.billing_account_id,
  'nextRevision',coalesce(prior.review_revision,0)+1,'nextVersionId',next_id,'nextPayer',next_payer);
 RETURN result||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(result));
END;
$terms_preview$;

CREATE FUNCTION public.ccp_coaching_commit_terms_review(
 p_session uuid,p_student uuid,p_role public.coaching_agreement_role,p_expected_hash text,
 p_reason text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $terms_commit$
DECLARE t uuid:=auth.uid(); h text; replay jsonb; preview jsonb; saved public.session_financial_terms_snapshots%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_hash IS NULL OR p_expected_hash !~ '^[0-9a-f]{64}$'
  OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
  RAISE EXCEPTION 'INVALID_TERMS_REVIEW_CONFIRMATION' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'student',p_student,'role',p_role,'preview',p_expected_hash,'reason',p_reason));
 replay:=public.ccp_coaching_begin_command('coaching.terms.review',p_request,h);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 preview:=public.ccp_coaching_preview_terms_review(p_session,p_student,p_role);
 IF preview->>'previewHash' IS DISTINCT FROM p_expected_hash THEN RAISE EXCEPTION 'STALE_TERMS_REVIEW' USING ERRCODE='23514'; END IF;
 INSERT INTO public.session_financial_terms_snapshots(teacher_id,session_id,student_id,role,version_id,service_on,review_revision,request_id,reason)
 VALUES(t,p_session,p_student,p_role,(preview->>'nextVersionId')::uuid,(preview->>'serviceOn')::date,
  (preview->>'nextRevision')::bigint,p_request,btrim(p_reason)) RETURNING * INTO saved;
 RETURN public.ccp_coaching_finish_command('coaching.terms.review',p_request,h,jsonb_build_object('snapshot',to_jsonb(saved)));
END;
$terms_commit$;

REVOKE ALL ON FUNCTION public.ccp_coaching_selected_payer(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_terms_review(uuid,uuid,public.coaching_agreement_role) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_terms_review(uuid,uuid,public.coaching_agreement_role) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_commit_terms_review(uuid,uuid,public.coaching_agreement_role,text,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_commit_terms_review(uuid,uuid,public.coaching_agreement_role,text,text,uuid,boolean) TO authenticated;
