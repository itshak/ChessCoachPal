-- Inactive tenth construction input: compose after occurrence-rosters.sql.
-- No canonical migration/lock changes. Never use cancelled to represent consolidation.
BEGIN;
ALTER TABLE public.teaching_sessions DROP CONSTRAINT teaching_sessions_status_check;
ALTER TABLE public.teaching_sessions ADD CONSTRAINT teaching_sessions_status_check CHECK(status IN ('scheduled','completed','cancelled','superseded')),
 ADD COLUMN superseded_by_session_id uuid, ADD COLUMN superseded_at timestamptz, ADD COLUMN superseded_reason text,
 ADD CONSTRAINT coaching_superseded_shape CHECK(
  (status<>'superseded' AND superseded_by_session_id IS NULL AND superseded_at IS NULL AND superseded_reason IS NULL) OR
  (status='superseded' AND superseded_by_session_id IS NOT NULL AND superseded_by_session_id<>id AND superseded_at IS NOT NULL AND isfinite(superseded_at) AND superseded_reason IS NOT NULL AND length(btrim(superseded_reason)) BETWEEN 8 AND 1000
   AND instructor_outcome='unknown' AND actual_starts_at IS NULL AND actual_duration_minutes IS NULL AND actual_location IS NOT DISTINCT FROM NULL AND financial_service_date_basis IS NULL)),
 ADD CONSTRAINT coaching_superseded_same_owner_workplace FOREIGN KEY(superseded_by_session_id,teacher_id,workplace_id) REFERENCES public.teaching_sessions(id,teacher_id,workplace_id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX coaching_superseded_target_idx ON public.teaching_sessions(teacher_id,superseded_by_session_id) WHERE superseded_by_session_id IS NOT NULL;

-- A source remains a frozen immutable booking, not a cancellation/attendance/financial event.
CREATE FUNCTION public.ccp_coaching_superseded_session_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' AND NEW.status='superseded' AND NOT public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RAISE EXCEPTION 'CONSOLIDATION_COMMAND_REQUIRED' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.status='superseded' THEN RAISE EXCEPTION 'SUPERSEDED_BOOKING_IMMUTABLE' USING ERRCODE='23514'; END IF;
  IF NEW.status='superseded' AND (OLD.status<>'scheduled' OR current_setting('ccp.reviewed_combination_source',true) IS DISTINCT FROM NEW.id::text) THEN RAISE EXCEPTION 'CONSOLIDATION_COMMAND_REQUIRED' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_superseded_session_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER coaching_superseded_session_guard BEFORE INSERT OR UPDATE ON public.teaching_sessions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_session_guard();

-- Guard all direct domain evidence writers, including future material/notes and outbox.
CREATE FUNCTION public.ccp_coaching_superseded_evidence_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE payload jsonb:=to_jsonb(NEW); key text; t uuid:=(payload->>'teacher_id')::uuid; sid uuid;
BEGIN
 IF public.ccp_successor_recovery_active(t,'restore') AND TG_TABLE_NAME='session_participants' THEN RETURN NEW; END IF;
 PERFORM public.ccp_coaching_lock_owner(t);
 FOREACH key IN ARRAY TG_ARGV LOOP
  sid:=(payload->>key)::uuid;
  IF sid IS NOT NULL AND EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=t AND s.id=sid AND s.status='superseded') THEN RAISE EXCEPTION 'SUPERSEDED_BOOKING_NO_NEW_EVIDENCE' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_superseded_evidence_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.session_attendance FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.session_notes FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.session_participants FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.material_links FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.material_teaching_evidence FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.chess_observations FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.ccp_delivery_outbox FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.lesson_handover_revisions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('source_session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.lesson_handover_acknowledgments FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('source_session_id','target_session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.lesson_recording_drafts FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.compensation_agreements FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('exact_session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.financial_obligations FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.participant_financial_decisions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.credit_redemptions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');
CREATE TRIGGER coaching_superseded_evidence_guard BEFORE INSERT OR UPDATE ON public.session_financial_terms_snapshots FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_evidence_guard('session_id');

-- Deferred graph check also validates the independent restore, where source
-- rows may precede their target. A superseded source can never be another target.
CREATE FUNCTION public.ccp_coaching_superseded_graph_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.status='superseded' THEN
  IF NOT EXISTS(SELECT 1 FROM public.teaching_sessions t WHERE t.teacher_id=NEW.teacher_id AND t.workplace_id=NEW.workplace_id AND t.id=NEW.superseded_by_session_id AND t.status<>'superseded') OR EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=NEW.teacher_id AND s.superseded_by_session_id=NEW.id) THEN RAISE EXCEPTION 'INVALID_SUPERSEDED_BOOKING_GRAPH' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_superseded_graph_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE CONSTRAINT TRIGGER coaching_superseded_graph_guard AFTER INSERT OR UPDATE ON public.teaching_sessions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_superseded_graph_guard();


CREATE OR REPLACE FUNCTION public.ccp_coaching_service_date(p_session public.teaching_sessions)
RETURNS date LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $service_date$
 SELECT CASE
  WHEN (p_session).status='superseded' THEN NULL
  WHEN (p_session).financial_service_date_basis='planned' THEN ((p_session).starts_at AT TIME ZONE (p_session).local_timezone)::date
  WHEN (p_session).actual_start_origin IN ('teacher_observed','teacher_confirmed_planned') THEN
   CASE WHEN (p_session).financial_service_date_basis='actual' OR
    ((p_session).actual_starts_at AT TIME ZONE (p_session).local_timezone)::date=((p_session).starts_at AT TIME ZONE (p_session).local_timezone)::date
    THEN ((p_session).actual_starts_at AT TIME ZONE (p_session).local_timezone)::date END
  ELSE ((p_session).starts_at AT TIME ZONE (p_session).local_timezone)::date END
$service_date$;

CREATE FUNCTION public.ccp_coaching_create_schedule_session_with_id(
 p_teacher uuid,p_workplace uuid,p_student uuid,p_group uuid,p_ad_hoc uuid[],p_slot uuid,p_on date,
 p_start timestamptz,p_title text,p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,
 p_duration integer,p_request uuid,p_session_id uuid
) RETURNS public.teaching_sessions LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $create_session$
DECLARE s public.teaching_sessions%ROWTYPE; w public.workplaces%ROWTYPE; rule public.lesson_slots%ROWTYPE; ctx record; d date; learner uuid;
BEGIN
 IF p_teacher IS DISTINCT FROM auth.uid() OR p_request IS NULL OR p_session_id IS NULL OR p_start IS NULL OR NOT isfinite(p_start)
  OR p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 1 AND 160 THEN
  RAISE EXCEPTION 'INVALID_SESSION_CREATION' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=p_teacher AND id=p_workplace AND archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'WORKPLACE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
 d:=(p_start AT TIME ZONE w.timezone)::date;
 IF p_slot IS NOT NULL THEN
  SELECT * INTO rule FROM public.lesson_slots WHERE teacher_id=p_teacher AND id=p_slot;
  IF NOT FOUND OR (rule.workplace_id,rule.student_id,rule.group_id) IS DISTINCT FROM (p_workplace,p_student,p_group)
    OR p_ad_hoc IS NOT NULL OR p_on IS NULL THEN RAISE EXCEPTION 'SERIES_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
 ELSIF p_on IS NOT NULL THEN RAISE EXCEPTION 'SERIES_REQUIRED' USING ERRCODE='22023'; END IF;
 IF p_ad_hoc IS NULL THEN
  PERFORM public.ccp_coaching_validate_schedule_scope(p_teacher,p_workplace,p_student,p_group,d);
 ELSE
  IF num_nonnulls(p_student,p_group,p_slot)<>0 OR cardinality(p_ad_hoc) NOT BETWEEN 1 AND 50
   OR array_position(p_ad_hoc,NULL) IS NOT NULL OR cardinality(p_ad_hoc)<>(SELECT count(DISTINCT x) FROM unnest(p_ad_hoc) x) THEN
   RAISE EXCEPTION 'INVALID_AD_HOC_ROSTER' USING ERRCODE='22023'; END IF;
  FOREACH learner IN ARRAY p_ad_hoc LOOP
   PERFORM public.ccp_coaching_validate_schedule_scope(p_teacher,p_workplace,learner,NULL,d);
  END LOOP;
 END IF;
 SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(p_teacher,p_workplace,p_student,p_group,p_slot,d,p_location,p_duration_resolution,p_duration,30);
 PERFORM public.ccp_coaching_assert_schedule_clear(p_teacher,NULL,rule.series_id,p_on,p_start,ctx.duration_minutes);
 INSERT INTO public.teaching_sessions(id,teacher_id,workplace_id,student_id,group_id,roster_mode,title,starts_at,duration_minutes,local_timezone,
  planned_location,planned_location_source,planned_location_source_id,planned_location_source_revision,
  planned_duration_source,planned_duration_source_id,planned_duration_source_revision,request_id,slot_id,source_series_id,slot_occurrence_date,rescheduled_from_date)
 VALUES(p_session_id,p_teacher,p_workplace,p_student,p_group,CASE WHEN p_ad_hoc IS NULL THEN 'standard' ELSE 'ad_hoc' END,btrim(p_title),p_start,ctx.duration_minutes,w.timezone,
  ctx.location,ctx.location_source,ctx.location_source_id,ctx.location_source_revision,
  ctx.duration_source,ctx.duration_source_id,ctx.duration_source_revision,p_request,p_slot,rule.series_id,p_on,
  CASE WHEN p_on IS DISTINCT FROM d OR (p_slot IS NOT NULL AND p_start IS DISTINCT FROM public.ccp_coaching_rule_start(rule,p_on)) THEN p_on END) RETURNING * INTO s;
 IF p_ad_hoc IS NOT NULL THEN
  INSERT INTO public.session_participants(teacher_id,session_id,student_id) SELECT p_teacher,s.id,x FROM unnest(p_ad_hoc) x;
 END IF;
 RETURN s;
END;
$create_session$;
CREATE OR REPLACE FUNCTION public.ccp_coaching_create_schedule_session(p_teacher uuid,p_workplace uuid,p_student uuid,p_group uuid,p_ad_hoc uuid[],p_slot uuid,p_on date,p_start timestamptz,p_title text,p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,p_duration integer,p_request uuid)
RETURNS public.teaching_sessions LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.ccp_coaching_create_schedule_session_with_id(p_teacher,p_workplace,p_student,p_group,p_ad_hoc,p_slot,p_on,p_start,p_title,p_location,p_duration_resolution,p_duration,p_request,gen_random_uuid());
$$;
REVOKE ALL ON FUNCTION public.ccp_coaching_create_schedule_session_with_id(uuid,uuid,uuid,uuid,uuid[],uuid,date,timestamptz,text,public.coaching_location,public.coaching_default_resolution,integer,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Preview bounds compatible unstarted bookings; no writes, locks or inferred charges.
-- p_sessions is the exact set of source/host IDs and reviewed revisions.
CREATE FUNCTION public.ccp_coaching_preview_combination(p_sessions jsonb,p_anchor uuid,p_title text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $$
DECLARE t uuid:=auth.uid(); n integer; ids uuid[]; anchor public.teaching_sessions%ROWTYPE; s public.teaching_sessions%ROWTYPE; x jsonb; d date; learner uuid; participants uuid[]; member_ids uuid[]:='{}'; guest_ids uuid[]:='{}'; roster jsonb; records jsonb:='[]'; result jsonb; source_count integer:=0;
BEGIN
 IF t IS NULL OR p_anchor IS NULL OR p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 1 AND 160 OR jsonb_typeof(p_sessions) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_COMBINATION_REVIEW' USING ERRCODE='22023'; END IF;
 n:=jsonb_array_length(p_sessions);
 IF n NOT BETWEEN 2 AND 10 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_sessions) j WHERE jsonb_typeof(j)<>'object' OR (j-ARRAY['sessionId','expectedUpdatedAt'])<>'{}'::jsonb OR NOT j ?& ARRAY['sessionId','expectedUpdatedAt'] OR j->>'sessionId' IS NULL OR j->>'expectedUpdatedAt' IS NULL) THEN RAISE EXCEPTION 'INVALID_COMBINATION_REVIEW' USING ERRCODE='22023'; END IF;
 ids:=ARRAY(SELECT (j->>'sessionId')::uuid FROM jsonb_array_elements(p_sessions) j ORDER BY 1);
 IF n<>(SELECT count(DISTINCT id) FROM unnest(ids) id) OR NOT p_anchor=ANY(ids) THEN RAISE EXCEPTION 'INVALID_COMBINATION_REVIEW' USING ERRCODE='22023'; END IF;
 SELECT * INTO anchor FROM public.teaching_sessions WHERE teacher_id=t AND id=p_anchor;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMBINATION_BOOKING_NOT_OWNED' USING ERRCODE='42501'; END IF;
 d:=(anchor.starts_at AT TIME ZONE anchor.local_timezone)::date;
 FOREACH learner IN ARRAY ids LOOP
  SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=learner;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMBINATION_BOOKING_NOT_OWNED' USING ERRCODE='42501'; END IF;
  SELECT j INTO x FROM jsonb_array_elements(p_sessions) j WHERE (j->>'sessionId')::uuid=s.id;
  IF s.updated_at IS DISTINCT FROM (x->>'expectedUpdatedAt')::timestamptz OR s.status<>'scheduled' OR s.starts_at<=clock_timestamp() THEN RAISE EXCEPTION 'COMBINATION_BOOKING_STALE_OR_STARTED' USING ERRCODE='23514'; END IF;
  IF (s.workplace_id,s.local_timezone,s.duration_minutes,s.planned_location) IS DISTINCT FROM (anchor.workplace_id,anchor.local_timezone,anchor.duration_minutes,anchor.planned_location) OR (s.starts_at AT TIME ZONE s.local_timezone)::date<>d OR (s.id<>anchor.id AND (s.group_id IS NOT NULL OR s.source_series_id IS NOT NULL)) OR (anchor.group_id IS NULL AND anchor.source_series_id IS NOT NULL) THEN RAISE EXCEPTION 'COMBINATION_INCOMPATIBLE_BOOKINGS' USING ERRCODE='23514'; END IF;
  IF s.lesson_note<>'' OR s.makeup_for_session_id IS NOT NULL OR s.instructor_outcome<>'unknown' OR s.actual_starts_at IS NOT NULL OR s.actual_duration_minutes IS NOT NULL OR s.actual_location IS DISTINCT FROM NULL OR s.financial_service_date_basis IS NOT NULL OR s.guest_coach_per_student_policy IS NOT NULL OR
   EXISTS(SELECT 1 FROM public.teaching_sessions q WHERE q.teacher_id=t AND (q.makeup_for_session_id=s.id OR q.superseded_by_session_id=s.id)) OR
   EXISTS(SELECT 1 FROM public.session_attendance a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.session_notes a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.material_links a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.material_teaching_evidence a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.chess_observations a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.lesson_handover_revisions a WHERE a.teacher_id=t AND a.source_session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.lesson_handover_acknowledgments a WHERE a.teacher_id=t AND a.target_session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.lesson_recording_drafts a WHERE a.teacher_id=t AND a.session_id=s.id AND a.private_payload IS NOT NULL) OR
   EXISTS(SELECT 1 FROM public.compensation_agreements a WHERE a.teacher_id=t AND a.exact_session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.session_financial_terms_snapshots a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.financial_obligations a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.participant_financial_decisions a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.credit_redemptions a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.ccp_delivery_outbox a WHERE a.teacher_id=t AND a.session_id=s.id) OR
   EXISTS(SELECT 1 FROM public.session_participants a WHERE a.teacher_id=t AND a.session_id=s.id AND (a.sponsor_billing_review_required OR a.current_financial_decision_id IS NOT NULL)) OR public.ccp_coaching_threshold_history_fenced(s)
  THEN RAISE EXCEPTION 'COMBINATION_EXISTING_EVIDENCE_OR_TERMS_REQUIRES_RECONCILIATION' USING ERRCODE='23514'; END IF;
  records:=records||jsonb_build_array(jsonb_build_object('sessionId',s.id,'updatedAt',s.updated_at,'title',s.title,'startsAt',s.starts_at,'durationMinutes',s.duration_minutes,'groupId',s.group_id,'studentIds',coalesce((SELECT jsonb_agg(student_id ORDER BY student_id) FROM public.session_participants WHERE teacher_id=t AND session_id=s.id),'[]')));
 END LOOP;
 participants:=ARRAY(SELECT DISTINCT student_id FROM public.session_participants WHERE teacher_id=t AND session_id=ANY(ids) ORDER BY student_id);
 IF cardinality(participants) NOT BETWEEN 2 AND 50 THEN RAISE EXCEPTION 'COMBINATION_REQUIRES_TWO_TO_FIFTY_LEARNERS' USING ERRCODE='23514'; END IF;
 FOREACH learner IN ARRAY participants LOOP
  PERFORM public.ccp_coaching_validate_schedule_scope(t,anchor.workplace_id,learner,NULL,d);
 END LOOP;
 IF anchor.group_id IS NOT NULL THEN
  roster:=public.ccp_coaching_group_roster_preview(anchor.workplace_id,anchor.group_id,coalesce(anchor.slot_occurrence_date,d));
  member_ids:=ARRAY(SELECT (j->>'studentId')::uuid FROM jsonb_array_elements(roster->'members') j ORDER BY 1);
  guest_ids:=ARRAY(SELECT id FROM unnest(participants) id WHERE NOT id=ANY(member_ids) ORDER BY 1);
  -- Preserve any existing frozen guest or member origin on the host. New guests are explicit.
  guest_ids:=ARRAY(SELECT id FROM unnest(guest_ids) id WHERE NOT EXISTS(SELECT 1 FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=anchor.id AND sp.student_id=id AND NOT sp.is_group_guest) UNION SELECT student_id FROM public.session_participants sp WHERE sp.teacher_id=t AND sp.session_id=anchor.id AND sp.is_group_guest ORDER BY 1);
 END IF;
 result:=jsonb_build_object('anchorSessionId',p_anchor,'workplaceId',anchor.workplace_id,'groupId',anchor.group_id,'startsAt',anchor.starts_at,'durationMinutes',anchor.duration_minutes,'location',to_jsonb(anchor.planned_location),'title',btrim(p_title),'bookings',records,'studentIds',to_jsonb(participants),'guestIds',to_jsonb(guest_ids),'groupRosterDigest',roster->>'rosterDigest','retainGroupHost',anchor.group_id IS NOT NULL,'financialDisposition','review_new_occurrence_terms_no_posting');
 RETURN result||jsonb_build_object('previewHash',public.ccp_coaching_command_hash(result));
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_combination(jsonb,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_combination(jsonb,uuid,text) TO authenticated;

CREATE FUNCTION public.ccp_coaching_commit_combination(p_sessions jsonb,p_anchor uuid,p_title text,p_expected_hash text,p_reason text,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $$
DECLARE t uuid:=auth.uid(); anchor public.teaching_sessions%ROWTYPE; s public.teaching_sessions%ROWTYPE; h text; prior jsonb; review jsonb; target uuid; ids uuid[]; source_ids uuid[]; desired uuid[]; new_guests uuid[]; before_ids uuid[]; sid uuid; correction jsonb; r jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_expected_hash IS NULL OR p_expected_hash !~ '^[0-9a-f]{64}$' OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 1000 THEN RAISE EXCEPTION 'COMBINATION_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('bookings',p_sessions,'anchor',p_anchor,'title',p_title,'preview',p_expected_hash,'reason',btrim(p_reason)));
 prior:=public.ccp_coaching_begin_command('coaching.session.combine',p_request,h);IF prior IS NOT NULL THEN RETURN prior; END IF;
 review:=public.ccp_coaching_preview_combination(p_sessions,p_anchor,p_title);
 IF review->>'previewHash' IS DISTINCT FROM p_expected_hash THEN RAISE EXCEPTION 'STALE_COMBINATION_PREVIEW' USING ERRCODE='23514'; END IF;
 SELECT * INTO anchor FROM public.teaching_sessions WHERE teacher_id=t AND id=p_anchor FOR UPDATE;
 ids:=ARRAY(SELECT (j->>'sessionId')::uuid FROM jsonb_array_elements(p_sessions) j ORDER BY 1);
 desired:=ARRAY(SELECT j::uuid FROM jsonb_array_elements_text(review->'studentIds') j ORDER BY 1);
 target:=CASE WHEN anchor.group_id IS NOT NULL THEN anchor.id ELSE gen_random_uuid() END;
 source_ids:=ARRAY(SELECT id FROM unnest(ids) id WHERE id<>target ORDER BY 1);
 FOREACH sid IN ARRAY source_ids LOOP
  PERFORM set_config('ccp.reviewed_combination_source',sid::text,true);
  UPDATE public.teaching_sessions SET status='superseded',superseded_by_session_id=target,superseded_at=clock_timestamp(),superseded_reason=btrim(p_reason),updated_at=clock_timestamp() WHERE teacher_id=t AND id=sid;
 END LOOP;
 PERFORM set_config('ccp.reviewed_combination_source','',true);
 IF anchor.group_id IS NULL THEN
  s:=public.ccp_coaching_create_schedule_session_with_id(t,anchor.workplace_id,NULL,NULL,desired,NULL,NULL,anchor.starts_at,p_title,anchor.planned_location,'specified',anchor.duration_minutes,p_request,target);
 ELSE
  before_ids:=ARRAY(SELECT student_id FROM public.session_participants WHERE teacher_id=t AND session_id=target ORDER BY student_id);
  new_guests:=ARRAY(SELECT j::uuid FROM jsonb_array_elements_text(review->'guestIds') j WHERE NOT j::uuid=ANY(before_ids) ORDER BY 1);
  IF before_ids IS DISTINCT FROM desired THEN
   correction:=public.ccp_coaching_correct_roster_mixed(target,desired,anchor.updated_at,gen_random_uuid(),p_reason,true,new_guests);
  END IF;
  UPDATE public.teaching_sessions SET title=btrim(p_title),updated_at=clock_timestamp() WHERE teacher_id=t AND id=target RETURNING * INTO s;
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.session.combine',p_request,h,jsonb_build_object('session',to_jsonb(s),'supersededSourceIds',to_jsonb(source_ids),'studentIds',to_jsonb(desired),'guestIds',review->'guestIds','financialDisposition','review_new_occurrence_terms_no_posting','rosterCorrection',correction));
END $$;
REVOKE ALL ON FUNCTION public.ccp_coaching_commit_combination(jsonb,uuid,text,text,text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_commit_combination(jsonb,uuid,text,text,text,uuid,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.ccp_lesson_handover_target(h public.lesson_handover_revisions)
RETURNS TABLE(target_id uuid,acknowledged boolean)
LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE source public.teaching_sessions%ROWTYPE; cutoff timestamptz;
BEGIN
 IF h.private_body='' THEN RETURN; END IF;
 SELECT * INTO source FROM public.teaching_sessions s
 WHERE s.teacher_id=h.teacher_id AND s.id=h.source_session_id;
 IF NOT FOUND OR source.status<>'completed' OR NOT public.ccp_lesson_handover_matches(h,source) THEN RETURN; END IF;
 cutoff:=source.starts_at+make_interval(mins=>source.duration_minutes);
 RETURN QUERY SELECT s.id,true FROM public.lesson_handover_acknowledgments a
 JOIN public.teaching_sessions s ON (s.id,s.teacher_id)=(a.target_session_id,a.teacher_id)
 WHERE (a.teacher_id,a.source_session_id,a.scope_key,a.revision)=(h.teacher_id,h.source_session_id,h.scope_key,h.revision)
 AND s.status NOT IN ('cancelled','superseded') AND s.starts_at>=cutoff AND public.ccp_lesson_handover_matches(h,s)
 ORDER BY a.acknowledged_at,a.target_session_id LIMIT 1;
 IF FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT s.id,false FROM public.teaching_sessions s
 WHERE s.teacher_id=h.teacher_id AND s.workplace_id=h.workplace_id AND s.status='scheduled'
 AND s.id<>h.source_session_id AND s.starts_at>=cutoff AND public.ccp_lesson_handover_matches(h,s)
 ORDER BY s.starts_at,s.id LIMIT 1;
END $$;
COMMIT;
