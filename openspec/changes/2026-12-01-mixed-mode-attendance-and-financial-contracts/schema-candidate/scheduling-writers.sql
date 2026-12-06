-- Canonical schedule construction input; assemble after teaching-writers.
-- One root/local-date identity for both private and group recurrence.
-- Retain the baseline's ccp_canonical_wall_instants helper and exception
-- evidence relation, replacing its segment-keyed uniqueness with root keys.

ALTER TABLE public.slot_occurrence_exceptions ADD COLUMN series_id uuid;
ALTER TABLE public.slot_occurrence_exceptions ALTER COLUMN series_id SET NOT NULL;
ALTER TABLE public.slot_occurrence_exceptions ADD CONSTRAINT coaching_exception_root_fk
 FOREIGN KEY(series_id,teacher_id) REFERENCES public.lesson_slots(id,teacher_id) ON DELETE RESTRICT;
DROP INDEX public.ccp_current_slot_occurrence_exception;
CREATE UNIQUE INDEX coaching_exception_one_active_date ON public.slot_occurrence_exceptions(teacher_id,series_id,original_occurrence_on)
 WHERE revoked_at IS NULL;
ALTER TABLE public.slot_occurrence_exceptions ADD COLUMN revised_location public.coaching_location;
ALTER TABLE public.slot_occurrence_exceptions ADD CONSTRAINT coaching_exception_location_valid
 CHECK(revised_location IS NOT DISTINCT FROM NULL OR public.ccp_coaching_location_valid(revised_location));
-- Exceptions preserve the exact occurrence identity and the approved
-- replacement context. Only one explicit cancellation revocation is allowed.
CREATE FUNCTION public.ccp_slot_exception_immutable_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $exception_immutable$
DECLARE segment public.lesson_slots%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 IF TG_OP='DELETE' THEN
  IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=OLD.teacher_id)
    OR NOT EXISTS(SELECT 1 FROM public.lesson_slots WHERE teacher_id=OLD.teacher_id AND id=OLD.slot_id)
  THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'IMMUTABLE_OCCURRENCE' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR OLD.action<>'cancel'
   OR NEW.revoked_by IS DISTINCT FROM OLD.teacher_id OR NEW.revocation_request_id IS NULL
   OR (to_jsonb(NEW)-ARRAY['revoked_at','revoked_by','revocation_request_id','revision'])
      IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['revoked_at','revoked_by','revocation_request_id','revision']) THEN
   RAISE EXCEPTION 'IMMUTABLE_OCCURRENCE' USING ERRCODE='23514';
  END IF;
  NEW.revision:=OLD.revision+1;
  RETURN NEW;
 END IF;
 SELECT * INTO segment FROM public.lesson_slots WHERE teacher_id=NEW.teacher_id AND id=NEW.slot_id;
 IF NOT FOUND OR segment.series_id IS DISTINCT FROM NEW.series_id
  OR NEW.original_occurrence_on<segment.start_date
  OR (segment.end_date IS NOT NULL AND NEW.original_occurrence_on>segment.end_date)
  OR NEW.approved_by IS DISTINCT FROM NEW.teacher_id
  OR NEW.revoked_at IS NOT NULL THEN
  RAISE EXCEPTION 'INVALID_OCCURRENCE_IDENTITY' USING ERRCODE='23514';
 END IF;
 IF NEW.action='cancel' THEN
  IF NEW.session_id IS NOT NULL OR NEW.revised_location IS DISTINCT FROM NULL THEN
   RAISE EXCEPTION 'INVALID_CANCELLED_OCCURRENCE' USING ERRCODE='23514';
  END IF;
 ELSE
  IF NEW.session_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.teaching_sessions s
   WHERE s.teacher_id=NEW.teacher_id AND s.id=NEW.session_id AND s.source_series_id=NEW.series_id
    AND s.slot_occurrence_date=NEW.original_occurrence_on AND s.starts_at=NEW.revised_starts_at
    AND s.local_timezone=NEW.revised_timezone AND s.duration_minutes=NEW.revised_duration_minutes) THEN
   RAISE EXCEPTION 'INVALID_REPLACEMENT_OCCURRENCE' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END;
$exception_immutable$;
CREATE TRIGGER ccp_slot_exception_immutable_guard BEFORE INSERT OR UPDATE OR DELETE
 ON public.slot_occurrence_exceptions FOR EACH ROW EXECUTE FUNCTION public.ccp_slot_exception_immutable_guard();
REVOKE ALL ON FUNCTION public.ccp_slot_exception_immutable_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.slot_occurrence_exceptions FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_validate_schedule_scope(
 p_teacher uuid,p_workplace uuid,p_student uuid,p_group uuid,p_on date
) RETURNS void LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $schedule_scope$
BEGIN
 IF p_on IS NULL OR NOT isfinite(p_on) OR num_nonnulls(p_student,p_group)<>1 THEN
  RAISE EXCEPTION 'INVALID_SCHEDULE_SCOPE' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=p_teacher AND id=p_workplace AND archived_at IS NULL) THEN
  RAISE EXCEPTION 'WORKPLACE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
 IF p_student IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=p_teacher AND id=p_student) THEN
   RAISE EXCEPTION 'STUDENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=p_teacher AND id=p_student AND archived_at IS NULL) THEN
   RAISE EXCEPTION 'STUDENT_REACTIVATION_OR_SELECTION_REQUIRED' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=p_teacher AND e.workplace_id=p_workplace
   AND e.student_id=p_student AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<=p_on)
   AND (e.ends_on IS NULL OR e.ends_on>=p_on)) THEN
   RAISE EXCEPTION 'STUDENT_NOT_ENROLLED_ON_DATE' USING ERRCODE='23514'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.class_groups WHERE teacher_id=p_teacher AND id=p_group AND workplace_id=p_workplace) THEN
   RAISE EXCEPTION 'GROUP_NOT_OWNED' USING ERRCODE='42501'; END IF;
 END IF;
END;
$schedule_scope$;

CREATE FUNCTION public.ccp_coaching_rule_start(p_slot public.lesson_slots,p_on date)
RETURNS timestamptz LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $rule_start$
DECLARE zone text; instants timestamptz[];
BEGIN
 IF p_on IS NULL OR NOT isfinite(p_on) OR NOT (p_slot).active OR p_on<(p_slot).start_date
  OR ((p_slot).end_date IS NOT NULL AND p_on>(p_slot).end_date)
  OR extract(dow FROM p_on)<>(p_slot).day_of_week THEN
  RAISE EXCEPTION 'NOT_A_SERIES_RULE_DATE' USING ERRCODE='22023'; END IF;
 SELECT timezone INTO zone FROM public.workplaces WHERE teacher_id=(p_slot).teacher_id AND id=(p_slot).workplace_id AND archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'WORKPLACE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
 instants:=public.ccp_canonical_wall_instants(p_on+(p_slot).start_time,zone);
 IF cardinality(instants)=0 THEN RAISE EXCEPTION 'NONEXISTENT_LOCAL_TIME' USING ERRCODE='22023'; END IF;
 -- Existing calendar policy chooses earliest real instant for a fold.
 RETURN instants[1];
END;
$rule_start$;

CREATE FUNCTION public.ccp_coaching_assert_materialized_schedule_clear(p_teacher uuid,p_ignore uuid,p_start timestamptz,p_minutes integer)
RETURNS void LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $schedule_clear$
BEGIN
 IF EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=p_teacher AND s.id IS DISTINCT FROM p_ignore
  AND s.status='scheduled' AND tstzrange(s.starts_at,s.starts_at+s.duration_minutes*interval '1 minute','[)')
   && tstzrange(p_start,p_start+p_minutes*interval '1 minute','[)')) THEN
  RAISE EXCEPTION 'SESSION_CONFLICT' USING ERRCODE='23P01'; END IF;
END;
$schedule_clear$;

-- Compare against unresolved weekly intent as well as materialized rows.
-- For the bounded individual occurrence, consider neighbouring civil days
-- to handle cross-midnight and differing workplace timezones.
CREATE FUNCTION public.ccp_coaching_assert_schedule_clear(
 p_teacher uuid,p_ignore_session uuid,p_ignore_series uuid,p_ignore_on date,p_start timestamptz,p_minutes integer
) RETURNS void LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $all_schedule_clear$
DECLARE rule public.lesson_slots%ROWTYPE; w public.workplaces%ROWTYPE; d date; target timestamptz;
 ex public.slot_occurrence_exceptions%ROWTYPE; ctx record;
BEGIN
 PERFORM public.ccp_coaching_assert_materialized_schedule_clear(p_teacher,p_ignore_session,p_start,p_minutes);
 FOR rule IN SELECT * FROM public.lesson_slots WHERE teacher_id=p_teacher AND active LOOP
  SELECT * INTO w FROM public.workplaces WHERE teacher_id=p_teacher AND id=rule.workplace_id AND archived_at IS NULL;
  IF NOT FOUND THEN CONTINUE; END IF;
  FOR d IN SELECT (p_start AT TIME ZONE w.timezone)::date+i FROM generate_series(-1,1) i LOOP
   IF (rule.series_id IS NOT DISTINCT FROM p_ignore_series AND (p_ignore_on IS NULL OR d=p_ignore_on)) OR d<rule.start_date OR (rule.end_date IS NOT NULL AND d>rule.end_date) OR extract(dow FROM d)<>rule.day_of_week
    OR EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=p_teacher AND s.source_series_id=rule.series_id AND s.slot_occurrence_date=d) THEN CONTINUE; END IF;
   SELECT * INTO ex FROM public.slot_occurrence_exceptions WHERE teacher_id=p_teacher AND series_id=rule.series_id AND original_occurrence_on=d AND revoked_at IS NULL;
   IF FOUND THEN CONTINUE; END IF; -- moved exceptions are materialized atomically; cancelled ones have no lesson.
   target:=(public.ccp_canonical_wall_instants(d+rule.start_time,w.timezone))[1];
   IF target IS NULL THEN CONTINUE; END IF;
   SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(p_teacher,rule.workplace_id,rule.student_id,rule.group_id,rule.id,d,NULL,'inherit',NULL,30);
   IF tstzrange(target,target+ctx.duration_minutes*interval '1 minute','[)') && tstzrange(p_start,p_start+p_minutes*interval '1 minute','[)') THEN
    RAISE EXCEPTION 'RECURRING_SESSION_CONFLICT' USING ERRCODE='23P01'; END IF;
  END LOOP;
 END LOOP;
END;
$all_schedule_clear$;

CREATE FUNCTION public.ccp_coaching_freeze_roster()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $freeze_roster$
DECLARE d date;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 IF NEW.roster_mode='ad_hoc' THEN RETURN NEW; END IF;
 d:=coalesce(NEW.slot_occurrence_date,(NEW.starts_at AT TIME ZONE NEW.local_timezone)::date);
 PERFORM public.ccp_coaching_validate_schedule_scope(NEW.teacher_id,NEW.workplace_id,NEW.student_id,NEW.group_id,d);
 IF NEW.student_id IS NOT NULL THEN
  INSERT INTO public.session_participants(teacher_id,session_id,student_id) VALUES(NEW.teacher_id,NEW.id,NEW.student_id);
 ELSE
  INSERT INTO public.session_participants(teacher_id,session_id,student_id)
   SELECT NEW.teacher_id,NEW.id,g.student_id FROM public.group_enrollments g
   JOIN public.students st ON st.teacher_id=g.teacher_id AND st.id=g.student_id AND st.archived_at IS NULL
   WHERE g.teacher_id=NEW.teacher_id AND g.workplace_id=NEW.workplace_id AND g.group_id=NEW.group_id
    AND g.cancelled_at IS NULL AND (g.starts_on IS NULL OR g.starts_on<=d)
    AND (g.ends_on IS NULL OR g.ends_on>=d)
    AND EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=g.teacher_id AND e.student_id=g.student_id
     AND e.workplace_id=g.workplace_id AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<=d)
     AND (e.ends_on IS NULL OR e.ends_on>=d));
 END IF;
 RETURN NEW;
END;
$freeze_roster$;
CREATE TRIGGER coaching_freeze_roster AFTER INSERT ON public.teaching_sessions FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_freeze_roster();

CREATE FUNCTION public.ccp_coaching_create_schedule_session(
 p_teacher uuid,p_workplace uuid,p_student uuid,p_group uuid,p_ad_hoc uuid[],p_slot uuid,p_on date,
 p_start timestamptz,p_title text,p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,
 p_duration integer,p_request uuid
) RETURNS public.teaching_sessions LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $create_session$
DECLARE s public.teaching_sessions%ROWTYPE; w public.workplaces%ROWTYPE; rule public.lesson_slots%ROWTYPE; ctx record; d date; learner uuid;
BEGIN
 IF p_teacher IS DISTINCT FROM auth.uid() OR p_request IS NULL OR p_start IS NULL OR NOT isfinite(p_start)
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
 INSERT INTO public.teaching_sessions(teacher_id,workplace_id,student_id,group_id,roster_mode,title,starts_at,duration_minutes,local_timezone,
  planned_location,planned_location_source,planned_location_source_id,planned_location_source_revision,
  planned_duration_source,planned_duration_source_id,planned_duration_source_revision,request_id,slot_id,source_series_id,slot_occurrence_date,rescheduled_from_date)
 VALUES(p_teacher,p_workplace,p_student,p_group,CASE WHEN p_ad_hoc IS NULL THEN 'standard' ELSE 'ad_hoc' END,btrim(p_title),p_start,ctx.duration_minutes,w.timezone,
  ctx.location,ctx.location_source,ctx.location_source_id,ctx.location_source_revision,
  ctx.duration_source,ctx.duration_source_id,ctx.duration_source_revision,p_request,p_slot,rule.series_id,p_on,
  CASE WHEN p_on IS DISTINCT FROM d OR (p_slot IS NOT NULL AND p_start IS DISTINCT FROM public.ccp_coaching_rule_start(rule,p_on)) THEN p_on END) RETURNING * INTO s;
 IF p_ad_hoc IS NOT NULL THEN
  INSERT INTO public.session_participants(teacher_id,session_id,student_id) SELECT p_teacher,s.id,x FROM unnest(p_ad_hoc) x;
 END IF;
 RETURN s;
END;
$create_session$;

CREATE FUNCTION public.ccp_coaching_create_session(
 p_workplace uuid,p_student uuid,p_group uuid,p_ad_hoc uuid[],p_start timestamptz,p_title text,
 p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,p_duration integer,p_request uuid,p_confirmed boolean,p_lesson_note text DEFAULT ''
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $create_session_command$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; s public.teaching_sessions%ROWTYPE; venue uuid:=p_workplace; venue_timezone text;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_lesson_note IS NULL OR length(p_lesson_note)>10000 THEN RAISE EXCEPTION 'SESSION_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('workplace',p_workplace,'student',p_student,'group',p_group,'roster',p_ad_hoc,
   'start',p_start,'title',p_title,'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,'duration',p_duration,'lessonNote',p_lesson_note));
 prior:=public.ccp_coaching_begin_command('coaching.session.create',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 -- Only explicit implicit-personal intent may provision a membership.
 -- The receipt check precedes every write. Named workplaces always require
 -- existing dated membership. Do not resurrect ended/cancelled memberships.
 IF p_workplace IS NULL THEN
  IF p_student IS NULL OR p_group IS NOT NULL OR p_ad_hoc IS NOT NULL THEN
   RAISE EXCEPTION 'IMPLICIT_PERSONAL_REQUIRES_PRIVATE_STUDENT' USING ERRCODE='22023'; END IF;
  SELECT id,timezone INTO venue,venue_timezone FROM public.workplaces WHERE teacher_id=t AND kind='personal' AND archived_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WORKPLACE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p_student) THEN
   RAISE EXCEPTION 'STUDENT_NOT_OWNED' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p_student AND archived_at IS NULL) THEN
   RAISE EXCEPTION 'STUDENT_REACTIVATION_OR_SELECTION_REQUIRED' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.workplace_enrollments WHERE teacher_id=t AND workplace_id=venue AND student_id=p_student) THEN
   -- The selected lesson's workplace civil date is the reviewed service
   -- date, not the server clock or an invented legacy enrollment start.
   IF p_start IS NULL OR NOT isfinite(p_start) THEN
    RAISE EXCEPTION 'INVALID_SESSION_CREATION' USING ERRCODE='22023'; END IF;
   INSERT INTO public.workplace_enrollments(teacher_id,workplace_id,student_id,starts_on,start_date_unknown,source)
    VALUES(t,venue,p_student,(p_start AT TIME ZONE venue_timezone)::date,false,'manual');
  END IF;
 END IF;
 s:=public.ccp_coaching_create_schedule_session(t,venue,p_student,p_group,p_ad_hoc,NULL,NULL,p_start,p_title,p_location,p_duration_resolution,p_duration,p_request);
 IF p_lesson_note<>'' THEN
  UPDATE public.teaching_sessions SET lesson_note=p_lesson_note,updated_at=clock_timestamp()
   WHERE teacher_id=t AND id=s.id RETURNING * INTO s;
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.session.create',p_request,h,jsonb_build_object('session',to_jsonb(s)));
END;
$create_session_command$;

CREATE FUNCTION public.ccp_coaching_materialize_occurrence(
 p_series uuid,p_on date,p_expected_slot_revision timestamptz,p_request uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $materialize$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; rule public.lesson_slots%ROWTYPE; s public.teaching_sessions%ROWTYPE; start_at timestamptz; title text;
BEGIN
 IF p_series IS NULL OR p_on IS NULL OR NOT isfinite(p_on) OR p_expected_slot_revision IS NULL THEN RAISE EXCEPTION 'INVALID_OCCURRENCE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('series',p_series,'on',p_on,'revision',p_expected_slot_revision));
 prior:=public.ccp_coaching_begin_command('coaching.series.materialize',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=p_series AND slot_occurrence_date=p_on;
 IF FOUND THEN RETURN public.ccp_coaching_finish_command('coaching.series.materialize',p_request,h,jsonb_build_object('session',to_jsonb(s),'existing',true)); END IF;
 SELECT * INTO rule FROM public.lesson_slots WHERE teacher_id=t AND series_id=p_series AND active
  AND start_date<=p_on AND (end_date IS NULL OR end_date>=p_on);
 IF NOT FOUND OR rule.updated_at IS DISTINCT FROM p_expected_slot_revision THEN RAISE EXCEPTION 'STALE_SERIES_REVISION' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND series_id=p_series AND original_occurrence_on=p_on AND revoked_at IS NULL) THEN
  RAISE EXCEPTION 'OCCURRENCE_HAS_APPROVED_EXCEPTION' USING ERRCODE='23514'; END IF;
 start_at:=public.ccp_coaching_rule_start(rule,p_on);
 title:=CASE WHEN rule.group_id IS NULL THEN 'Private lesson' ELSE 'Group lesson' END;
 s:=public.ccp_coaching_create_schedule_session(t,rule.workplace_id,rule.student_id,rule.group_id,NULL,rule.id,p_on,start_at,title,NULL,'inherit',NULL,p_request);
 RETURN public.ccp_coaching_finish_command('coaching.series.materialize',p_request,h,jsonb_build_object('session',to_jsonb(s),'existing',false));
END;
$materialize$;

REVOKE ALL ON FUNCTION public.ccp_coaching_validate_schedule_scope(uuid,uuid,uuid,uuid,date) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_rule_start(public.lesson_slots,date) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_assert_materialized_schedule_clear(uuid,uuid,timestamptz,integer) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_assert_schedule_clear(uuid,uuid,uuid,date,timestamptz,integer) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_freeze_roster() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_create_schedule_session(uuid,uuid,uuid,uuid,uuid[],uuid,date,timestamptz,text,public.coaching_location,public.coaching_default_resolution,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_create_session(uuid,uuid,uuid,uuid[],timestamptz,text,public.coaching_location,public.coaching_default_resolution,integer,uuid,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_create_session(uuid,uuid,uuid,uuid[],timestamptz,text,public.coaching_location,public.coaching_default_resolution,integer,uuid,boolean,text) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_materialize_occurrence(uuid,date,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_materialize_occurrence(uuid,date,timestamptz,uuid) TO authenticated;

-- Series lifecycle and exception commands. A future edit splits a retained
-- root's terminal segment, never changes a historical occurrence key.
CREATE FUNCTION public.ccp_coaching_create_series(
 p_workplace uuid,p_student uuid,p_group uuid,p_weekday integer,p_time time,p_from date,p_to date,
 p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,p_duration integer,
 p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $create_series$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; rule public.lesson_slots%ROWTYPE;
 root uuid:=gen_random_uuid(); w public.workplaces%ROWTYPE; d date; until_on date; ctx record; start_at timestamptz;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_weekday IS NULL OR p_weekday NOT BETWEEN 0 AND 6
  OR p_time IS NULL OR p_time>=time '24:00' OR p_from IS NULL OR NOT isfinite(p_from)
  OR (p_to IS NOT NULL AND (NOT isfinite(p_to) OR p_to<p_from))
  OR NOT public.ccp_coaching_duration_default_valid(p_duration_resolution,p_duration)
  OR (p_location IS DISTINCT FROM NULL AND NOT public.ccp_coaching_location_valid(p_location)) THEN
  RAISE EXCEPTION 'INVALID_SERIES_CONFIRMATION' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('workplace',p_workplace,'student',p_student,'group',p_group,
  'weekday',p_weekday,'time',p_time,'from',p_from,'to',p_to,'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,'duration',p_duration));
 prior:=public.ccp_coaching_begin_command('coaching.series.create',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM public.ccp_coaching_validate_schedule_scope(t,p_workplace,p_student,p_group,p_from);
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=p_workplace;
 IF p_from<(clock_timestamp() AT TIME ZONE w.timezone)::date THEN RAISE EXCEPTION 'SERIES_START_IN_PAST' USING ERRCODE='23514'; END IF;
 IF p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=t AND e.workplace_id=p_workplace AND e.student_id=p_student
  AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<=p_from) AND (e.ends_on IS NULL OR (p_to IS NOT NULL AND e.ends_on>=p_to))) THEN
  RAISE EXCEPTION 'SERIES_REQUIRES_ENROLLMENT_COVERAGE' USING ERRCODE='23514'; END IF;
 INSERT INTO public.lesson_slots(id,teacher_id,workplace_id,student_id,group_id,series_id,day_of_week,start_time,
  duration_resolution,duration_minutes,default_location,start_date,end_date)
 VALUES(root,t,p_workplace,p_student,p_group,root,p_weekday,p_time,p_duration_resolution,p_duration,p_location,p_from,p_to)
 RETURNING * INTO rule;
 -- Verify a bounded year of concrete occurrences, including DST transitions.
 -- Long-running series are checked again at each materialization.
 until_on:=least(coalesce(p_to,p_from+366),p_from+366);
 FOR d IN SELECT p_from+i FROM generate_series(0,until_on-p_from) i WHERE extract(dow FROM p_from+i)=p_weekday LOOP
  start_at:=public.ccp_coaching_rule_start(rule,d);
  IF start_at<=clock_timestamp() THEN RAISE EXCEPTION 'SERIES_OCCURRENCE_IN_PAST' USING ERRCODE='23514'; END IF;
  SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(t,p_workplace,p_student,p_group,rule.id,d,NULL,'inherit',NULL,30);
  PERFORM public.ccp_coaching_assert_schedule_clear(t,NULL,root,NULL,start_at,ctx.duration_minutes);
 END LOOP;
 RETURN public.ccp_coaching_finish_command('coaching.series.create',p_request,h,jsonb_build_object('series',to_jsonb(rule)));
END;
$create_series$;

CREATE FUNCTION public.ccp_coaching_apply_occurrence_change(
 p_teacher uuid,p_series uuid,p_on date,p_expected_revision timestamptz,p_action text,p_new_start timestamptz,
 p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,p_duration integer,
 p_reason text,p_request uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $apply_occurrence$
DECLARE t uuid:=p_teacher; rule public.lesson_slots%ROWTYPE;
 ex public.slot_occurrence_exceptions%ROWTYPE; s public.teaching_sessions%ROWTYPE; original timestamptz; w public.workplaces%ROWTYPE;
BEGIN
 IF t IS DISTINCT FROM auth.uid() OR t IS NULL OR p_request IS NULL THEN
  RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501'; END IF;
 PERFORM public.ccp_coaching_lock_owner(t);
 IF p_action<>'cancel' AND p_new_start<=clock_timestamp() THEN
  RAISE EXCEPTION 'INVALID_OCCURRENCE_CHANGE' USING ERRCODE='22023'; END IF;
 SELECT * INTO rule FROM public.lesson_slots WHERE teacher_id=t AND series_id=p_series AND active AND start_date<=p_on AND (end_date IS NULL OR end_date>=p_on);
 IF NOT FOUND OR rule.updated_at IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'STALE_SERIES_REVISION' USING ERRCODE='23514'; END IF;
 original:=public.ccp_coaching_rule_start(rule,p_on);
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=rule.workplace_id AND archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'WORKPLACE_NOT_ACTIVE_OR_OWNED' USING ERRCODE='42501'; END IF;
 IF p_action<>'cancel' AND (cardinality(public.ccp_canonical_wall_instants(p_on+rule.start_time,w.timezone))<>1
  OR cardinality(public.ccp_canonical_wall_instants(p_new_start AT TIME ZONE w.timezone,w.timezone))<>1) THEN
  RAISE EXCEPTION 'AMBIGUOUS_OCCURRENCE_LOCAL_TIME' USING ERRCODE='22023'; END IF;
 IF p_action='reschedule' AND p_new_start=original THEN
  RAISE EXCEPTION 'INVALID_OCCURRENCE_CHANGE' USING ERRCODE='22023'; END IF;
 IF original<=clock_timestamp() THEN RAISE EXCEPTION 'OCCURRENCE_NOT_FUTURE' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=p_series AND slot_occurrence_date=p_on)
  OR EXISTS(SELECT 1 FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND series_id=p_series AND original_occurrence_on=p_on AND revoked_at IS NULL) THEN
  RAISE EXCEPTION 'OCCURRENCE_ALREADY_HAS_RECORD' USING ERRCODE='23514'; END IF;
 IF p_action<>'cancel' THEN
  PERFORM public.ccp_coaching_validate_schedule_scope(t,rule.workplace_id,rule.student_id,rule.group_id,p_on);
  s:=public.ccp_coaching_create_schedule_session(t,rule.workplace_id,rule.student_id,rule.group_id,NULL,rule.id,p_on,p_new_start,
    CASE WHEN rule.group_id IS NULL THEN 'Private lesson' ELSE 'Group lesson' END,p_location,p_duration_resolution,p_duration,p_request);
 END IF;
 INSERT INTO public.slot_occurrence_exceptions(teacher_id,series_id,slot_id,original_occurrence_on,action,revised_starts_at,revised_timezone,
  revised_duration_minutes,revised_location,session_id,approved_by,reason,request_id)
 VALUES(t,p_series,rule.id,p_on,p_action,p_new_start,CASE WHEN p_action<>'cancel' THEN w.timezone END,
  CASE WHEN p_action<>'cancel' THEN s.duration_minutes END,p_location,s.id,t,btrim(p_reason),p_request) RETURNING * INTO ex;
 RETURN jsonb_build_object('exception',to_jsonb(ex),'session',CASE WHEN s.id IS NOT NULL THEN to_jsonb(s) END);
END;
$apply_occurrence$;
REVOKE ALL ON FUNCTION public.ccp_coaching_apply_occurrence_change(uuid,uuid,date,timestamptz,text,timestamptz,public.coaching_location,public.coaching_default_resolution,integer,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_change_occurrence(
 p_series uuid,p_on date,p_expected_revision timestamptz,p_action text,p_new_start timestamptz,
 p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,p_duration integer,
 p_reason text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $change_occurrence$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; result jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_series IS NULL OR p_on IS NULL OR NOT isfinite(p_on)
  OR p_expected_revision IS NULL OR p_action IS NULL OR p_action NOT IN ('cancel','reschedule','override')
  OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 4 AND 500
  OR (p_action='cancel' AND (p_new_start IS NOT NULL OR p_location IS DISTINCT FROM NULL OR p_duration_resolution IS DISTINCT FROM 'inherit' OR p_duration IS NOT NULL))
  OR (p_action<>'cancel' AND (p_new_start IS NULL OR NOT isfinite(p_new_start))) THEN
  RAISE EXCEPTION 'INVALID_OCCURRENCE_CHANGE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('series',p_series,'on',p_on,'revision',p_expected_revision,'action',p_action,
  'newStart',p_new_start,'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,'duration',p_duration,'reason',p_reason));
 prior:=public.ccp_coaching_begin_command('coaching.series.changeOccurrence',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 result:=public.ccp_coaching_apply_occurrence_change(t,p_series,p_on,p_expected_revision,p_action,p_new_start,
  p_location,p_duration_resolution,p_duration,p_reason,p_request);
 RETURN public.ccp_coaching_finish_command('coaching.series.changeOccurrence',p_request,h,result);
END;
$change_occurrence$;

CREATE FUNCTION public.ccp_coaching_revoke_cancelled_occurrence(
 p_exception uuid,p_expected_revision bigint,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $revoke_cancel$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; ex public.slot_occurrence_exceptions%ROWTYPE; rule public.lesson_slots%ROWTYPE;
 ctx record; start_at timestamptz;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_exception IS NULL OR p_expected_revision IS NULL THEN RAISE EXCEPTION 'INVALID_EXCEPTION_REVOCATION' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('exception',p_exception,'revision',p_expected_revision));
 prior:=public.ccp_coaching_begin_command('coaching.series.revokeCancel',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO ex FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND id=p_exception;
 IF NOT FOUND THEN RAISE EXCEPTION 'CANCELLATION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF ex.revoked_at IS NOT NULL OR ex.action<>'cancel' OR ex.revision<>p_expected_revision THEN RAISE EXCEPTION 'STALE_OR_NONCANCEL_EXCEPTION' USING ERRCODE='23514'; END IF;
 SELECT * INTO rule FROM public.lesson_slots WHERE teacher_id=t AND series_id=ex.series_id AND active
  AND start_date<=ex.original_occurrence_on AND (end_date IS NULL OR end_date>=ex.original_occurrence_on);
 IF NOT FOUND THEN RAISE EXCEPTION 'NO_ACTIVE_RULE_FOR_OCCURRENCE' USING ERRCODE='23514'; END IF;
 start_at:=public.ccp_coaching_rule_start(rule,ex.original_occurrence_on);
 IF start_at<=clock_timestamp() THEN RAISE EXCEPTION 'OCCURRENCE_NOT_FUTURE' USING ERRCODE='23514'; END IF;
 SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(t,rule.workplace_id,rule.student_id,rule.group_id,rule.id,ex.original_occurrence_on,NULL,'inherit',NULL,30);
 PERFORM public.ccp_coaching_assert_schedule_clear(t,NULL,rule.series_id,ex.original_occurrence_on,start_at,ctx.duration_minutes);
 UPDATE public.slot_occurrence_exceptions SET revoked_at=clock_timestamp(),revoked_by=t,revocation_request_id=p_request
 WHERE teacher_id=t AND id=ex.id RETURNING * INTO ex;
 RETURN public.ccp_coaching_finish_command('coaching.series.revokeCancel',p_request,h,jsonb_build_object('exception',to_jsonb(ex)));
END;
$revoke_cancel$;

-- A terminal segment edit affects only unmaterialized future intent.
-- Existing sessions and exceptions are deliberately fenced for explicit
-- occurrence-by-occurrence review rather than silently deleted.
CREATE FUNCTION public.ccp_coaching_split_series(
 p_slot uuid,p_cutoff date,p_expected_revision timestamptz,p_time time,p_location public.coaching_location,
 p_duration_resolution public.coaching_default_resolution,p_duration integer,p_retire boolean,
 p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $split_series$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; old public.lesson_slots%ROWTYPE; tail public.lesson_slots%ROWTYPE;
 d date; until_on date; start_at timestamptz; ctx record;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_slot IS NULL OR p_cutoff IS NULL OR NOT isfinite(p_cutoff)
  OR p_expected_revision IS NULL OR p_retire IS NULL OR (NOT p_retire AND (p_time IS NULL OR p_time>=time '24:00'
   OR NOT public.ccp_coaching_duration_default_valid(p_duration_resolution,p_duration)
   OR (p_location IS DISTINCT FROM NULL AND NOT public.ccp_coaching_location_valid(p_location)))) THEN
  RAISE EXCEPTION 'INVALID_SERIES_SPLIT' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('slot',p_slot,'cutoff',p_cutoff,'revision',p_expected_revision,'time',p_time,
  'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,'duration',p_duration,'retire',p_retire));
 prior:=public.ccp_coaching_begin_command('coaching.series.split',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO old FROM public.lesson_slots WHERE teacher_id=t AND id=p_slot;
 IF NOT FOUND THEN RAISE EXCEPTION 'CANONICAL_SLOT_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF NOT old.active OR old.updated_at IS DISTINCT FROM p_expected_revision OR p_cutoff<=old.start_date
  OR EXISTS(SELECT 1 FROM public.lesson_slots WHERE teacher_id=t AND series_id=old.series_id AND start_date>old.start_date) THEN
  RAISE EXCEPTION 'STALE_OR_NONTERMINAL_SERIES' USING ERRCODE='23514'; END IF;
 IF public.ccp_coaching_rule_start(old,p_cutoff)<=clock_timestamp() THEN RAISE EXCEPTION 'SERIES_SPLIT_NOT_FUTURE' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=old.series_id AND slot_occurrence_date>=p_cutoff)
  OR EXISTS(SELECT 1 FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND series_id=old.series_id AND original_occurrence_on>=p_cutoff AND revoked_at IS NULL) THEN
  RAISE EXCEPTION 'SERIES_SPLIT_REQUIRES_OCCURRENCE_REVIEW' USING ERRCODE='23514'; END IF;
 UPDATE public.lesson_slots SET end_date=p_cutoff-1,updated_at=clock_timestamp() WHERE teacher_id=t AND id=old.id;
 IF NOT p_retire THEN
  INSERT INTO public.lesson_slots(teacher_id,workplace_id,student_id,group_id,series_id,day_of_week,start_time,
   duration_resolution,duration_minutes,default_location,start_date,end_date)
  VALUES(t,old.workplace_id,old.student_id,old.group_id,old.series_id,old.day_of_week,p_time,
   p_duration_resolution,p_duration,p_location,p_cutoff,old.end_date) RETURNING * INTO tail;
  until_on:=least(coalesce(old.end_date,p_cutoff+366),p_cutoff+366);
  FOR d IN SELECT p_cutoff+i FROM generate_series(0,until_on-p_cutoff) i WHERE extract(dow FROM p_cutoff+i)=old.day_of_week LOOP
   start_at:=public.ccp_coaching_rule_start(tail,d);
   IF start_at<=clock_timestamp() THEN RAISE EXCEPTION 'SERIES_OCCURRENCE_IN_PAST' USING ERRCODE='23514'; END IF;
   SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(t,tail.workplace_id,tail.student_id,tail.group_id,tail.id,d,NULL,'inherit',NULL,30);
   PERFORM public.ccp_coaching_assert_schedule_clear(t,NULL,tail.series_id,NULL,start_at,ctx.duration_minutes);
  END LOOP;
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.series.split',p_request,h,jsonb_build_object('root',old.series_id,'cutoff',p_cutoff,'tail',CASE WHEN tail.id IS NOT NULL THEN to_jsonb(tail) END));
END;
$split_series$;

REVOKE ALL ON FUNCTION public.ccp_coaching_create_series(uuid,uuid,uuid,integer,time,date,date,public.coaching_location,public.coaching_default_resolution,integer,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_create_series(uuid,uuid,uuid,integer,time,date,date,public.coaching_location,public.coaching_default_resolution,integer,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_change_occurrence(uuid,date,timestamptz,text,timestamptz,public.coaching_location,public.coaching_default_resolution,integer,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_change_occurrence(uuid,date,timestamptz,text,timestamptz,public.coaching_location,public.coaching_default_resolution,integer,text,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_revoke_cancelled_occurrence(uuid,bigint,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_revoke_cancelled_occurrence(uuid,bigint,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_split_series(uuid,date,timestamptz,time,public.coaching_location,public.coaching_default_resolution,integer,boolean,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_split_series(uuid,date,timestamptz,time,public.coaching_location,public.coaching_default_resolution,integer,boolean,uuid,boolean) TO authenticated;

-- Preview exact local dates for an unmaterialized occurrence move. The
-- owner-scoped commit re-evaluates this digest while holding the same lock.
CREATE FUNCTION public.ccp_coaching_occurrence_move_review_internal(
 p_slot_id uuid,p_original_occurrence_on date,p_revised_date date,p_revised_time time,
 p_expected_updated_at timestamptz,p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $move_review$
DECLARE t uuid:=auth.uid(); rule public.lesson_slots%ROWTYPE; w public.workplaces%ROWTYPE;
 original_instants timestamptz[]; revised_instants timestamptz[]; ctx record; digest text;
BEGIN
 IF p_slot_id IS NULL OR p_expected_updated_at IS NULL OR NOT isfinite(p_expected_updated_at)
  OR p_original_occurrence_on IS NULL OR NOT isfinite(p_original_occurrence_on)
  OR p_revised_date IS NULL OR NOT isfinite(p_revised_date)
  OR p_revised_time IS NULL OR p_revised_time>=time '24:00'
  OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 4 AND 500 THEN
  RAISE EXCEPTION 'INVALID_SLOT_RESCHEDULE' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(t);
 SELECT * INTO rule FROM public.lesson_slots WHERE teacher_id=t AND id=p_slot_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'CANONICAL_SLOT_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF rule.updated_at IS DISTINCT FROM p_expected_updated_at THEN
  RAISE EXCEPTION 'CANONICAL_SLOT_REVISION_CONFLICT' USING ERRCODE='23505'; END IF;
 IF NOT rule.active OR p_original_occurrence_on<rule.start_date OR
  (rule.end_date IS NOT NULL AND p_original_occurrence_on>rule.end_date) OR
  extract(dow FROM p_original_occurrence_on)<>rule.day_of_week THEN
  RAISE EXCEPTION 'SLOT_RESCHEDULE_NOT_A_RULE_DATE' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=rule.series_id
    AND slot_occurrence_date=p_original_occurrence_on) THEN
  RAISE EXCEPTION 'SLOT_OCCURRENCE_ALREADY_MATERIALIZED' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND series_id=rule.series_id
    AND original_occurrence_on=p_original_occurrence_on AND revoked_at IS NULL) THEN
  RAISE EXCEPTION 'SLOT_OCCURRENCE_ALREADY_HAS_EXCEPTION' USING ERRCODE='23505'; END IF;
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=rule.workplace_id AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'CANONICAL_SLOT_WORKPLACE_NOT_FOUND' USING ERRCODE='42501'; END IF;
 original_instants:=public.ccp_canonical_wall_instants(p_original_occurrence_on+rule.start_time,w.timezone);
 revised_instants:=public.ccp_canonical_wall_instants(p_revised_date+p_revised_time,w.timezone);
 IF cardinality(original_instants)<>1 OR cardinality(revised_instants)<>1 THEN
  RAISE EXCEPTION 'SLOT_RESCHEDULE_AMBIGUOUS_LOCAL_TIME' USING ERRCODE='22023'; END IF;
 IF original_instants[1]<=clock_timestamp() OR revised_instants[1]<=clock_timestamp()
    OR original_instants[1]=revised_instants[1] THEN
  RAISE EXCEPTION 'SLOT_RESCHEDULE_INVALID_TIME' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_validate_schedule_scope(t,rule.workplace_id,rule.student_id,rule.group_id,p_original_occurrence_on);
 PERFORM public.ccp_coaching_validate_schedule_scope(t,rule.workplace_id,rule.student_id,rule.group_id,p_revised_date);
 SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(t,rule.workplace_id,rule.student_id,
  rule.group_id,rule.id,p_revised_date,NULL,'inherit',NULL,30);
 IF EXISTS(SELECT 1 FROM public.teaching_sessions s WHERE s.teacher_id=t AND s.status='completed'
  AND tstzrange(s.starts_at,s.starts_at+s.duration_minutes*interval '1 minute','[)')
    && tstzrange(revised_instants[1],revised_instants[1]+ctx.duration_minutes*interval '1 minute','[)')) THEN
  RAISE EXCEPTION 'SESSION_CONFLICT' USING ERRCODE='23P01'; END IF;
 PERFORM public.ccp_coaching_assert_schedule_clear(t,NULL,rule.series_id,p_original_occurrence_on,
  revised_instants[1],ctx.duration_minutes);
 digest:=public.ccp_coaching_command_hash(jsonb_build_array(t,to_jsonb(rule),w.timezone,
  p_original_occurrence_on,original_instants[1],p_revised_date,p_revised_time,revised_instants[1],to_jsonb(ctx),btrim(p_reason)));
 RETURN jsonb_build_object('slotId',rule.id,'seriesId',rule.series_id,
  'originalOccurrenceOn',p_original_occurrence_on,'originalStartsAt',original_instants[1],
  'revisedStartsAt',revised_instants[1],'timezone',w.timezone,'durationMinutes',ctx.duration_minutes,
  'slotRevision',rule.updated_at,'reviewDigest',digest);
END;
$move_review$;

CREATE FUNCTION public.ccp_coaching_preview_occurrence_move(
 p_slot_id uuid,p_original_occurrence_on date,p_revised_date date,p_revised_time time,
 p_expected_updated_at timestamptz,p_reason text
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $preview_move$
 SELECT public.ccp_coaching_occurrence_move_review_internal(p_slot_id,p_original_occurrence_on,
  p_revised_date,p_revised_time,p_expected_updated_at,p_reason)||jsonb_build_object('requiresExplicitApproval',true,'writesPerformed',false);
$preview_move$;

CREATE FUNCTION public.ccp_coaching_commit_occurrence_move(
 p_slot_id uuid,p_original_occurrence_on date,p_revised_date date,p_revised_time time,
 p_expected_updated_at timestamptz,p_reason text,p_review_digest text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $commit_move$
DECLARE h text; prior jsonb; reviewed jsonb; moved jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_review_digest IS NULL OR p_review_digest !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'INVALID_SLOT_RESCHEDULE' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_array(p_slot_id,p_original_occurrence_on,p_revised_date,
  p_revised_time,p_expected_updated_at,btrim(p_reason),p_review_digest));
 prior:=public.ccp_coaching_begin_command('coaching.series.reviewedMove',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 reviewed:=public.ccp_coaching_occurrence_move_review_internal(p_slot_id,p_original_occurrence_on,
  p_revised_date,p_revised_time,p_expected_updated_at,p_reason);
 IF reviewed->>'reviewDigest' IS DISTINCT FROM p_review_digest THEN
  RAISE EXCEPTION 'SLOT_RESCHEDULE_REVIEW_CONFLICT' USING ERRCODE='23505'; END IF;
 moved:=public.ccp_coaching_apply_occurrence_change(auth.uid(),(reviewed->>'seriesId')::uuid,p_original_occurrence_on,
  p_expected_updated_at,'reschedule',(reviewed->>'revisedStartsAt')::timestamptz,NULL,'inherit',NULL,p_reason,p_request);
 RETURN public.ccp_coaching_finish_command('coaching.series.reviewedMove',p_request,h,
  reviewed||jsonb_build_object('sessionId',moved->'session'->>'id','exceptionId',moved->'exception'->>'id',
   'idempotencyKey',p_request));
END;
$commit_move$;
REVOKE ALL ON FUNCTION public.ccp_coaching_occurrence_move_review_internal(uuid,date,date,time,timestamptz,text)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_occurrence_move(uuid,date,date,time,timestamptz,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_occurrence_move(uuid,date,date,time,timestamptz,text) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_commit_occurrence_move(uuid,date,date,time,timestamptz,text,text,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_commit_occurrence_move(uuid,date,date,time,timestamptz,text,text,uuid,boolean) TO authenticated;

-- Scoped future edits are review-bound native series operations, not a
-- materialization request. An existing session keeps its immutable original
-- date, frozen roster and planned/observed snapshots. No record is deleted.
CREATE FUNCTION public.ccp_coaching_review_scoped_series_internal(
 p_slot_id uuid,p_scope text,p_cutoff date,p_tail_id uuid,p_changes jsonb,p_to date,
 p_expected_updated_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $scoped_review$
DECLARE
 t uuid:=auth.uid(); anchor public.lesson_slots%ROWTYPE; rule public.lesson_slots%ROWTYPE;
 earlier public.lesson_slots%ROWTYPE; w public.workplaces%ROWTYPE; ctx record;
 previous_ctx record; today date; bound date; from_on date; old_first date; new_first date;
 d date; nearby date; through_on date; wall timestamptz[]; previous_wall timestamptz[];
 start_at timestamptz; previous_at timestamptz; now_at timestamptz;
 new_weekday integer; new_time time; new_duration integer;
 new_resolution public.coaching_default_resolution; changing_weekday boolean;
 target_id uuid; edits jsonb:='[]'; plan jsonb:='[]'; date_changes jsonb:='[]';
 retained jsonb; exceptions jsonb; review jsonb; digest text; used_tail boolean:=false;
 old_dates jsonb; new_dates jsonb; evidence_count integer;
BEGIN
 IF p_slot_id IS NULL OR p_expected_updated_at IS NULL OR NOT isfinite(p_expected_updated_at)
  OR p_scope IS NULL OR p_scope NOT IN ('this_and_future','entire_series')
  OR (p_scope='this_and_future' AND (p_cutoff IS NULL OR NOT isfinite(p_cutoff)))
  OR (p_scope='entire_series' AND p_cutoff IS NOT NULL) OR p_slot_id=p_tail_id
  OR p_to IS NULL OR NOT isfinite(p_to)
  OR jsonb_typeof(p_changes) IS DISTINCT FROM 'object' OR p_changes='{}'::jsonb
  OR p_changes-ARRAY['startTime','durationMinutes','dayOfWeek']<>'{}'::jsonb
  OR (p_changes?'startTime' AND (jsonb_typeof(p_changes->'startTime') IS DISTINCT FROM 'string'
   OR (p_changes->>'startTime') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'))
  OR (p_changes?'durationMinutes' AND CASE WHEN jsonb_typeof(p_changes->'durationMinutes')='number'
    AND (p_changes->>'durationMinutes')~'^[0-9]{1,3}$'
    THEN (p_changes->>'durationMinutes')::integer NOT BETWEEN 15 AND 480 ELSE true END)
  OR (p_changes?'dayOfWeek' AND (jsonb_typeof(p_changes->'dayOfWeek') IS DISTINCT FROM 'number'
    OR (p_changes->>'dayOfWeek') !~ '^[0-6]$')) THEN
  RAISE EXCEPTION 'RECURRENCE_SCOPE_INVALID_FIELDS' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(t);
 SELECT * INTO anchor FROM public.lesson_slots WHERE teacher_id=t AND id=p_slot_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF anchor.updated_at IS DISTINCT FROM p_expected_updated_at THEN
  RAISE EXCEPTION 'RECURRENCE_SCOPE_REVISION_CONFLICT' USING ERRCODE='23505'; END IF;
 IF p_tail_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.lesson_slots WHERE teacher_id=t AND id=p_tail_id) THEN
  RAISE EXCEPTION 'RECURRENCE_SCOPE_TAIL_CONFLICT' USING ERRCODE='23505'; END IF;
 SELECT * INTO w FROM public.workplaces WHERE teacher_id=t AND id=anchor.workplace_id AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_WORKPLACE_REQUIRED' USING ERRCODE='42501'; END IF;
 now_at:=clock_timestamp(); today:=(now_at AT TIME ZONE w.timezone)::date; bound:=today+1;
 IF p_scope='this_and_future' THEN
  IF NOT anchor.active OR p_cutoff<today OR p_cutoff<anchor.start_date
    OR (anchor.end_date IS NOT NULL AND p_cutoff>anchor.end_date)
    OR extract(dow FROM p_cutoff)<>anchor.day_of_week THEN
   RAISE EXCEPTION 'RECURRENCE_SCOPE_INVALID_CUTOFF' USING ERRCODE='22023'; END IF;
  wall:=public.ccp_canonical_wall_instants(p_cutoff+anchor.start_time,w.timezone);
  IF cardinality(wall)<>1 THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME' USING ERRCODE='22023'; END IF;
  IF wall[1]<=now_at THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_INVALID_CUTOFF' USING ERRCODE='22023'; END IF;
  bound:=p_cutoff;
 ELSE
  SELECT * INTO rule FROM public.lesson_slots WHERE teacher_id=t AND series_id=anchor.series_id AND active
   AND start_date<=today AND (end_date IS NULL OR end_date>=today) AND day_of_week=extract(dow FROM today);
  IF FOUND THEN
   wall:=public.ccp_canonical_wall_instants(today+rule.start_time,w.timezone);
   IF cardinality(wall)<>1 THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME' USING ERRCODE='22023'; END IF;
   IF wall[1]>now_at THEN bound:=today; END IF;
  END IF;
 END IF;
 IF p_changes?'dayOfWeek' AND bound<=today THEN
  RAISE EXCEPTION 'RECURRENCE_SCOPE_WEEKDAY_SAME_DAY_UNSUPPORTED' USING ERRCODE='22023'; END IF;
 IF p_to<bound OR p_to>bound+366 THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_INVALID_RANGE' USING ERRCODE='22023'; END IF;
 -- The digest pins the complete affected original-date evidence, even beyond
 -- the bounded preview horizon. This is deliberately not a replacement scan.
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.slot_occurrence_date,s.id),'[]'::jsonb)
 INTO retained FROM (SELECT * FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=anchor.series_id
   AND slot_occurrence_date>=bound ORDER BY slot_occurrence_date,id LIMIT 2001) s;
 SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.original_occurrence_on,e.id),'[]'::jsonb)
 INTO exceptions FROM (SELECT * FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND series_id=anchor.series_id
   AND original_occurrence_on>=bound ORDER BY original_occurrence_on,id LIMIT 2001) e;
 IF jsonb_array_length(retained)>2000 OR jsonb_array_length(exceptions)>2000 THEN
  RAISE EXCEPTION 'RECURRENCE_SCOPE_REVIEW_RANGE_INCOMPLETE' USING ERRCODE='22023'; END IF;
 FOR rule IN SELECT * FROM public.lesson_slots WHERE teacher_id=t AND series_id=anchor.series_id AND active
  AND (end_date IS NULL OR end_date>=bound) ORDER BY start_date,id
 LOOP
  from_on:=greatest(bound,rule.start_date);
  old_first:=from_on+((rule.day_of_week-extract(dow FROM from_on)::integer+7)%7);
  IF rule.end_date IS NOT NULL AND old_first>rule.end_date THEN CONTINUE; END IF;
  new_weekday:=coalesce((p_changes->>'dayOfWeek')::integer,rule.day_of_week);
  new_time:=coalesce((p_changes->>'startTime')::time,rule.start_time);
  new_resolution:=CASE WHEN p_changes?'durationMinutes' THEN 'specified'::public.coaching_default_resolution ELSE rule.duration_resolution END;
  new_duration:=coalesce((p_changes->>'durationMinutes')::integer,rule.duration_minutes);
  changing_weekday:=new_weekday<>rule.day_of_week;
  new_first:=from_on+((new_weekday-extract(dow FROM from_on)::integer+7)%7);
  IF changing_weekday AND (rule.end_date IS NULL OR NOT isfinite(rule.end_date)
    OR rule.end_date>p_to OR new_first>rule.end_date) THEN
   RAISE EXCEPTION 'RECURRENCE_SCOPE_WEEKDAY_COMPLETE_FINITE_RANGE_REQUIRED' USING ERRCODE='22023'; END IF;
  IF old_first>p_to OR new_first>p_to OR jsonb_array_length(edits)>=64 THEN
   RAISE EXCEPTION 'RECURRENCE_SCOPE_REVIEW_RANGE_INCOMPLETE' USING ERRCODE='22023'; END IF;
  IF rule.start_date<from_on THEN
   IF p_tail_id IS NULL THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_TAIL_ID_REQUIRED' USING ERRCODE='22023'; END IF;
   IF used_tail THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_INVALID_TARGET' USING ERRCODE='22023'; END IF;
   target_id:=p_tail_id; used_tail:=true;
  ELSE target_id:=rule.id; END IF;
  IF changing_weekday THEN
   IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=anchor.series_id
     AND slot_occurrence_date BETWEEN from_on AND rule.end_date)
    OR EXISTS(SELECT 1 FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND series_id=anchor.series_id
     AND original_occurrence_on BETWEEN from_on AND rule.end_date AND revoked_at IS NULL) THEN
    RAISE EXCEPTION 'RECURRENCE_SCOPE_WEEKDAY_ORIGINAL_EVIDENCE' USING ERRCODE='23514'; END IF;
   old_dates:='[]'; new_dates:='[]';
   FOR d IN SELECT old_first+7*n FROM generate_series(0,(rule.end_date-old_first)/7) n LOOP
    wall:=public.ccp_canonical_wall_instants(d+rule.start_time,w.timezone);
    IF cardinality(wall)<>1 THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME' USING ERRCODE='22023'; END IF;
    old_dates:=old_dates||jsonb_build_array(d);
   END LOOP;
   FOR d IN SELECT new_first+7*n FROM generate_series(0,(rule.end_date-new_first)/7) n LOOP
    new_dates:=new_dates||jsonb_build_array(d);
   END LOOP;
   date_changes:=date_changes||jsonb_build_array(jsonb_build_object('sourceSlotId',rule.id,'targetSlotId',target_id,
    'oldOriginalDates',old_dates,'newOriginalDates',new_dates));
  END IF;
  edits:=edits||jsonb_build_array(jsonb_build_object('before',to_jsonb(rule),'targetId',target_id,
   'from',from_on,'weekday',new_weekday,'startTime',new_time,'durationResolution',new_resolution,'durationMinutes',new_duration));
  through_on:=least(coalesce(rule.end_date,p_to),p_to);
  -- Avoid negative division truncating toward zero when no date is eligible.
  IF new_first>through_on THEN CONTINUE; END IF;
  FOR d IN SELECT new_first+7*n FROM generate_series(0,(through_on-new_first)/7) n LOOP
   IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=anchor.series_id AND slot_occurrence_date=d)
    OR EXISTS(SELECT 1 FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND series_id=anchor.series_id
     AND original_occurrence_on=d AND revoked_at IS NULL) THEN CONTINUE; END IF;
   wall:=public.ccp_canonical_wall_instants(d+new_time,w.timezone);
   IF cardinality(wall)<>1 THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME' USING ERRCODE='22023'; END IF;
   start_at:=wall[1];
   IF start_at<=now_at THEN RAISE EXCEPTION 'RECURRENCE_SCOPE_PROPOSED_START_PASSED' USING ERRCODE='22023'; END IF;
   PERFORM public.ccp_coaching_validate_schedule_scope(t,rule.workplace_id,rule.student_id,rule.group_id,d);
   SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(t,rule.workplace_id,rule.student_id,rule.group_id,rule.id,d,
    NULL,CASE WHEN p_changes?'durationMinutes' THEN 'specified'::public.coaching_default_resolution ELSE 'inherit'::public.coaching_default_resolution END,
    CASE WHEN p_changes?'durationMinutes' THEN new_duration END,30);
   PERFORM public.ccp_coaching_assert_schedule_clear(t,NULL,anchor.series_id,NULL,start_at,ctx.duration_minutes);
   -- Do not ignore the untouched earlier portion of the same series near a
   -- segment boundary, or another proposed occurrence in this review.
   FOR earlier IN SELECT * FROM public.lesson_slots WHERE teacher_id=t AND series_id=anchor.series_id AND active
     AND start_date<bound AND (end_date IS NULL OR end_date>=d-1) LOOP
    FOR nearby IN SELECT d+i FROM generate_series(-1,1) i WHERE d+i<bound AND d+i>=earlier.start_date
      AND (earlier.end_date IS NULL OR d+i<=earlier.end_date) AND extract(dow FROM d+i)=earlier.day_of_week LOOP
     IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND source_series_id=anchor.series_id AND slot_occurrence_date=nearby)
      OR EXISTS(SELECT 1 FROM public.slot_occurrence_exceptions WHERE teacher_id=t AND series_id=anchor.series_id
        AND original_occurrence_on=nearby AND revoked_at IS NULL) THEN CONTINUE; END IF;
     previous_wall:=public.ccp_canonical_wall_instants(nearby+earlier.start_time,w.timezone);
     SELECT * INTO previous_ctx FROM public.ccp_coaching_resolve_context(t,earlier.workplace_id,earlier.student_id,earlier.group_id,earlier.id,nearby,NULL,'inherit',NULL,30);
     FOREACH previous_at IN ARRAY previous_wall LOOP
      IF tstzrange(previous_at,previous_at+previous_ctx.duration_minutes*interval '1 minute','[)')
       && tstzrange(start_at,start_at+ctx.duration_minutes*interval '1 minute','[)') THEN
       RAISE EXCEPTION 'SESSION_CONFLICT' USING ERRCODE='23P01'; END IF;
     END LOOP;
    END LOOP;
   END LOOP;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(plan) proposed
    WHERE tstzrange((proposed->>'startsAt')::timestamptz,(proposed->>'startsAt')::timestamptz+(proposed->>'durationMinutes')::integer*interval '1 minute','[)')
     && tstzrange(start_at,start_at+ctx.duration_minutes*interval '1 minute','[)')) THEN
    RAISE EXCEPTION 'SESSION_CONFLICT' USING ERRCODE='23P01'; END IF;
   plan:=plan||jsonb_build_array(jsonb_build_object('on',d,'startsAt',start_at,'localTime',new_time,
    'timezone',w.timezone,'durationMinutes',ctx.duration_minutes,'targetSlotId',target_id,'context',to_jsonb(ctx)));
  END LOOP;
 END LOOP;
 IF edits='[]'::jsonb OR (p_tail_id IS NOT NULL AND NOT used_tail) THEN
  RAISE EXCEPTION 'RECURRENCE_SCOPE_INVALID_TARGET' USING ERRCODE='22023'; END IF;
 digest:=public.ccp_coaching_command_hash(jsonb_build_array(t,to_jsonb(anchor),w.timezone,p_scope,bound,
   p_tail_id,p_changes,p_to,edits,plan,retained,exceptions,date_changes));
 evidence_count:=jsonb_array_length(retained);
 review:=jsonb_build_object('seriesId',anchor.series_id,'anchorId',anchor.id,'scope',p_scope,'successorId',p_tail_id,
  'cutoff',bound,'reviewThrough',p_to,'reviewDigest',digest,'sourceRevision',anchor.updated_at,
  'planned',jsonb_array_length(plan),'affectedSegments',jsonb_array_length(edits),
  'replaceableDrafts',0,'preservedHistory',evidence_count,'occurrences',plan);
 IF p_changes?'dayOfWeek' THEN review:=review||jsonb_build_object('weekdayDateChanges',date_changes); END IF;
 RETURN jsonb_build_object('review',review,'edits',edits);
END;
$scoped_review$;

CREATE FUNCTION public.ccp_coaching_preview_scoped_series(
 p_slot_id uuid,p_scope text,p_cutoff date,p_tail_id uuid,p_changes jsonb,p_to date,p_expected_updated_at timestamptz
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $scoped_preview$
 SELECT public.ccp_coaching_review_scoped_series_internal(p_slot_id,p_scope,p_cutoff,p_tail_id,p_changes,p_to,p_expected_updated_at)->'review'||jsonb_build_object('changes',p_changes,'requiresExplicitApproval',true,'writesPerformed',false);
$scoped_preview$;

CREATE FUNCTION public.ccp_coaching_commit_scoped_series(
 p_slot_id uuid,p_scope text,p_cutoff date,p_tail_id uuid,p_changes jsonb,p_to date,p_expected_updated_at timestamptz,
 p_review_digest text,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $scoped_commit$
DECLARE t uuid:=auth.uid(); h text; prior jsonb; reviewed jsonb; edit jsonb;
 original public.lesson_slots%ROWTYPE; target_id uuid; from_on date;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_review_digest IS NULL OR p_review_digest !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'RECURRENCE_SCOPE_INVALID_FIELDS' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_array(p_slot_id,p_scope,p_cutoff,p_tail_id,p_changes,p_to,p_expected_updated_at,p_review_digest));
 prior:=public.ccp_coaching_begin_command('coaching.series.scopedEdit',p_request,h);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 reviewed:=public.ccp_coaching_review_scoped_series_internal(p_slot_id,p_scope,p_cutoff,p_tail_id,p_changes,p_to,p_expected_updated_at);
 IF reviewed->'review'->>'reviewDigest' IS DISTINCT FROM p_review_digest THEN
  RAISE EXCEPTION 'RECURRENCE_SCOPE_REVIEW_CONFLICT' USING ERRCODE='23505'; END IF;
 FOR edit IN SELECT * FROM jsonb_array_elements(reviewed->'edits') LOOP
  original:=jsonb_populate_record(NULL::public.lesson_slots,edit->'before');
  target_id:=(edit->>'targetId')::uuid; from_on:=(edit->>'from')::date;
  IF target_id<>original.id THEN
   UPDATE public.lesson_slots SET end_date=from_on-1,updated_at=clock_timestamp()
    WHERE teacher_id=t AND id=original.id;
   INSERT INTO public.lesson_slots(id,teacher_id,workplace_id,student_id,group_id,series_id,day_of_week,
    start_time,duration_resolution,duration_minutes,default_location,start_date,end_date)
   VALUES(target_id,t,original.workplace_id,original.student_id,original.group_id,original.series_id,
    (edit->>'weekday')::integer,(edit->>'startTime')::time,(edit->>'durationResolution')::public.coaching_default_resolution,
    (edit->>'durationMinutes')::integer,original.default_location,from_on,original.end_date);
  ELSE
   UPDATE public.lesson_slots SET day_of_week=(edit->>'weekday')::integer,start_time=(edit->>'startTime')::time,
    duration_resolution=(edit->>'durationResolution')::public.coaching_default_resolution,
    duration_minutes=(edit->>'durationMinutes')::integer,updated_at=clock_timestamp()
   WHERE teacher_id=t AND id=original.id;
  END IF;
 END LOOP;
 RETURN public.ccp_coaching_finish_command('coaching.series.scopedEdit',p_request,h,
  (reviewed->'review')||jsonb_build_object('idempotencyKey',p_request,'removedFutureDrafts',0));
END;
$scoped_commit$;
REVOKE ALL ON FUNCTION public.ccp_coaching_review_scoped_series_internal(uuid,text,date,uuid,jsonb,date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_scoped_series(uuid,text,date,uuid,jsonb,date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_scoped_series(uuid,text,date,uuid,jsonb,date,timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_commit_scoped_series(uuid,text,date,uuid,jsonb,date,timestamptz,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_commit_scoped_series(uuid,text,date,uuid,jsonb,date,timestamptz,text,uuid,boolean) TO authenticated;
