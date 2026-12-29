-- INACTIVE construction input; apply only after existing composed persistence inputs.
-- Exact canonical baseline, lock, and production paths unchanged. ADR-0020 governs activation.
BEGIN;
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
 UPDATE public.teaching_sessions SET updated_at=clock_timestamp()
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
      OR (a.group_id IS NULL AND a.series_id IS NULL AND a.student_id=p_student))
    AND (a.student_id IS NULL OR a.student_id=CASE WHEN p_role='participant_charge' THEN p_student ELSE s.student_id END)
 ), ranked AS (SELECT id,dense_rank() OVER(ORDER BY priority DESC) AS rank FROM matching)
 SELECT count(*),(array_agg(id ORDER BY id))[1] INTO v_count,v_id FROM ranked WHERE rank=1;
 IF v_count>1 THEN RAISE EXCEPTION 'AMBIGUOUS_EFFECTIVE_AGREEMENT' USING ERRCODE='23514'; END IF;
 RETURN v_id;
END;
$effective_agreement$;
-- Existing posting guard intentionally remains strict pending complete guest/credit/period policy review.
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
COMMIT;
