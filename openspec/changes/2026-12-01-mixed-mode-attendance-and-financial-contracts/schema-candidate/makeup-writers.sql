-- A make-up is a new private occurrence linked to one verified missed
-- participant. Its original cancellation/absence remains historical.
CREATE UNIQUE INDEX teaching_sessions_one_makeup_source
 ON public.teaching_sessions(teacher_id,makeup_for_session_id,makeup_for_student_id)
 WHERE makeup_for_session_id IS NOT NULL;

-- Runs after cancellation notice snapshots; an existing same-status
-- observation keeps its historical eligibility and expiry on note correction.
CREATE FUNCTION public.ccp_coaching_freeze_makeup_policy()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $freeze_makeup$
DECLARE settings public.teacher_settings%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 IF NEW.status NOT IN ('absent','student_cancelled','teacher_cancelled') THEN
  NEW.makeup_eligible_snapshot:=NULL;NEW.makeup_expires_at_snapshot:=NULL;NEW.makeup_policy_snapshot_origin:=NULL;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND OLD.status=NEW.status THEN
  NEW.makeup_eligible_snapshot:=OLD.makeup_eligible_snapshot;
  IF NEW.status='student_cancelled' AND NEW.notice_at IS DISTINCT FROM OLD.notice_at AND OLD.makeup_policy_snapshot_origin='observed' THEN
   NEW.makeup_eligible_snapshot:=coalesce(NEW.cancellation_policy_snapshot_origin='observed' AND
    CASE WHEN NEW.cancellation_session_starts_at_snapshot-NEW.notice_at>=NEW.cancellation_window_hours_snapshot*interval '1 hour'
     THEN NEW.cancellation_timely_earns_makeup_snapshot ELSE NEW.cancellation_late_earns_makeup_snapshot END,false);
  END IF;
  NEW.makeup_expires_at_snapshot:=OLD.makeup_expires_at_snapshot;
  NEW.makeup_policy_snapshot_origin:=OLD.makeup_policy_snapshot_origin;
  RETURN NEW;
 END IF;
 IF NEW.status_origin='restored_unverified' OR
  (auth.uid()=NEW.teacher_id AND current_setting('ccp.backup_import_teacher',true)=NEW.teacher_id::text) THEN
  NEW.makeup_eligible_snapshot:=false;NEW.makeup_expires_at_snapshot:=NULL;NEW.makeup_policy_snapshot_origin:='restored_unverified';
  RETURN NEW;
 END IF;
 SELECT * INTO settings FROM public.teacher_settings WHERE teacher_id=NEW.teacher_id;
 NEW.makeup_eligible_snapshot:=coalesce(CASE NEW.status
  WHEN 'absent' THEN coalesce(settings.no_show_earns_makeup,false)
  WHEN 'teacher_cancelled' THEN coalesce(settings.teacher_cancel_earns_makeup,true)
  WHEN 'student_cancelled' THEN NEW.cancellation_policy_snapshot_origin='observed' AND
   CASE WHEN NEW.cancellation_session_starts_at_snapshot-NEW.notice_at>=NEW.cancellation_window_hours_snapshot*interval '1 hour'
    THEN NEW.cancellation_timely_earns_makeup_snapshot ELSE NEW.cancellation_late_earns_makeup_snapshot END
 END,false);
 NEW.makeup_policy_snapshot_origin:='observed';
 NEW.makeup_expires_at_snapshot:=CASE WHEN settings.makeup_credit_expiry_days IS NOT NULL THEN
  coalesce(NEW.marked_at,clock_timestamp())+make_interval(days=>settings.makeup_credit_expiry_days) END;
 RETURN NEW;
END;
$freeze_makeup$;
CREATE TRIGGER coaching_freeze_makeup_policy BEFORE INSERT OR UPDATE ON public.session_attendance
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_freeze_makeup_policy();
REVOKE ALL ON FUNCTION public.ccp_coaching_freeze_makeup_policy() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_makeup_eligible(
 p_teacher uuid,p_session uuid,p_student uuid
) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $makeup_eligible$
 SELECT EXISTS(SELECT 1 FROM public.teaching_sessions s JOIN public.session_attendance a
  ON a.teacher_id=s.teacher_id AND a.session_id=s.id
  WHERE s.teacher_id=p_teacher AND s.id=p_session AND a.student_id=p_student
   AND s.status IN ('completed','cancelled') AND a.status_origin='teacher_observed'
   AND a.makeup_policy_snapshot_origin='observed' AND a.makeup_eligible_snapshot IS TRUE
   AND (a.makeup_expires_at_snapshot IS NULL OR a.makeup_expires_at_snapshot>statement_timestamp()))
$makeup_eligible$;

CREATE FUNCTION public.ccp_coaching_create_makeup(
 p_source_session uuid,p_student uuid,p_expected_source_revision timestamptz,
 p_expected_attendance_revision timestamptz,p_start timestamptz,p_location public.coaching_location,
 p_duration_resolution public.coaching_default_resolution,p_duration integer,p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $create_makeup$
DECLARE t uuid:=auth.uid(); h text; replay jsonb; source public.teaching_sessions%ROWTYPE;
 a public.session_attendance%ROWTYPE; target public.teaching_sessions%ROWTYPE;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_source_session IS NULL OR p_student IS NULL
  OR p_expected_source_revision IS NULL OR p_expected_attendance_revision IS NULL OR p_start IS NULL OR NOT isfinite(p_start)
  OR NOT public.ccp_coaching_duration_default_valid(p_duration_resolution,p_duration)
  OR (p_location IS DISTINCT FROM NULL AND NOT public.ccp_coaching_location_valid(p_location)) THEN
  RAISE EXCEPTION 'INVALID_MAKEUP_CONFIRMATION' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('source',p_source_session,'student',p_student,
  'sourceRevision',p_expected_source_revision,'attendanceRevision',p_expected_attendance_revision,'start',p_start,
  'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,'durationMinutes',p_duration));
 replay:=public.ccp_coaching_begin_command('coaching.makeup.create',p_request,h);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 IF p_start<=clock_timestamp() THEN RAISE EXCEPTION 'MAKEUP_MUST_BE_FUTURE' USING ERRCODE='23514'; END IF;
 SELECT * INTO source FROM public.teaching_sessions WHERE teacher_id=t AND id=p_source_session FOR UPDATE;
 IF NOT FOUND OR source.updated_at IS DISTINCT FROM p_expected_source_revision THEN
  RAISE EXCEPTION 'STALE_MAKEUP_SOURCE' USING ERRCODE='23514'; END IF;
 SELECT * INTO a FROM public.session_attendance WHERE teacher_id=t AND session_id=source.id AND student_id=p_student FOR UPDATE;
 IF NOT FOUND OR a.updated_at IS DISTINCT FROM p_expected_attendance_revision OR
  NOT public.ccp_coaching_makeup_eligible(t,source.id,p_student) THEN RAISE EXCEPTION 'MAKEUP_SOURCE_NOT_ELIGIBLE' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.teaching_sessions WHERE teacher_id=t AND makeup_for_session_id=source.id AND makeup_for_student_id=p_student) THEN
  RAISE EXCEPTION 'MAKEUP_SOURCE_ALREADY_USED' USING ERRCODE='23514'; END IF;
 target:=public.ccp_coaching_create_schedule_session(t,source.workplace_id,p_student,NULL,NULL,NULL,NULL,p_start,
  'Make-up lesson',p_location,p_duration_resolution,p_duration,p_request);
 UPDATE public.teaching_sessions SET makeup_for_session_id=source.id,makeup_for_student_id=p_student,
  updated_at=clock_timestamp() WHERE teacher_id=t AND id=target.id RETURNING * INTO target;
 RETURN public.ccp_coaching_finish_command('coaching.makeup.create',p_request,h,jsonb_build_object('session',to_jsonb(target)));
END;
$create_makeup$;

-- Validate immutable root attribution and cancellation evidence on the
-- exceptional write boundary as well as on the reviewed command.
CREATE FUNCTION public.ccp_coaching_makeup_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $makeup_guard$
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.makeup_for_session_id IS NOT NULL AND
  (NEW.makeup_for_session_id,NEW.makeup_for_student_id) IS DISTINCT FROM (OLD.makeup_for_session_id,OLD.makeup_for_student_id) THEN
  RAISE EXCEPTION 'MAKEUP_SOURCE_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF NEW.makeup_for_session_id IS NOT NULL AND (TG_OP='INSERT' OR OLD.makeup_for_session_id IS NULL) THEN
  PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
  IF NEW.student_id IS DISTINCT FROM NEW.makeup_for_student_id OR NEW.group_id IS NOT NULL OR NEW.roster_mode<>'standard'
   OR NEW.source_series_id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.teaching_sessions source
    WHERE source.teacher_id=NEW.teacher_id AND source.id=NEW.makeup_for_session_id AND source.workplace_id=NEW.workplace_id)
   OR NOT public.ccp_coaching_makeup_eligible(NEW.teacher_id,NEW.makeup_for_session_id,NEW.makeup_for_student_id) THEN
   RAISE EXCEPTION 'INVALID_MAKEUP_SOURCE' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END;
$makeup_guard$;
CREATE TRIGGER coaching_makeup_guard BEFORE INSERT OR UPDATE OF makeup_for_session_id,makeup_for_student_id ON public.teaching_sessions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_makeup_guard();
REVOKE ALL ON FUNCTION public.ccp_coaching_makeup_eligible(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_makeup_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_create_makeup(uuid,uuid,timestamptz,timestamptz,timestamptz,public.coaching_location,public.coaching_default_resolution,integer,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_create_makeup(uuid,uuid,timestamptz,timestamptz,timestamptz,public.coaching_location,public.coaching_default_resolution,integer,uuid,boolean) TO authenticated;
