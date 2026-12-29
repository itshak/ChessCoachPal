-- INACTIVE construction input; apply only after existing composed persistence inputs.
-- Exact canonical baseline, lock, and production paths unchanged. ADR-0020 governs activation.
BEGIN;
ALTER TABLE public.teaching_sessions ADD COLUMN guest_coach_per_student_policy text,
 ADD COLUMN guest_coach_per_student_reason text,
 ADD CONSTRAINT coaching_guest_compensation_policy_shape CHECK((guest_coach_per_student_policy IS NULL AND guest_coach_per_student_reason IS NULL) OR (group_id IS NOT NULL AND guest_coach_per_student_policy IS NOT NULL AND guest_coach_per_student_policy IN ('include','exclude') AND guest_coach_per_student_reason IS NOT NULL AND length(btrim(guest_coach_per_student_reason)) BETWEEN 8 AND 1000));
ALTER TABLE public.session_participants ADD COLUMN is_group_guest boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT coaching_explicit_guest_no_group_pin CHECK(NOT is_group_guest OR (group_membership_id IS NULL AND group_membership_revision IS NULL));
CREATE OR REPLACE FUNCTION public.ccp_coaching_participant_group_pin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $participant_group$
DECLARE s public.teaching_sessions%ROWTYPE; member public.group_enrollments%ROWTYPE; service_on date;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (NEW.teacher_id,NEW.session_id,NEW.student_id,NEW.group_membership_id,NEW.group_membership_revision,NEW.is_group_guest)
    IS DISTINCT FROM (OLD.teacher_id,OLD.session_id,OLD.student_id,OLD.group_membership_id,OLD.group_membership_revision,OLD.is_group_guest) THEN
   RAISE EXCEPTION 'FROZEN_GROUP_MEMBERSHIP_IMMUTABLE' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=NEW.teacher_id AND id=NEW.session_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.group_id IS NULL THEN
  IF NEW.is_group_guest OR NEW.group_membership_id IS NOT NULL OR NEW.group_membership_revision IS NOT NULL THEN RAISE EXCEPTION 'GROUP_MEMBERSHIP_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 service_on:=coalesce(s.slot_occurrence_date,(s.starts_at AT TIME ZONE s.local_timezone)::date);
 IF public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN
  -- Preserve the frozen historical identity even if a later cancellation
  -- ended the membership. Validate scope and the immutable event FK.
  IF NEW.group_membership_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.group_enrollments g WHERE g.teacher_id=NEW.teacher_id
    AND g.id=NEW.group_membership_id AND g.group_id=s.group_id
    AND g.workplace_id=s.workplace_id AND g.student_id=NEW.student_id) THEN
   RAISE EXCEPTION 'RESTORED_GROUP_MEMBERSHIP_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.is_group_guest THEN
  IF NEW.group_membership_id IS NOT NULL OR NEW.group_membership_revision IS NOT NULL OR
   NOT EXISTS(SELECT 1 FROM public.students st WHERE st.teacher_id=NEW.teacher_id AND st.id=NEW.student_id AND
    (st.archived_at IS NULL OR (s.status<>'scheduled' AND (st.archived_at AT TIME ZONE s.local_timezone)::date>service_on))) OR
   NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=NEW.teacher_id AND e.workplace_id=s.workplace_id AND e.student_id=NEW.student_id
    AND e.cancelled_at IS NULL AND NOT e.start_date_unknown AND e.starts_on<=service_on AND (e.ends_on IS NULL OR e.ends_on>=service_on)) OR
   EXISTS(SELECT 1 FROM public.group_enrollments g WHERE g.teacher_id=NEW.teacher_id AND g.group_id=s.group_id AND g.workplace_id=s.workplace_id AND g.student_id=NEW.student_id
    AND g.cancelled_at IS NULL AND (g.starts_on IS NULL OR g.starts_on<=service_on) AND (g.ends_on IS NULL OR g.ends_on>=service_on)) THEN
   RAISE EXCEPTION 'INVALID_OCCURRENCE_GUEST' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO member FROM public.group_enrollments g
 WHERE g.teacher_id=NEW.teacher_id AND g.group_id=s.group_id AND g.workplace_id=s.workplace_id
  AND g.student_id=NEW.student_id AND g.cancelled_at IS NULL
  AND (g.starts_on IS NULL OR g.starts_on<=service_on)
  AND (g.ends_on IS NULL OR g.ends_on>=service_on);
 IF NOT FOUND OR (NEW.group_membership_id IS NOT NULL AND NEW.group_membership_id<>member.id) THEN
  RAISE EXCEPTION 'GROUP_MEMBERSHIP_NOT_ELIGIBLE_ON_ORIGINAL_DATE' USING ERRCODE='23514'; END IF;
 NEW.group_membership_id:=member.id;
 NEW.group_membership_revision:=CASE WHEN member.start_date_unknown THEN NULL ELSE member.revision END;
 RETURN NEW;
END;
$participant_group$;

CREATE FUNCTION public.ccp_coaching_correct_roster_mixed(
 p_session uuid,p_student_ids uuid[],p_expected_revision timestamptz,
 p_request uuid,p_reason text,p_approved boolean,p_added_guest_ids uuid[]
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $roster_correct$
DECLARE
 t uuid:=auth.uid(); h text; prior jsonb; s public.teaching_sessions%ROWTYPE;
 before_ids uuid[]; after_ids uuid[]; removed_ids uuid[]; added_ids uuid[];
 local_day date; receipt jsonb; audit_id uuid;
 removed_marks jsonb; removed_roster jsonb;
BEGIN
 IF p_approved IS DISTINCT FROM true OR p_session IS NULL OR p_expected_revision IS NULL
  OR p_request IS NULL OR p_student_ids IS NULL OR cardinality(p_student_ids) NOT BETWEEN 1 AND 100
  OR array_position(p_student_ids,NULL) IS NOT NULL
  OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 THEN
  RAISE EXCEPTION 'ROSTER_CORRECTION_REQUIRES_APPROVAL' USING ERRCODE='22023';
 END IF;
 after_ids:=ARRAY(SELECT u.id FROM unnest(p_student_ids) AS u(id) ORDER BY u.id);
 IF cardinality(after_ids)<>(SELECT count(DISTINCT u.id) FROM unnest(after_ids) AS u(id)) THEN
  RAISE EXCEPTION 'DUPLICATE_ROSTER_STUDENT' USING ERRCODE='22023';
 END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object(
  'session',p_session,'students',to_jsonb(after_ids),'revision',p_expected_revision,'reason',btrim(p_reason)) || CASE WHEN p_added_guest_ids IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('addedGuests',to_jsonb(p_added_guest_ids)) END);
 prior:=public.ccp_coaching_begin_command('coaching.roster.correct',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.updated_at IS DISTINCT FROM p_expected_revision THEN
  RAISE EXCEPTION 'STALE_SESSION_REVISION' USING ERRCODE='23514';
 END IF;
 IF s.status NOT IN ('scheduled','completed','cancelled') THEN
  RAISE EXCEPTION 'ROSTER_CORRECTION_INVALID_SESSION' USING ERRCODE='23514';
 END IF;
 IF p_added_guest_ids IS NOT NULL AND s.student_id IS NOT NULL THEN RAISE EXCEPTION 'PRIVATE_OCCURRENCE_ROSTER_FIXED' USING ERRCODE='23514'; END IF;
 IF s.student_id IS NOT NULL AND NOT s.student_id=ANY(after_ids) THEN
  RAISE EXCEPTION 'PRIVATE_LESSON_STUDENT_REQUIRED' USING ERRCODE='23514';
 END IF;
 local_day:=coalesce(s.slot_occurrence_date,(s.starts_at AT TIME ZONE s.local_timezone)::date);
 SELECT coalesce(array_agg(student_id ORDER BY student_id),'{}'::uuid[]) INTO before_ids
 FROM public.session_participants WHERE teacher_id=t AND session_id=s.id;
 removed_ids:=ARRAY(SELECT u.id FROM unnest(before_ids) AS u(id) WHERE NOT u.id=ANY(after_ids));
 added_ids:=ARRAY(SELECT u.id FROM unnest(after_ids) AS u(id) WHERE NOT u.id=ANY(before_ids));
 IF p_added_guest_ids IS NOT NULL AND (array_position(p_added_guest_ids,NULL) IS NOT NULL OR
  cardinality(p_added_guest_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_added_guest_ids) x) OR
  NOT p_added_guest_ids<@added_ids OR (s.group_id IS NULL AND cardinality(p_added_guest_ids)>0)) THEN
  RAISE EXCEPTION 'INVALID_EXPLICIT_GUEST_ROSTER' USING ERRCODE='22023'; END IF;
 IF cardinality(removed_ids)=0 AND cardinality(added_ids)=0 THEN
  RAISE EXCEPTION 'ROSTER_UNCHANGED' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM unnest(after_ids) u(id) WHERE NOT EXISTS(SELECT 1 FROM public.students st WHERE st.teacher_id=t AND st.id=u.id)) THEN
  RAISE EXCEPTION 'ROSTER_STUDENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF EXISTS(
   SELECT 1 FROM unnest(added_ids) AS u(id)
   WHERE NOT EXISTS(SELECT 1 FROM public.students st
    WHERE st.teacher_id=t AND st.id=u.id AND (st.archived_at IS NULL OR (s.status<>'scheduled' AND (st.archived_at AT TIME ZONE s.local_timezone)::date>local_day)))
    OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e
     WHERE e.teacher_id=t AND e.workplace_id=s.workplace_id AND e.student_id=u.id
      AND e.cancelled_at IS NULL AND NOT e.start_date_unknown AND e.starts_on IS NOT NULL AND e.starts_on<=local_day
      AND (e.ends_on IS NULL OR e.ends_on>=local_day))
    OR (s.group_id IS NOT NULL AND NOT coalesce(u.id=ANY(p_added_guest_ids),false) AND NOT EXISTS(SELECT 1 FROM public.group_enrollments ge
      WHERE ge.teacher_id=t AND ge.workplace_id=s.workplace_id
       AND ge.group_id=s.group_id AND ge.student_id=u.id
       AND ge.cancelled_at IS NULL AND NOT ge.start_date_unknown AND ge.starts_on<=local_day
       AND (ge.ends_on IS NULL OR ge.ends_on>=local_day)))
 ) THEN
  RAISE EXCEPTION 'ROSTER_MEMBER_NOT_ELIGIBLE_ON_SESSION_DATE' USING ERRCODE='23514';
 END IF;
 -- Any roster change can affect instructor per-student earnings or a
 -- later threshold calculation. Preserve all posted evidence (even reversed
 -- history); this command never rewrites or implicitly reopens a settlement.
 IF public.ccp_coaching_threshold_history_fenced(s)
   OR EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=t AND f.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.credit_redemptions c WHERE c.teacher_id=t AND c.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.participant_financial_decisions p WHERE p.teacher_id=t AND p.session_id=s.id)
 THEN RAISE EXCEPTION 'ROSTER_FINANCIAL_CORRECTION_REQUIRED' USING ERRCODE='23514'; END IF;
 -- Attendance may be removed only with full audited preservation; other
 -- dependent evidence, exact agreements, and make-ups remain protected.
 IF cardinality(removed_ids)>0 AND (
   EXISTS(SELECT 1 FROM public.teaching_sessions m WHERE m.teacher_id=t AND m.makeup_for_session_id=s.id AND m.makeup_for_student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.compensation_agreements a WHERE a.teacher_id=t AND a.exact_session_id=s.id AND a.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.chess_observations o
    WHERE o.teacher_id=t AND o.session_id=s.id AND o.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.material_links m
    WHERE m.teacher_id=t AND m.session_id=s.id AND m.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.material_teaching_evidence e
    WHERE e.teacher_id=t AND e.session_id=s.id AND e.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.session_notes n
    WHERE n.teacher_id=t AND n.session_id=s.id AND n.student_id=ANY(removed_ids))
   OR EXISTS(SELECT 1 FROM public.financial_obligations f
    WHERE f.teacher_id=t AND f.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.credit_redemptions c
    WHERE c.teacher_id=t AND c.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.invoice_items i JOIN public.financial_obligations f ON f.teacher_id=i.teacher_id AND f.id=i.obligation_id
    WHERE i.teacher_id=t AND f.session_id=s.id)
   OR EXISTS(SELECT 1 FROM public.session_participants sp
    WHERE sp.teacher_id=t AND sp.session_id=s.id AND sp.student_id=ANY(removed_ids)
     AND sp.current_financial_decision_id IS NOT NULL)
 ) THEN
  RAISE EXCEPTION 'ROSTER_REMOVAL_HAS_DOMAIN_EVIDENCE' USING ERRCODE='23514';
 END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.student_id),'[]'::jsonb) INTO removed_marks FROM public.session_attendance a
  WHERE a.teacher_id=t AND a.session_id=s.id AND a.student_id=ANY(removed_ids);
 SELECT coalesce(jsonb_agg(to_jsonb(sp) ORDER BY sp.student_id),'[]'::jsonb) INTO removed_roster FROM public.session_participants sp
  WHERE sp.teacher_id=t AND sp.session_id=s.id AND sp.student_id=ANY(removed_ids);
 -- Insert audit before removal: both the historic participant and the
 -- original attendance remain reviewable, even with no current mark.
 INSERT INTO public.session_roster_corrections(
  teacher_id,session_id,request_id,previous_students,corrected_students,removed_attendance,removed_participants,reason,created_at)
 VALUES(t,s.id,p_request,to_jsonb(before_ids),to_jsonb(after_ids),removed_marks,removed_roster,btrim(p_reason),clock_timestamp())
 RETURNING id INTO audit_id;
 IF cardinality(removed_ids)>0 THEN
  DELETE FROM public.session_attendance WHERE teacher_id=t AND session_id=s.id AND student_id=ANY(removed_ids);
  DELETE FROM public.session_participants
   WHERE teacher_id=t AND session_id=s.id AND student_id=ANY(removed_ids);
 END IF;
 IF cardinality(added_ids)>0 THEN
  INSERT INTO public.session_participants(teacher_id,session_id,student_id,is_group_guest)
   SELECT t,s.id,u.id,coalesce(u.id=ANY(p_added_guest_ids),false) FROM unnest(added_ids) AS u(id) ORDER BY u.id;
 END IF;
 UPDATE public.teaching_sessions SET updated_at=clock_timestamp(),guest_coach_per_student_policy=NULL,guest_coach_per_student_reason=NULL
  WHERE teacher_id=t AND id=s.id RETURNING updated_at INTO s.updated_at;
 -- Newly added historical participants need an explicit review of terms,
 -- not retroactive pricing. Preserve earlier snapshots if re-added; append
 -- a new review only via the dedicated terms review operation.
 -- No new terms snapshot is inferred for an added learner. Native
 -- posting requires a separate explicit terms review.
 receipt:=jsonb_build_object('sessionId',s.id,'updatedAt',s.updated_at,'auditId',audit_id,
  'addedStudentIds',to_jsonb(added_ids),'removedStudentIds',to_jsonb(removed_ids)) || CASE WHEN p_added_guest_ids IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('addedGuestIds',to_jsonb(p_added_guest_ids)) END;
 RETURN public.ccp_coaching_finish_command('coaching.roster.correct',p_request,h,receipt);
END;
$roster_correct$;
REVOKE ALL ON FUNCTION public.ccp_coaching_correct_roster_mixed(uuid,uuid[],timestamptz,uuid,text,boolean,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_correct_roster_mixed(uuid,uuid[],timestamptz,uuid,text,boolean,uuid[]) TO authenticated;
-- Maintain the existing contract, receipt identity and no-guest semantics.
CREATE OR REPLACE FUNCTION public.ccp_coaching_correct_roster(p_session uuid,p_student_ids uuid[],p_expected_revision timestamptz,p_request uuid,p_reason text,p_approved boolean)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.ccp_coaching_correct_roster_mixed(p_session,p_student_ids,p_expected_revision,p_request,p_reason,p_approved,NULL)
$$;

CREATE OR REPLACE FUNCTION public.ccp_coaching_effective_occurrence_agreement(
 p_teacher uuid,p_session uuid,p_student uuid,p_role public.coaching_agreement_role
) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $effective_agreement$
DECLARE s public.teaching_sessions%ROWTYPE; d date; v_id uuid; v_count bigint;
BEGIN
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=p_teacher AND id=p_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_role='coach_earning' AND p_student IS NOT NULL THEN RAISE EXCEPTION 'COACH_SCOPE_IS_OCCURRENCE' USING ERRCODE='22023'; END IF;
 IF p_role='participant_charge' AND (p_student IS NULL OR NOT EXISTS(SELECT 1 FROM public.session_participants
   WHERE teacher_id=p_teacher AND session_id=p_session AND student_id=p_student)) THEN
  RAISE EXCEPTION 'PARTICIPANT_NOT_IN_FROZEN_ROSTER' USING ERRCODE='42501';
 END IF;
 d:=public.ccp_coaching_service_date(s);
 WITH matching AS (
  SELECT v.id,CASE WHEN a.exact_session_id IS NOT NULL THEN 500
    WHEN a.series_id IS NOT NULL THEN 400
    WHEN a.group_id IS NOT NULL THEN 300
    WHEN a.student_id IS NOT NULL THEN 200 ELSE 100 END AS priority
  FROM public.compensation_agreement_versions v JOIN public.compensation_agreements a
    ON a.teacher_id=v.teacher_id AND a.id=v.agreement_id
  LEFT JOIN public.compensation_version_closures cl ON cl.teacher_id=v.teacher_id AND cl.version_id=v.id
  WHERE v.teacher_id=p_teacher AND a.workplace_id=s.workplace_id AND a.agreement_role=p_role
    AND v.effective_from<=d AND d<=least(coalesce(v.effective_to,'infinity'::date),coalesce(cl.ends_on,'infinity'::date))
    AND (a.exact_session_id IS NULL OR a.exact_session_id=s.id)
    AND (a.series_id IS NULL OR a.series_id=s.source_series_id)
    AND (a.group_id IS NULL OR a.group_id=s.group_id)
    AND (p_role<>'participant_charge' OR NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id AND sp.student_id=p_student AND sp.is_group_guest)
      OR (a.group_id IS NULL AND a.series_id IS NULL AND a.student_id=p_student AND v.payer_mode<>'collective'))
    AND (a.student_id IS NULL OR a.student_id=CASE WHEN p_role='participant_charge' THEN p_student ELSE s.student_id END)
 ), ranked AS (SELECT id,dense_rank() OVER(ORDER BY priority DESC) AS rank FROM matching)
 SELECT count(*),(array_agg(id ORDER BY id))[1] INTO v_count,v_id FROM ranked WHERE rank=1;
 IF v_count>1 THEN RAISE EXCEPTION 'AMBIGUOUS_EFFECTIVE_AGREEMENT' USING ERRCODE='23514'; END IF;
 RETURN v_id;
END;
$effective_agreement$;
-- Guest finance retains the canonical independent payer and immutable reviewed terms; guest-only policy protects group credits and variable coach earnings.
-- Preview binds actual dated member identities and membership revisions for occurrence creation.
CREATE FUNCTION public.ccp_coaching_group_roster_preview(p_workplace uuid,p_group uuid,p_on date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE t uuid:=auth.uid(); roster jsonb;
BEGIN
 IF t IS NULL OR p_workplace IS NULL OR p_group IS NULL OR p_on IS NULL OR NOT isfinite(p_on) THEN RAISE EXCEPTION 'INVALID_GROUP_PREVIEW' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_validate_schedule_scope(t,p_workplace,NULL,p_group,p_on);
 SELECT coalesce(jsonb_agg(jsonb_build_object('studentId',g.student_id,'membershipId',g.id,'membershipRevision',g.revision,'startDateUnknown',g.start_date_unknown) ORDER BY g.student_id),'[]') INTO roster
 FROM public.group_enrollments g JOIN public.students st ON st.teacher_id=g.teacher_id AND st.id=g.student_id AND st.archived_at IS NULL
 WHERE g.teacher_id=t AND g.workplace_id=p_workplace AND g.group_id=p_group AND g.cancelled_at IS NULL
 AND (g.starts_on IS NULL OR g.starts_on<=p_on) AND (g.ends_on IS NULL OR g.ends_on>=p_on)
 AND EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=t AND e.student_id=g.student_id AND e.workplace_id=p_workplace AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<=p_on) AND (e.ends_on IS NULL OR e.ends_on>=p_on));
 RETURN jsonb_build_object('workplaceId',p_workplace,'groupId',p_group,'occurrenceDate',p_on,'members',roster,
 'rosterDigest',public.ccp_coaching_command_hash(jsonb_build_object('workplace',p_workplace,'group',p_group,'date',p_on,'members',roster)));
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_group_roster_preview(uuid,uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_group_roster_preview(uuid,uuid,date) TO authenticated;

-- Create one occurrence, then apply a reviewed roster difference inside the same transaction.
CREATE FUNCTION public.ccp_coaching_create_group_mixed(p_workplace uuid,p_group uuid,p_start timestamptz,p_title text,p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,p_duration integer,p_student_ids uuid[],p_guest_ids uuid[],p_roster_digest text,p_request uuid,p_confirmed boolean,p_note text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $$
DECLARE t uuid:=auth.uid(); w public.workplaces%ROWTYPE; s public.teaching_sessions%ROWTYPE; h text; prior jsonb; preview jsonb; member_ids uuid[]; current_ids uuid[]; actual_guest_ids uuid[]; correction jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_start IS NULL OR NOT isfinite(p_start) OR p_roster_digest IS NULL OR p_student_ids IS NULL OR p_guest_ids IS NULL OR
    cardinality(p_student_ids) NOT BETWEEN 1 AND 50 OR array_position(p_student_ids,NULL) IS NOT NULL OR array_position(p_guest_ids,NULL) IS NOT NULL OR
    cardinality(p_student_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_student_ids) x) OR cardinality(p_guest_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_guest_ids) x) THEN
  RAISE EXCEPTION 'INVALID_CONFIRMED_MIXED_ROSTER' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('workplace',p_workplace,'group',p_group,'start',p_start,'title',p_title,'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,'duration',p_duration,'students',to_jsonb(p_student_ids),'guests',to_jsonb(p_guest_ids),'rosterDigest',p_roster_digest,'note',p_note));
 prior:=public.ccp_coaching_begin_command('coaching.session.createMixedGroup',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=p_workplace AND archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'WORKPLACE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
 preview:=public.ccp_coaching_group_roster_preview(p_workplace,p_group,(p_start AT TIME ZONE w.timezone)::date);
 IF preview->>'rosterDigest' IS DISTINCT FROM p_roster_digest THEN RAISE EXCEPTION 'STALE_GROUP_ROSTER_PREVIEW' USING ERRCODE='23514'; END IF;
 member_ids:=ARRAY(SELECT (x->>'studentId')::uuid FROM jsonb_array_elements(preview->'members') x ORDER BY 1);
 actual_guest_ids:=ARRAY(SELECT x FROM unnest(p_student_ids) x WHERE NOT x=ANY(member_ids) ORDER BY 1);
 IF actual_guest_ids IS DISTINCT FROM ARRAY(SELECT x FROM unnest(p_guest_ids) x ORDER BY 1) THEN RAISE EXCEPTION 'EXPLICIT_GUEST_SET_MISMATCH' USING ERRCODE='23514'; END IF;
 -- Existing canonical creation validates time, location, duration, overlap and group scope.
 s:=public.ccp_coaching_create_schedule_session(t,p_workplace,NULL,p_group,NULL,NULL,NULL,p_start,p_title,p_location,p_duration_resolution,p_duration,p_request);
 IF p_note IS NULL OR length(p_note)>10000 THEN RAISE EXCEPTION 'INVALID_LESSON_NOTE' USING ERRCODE='22023'; END IF;
 IF p_note<>'' THEN UPDATE public.teaching_sessions SET lesson_note=p_note,updated_at=clock_timestamp() WHERE teacher_id=t AND id=s.id RETURNING * INTO s; END IF;
 current_ids:=ARRAY(SELECT student_id FROM public.session_participants WHERE teacher_id=t AND session_id=s.id ORDER BY student_id);
 IF current_ids IS DISTINCT FROM member_ids THEN RAISE EXCEPTION 'STALE_GROUP_ROSTER_PREVIEW' USING ERRCODE='23514'; END IF;
 IF current_ids IS DISTINCT FROM ARRAY(SELECT x FROM unnest(p_student_ids) x ORDER BY 1) THEN
  correction:=public.ccp_coaching_correct_roster_mixed(s.id,p_student_ids,s.updated_at,gen_random_uuid(),'Initial reviewed occurrence roster',true,p_guest_ids);
  SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=s.id;
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.session.createMixedGroup',p_request,h,jsonb_build_object('session',to_jsonb(s),'guestIds',to_jsonb(p_guest_ids),'rosterCorrection',correction));
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_create_group_mixed(uuid,uuid,timestamptz,text,public.coaching_location,public.coaching_default_resolution,integer,uuid[],uuid[],text,uuid,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_create_group_mixed(uuid,uuid,timestamptz,text,public.coaching_location,public.coaching_default_resolution,integer,uuid[],uuid[],text,uuid,boolean,text) TO authenticated;
-- Recurring override is attached to a single original occurrence key; an
-- already materialized session must be edited using its exact current revision.
CREATE FUNCTION public.ccp_coaching_materialize_group_mixed(p_series uuid,p_on date,p_slot_revision timestamptz,p_student_ids uuid[],p_guest_ids uuid[],p_roster_digest text,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $$
DECLARE t uuid:=auth.uid(); r public.lesson_slots%ROWTYPE; s public.teaching_sessions%ROWTYPE; h text; prior jsonb; preview jsonb; member_ids uuid[]; current_ids uuid[]; actual_guest_ids uuid[]; correction jsonb; receipt jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_series IS NULL OR p_on IS NULL OR NOT isfinite(p_on) OR p_slot_revision IS NULL OR p_roster_digest IS NULL OR p_student_ids IS NULL OR p_guest_ids IS NULL OR cardinality(p_student_ids) NOT BETWEEN 1 AND 50 OR array_position(p_student_ids,NULL) IS NOT NULL OR array_position(p_guest_ids,NULL) IS NOT NULL OR cardinality(p_student_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_student_ids) x) OR cardinality(p_guest_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_guest_ids) x) THEN RAISE EXCEPTION 'INVALID_CONFIRMED_MIXED_ROSTER' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('series',p_series,'date',p_on,'slotRevision',p_slot_revision,'students',to_jsonb(p_student_ids),'guests',to_jsonb(p_guest_ids),'rosterDigest',p_roster_digest));
 prior:=public.ccp_coaching_begin_command('coaching.series.materializeMixedGroup',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=p_series AND slot_occurrence_date=p_on) THEN RAISE EXCEPTION 'OCCURRENCE_ALREADY_MATERIALIZED_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO r FROM public.lesson_slots WHERE teacher_id=t AND series_id=p_series AND active AND start_date<=p_on AND (end_date IS NULL OR end_date>=p_on);
 IF NOT FOUND OR r.group_id IS NULL OR r.updated_at IS DISTINCT FROM p_slot_revision THEN RAISE EXCEPTION 'STALE_SERIES_REVISION' USING ERRCODE='23514'; END IF;
 preview:=public.ccp_coaching_group_roster_preview(r.workplace_id,r.group_id,p_on);
 IF preview->>'rosterDigest' IS DISTINCT FROM p_roster_digest THEN RAISE EXCEPTION 'STALE_GROUP_ROSTER_PREVIEW' USING ERRCODE='23514'; END IF;
 member_ids:=ARRAY(SELECT (x->>'studentId')::uuid FROM jsonb_array_elements(preview->'members') x ORDER BY 1);
 actual_guest_ids:=ARRAY(SELECT x FROM unnest(p_student_ids) x WHERE NOT x=ANY(member_ids) ORDER BY 1);
 IF actual_guest_ids IS DISTINCT FROM ARRAY(SELECT x FROM unnest(p_guest_ids) x ORDER BY 1) THEN RAISE EXCEPTION 'EXPLICIT_GUEST_SET_MISMATCH' USING ERRCODE='23514'; END IF;
 receipt:=public.ccp_coaching_materialize_occurrence(p_series,p_on,p_slot_revision,gen_random_uuid());
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=(receipt->'session'->>'id')::uuid;
 IF NOT FOUND OR (receipt->>'existing')::boolean THEN RAISE EXCEPTION 'OCCURRENCE_ALREADY_MATERIALIZED_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 current_ids:=ARRAY(SELECT student_id FROM public.session_participants WHERE teacher_id=t AND session_id=s.id ORDER BY student_id);
 IF current_ids IS DISTINCT FROM member_ids THEN RAISE EXCEPTION 'STALE_GROUP_ROSTER_PREVIEW' USING ERRCODE='23514'; END IF;
 IF current_ids IS DISTINCT FROM ARRAY(SELECT x FROM unnest(p_student_ids) x ORDER BY 1) THEN
  correction:=public.ccp_coaching_correct_roster_mixed(s.id,p_student_ids,s.updated_at,gen_random_uuid(),'Initial reviewed recurring occurrence roster',true,p_guest_ids);
  SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=s.id;
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.series.materializeMixedGroup',p_request,h,jsonb_build_object('session',to_jsonb(s),'guestIds',to_jsonb(p_guest_ids),'rosterCorrection',correction));
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_materialize_group_mixed(uuid,date,timestamptz,uuid[],uuid[],text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_materialize_group_mixed(uuid,date,timestamptz,uuid[],uuid[],text,uuid,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.ccp_coaching_calculate_occurrence(
 p_teacher uuid,p_session uuid,p_student uuid,p_role public.coaching_agreement_role,
 p_selected_extras uuid[]
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $occurrence$
DECLARE s public.teaching_sessions%ROWTYPE; v public.compensation_agreement_versions%ROWTYPE;
 snap public.session_financial_terms_snapshots%ROWTYPE; c public.compensation_agreement_components%ROWTYPE;
 att public.session_attendance%ROWTYPE; earlier record; historical_terms public.compensation_agreement_versions%ROWTYPE; historical_att public.session_attendance%ROWTYPE; eligible boolean; roster_count bigint; marked_count bigint;
 qualifying bigint; attended bigint; minutes bigint; prior_minutes bigint; prior_sessions bigint;
 remaining_minutes bigint; period_from date; selected uuid[]:=ARRAY[]::uuid[];
 payer uuid; amount numeric:=0; component_amount numeric; units bigint;
 has_guest boolean; guest_student boolean; agreement public.compensation_agreements%ROWTYPE;
 breakdown jsonb:='[]'::jsonb; evidence jsonb; prior_evidence jsonb; chosen boolean;
BEGIN
 IF p_role IS NULL OR p_selected_extras IS NULL OR array_position(p_selected_extras,NULL) IS NOT NULL
    OR cardinality(p_selected_extras)>12 OR cardinality(p_selected_extras)<>(SELECT count(DISTINCT x) FROM unnest(p_selected_extras) x)
    OR ((p_role='coach_earning')<>(p_student IS NULL)) THEN
  RAISE EXCEPTION 'INVALID_OCCURRENCE_CALCULATION' USING ERRCODE='22023';
 END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=p_teacher AND id=p_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id AND sp.student_id=p_student) THEN RAISE EXCEPTION 'PARTICIPANT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.status NOT IN ('completed','cancelled') THEN RAISE EXCEPTION 'FINAL_SESSION_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO snap FROM public.session_financial_terms_snapshots
 WHERE teacher_id=p_teacher AND session_id=s.id AND student_id IS NOT DISTINCT FROM p_student AND role=p_role
 ORDER BY review_revision DESC LIMIT 1;
 IF NOT FOUND OR snap.version_id IS NULL OR snap.service_on IS DISTINCT FROM public.ccp_coaching_service_date(s)
 OR (p_student IS NOT NULL AND EXISTS(SELECT 1 FROM public.session_roster_corrections r
  WHERE r.teacher_id=p_teacher AND r.session_id=p_session AND r.created_at>=snap.created_at
  AND r.corrected_students ? p_student::text AND NOT r.previous_students ? p_student::text)) THEN
  RAISE EXCEPTION 'FINANCIAL_TERMS_REVIEW_REQUIRED' USING ERRCODE='23514';
 END IF;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=snap.version_id;
 IF NOT FOUND OR v.agreement_role<>p_role THEN RAISE EXCEPTION 'FINANCIAL_TERMS_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id AND sp.is_group_guest),
  EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id AND sp.student_id=p_student AND sp.is_group_guest)
 INTO has_guest,guest_student;
 IF guest_student THEN
  SELECT * INTO agreement FROM public.compensation_agreements WHERE teacher_id=p_teacher AND id=v.agreement_id;
  IF NOT FOUND OR agreement.student_id IS DISTINCT FROM p_student OR agreement.group_id IS NOT NULL OR agreement.series_id IS NOT NULL OR v.payer_mode='collective' THEN
   RAISE EXCEPTION 'EXPLICIT_GUEST_TERMS_REQUIRED' USING ERRCODE='23514'; END IF;
 END IF;
 IF p_role='coach_earning' AND has_guest AND s.guest_coach_per_student_policy IS NULL AND EXISTS(SELECT 1 FROM public.compensation_agreement_components cp WHERE cp.teacher_id=p_teacher AND cp.version_id=v.id AND cp.kind='per_student') THEN
  RAISE EXCEPTION 'GUEST_COACH_PER_STUDENT_POLICY_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 IF s.group_id IS NOT NULL AND (
  p_role='participant_charge' OR EXISTS(SELECT 1 FROM public.compensation_agreement_components component
   WHERE component.teacher_id=p_teacher AND component.version_id=v.id AND component.kind='per_student'))
  AND EXISTS(SELECT 1 FROM public.session_participants sp
   LEFT JOIN public.group_enrollments g ON g.id=sp.group_membership_id AND g.teacher_id=sp.teacher_id
   WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id AND (p_student IS NULL OR sp.student_id=p_student)
    AND NOT sp.is_group_guest AND (g.id IS NULL OR g.start_date_unknown OR sp.group_membership_revision IS NULL)) THEN
  RAISE EXCEPTION 'VERIFIED_GROUP_MEMBERSHIP_REQUIRED_FOR_FINANCE' USING ERRCODE='23514'; END IF;
 IF p_role='coach_earning' THEN
  IF s.instructor_outcome_origin<>'teacher_observed' THEN
   RAISE EXCEPTION 'VERIFIED_INSTRUCTOR_OUTCOME_REQUIRED' USING ERRCODE='23514'; END IF;
  SELECT count(*),count(a.id),count(*) FILTER(WHERE public.ccp_coaching_billable_attendance(v,a,s)),
   count(*) FILTER(WHERE a.status IN ('present','late') AND public.ccp_coaching_billable_attendance(v,a,s) AND (NOT sp.is_group_guest OR s.guest_coach_per_student_policy='include')),
   jsonb_agg(jsonb_build_object('studentId',sp.student_id,'attendanceId',a.id,'revision',a.updated_at,'status',a.status,
    'billable',public.ccp_coaching_billable_attendance(v,a,s)) || CASE WHEN has_guest THEN jsonb_build_object('isGroupGuest',sp.is_group_guest,'includedInPerStudent',NOT sp.is_group_guest OR coalesce(s.guest_coach_per_student_policy='include',false)) ELSE '{}'::jsonb END ORDER BY sp.student_id)
  INTO roster_count,marked_count,qualifying,attended,evidence
  FROM public.session_participants sp LEFT JOIN public.session_attendance a
   ON a.teacher_id=sp.teacher_id AND a.session_id=sp.session_id AND a.student_id=sp.student_id
  WHERE sp.teacher_id=p_teacher AND sp.session_id=s.id;
  IF EXISTS(SELECT 1 FROM public.compensation_agreement_components cp WHERE cp.teacher_id=p_teacher AND cp.version_id=v.id AND cp.kind='per_student')
   AND (roster_count=0 OR marked_count<>roster_count OR EXISTS(
   SELECT 1 FROM public.session_attendance a WHERE a.teacher_id=p_teacher AND a.session_id=s.id
    AND a.status_origin<>'teacher_observed')) THEN
   RAISE EXCEPTION 'VERIFIED_COMPLETE_ROSTER_REQUIRED' USING ERRCODE='23514';
  END IF;
  qualifying:=CASE WHEN public.ccp_coaching_instructor_payable(v,s) THEN 1 ELSE 0 END;
  payer:=snap.billing_account_id;
 ELSE
  SELECT * INTO att FROM public.session_attendance WHERE teacher_id=p_teacher AND session_id=s.id AND student_id=p_student;
  IF NOT FOUND OR att.status_origin<>'teacher_observed' THEN
   RAISE EXCEPTION 'VERIFIED_PARTICIPANT_ATTENDANCE_REQUIRED' USING ERRCODE='23514'; END IF;
  qualifying:=CASE WHEN public.ccp_coaching_billable_attendance(v,att,s) THEN 1 ELSE 0 END;
  attended:=CASE WHEN qualifying=1 AND att.status IN ('present','late') THEN 1 ELSE 0 END;
  evidence:=jsonb_build_array(jsonb_build_object('studentId',p_student,'attendanceId',att.id,'revision',att.updated_at,
    'status',att.status,'billable',qualifying=1));
  IF v.model<>'waived' AND qualifying>0 THEN payer:=snap.billing_account_id; END IF;
 END IF;
 minutes:=CASE WHEN s.actual_duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN s.actual_duration_minutes END;
 period_from:=date_trunc('month',snap.service_on::timestamp)::date;
 FOR c IN SELECT * FROM public.compensation_agreement_components WHERE teacher_id=p_teacher AND version_id=v.id ORDER BY ordinal LOOP
  -- Period base/revenue components never generate a per-occurrence debt.
  IF c.kind IN ('fixed_period','fixed_course','revenue_share') THEN CONTINUE; END IF;
  IF c.eligibility='teacher_selected' THEN
   IF NOT c.id=ANY(p_selected_extras) THEN CONTINUE; END IF;
   selected:=array_append(selected,c.id);
  END IF;
  IF (c.kind='per_student' AND p_role='coach_earning' AND attended=0) OR (c.kind<>'per_student' AND qualifying=0) OR (p_role='participant_charge' AND qualifying=0) THEN CONTINUE; END IF;
  remaining_minutes:=CASE c.hourly_basis
   WHEN 'participant_actual' THEN CASE WHEN att.duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN att.actual_attended_minutes END
   WHEN 'contracted_duration' THEN s.duration_minutes
   ELSE minutes END; prior_minutes:=0; prior_sessions:=0; prior_evidence:='[]'::jsonb;
  IF c.eligibility IN ('after_period_minutes','after_period_sessions') THEN
   -- Count the same stable component across rate versions using each
   -- occurrence's pinned terms and reviewed financial date. Unknown
   -- evidence blocks rather than silently resetting the threshold.
   FOR earlier IN
    SELECT es.*,q.id AS terms_snapshot_id,q.version_id AS historical_version,q.service_on AS historical_day
    FROM public.teaching_sessions es
    LEFT JOIN LATERAL (SELECT x.id,x.version_id,x.service_on FROM public.session_financial_terms_snapshots x
      WHERE x.teacher_id=es.teacher_id AND x.session_id=es.id AND x.role=p_role
        AND x.student_id IS NOT DISTINCT FROM p_student ORDER BY x.review_revision DESC LIMIT 1) q ON true
    WHERE es.teacher_id=p_teacher AND es.status IN ('completed','cancelled') AND es.id<>s.id
     AND es.workplace_id=s.workplace_id
     AND coalesce(public.ccp_coaching_service_date(es),(es.starts_at AT TIME ZONE es.local_timezone)::date) BETWEEN period_from AND snap.service_on
     AND (coalesce(public.ccp_coaching_service_date(es),(es.starts_at AT TIME ZONE es.local_timezone)::date),
       coalesce(es.actual_starts_at,es.starts_at),es.id)<(snap.service_on,coalesce(s.actual_starts_at,s.starts_at),s.id)
     AND (p_student IS NULL OR EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=es.id AND sp.student_id=p_student))
     AND EXISTS(SELECT 1 FROM public.compensation_agreement_components hc WHERE hc.teacher_id=p_teacher
       AND hc.component_key=c.component_key AND hc.version_id=coalesce(q.version_id,public.ccp_coaching_effective_occurrence_agreement(p_teacher,es.id,p_student,p_role)))
    ORDER BY coalesce(public.ccp_coaching_service_date(es),(es.starts_at AT TIME ZONE es.local_timezone)::date),coalesce(es.actual_starts_at,es.starts_at),es.id
   LOOP
    IF earlier.terms_snapshot_id IS NULL OR earlier.historical_version IS NULL OR
     earlier.historical_day IS DISTINCT FROM public.ccp_coaching_service_date(jsonb_populate_record(NULL::public.teaching_sessions,to_jsonb(earlier))) THEN
     RAISE EXCEPTION 'THRESHOLD_REQUIRES_REVIEWED_HISTORICAL_TERMS' USING ERRCODE='23514'; END IF;
    SELECT * INTO historical_terms FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=earlier.historical_version;
    IF p_role='coach_earning' THEN
     IF earlier.instructor_outcome_origin<>'teacher_observed' THEN
      RAISE EXCEPTION 'THRESHOLD_REQUIRES_VERIFIED_INSTRUCTOR_HISTORY' USING ERRCODE='23514'; END IF;
     eligible:=public.ccp_coaching_instructor_payable(historical_terms,jsonb_populate_record(NULL::public.teaching_sessions,to_jsonb(earlier)));
    ELSE
     SELECT * INTO historical_att FROM public.session_attendance WHERE teacher_id=p_teacher AND session_id=earlier.id AND student_id=p_student;
     IF NOT FOUND OR historical_att.status_origin<>'teacher_observed' THEN
      RAISE EXCEPTION 'THRESHOLD_REQUIRES_VERIFIED_HISTORY' USING ERRCODE='23514'; END IF;
     eligible:=public.ccp_coaching_billable_attendance(historical_terms,historical_att,jsonb_populate_record(NULL::public.teaching_sessions,to_jsonb(earlier)));
    END IF;
    prior_evidence:=prior_evidence||jsonb_build_array(jsonb_build_object('sessionId',earlier.id,'revision',earlier.updated_at,
     'termsSnapshotId',earlier.terms_snapshot_id,'versionId',earlier.historical_version,'serviceOn',earlier.historical_day,
     'eligible',eligible,'actualMinutes',earlier.actual_duration_minutes));
    IF NOT eligible THEN CONTINUE; END IF;
    prior_sessions:=prior_sessions+1;
    IF c.eligibility='after_period_minutes' THEN
     IF earlier.actual_duration_minutes IS NULL OR earlier.actual_duration_origin NOT IN ('teacher_observed','teacher_confirmed_planned') THEN
      RAISE EXCEPTION 'THRESHOLD_REQUIRES_VERIFIED_DURATION' USING ERRCODE='23514'; END IF;
     prior_minutes:=prior_minutes+earlier.actual_duration_minutes;
    END IF;
   END LOOP;
   IF c.eligibility='after_period_sessions' AND prior_sessions<c.threshold_quantity THEN CONTINUE; END IF;
   IF c.eligibility='after_period_minutes' THEN
    IF minutes IS NULL THEN RAISE EXCEPTION 'VERIFIED_DURATION_REQUIRED' USING ERRCODE='23514'; END IF;
    remaining_minutes:=greatest(0,minutes-greatest(0,c.threshold_quantity-prior_minutes));
    IF remaining_minutes=0 THEN CONTINUE; END IF;
   END IF;
  END IF;
  IF c.kind='hourly' THEN
   IF remaining_minutes IS NULL THEN RAISE EXCEPTION 'VERIFIED_DURATION_REQUIRED' USING ERRCODE='23514'; END IF;
   units:=remaining_minutes; component_amount:=c.amount_minor::numeric*units/60;
  ELSIF c.kind='per_student' THEN
   units:=attended;component_amount:=c.amount_minor::numeric*units;
  ELSE
   units:=1;component_amount:=c.amount_minor;
  END IF;
  amount:=amount+component_amount;
  breakdown:=breakdown||jsonb_build_array(jsonb_build_object('componentId',c.id,'componentKey',c.component_key,'kind',c.kind,'eligibility',c.eligibility,
   'units',units,'hourlyBasis',c.hourly_basis,'rateMinor',c.amount_minor,'unroundedMinor',component_amount,'priorMinutes',prior_minutes,
   'priorSessions',prior_sessions,'thresholdPeriodStart',CASE WHEN c.threshold_quantity IS NOT NULL THEN period_from END,'thresholdEvidence',prior_evidence));
 END LOOP;
 IF cardinality(selected)<>cardinality(p_selected_extras) THEN RAISE EXCEPTION 'INVALID_EXPLICIT_EXTRA_SELECTION' USING ERRCODE='23514'; END IF;
 IF round(amount)>1000000000 THEN RAISE EXCEPTION 'AMOUNT_OUT_OF_RANGE' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('format',1,'sessionId',s.id,'sessionRevision',s.updated_at,'studentId',p_student,
  'role',p_role,'termsSnapshotId',snap.id,'versionId',v.id,'model',v.model,'workplaceId',s.workplace_id,
  'accountId',payer,'currency',v.currency,'serviceOn',snap.service_on,'billable',qualifying>0,
  'actualMinutes',minutes,'instructorOutcome',s.instructor_outcome,'instructorOutcomeOrigin',s.instructor_outcome_origin,
  'instructorOutcomeRecordedAt',s.instructor_outcome_recorded_at,'financialServiceDateBasis',s.financial_service_date_basis,'attendance',evidence,'components',breakdown,'amountMinor',round(amount)::bigint) || CASE WHEN p_role='coach_earning' AND has_guest THEN jsonb_build_object('guestPerStudentPolicy',s.guest_coach_per_student_policy) ELSE '{}'::jsonb END;
END;
$occurrence$;

CREATE OR REPLACE FUNCTION public.ccp_coaching_calculate_coverage(
 p_teacher uuid,p_session uuid,p_student uuid,p_package uuid,p_period_obligation uuid,
 p_selected_extras uuid[],p_allow_residual boolean,p_package_portions jsonb DEFAULT NULL,p_requested_quantity bigint DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $coverage$
DECLARE calculation jsonb; s public.teaching_sessions%ROWTYPE; a public.session_attendance%ROWTYPE;
 v public.compensation_agreement_versions%ROWTYPE; p public.credit_packages%ROWTYPE; f public.financial_obligations%ROWTYPE;
 b record; day_on date; units bigint; due bigint; minutes integer; total bigint; residual bigint:=0;
 attended boolean; group_lesson boolean; guest_student boolean; account uuid; required_units bigint;
BEGIN
 IF p_package_portions IS NOT NULL AND p_package_portions<>'null'::jsonb THEN
  IF p_package IS NOT NULL OR p_period_obligation IS NOT NULL OR p_requested_quantity IS NOT NULL THEN
   RAISE EXCEPTION 'EXPLICIT_COVERAGE_SOURCE_REQUIRED' USING ERRCODE='22023'; END IF;
  RETURN public.ccp_coaching_calculate_package_portions(p_teacher,p_session,p_student,p_selected_extras,p_allow_residual,p_package_portions);
 END IF;
 IF p_requested_quantity IS NOT NULL AND (p_package IS NULL OR p_requested_quantity NOT BETWEEN 1 AND 1000000000) THEN
  RAISE EXCEPTION 'INVALID_PACKAGE_PORTION_QUANTITY' USING ERRCODE='22023'; END IF;
 IF p_student IS NULL OR p_allow_residual IS NULL OR num_nonnulls(p_package,p_period_obligation)<>1 THEN
  RAISE EXCEPTION 'EXPLICIT_COVERAGE_SOURCE_REQUIRED' USING ERRCODE='22023'; END IF;
 calculation:=public.ccp_coaching_calculate_occurrence(p_teacher,p_session,p_student,'participant_charge',p_selected_extras);
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=p_teacher AND id=p_session;
 SELECT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=p_teacher AND sp.session_id=p_session AND sp.student_id=p_student AND sp.is_group_guest) INTO guest_student;
 SELECT * INTO a FROM public.session_attendance WHERE teacher_id=p_teacher AND session_id=p_session AND student_id=p_student;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=p_teacher AND id=(calculation->>'versionId')::uuid;
 day_on:=(calculation->>'serviceOn')::date; total:=(calculation->>'amountMinor')::bigint;
 account:=public.ccp_coaching_selected_payer(p_teacher,p_session,p_student,v.id);
 IF account IS NULL THEN RAISE EXCEPTION 'EXPLICIT_PAYER_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 IF p_period_obligation IS NOT NULL THEN
  IF v.model NOT IN ('monthly','term','custom_fixed') OR p_allow_residual THEN
   RAISE EXCEPTION 'PERIOD_COVERAGE_REQUIRES_NO_ADDITIONAL_CHARGE' USING ERRCODE='23514'; END IF;
  SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=p_teacher AND id=p_period_obligation;
  IF NOT FOUND OR f.kind<>'participant_period' OR NOT public.ccp_coaching_period_covers_version(f,v.id,day_on) OR f.billing_account_id IS DISTINCT FROM account
   OR (guest_student AND f.group_id IS NOT NULL)
   OR f.currency<>v.currency OR f.workplace_id<>s.workplace_id OR day_on NOT BETWEEN f.period_start AND f.period_end
   OR NOT ((f.student_id IS NOT NULL AND f.student_id=p_student) OR (f.group_id IS NOT NULL AND f.group_id=s.group_id))
   OR public.ccp_coaching_net_obligation(p_teacher,f.id)<=0 THEN
   RAISE EXCEPTION 'PERIOD_COVERAGE_SOURCE_MISMATCH' USING ERRCODE='23514'; END IF;
  RETURN calculation||jsonb_build_object('coverage',CASE WHEN total>0 THEN 'included_period_addon' ELSE 'included_period' END,'periodObligationId',f.id,
   'periodSourceHash',f.source_hash,'periodNetDue',public.ccp_coaching_net_obligation(p_teacher,f.id),'accountId',account,'residualMinor',total);
 END IF;
 IF v.model<>'prepaid' OR (calculation->>'billable')::boolean IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'PREPAID_BILLABLE_SERVICE_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT * INTO p FROM public.credit_packages WHERE teacher_id=p_teacher AND id=p_package;
 group_lesson:=s.group_id IS NOT NULL OR s.roster_mode='ad_hoc';
 IF NOT FOUND OR (p.student_id,p.workplace_id,p.billing_account_id,p.currency) IS DISTINCT FROM (p_student,s.workplace_id,account,v.currency)
  OR (guest_student AND (p.group_id IS NOT NULL OR p.lesson_scope='group' OR p.unit_kind='group_seat'))
  OR (p.lesson_scope='private' AND group_lesson) OR (p.lesson_scope='group' AND NOT group_lesson)
  OR (p.group_id IS NOT NULL AND p.group_id IS DISTINCT FROM s.group_id)
  OR NOT EXISTS(SELECT 1 FROM public.students st WHERE st.teacher_id=p_teacher AND st.id=p_student AND st.archived_at IS NULL)
  OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=p_teacher AND e.student_id=p_student AND e.workplace_id=s.workplace_id
    AND e.cancelled_at IS NULL AND NOT e.start_date_unknown AND e.starts_on<=day_on AND (e.ends_on IS NULL OR e.ends_on>=day_on)) THEN
  RAISE EXCEPTION 'CREDIT_PACKAGE_NOT_ELIGIBLE' USING ERRCODE='23514'; END IF;
 SELECT * INTO b FROM public.ccp_coaching_credit_balance(p_teacher,p.id);
 IF day_on<p.starts_on OR (b.effective_expires_on IS NOT NULL AND day_on>b.effective_expires_on) OR
  (s.makeup_for_session_id IS NOT NULL AND NOT p.consume_makeup) THEN
  RAISE EXCEPTION 'CREDIT_PACKAGE_NOT_ELIGIBLE' USING ERRCODE='23514'; END IF;
 attended:=a.status IN ('present','late');
 IF NOT coalesce(CASE a.status WHEN 'present' THEN true WHEN 'late' THEN true WHEN 'absent' THEN p.consume_no_show
  WHEN 'student_cancelled' THEN CASE WHEN a.cancellation_was_timely_snapshot THEN p.consume_timely_cancel
   WHEN a.cancellation_was_timely_snapshot IS FALSE THEN p.consume_late_cancel ELSE false END
  WHEN 'teacher_cancelled' THEN p.consume_teacher_cancel ELSE false END,false) THEN
  RAISE EXCEPTION 'CREDIT_DEDUCTION_NOT_APPROVED' USING ERRCODE='23514'; END IF;
 IF p.duration_basis IS NOT NULL THEN
  minutes:=CASE WHEN NOT attended OR p.duration_basis='contracted_duration' THEN s.duration_minutes
   WHEN p.duration_basis='instructor_actual' AND s.actual_duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN s.actual_duration_minutes
   WHEN p.duration_basis='participant_actual' AND a.duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN a.actual_attended_minutes END;
  IF minutes IS NULL OR minutes<=0 OR (p.required_duration_minutes IS NOT NULL AND p.required_duration_minutes<>minutes) THEN
   RAISE EXCEPTION 'CREDIT_DURATION_BASIS_UNAVAILABLE' USING ERRCODE='23514'; END IF;
 END IF;
 IF p.unit_kind='monetary_minor_unit' THEN
  IF total<=0 THEN RAISE EXCEPTION 'MONETARY_CREDIT_REQUIRES_PRICE' USING ERRCODE='23514'; END IF;
  units:=coalesce(p_requested_quantity,least(total,b.spendable_quantity));
  IF units>total THEN RAISE EXCEPTION 'PACKAGE_PORTION_EXCEEDS_SERVICE' USING ERRCODE='23514'; END IF;
  residual:=total-units;
  IF residual>0 AND NOT p_allow_residual AND p_requested_quantity IS NULL THEN RAISE EXCEPTION 'RESIDUAL_CHARGE_REQUIRES_APPROVAL' USING ERRCODE='23514'; END IF;
 ELSIF NOT attended THEN units:=p.cancellation_deduction_quantity;
 ELSIF p.unit_kind='duration_block' THEN
  IF p.block_rounding='exact' AND mod(minutes,p.block_minutes)<>0 THEN RAISE EXCEPTION 'CREDIT_DURATION_BLOCK_MISMATCH' USING ERRCODE='23514'; END IF;
  units:=CASE WHEN p.block_rounding='round_up' THEN (minutes+p.block_minutes-1)/p.block_minutes ELSE minutes/p.block_minutes END;
 ELSE units:=p.deduction_quantity;
 END IF;
 required_units:=CASE WHEN p.unit_kind='monetary_minor_unit' THEN total ELSE units END;
 IF p_requested_quantity IS NOT NULL THEN
  IF required_units IS NULL OR p_requested_quantity>required_units THEN RAISE EXCEPTION 'PACKAGE_PORTION_EXCEEDS_SERVICE' USING ERRCODE='23514'; END IF;
  units:=p_requested_quantity;
 END IF;
 IF units IS NULL OR units<=0 OR units>b.spendable_quantity THEN RAISE EXCEPTION 'INSUFFICIENT_ELIGIBLE_CREDIT_UNITS' USING ERRCODE='23514'; END IF;
 RETURN calculation||jsonb_build_object('coverage',CASE WHEN residual>0 THEN 'prepaid_residual' ELSE 'prepaid' END,
  'packageId',p.id,'unitKind',p.unit_kind,'quantity',units,'balance',b.quantity_remaining,'spendable',b.spendable_quantity,
  'expiry',b.effective_expires_on,'accountId',account,'durationBasisMinutes',minutes,
  'requiredQuantity',required_units,'coverageRule',jsonb_build_object('unitKind',p.unit_kind,'deductionQuantity',p.deduction_quantity,
   'blockMinutes',p.block_minutes,'rounding',p.block_rounding,'durationBasis',p.duration_basis,
   'requiredDurationMinutes',p.required_duration_minutes,'cancellationQuantity',p.cancellation_deduction_quantity,
   'attended',attended,'durationBasisMinutes',minutes),
  'coveredMinor',CASE WHEN p.unit_kind='monetary_minor_unit' THEN units END,'residualMinor',residual);
END;
$coverage$;

CREATE OR REPLACE FUNCTION public.ccp_coaching_validate_new_redemption()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $redemption_validate$
DECLARE p public.credit_packages%ROWTYPE; s public.teaching_sessions%ROWTYPE;
 a public.session_attendance%ROWTYPE; d public.participant_financial_decisions%ROWTYPE;
 v public.compensation_agreement_versions%ROWTYPE; v_day date; v_expiry date;
 v_minutes integer; v_quantity bigint; v_attended boolean; v_group boolean; v_allowed boolean;
BEGIN
 IF public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN
  IF NOT EXISTS(SELECT 1 FROM public.credit_packages restored_package
   JOIN public.teaching_sessions restored_session ON restored_session.teacher_id=restored_package.teacher_id AND restored_session.workplace_id=restored_package.workplace_id
   JOIN public.participant_financial_decisions restored_decision ON restored_decision.teacher_id=restored_session.teacher_id AND restored_decision.session_id=restored_session.id AND restored_decision.student_id=restored_package.student_id
   WHERE restored_package.teacher_id=NEW.teacher_id AND restored_package.id=NEW.package_id AND restored_session.id=NEW.session_id
    AND restored_package.student_id=NEW.student_id AND restored_decision.id=NEW.decision_id) THEN
   RAISE EXCEPTION 'RESTORED_REDEMPTION_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO p FROM public.credit_packages WHERE teacher_id=NEW.teacher_id AND id=NEW.package_id;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=NEW.teacher_id AND id=NEW.session_id;
 SELECT * INTO a FROM public.session_attendance WHERE teacher_id=NEW.teacher_id AND session_id=s.id AND student_id=NEW.student_id;
 IF NOT FOUND OR a.status_origin<>'teacher_observed' OR a.cancellation_policy_snapshot_origin='restored_unverified' THEN
  RAISE EXCEPTION 'REDEMPTION_REQUIRES_VERIFIED_ATTENDANCE' USING ERRCODE='23514';
 END IF;
 SELECT * INTO d FROM public.participant_financial_decisions WHERE teacher_id=NEW.teacher_id AND id=NEW.decision_id;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=NEW.teacher_id AND id=d.agreement_version_id;
 v_day:=public.ccp_coaching_service_date(s);
 v_group:=s.group_id IS NOT NULL OR s.roster_mode='ad_hoc';
 IF s.status NOT IN ('completed','cancelled') OR v.model<>'prepaid' OR p.workplace_id<>s.workplace_id OR
    p.student_id<>NEW.student_id OR p.currency<>v.currency OR p.billing_account_id IS DISTINCT FROM
      public.ccp_coaching_selected_payer(NEW.teacher_id,s.id,NEW.student_id,v.id) OR
    (p.lesson_scope='private' AND v_group) OR (p.lesson_scope='group' AND NOT v_group) OR
    (p.group_id IS NOT NULL AND p.group_id IS DISTINCT FROM s.group_id) OR
    (EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=NEW.teacher_id AND sp.session_id=NEW.session_id AND sp.student_id=NEW.student_id AND sp.is_group_guest) AND (p.group_id IS NOT NULL OR p.lesson_scope='group' OR p.unit_kind='group_seat')) OR
    NOT EXISTS(SELECT 1 FROM public.students st WHERE st.id=NEW.student_id AND st.teacher_id=NEW.teacher_id AND st.archived_at IS NULL) OR
    NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=NEW.teacher_id
      AND e.student_id=NEW.student_id AND e.workplace_id=s.workplace_id AND e.cancelled_at IS NULL
      AND NOT e.start_date_unknown AND e.starts_on<=v_day AND (e.ends_on IS NULL OR e.ends_on>=v_day)) THEN
  RAISE EXCEPTION 'CREDIT_PACKAGE_NOT_ELIGIBLE' USING ERRCODE='23514';
 END IF;
 SELECT CASE WHEN p.expires_on IS NULL THEN NULL ELSE greatest(p.expires_on,max(e.new_expires_on)) END
 INTO v_expiry FROM public.credit_adjustment_events e WHERE e.teacher_id=p.teacher_id AND e.package_id=p.id AND e.kind='expiry_extension';
 IF v_day<p.starts_on OR (v_expiry IS NOT NULL AND v_day>v_expiry) THEN
  RAISE EXCEPTION 'CREDIT_PACKAGE_DATE_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF s.makeup_for_session_id IS NOT NULL AND NOT (p.consume_makeup AND v.bill_makeup) THEN
  RAISE EXCEPTION 'MAKEUP_CREDIT_DEDUCTION_NOT_APPROVED' USING ERRCODE='23514';
 END IF;
 v_attended:=a.status IN ('present','late');
 v_allowed:=CASE a.status
  WHEN 'present' THEN v.bill_attended AND s.status='completed'
  WHEN 'late' THEN v.bill_attended AND s.status='completed'
  WHEN 'absent' THEN p.consume_no_show AND v.bill_no_show
  WHEN 'student_cancelled' THEN CASE
    WHEN a.cancellation_was_timely_snapshot IS TRUE THEN p.consume_timely_cancel AND v.bill_timely_student_cancel
    WHEN a.cancellation_was_timely_snapshot IS FALSE THEN p.consume_late_cancel AND v.bill_late_student_cancel
    ELSE false END
  WHEN 'teacher_cancelled' THEN p.consume_teacher_cancel AND v.bill_teacher_cancel
  ELSE false END;
 IF NOT coalesce(v_allowed,false) THEN RAISE EXCEPTION 'CREDIT_DEDUCTION_NOT_APPROVED' USING ERRCODE='23514'; END IF;
 IF p.duration_basis IS NOT NULL THEN
  v_minutes:=CASE
   WHEN NOT v_attended OR p.duration_basis='contracted_duration' THEN s.duration_minutes
   WHEN p.duration_basis='instructor_actual' AND s.actual_duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN s.actual_duration_minutes
   WHEN p.duration_basis='participant_actual' AND a.duration_origin IN ('teacher_observed','teacher_confirmed_planned') THEN a.actual_attended_minutes
   ELSE NULL END;
  IF v_minutes IS NULL OR v_minutes<=0 OR (p.required_duration_minutes IS NOT NULL AND p.required_duration_minutes<>v_minutes) THEN
   RAISE EXCEPTION 'CREDIT_DURATION_BASIS_UNAVAILABLE' USING ERRCODE='23514';
  END IF;
 END IF;
 IF p.unit_kind='monetary_minor_unit' THEN
  IF d.service_amount_minor IS NULL OR NEW.quantity>d.service_amount_minor THEN RAISE EXCEPTION 'MONETARY_CREDIT_AMOUNT_MISMATCH' USING ERRCODE='23514'; END IF;
  v_quantity:=NEW.covered_amount_minor;
 ELSIF NOT v_attended THEN v_quantity:=p.cancellation_deduction_quantity;
 ELSIF p.unit_kind='duration_block' THEN
  IF p.block_rounding='exact' AND mod(v_minutes,p.block_minutes)<>0 THEN RAISE EXCEPTION 'CREDIT_DURATION_BLOCK_MISMATCH' USING ERRCODE='23514'; END IF;
  v_quantity:=CASE WHEN p.block_rounding='round_up' THEN (v_minutes+p.block_minutes-1)/p.block_minutes ELSE v_minutes/p.block_minutes END;
 ELSE v_quantity:=p.deduction_quantity;
 END IF;
 IF v_quantity IS NULL OR v_quantity<=0 OR NEW.quantity>v_quantity OR
  (jsonb_typeof(d.calculation_snapshot->'packagePortions') IS DISTINCT FROM 'array' AND NEW.quantity IS DISTINCT FROM v_quantity) OR
  (jsonb_typeof(d.calculation_snapshot->'packagePortions')='array' AND p.unit_kind<>'monetary_minor_unit' AND
   v_quantity IS DISTINCT FROM (d.calculation_snapshot->>'requiredQuantity')::bigint) THEN
  RAISE EXCEPTION 'CREDIT_DEDUCTION_QUANTITY_MISMATCH' USING ERRCODE='23514';
 END IF;
 -- Every consumed paid lot must have fully funded its original purchase.
 -- An explicit free/manual grant has no purchase obligation. A sent
 -- invoice, a transfer or an arbitrary receipt never grants funding.
 IF EXISTS(SELECT 1 FROM public.credit_entitlement_lot_debits b
   JOIN public.credit_entitlement_lots l ON l.id=b.lot_id AND l.teacher_id=b.teacher_id
   WHERE b.teacher_id=NEW.teacher_id AND b.redemption_id=NEW.id AND l.origin_purchase_obligation_id IS NOT NULL
     AND NOT coalesce(public.ccp_coaching_net_obligation(l.teacher_id,l.origin_purchase_obligation_id)>0
      AND public.ccp_coaching_obligation_allocated(l.teacher_id,l.origin_purchase_obligation_id)>=
          public.ccp_coaching_net_obligation(l.teacher_id,l.origin_purchase_obligation_id),false)) THEN
  RAISE EXCEPTION 'CREDIT_ORIGINAL_PURCHASE_NOT_FUNDED' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$redemption_validate$;

CREATE OR REPLACE FUNCTION public.ccp_coaching_record_revenue_evidence(
 p_component uuid,p_start date,p_end date,p_allocation uuid,p_external_reference text,
 p_amount_minor bigint,p_note text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $revenue_evidence$
DECLARE t uuid:=auth.uid(); h text; prior jsonb;
 c public.compensation_agreement_components%ROWTYPE; v public.compensation_agreement_versions%ROWTYPE;
 a public.compensation_agreements%ROWTYPE; f public.financial_obligations%ROWTYPE;
 alloc public.payment_allocations%ROWTYPE; cash public.received_payments%ROWTYPE;
 w public.workplaces%ROWTYPE; evidence public.compensation_revenue_evidence%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_component IS NULL OR p_amount_minor IS NULL OR p_amount_minor NOT BETWEEN 0 AND 1000000000
  OR p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 3 AND 1000 OR num_nonnulls(p_allocation,p_external_reference)<>1 THEN
  RAISE EXCEPTION 'INVALID_REVENUE_EVIDENCE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('component',p_component,'start',p_start,'end',p_end,
  'allocation',p_allocation,'externalReference',p_external_reference,'amount',p_amount_minor,'note',p_note));
 prior:=public.ccp_coaching_begin_command('coaching.revenue.recordEvidence',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO c FROM public.compensation_agreement_components WHERE teacher_id=t AND id=p_component;
 IF NOT FOUND OR c.kind<>'revenue_share' THEN RAISE EXCEPTION 'REVENUE_COMPONENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE teacher_id=t AND id=c.version_id;
 SELECT * INTO a FROM public.compensation_agreements WHERE teacher_id=t AND id=v.agreement_id;
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=v.workplace_id;
 PERFORM public.ccp_coaching_validate_period(t,v.id,p_start,p_end);
 IF EXISTS(SELECT 1 FROM public.financial_obligations o WHERE o.teacher_id=t AND o.agreement_version_id=v.id
  AND o.kind='period_compensation' AND o.period_start=p_start AND o.period_end=p_end AND public.ccp_coaching_net_obligation(t,o.id)>0) THEN
  RAISE EXCEPTION 'REVENUE_PERIOD_ALREADY_POSTED' USING ERRCODE='23514'; END IF;
 IF c.revenue_basis='allocated_native_receipts' THEN
  SELECT * INTO alloc FROM public.payment_allocations WHERE teacher_id=t AND id=p_allocation;
  IF NOT FOUND THEN RAISE EXCEPTION 'REVENUE_ALLOCATION_NOT_OWNED' USING ERRCODE='42501'; END IF;
  SELECT * INTO f FROM public.financial_obligations WHERE teacher_id=t AND id=alloc.obligation_id;
  SELECT * INTO cash FROM public.received_payments WHERE teacher_id=t AND id=alloc.received_payment_id;
  -- Only independently owed participant receipts, never the coach's own
  -- compensation or a salary, may be used as native revenue evidence.
  IF p_external_reference IS NOT NULL OR alloc.currency<>v.currency OR f.workplace_id<>v.workplace_id
   OR f.kind NOT IN ('participant_charge','participant_period','package_purchase')
   OR (cash.received_at AT TIME ZONE w.timezone)::date NOT BETWEEN p_start AND p_end
   OR p_amount_minor IS DISTINCT FROM public.ccp_coaching_net_allocation(t,alloc.id)
   OR (a.student_id IS NOT NULL AND f.student_id IS DISTINCT FROM a.student_id)
   OR ((a.group_id IS NOT NULL OR a.series_id IS NOT NULL) AND EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=f.session_id AND sp.student_id=f.student_id AND sp.is_group_guest))
   OR (a.group_id IS NOT NULL AND NOT (f.group_id IS NOT DISTINCT FROM a.group_id OR EXISTS(
      SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=t AND s.id=f.session_id AND s.group_id=a.group_id)))
   OR (a.series_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=t AND s.id=f.session_id AND s.source_series_id=a.series_id)) THEN
   RAISE EXCEPTION 'REVENUE_ALLOCATION_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
 ELSE
  IF p_allocation IS NOT NULL OR p_external_reference IS NULL OR length(btrim(p_external_reference)) NOT BETWEEN 1 AND 240 THEN
   RAISE EXCEPTION 'VERIFIED_EXTERNAL_REVENUE_REQUIRED' USING ERRCODE='23514'; END IF;
 END IF;
 INSERT INTO public.compensation_revenue_evidence(teacher_id,component_id,period_start,period_end,currency,basis,
   allocation_id,external_reference,verified_amount_minor,verification_note,request_id)
 VALUES(t,c.id,p_start,p_end,v.currency,c.revenue_basis,p_allocation,p_external_reference,p_amount_minor,p_note,p_request)
 RETURNING * INTO evidence;
 RETURN public.ccp_coaching_finish_command('coaching.revenue.recordEvidence',p_request,h,jsonb_build_object('evidence',to_jsonb(evidence)));
END;
$revenue_evidence$;

-- Explicit review of guest inclusion in variable instructor compensation. A
-- fixed fee remains per occurrence; no policy is required for fixed terms.
CREATE FUNCTION public.ccp_coaching_review_guest_compensation(p_session uuid,p_expected_revision timestamptz,p_policy text,p_reason text,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE t uuid:=auth.uid(); s public.teaching_sessions%ROWTYPE; h text; prior jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_policy IS NULL OR p_policy NOT IN ('include','exclude') OR p_expected_revision IS NULL OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 THEN RAISE EXCEPTION 'GUEST_COMPENSATION_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('session',p_session,'revision',p_expected_revision,'policy',p_policy,'reason',btrim(p_reason)));
 prior:=public.ccp_coaching_begin_command('coaching.session.reviewGuestCompensation',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.updated_at IS DISTINCT FROM p_expected_revision OR s.group_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=s.id AND sp.is_group_guest) THEN RAISE EXCEPTION 'GUEST_COMPENSATION_REVIEW_STALE' USING ERRCODE='23514'; END IF;
 IF public.ccp_coaching_threshold_history_fenced(s) OR EXISTS(SELECT 1 FROM public.financial_obligations f WHERE f.teacher_id=t AND f.session_id=s.id) OR EXISTS(SELECT 1 FROM public.participant_financial_decisions d WHERE d.teacher_id=t AND d.session_id=s.id) OR EXISTS(SELECT 1 FROM public.credit_redemptions c WHERE c.teacher_id=t AND c.session_id=s.id) THEN RAISE EXCEPTION 'GUEST_COMPENSATION_POSTED_EVIDENCE_FENCED' USING ERRCODE='23514'; END IF;
 UPDATE public.teaching_sessions SET guest_coach_per_student_policy=p_policy,guest_coach_per_student_reason=btrim(p_reason),updated_at=clock_timestamp() WHERE teacher_id=t AND id=s.id RETURNING * INTO s;
 RETURN public.ccp_coaching_finish_command('coaching.session.reviewGuestCompensation',p_request,h,jsonb_build_object('sessionId',s.id,'updatedAt',s.updated_at,'policy',p_policy,'reason',btrim(p_reason)));
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_review_guest_compensation(uuid,timestamptz,text,text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_review_guest_compensation(uuid,timestamptz,text,text,uuid,boolean) TO authenticated;

COMMIT;
