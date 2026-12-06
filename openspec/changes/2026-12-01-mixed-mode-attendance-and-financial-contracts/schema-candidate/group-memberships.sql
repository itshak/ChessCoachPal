-- Inactive successor: one dated group membership authority.
-- Inclusive civil dates in the group's workplace. No automatic workplace
-- enrollment, no reopening or erasing a prior membership, no inferred debt.
ALTER TABLE public.group_enrollments
 DROP CONSTRAINT group_enrollments_group_id_student_id_key,
 ADD COLUMN workplace_enrollment_id uuid,
 ADD COLUMN starts_on date,
 ADD COLUMN ends_on date,
 ADD COLUMN start_date_unknown boolean NOT NULL DEFAULT false,
 ADD COLUMN source text NOT NULL DEFAULT 'manual',
 ADD COLUMN cancelled_at timestamptz,
 ADD COLUMN end_reason text,
 ADD COLUMN cancel_reason text,
 ADD COLUMN revision bigint NOT NULL DEFAULT 1,
 ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ADD CONSTRAINT coaching_group_membership_owner UNIQUE(id,teacher_id),
 ADD CONSTRAINT coaching_group_membership_dates CHECK(
  (starts_on IS NULL OR isfinite(starts_on)) AND (ends_on IS NULL OR isfinite(ends_on))
  AND (starts_on IS NULL OR ends_on IS NULL OR ends_on>=starts_on)),
 ADD CONSTRAINT coaching_group_membership_origin CHECK(
  (start_date_unknown AND starts_on IS NULL AND source='legacy_operator' AND workplace_enrollment_id IS NULL)
  OR (NOT start_date_unknown AND starts_on IS NOT NULL AND source IN ('manual','spreadsheet','reimport')
      AND workplace_enrollment_id IS NOT NULL)),
 ADD CONSTRAINT coaching_group_membership_cancellation CHECK(
  (cancelled_at IS NULL AND cancel_reason IS NULL) OR
  (cancelled_at IS NOT NULL AND length(btrim(coalesce(cancel_reason,''))) BETWEEN 8 AND 1000)),
 ADD CONSTRAINT coaching_group_membership_end_reason CHECK(
  end_reason IS NULL OR (ends_on IS NOT NULL AND length(btrim(end_reason)) BETWEEN 8 AND 1000)),
 ADD CONSTRAINT coaching_group_membership_revision CHECK(revision>=1),
 ADD CONSTRAINT coaching_group_membership_no_overlap EXCLUDE USING gist(
  teacher_id WITH =,group_id WITH =,student_id WITH =,
  daterange(starts_on,CASE WHEN ends_on IS NULL THEN NULL ELSE ends_on+1 END,'[)') WITH &&
 ) WHERE(cancelled_at IS NULL),
 ADD CONSTRAINT coaching_group_membership_parent_fk FOREIGN KEY(workplace_enrollment_id,teacher_id)
  REFERENCES public.workplace_enrollments(id,teacher_id) ON DELETE RESTRICT;

CREATE INDEX coaching_group_membership_parent_idx
 ON public.group_enrollments(teacher_id,workplace_enrollment_id);
CREATE INDEX coaching_group_membership_asof_idx
 ON public.group_enrollments(teacher_id,group_id,starts_on,ends_on,student_id)
 WHERE cancelled_at IS NULL;

CREATE TABLE public.group_membership_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL,
 membership_id uuid NOT NULL,
 revision bigint NOT NULL CHECK(revision>=1),
 action text NOT NULL CHECK(action IN ('join','end','cancel')),
 before_state jsonb CHECK(before_state IS NULL OR jsonb_typeof(before_state)='object'),
 after_state jsonb NOT NULL CHECK(jsonb_typeof(after_state)='object'),
 actor_id uuid NOT NULL CHECK(actor_id=teacher_id),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(teacher_id,membership_id,revision),
 FOREIGN KEY(membership_id,teacher_id) REFERENCES public.group_enrollments(id,teacher_id) ON DELETE RESTRICT
);
ALTER TABLE public.group_membership_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY coaching_group_events_read ON public.group_membership_events
 FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
REVOKE ALL ON public.group_membership_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.group_membership_events TO authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.group_enrollments FROM PUBLIC,anon,authenticated,service_role;

-- This replaces the predecessor's current-date-only trigger. A known group
-- interval belongs to one verified parent interval; crossing a boundary
-- requires explicitly joining a second interval, not ignoring a gap.
CREATE FUNCTION public.ccp_group_enrollment_period_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $group_period$
DECLARE parent public.workplace_enrollments%ROWTYPE;
 restoring boolean;
BEGIN
 IF TG_OP='DELETE' THEN
  IF public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'GROUP_MEMBERSHIP_HISTORY_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 restoring:=public.ccp_successor_recovery_active(NEW.teacher_id,'restore');
 IF TG_OP='UPDATE' THEN
  IF (NEW.id,NEW.teacher_id,NEW.group_id,NEW.workplace_id,NEW.student_id,NEW.workplace_enrollment_id,
      NEW.starts_on,NEW.start_date_unknown,NEW.source,NEW.created_at)
    IS DISTINCT FROM
     (OLD.id,OLD.teacher_id,OLD.group_id,OLD.workplace_id,OLD.student_id,OLD.workplace_enrollment_id,
      OLD.starts_on,OLD.start_date_unknown,OLD.source,OLD.created_at)
   OR OLD.cancelled_at IS NOT NULL
   OR (NEW.ends_on IS DISTINCT FROM OLD.ends_on AND OLD.ends_on IS NOT NULL
       AND (NEW.ends_on IS NULL OR NEW.ends_on>OLD.ends_on)) THEN
   RAISE EXCEPTION 'GROUP_MEMBERSHIP_IDENTITY_OR_HISTORY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  NEW.revision:=OLD.revision+1;
  NEW.updated_at:=clock_timestamp();
 ELSIF NOT restoring THEN
  IF NEW.start_date_unknown OR NEW.cancelled_at IS NOT NULL OR NEW.revision<>1 OR NEW.source<>'manual' THEN
   RAISE EXCEPTION 'GROUP_MEMBERSHIP_REQUIRES_VERIFIED_START' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.students s WHERE s.teacher_id=NEW.teacher_id
   AND s.id=NEW.student_id AND s.archived_at IS NULL) THEN
   RAISE EXCEPTION 'GROUP_STUDENT_NOT_ACTIVE' USING ERRCODE='23514'; END IF;
 END IF;
 IF NOT NEW.start_date_unknown THEN
  SELECT * INTO parent FROM public.workplace_enrollments e WHERE e.id=NEW.workplace_enrollment_id
   AND e.teacher_id=NEW.teacher_id AND e.workplace_id=NEW.workplace_id AND e.student_id=NEW.student_id FOR SHARE;
  IF NOT FOUND OR parent.start_date_unknown OR parent.starts_on>NEW.starts_on
   OR (NEW.cancelled_at IS NULL AND (parent.cancelled_at IS NOT NULL OR
      (parent.ends_on IS NOT NULL AND (NEW.ends_on IS NULL OR NEW.ends_on>parent.ends_on)))) THEN
   RAISE EXCEPTION 'GROUP_MEMBERSHIP_OUTSIDE_VERIFIED_WORKPLACE_PERIOD' USING ERRCODE='23514'; END IF;
 ELSIF TG_OP='INSERT' AND NOT restoring THEN
  RAISE EXCEPTION 'GROUP_UNKNOWN_START_RESTORE_ONLY' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$group_period$;
CREATE TRIGGER coaching_group_membership_guard BEFORE INSERT OR UPDATE OR DELETE ON public.group_enrollments
 FOR EACH ROW EXECUTE FUNCTION public.ccp_group_enrollment_period_guard();
REVOKE ALL ON FUNCTION public.ccp_group_enrollment_period_guard() FROM PUBLIC,anon,authenticated,service_role;

-- A workplace close/cancellation may not orphan an active dated child. End
-- or cancel the exact affected group intervals explicitly before closing
-- the parent; never cascade a business deletion or invent a new interval.
CREATE FUNCTION public.ccp_coaching_group_parent_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $group_parent$
BEGIN
 IF (NEW.ends_on,NEW.cancelled_at) IS DISTINCT FROM (OLD.ends_on,OLD.cancelled_at)
 AND EXISTS(SELECT 1 FROM public.group_enrollments g
  WHERE g.teacher_id=OLD.teacher_id AND g.workplace_enrollment_id=OLD.id
  AND g.cancelled_at IS NULL AND (NEW.cancelled_at IS NOT NULL OR
   (NEW.ends_on IS NOT NULL AND (g.ends_on IS NULL OR g.ends_on>NEW.ends_on)))) THEN
  RAISE EXCEPTION 'REVIEW_AFFECTED_GROUP_MEMBERSHIPS' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$group_parent$;
CREATE TRIGGER coaching_group_parent_guard BEFORE UPDATE OF ends_on,cancelled_at ON public.workplace_enrollments
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_group_parent_guard();
REVOKE ALL ON FUNCTION public.ccp_coaching_group_parent_guard() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_group_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $group_audit$
BEGIN
 IF public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 INSERT INTO public.group_membership_events(teacher_id,membership_id,revision,action,before_state,after_state,actor_id)
 VALUES(NEW.teacher_id,NEW.id,NEW.revision,
  CASE WHEN TG_OP='INSERT' THEN 'join' WHEN NEW.cancelled_at IS NOT NULL THEN 'cancel' ELSE 'end' END,
  CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END,to_jsonb(NEW),auth.uid());
 RETURN NEW;
END;
$group_audit$;
CREATE TRIGGER coaching_group_membership_audit AFTER INSERT OR UPDATE ON public.group_enrollments
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_group_audit();
REVOKE ALL ON FUNCTION public.ccp_coaching_group_audit() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_group_event_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $group_event$
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'GROUP_MEMBERSHIP_EVENT_IMMUTABLE' USING ERRCODE='23514';
END;
$group_event$;
CREATE TRIGGER coaching_group_event_immutable BEFORE UPDATE OR DELETE ON public.group_membership_events
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_group_event_immutable();
REVOKE ALL ON FUNCTION public.ccp_coaching_group_event_immutable() FROM PUBLIC,anon,authenticated,service_role;

-- Internal commands are called by the existing owner-locked receipt writer.
-- The parent is selected from the exact interval, not from today's roster.
CREATE FUNCTION public.ccp_coaching_join_group(p_teacher uuid,p_group uuid,p_student uuid,p_start date,p_end date)
RETURNS public.group_enrollments LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $join_group$
DECLARE venue uuid; parent uuid; member public.group_enrollments%ROWTYPE;
BEGIN
 IF p_teacher IS DISTINCT FROM auth.uid() OR p_start IS NULL OR NOT isfinite(p_start)
  OR (p_end IS NOT NULL AND (NOT isfinite(p_end) OR p_end<p_start)) THEN
  RAISE EXCEPTION 'INVALID_GROUP_MEMBERSHIP' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT g.workplace_id INTO venue FROM public.class_groups g JOIN public.workplaces w
  ON w.id=g.workplace_id AND w.teacher_id=g.teacher_id
 WHERE g.teacher_id=p_teacher AND g.id=p_group AND w.archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.students s WHERE s.teacher_id=p_teacher AND s.id=p_student AND s.archived_at IS NULL) THEN
  RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501'; END IF;
 SELECT e.id INTO parent FROM public.workplace_enrollments e
 WHERE e.teacher_id=p_teacher AND e.workplace_id=venue AND e.student_id=p_student
  AND e.cancelled_at IS NULL AND NOT e.start_date_unknown AND e.starts_on<=p_start
  AND (e.ends_on IS NULL OR (p_end IS NOT NULL AND p_end<=e.ends_on)) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_MEMBERSHIP_OUTSIDE_VERIFIED_WORKPLACE_PERIOD' USING ERRCODE='23514'; END IF;
 INSERT INTO public.group_enrollments(teacher_id,group_id,student_id,workplace_id,workplace_enrollment_id,starts_on,ends_on)
 VALUES(p_teacher,p_group,p_student,venue,parent,p_start,p_end) RETURNING * INTO member;
 RETURN member;
END;
$join_group$;
REVOKE ALL ON FUNCTION public.ccp_coaching_join_group(uuid,uuid,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_close_group(p_teacher uuid,p_member uuid,p_revision bigint,p_mode text,p_end date,p_reason text)
RETURNS public.group_enrollments LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $close_group$
DECLARE member public.group_enrollments%ROWTYPE; today date; affected_from date;
BEGIN
 IF p_teacher IS DISTINCT FROM auth.uid() OR p_revision IS NULL OR p_revision<1
  OR p_mode IS NULL OR p_mode NOT IN ('end','cancel')
  OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 8 AND 1000
  OR (p_mode='end' AND (p_end IS NULL OR NOT isfinite(p_end)))
  OR (p_mode='cancel' AND p_end IS NOT NULL) THEN
  RAISE EXCEPTION 'INVALID_GROUP_MEMBERSHIP_CLOSURE' USING ERRCODE='22023'; END IF;
 PERFORM public.ccp_coaching_lock_owner(p_teacher);
 SELECT * INTO member FROM public.group_enrollments WHERE teacher_id=p_teacher AND id=p_member FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF member.revision<>p_revision OR member.cancelled_at IS NOT NULL THEN
  RAISE EXCEPTION 'GROUP_MEMBERSHIP_REVISION_CONFLICT' USING ERRCODE='23505'; END IF;
 SELECT (clock_timestamp() AT TIME ZONE w.timezone)::date INTO today
 FROM public.workplaces w WHERE w.teacher_id=p_teacher AND w.id=member.workplace_id;
 IF p_mode='cancel' THEN
  IF member.start_date_unknown OR member.starts_on<today THEN
   RAISE EXCEPTION 'GROUP_MEMBERSHIP_ALREADY_STARTED' USING ERRCODE='23514'; END IF;
  affected_from:=member.starts_on;
 ELSE
  IF p_end<today-1 OR (member.starts_on IS NOT NULL AND p_end<member.starts_on)
   OR (member.ends_on IS NOT NULL AND p_end>=member.ends_on) THEN
   RAISE EXCEPTION 'GROUP_END_REQUIRES_REVIEWED_SHORTER_PERIOD' USING ERRCODE='23514'; END IF;
  affected_from:=p_end+1;
 END IF;
 -- Existing materialized commitments retain the frozen roster. Require
 -- an individual reviewed lesson correction before changing membership.
 IF EXISTS(SELECT 1 FROM public.teaching_sessions s JOIN public.session_participants sp
  ON sp.session_id=s.id AND sp.teacher_id=s.teacher_id
  WHERE s.teacher_id=p_teacher AND s.group_id=member.group_id AND sp.student_id=member.student_id
   AND s.status<>'cancelled'
   AND coalesce(s.slot_occurrence_date,(s.starts_at AT TIME ZONE s.local_timezone)::date)>=affected_from
   AND (member.ends_on IS NULL OR coalesce(s.slot_occurrence_date,(s.starts_at AT TIME ZONE s.local_timezone)::date)<=member.ends_on)) THEN
  RAISE EXCEPTION 'REVIEW_AFFECTED_GROUP_SESSIONS' USING ERRCODE='23514'; END IF;
 IF p_mode='cancel' THEN
  UPDATE public.group_enrollments SET cancelled_at=clock_timestamp(),cancel_reason=btrim(p_reason)
   WHERE teacher_id=p_teacher AND id=p_member RETURNING * INTO member;
 ELSE
  UPDATE public.group_enrollments SET ends_on=p_end,end_reason=btrim(p_reason)
   WHERE teacher_id=p_teacher AND id=p_member RETURNING * INTO member;
 END IF;
 RETURN member;
END;
$close_group$;
REVOKE ALL ON FUNCTION public.ccp_coaching_close_group(uuid,uuid,bigint,text,date,text) FROM PUBLIC,anon,authenticated,service_role;

-- Freeze membership identity with the participant, not a live membership
-- join when displaying or pricing an already recorded lesson.
ALTER TABLE public.group_enrollments ADD CONSTRAINT coaching_group_membership_student_key
 UNIQUE(id,teacher_id,student_id);
ALTER TABLE public.session_participants ADD COLUMN group_membership_id uuid,
 ADD COLUMN group_membership_revision bigint,
 ADD CONSTRAINT coaching_participant_group_revision_shape CHECK(group_membership_revision IS NULL OR group_membership_id IS NOT NULL),
 ADD CONSTRAINT coaching_participant_group_event_fk FOREIGN KEY(teacher_id,group_membership_id,group_membership_revision)
 REFERENCES public.group_membership_events(teacher_id,membership_id,revision) ON DELETE RESTRICT,
 ADD CONSTRAINT coaching_participant_group_membership_fk FOREIGN KEY(group_membership_id,teacher_id,student_id)
 REFERENCES public.group_enrollments(id,teacher_id,student_id) ON DELETE RESTRICT;
CREATE INDEX coaching_participant_group_membership_idx ON public.session_participants(teacher_id,group_membership_id)
 WHERE group_membership_id IS NOT NULL;

CREATE FUNCTION public.ccp_coaching_participant_group_pin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $participant_group$
DECLARE s public.teaching_sessions%ROWTYPE; member public.group_enrollments%ROWTYPE; service_on date;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (NEW.teacher_id,NEW.session_id,NEW.student_id,NEW.group_membership_id,NEW.group_membership_revision)
    IS DISTINCT FROM (OLD.teacher_id,OLD.session_id,OLD.student_id,OLD.group_membership_id,OLD.group_membership_revision) THEN
   RAISE EXCEPTION 'FROZEN_GROUP_MEMBERSHIP_IMMUTABLE' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=NEW.teacher_id AND id=NEW.session_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF s.group_id IS NULL THEN
  IF NEW.group_membership_id IS NOT NULL OR NEW.group_membership_revision IS NOT NULL THEN RAISE EXCEPTION 'GROUP_MEMBERSHIP_SCOPE_MISMATCH' USING ERRCODE='23514'; END IF;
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
CREATE TRIGGER coaching_participant_group_pin BEFORE INSERT OR UPDATE ON public.session_participants
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_participant_group_pin();
REVOKE ALL ON FUNCTION public.ccp_coaching_participant_group_pin() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_list_group_memberships(p_group uuid,p_on date,p_include_history boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $group_memberships$
DECLARE t uuid:=auth.uid(); result jsonb; venue uuid;
BEGIN
 IF t IS NULL OR p_include_history IS NULL OR (p_on IS NOT NULL AND NOT isfinite(p_on)) THEN
  RAISE EXCEPTION 'INVALID_GROUP_MEMBERSHIP_QUERY' USING ERRCODE='22023'; END IF;
 SELECT g.workplace_id INTO venue FROM public.class_groups g WHERE g.teacher_id=t AND g.id=p_group;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF p_on IS NULL THEN
  SELECT (statement_timestamp() AT TIME ZONE w.timezone)::date INTO p_on
   FROM public.workplaces w WHERE w.teacher_id=t AND w.id=venue;
 END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(g)||jsonb_build_object('studentName',s.name,
  'effectiveOnDate',g.cancelled_at IS NULL AND (g.starts_on IS NULL OR g.starts_on<=p_on)
    AND (g.ends_on IS NULL OR g.ends_on>=p_on))
  ORDER BY g.starts_on NULLS FIRST,g.student_id,g.id),'[]'::jsonb) INTO result
 FROM public.group_enrollments g JOIN public.students s ON s.teacher_id=g.teacher_id AND s.id=g.student_id
 WHERE g.teacher_id=t AND g.group_id=p_group AND (p_include_history OR
  (g.cancelled_at IS NULL AND (g.starts_on IS NULL OR g.starts_on<=p_on) AND (g.ends_on IS NULL OR g.ends_on>=p_on)));
 RETURN jsonb_build_object('groupId',p_group,'on',p_on,'memberships',result);
END;
$group_memberships$;
REVOKE ALL ON FUNCTION public.ccp_coaching_list_group_memberships(uuid,date,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_list_group_memberships(uuid,date,boolean) TO authenticated;

-- Preview the exact dependent intervals for a workplace-end decision.
-- Unknown historical starts can be explicitly ended, never fabricated.
CREATE FUNCTION public.ccp_coaching_group_closure_plan(p_teacher uuid,p_parent uuid,p_today date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $group_closure_plan$
 SELECT coalesce(jsonb_agg(jsonb_build_object('membershipId',g.id,'groupId',g.group_id,
   'expectedRevision',g.revision,'mode',CASE WHEN g.starts_on>=p_today THEN 'cancel' ELSE 'end' END,
   'endsOn',CASE WHEN g.starts_on IS NULL OR g.starts_on<p_today THEN p_today-1 END)
   ORDER BY g.id),'[]'::jsonb)
 FROM public.group_enrollments g JOIN public.workplace_enrollments e
 ON e.teacher_id=g.teacher_id AND e.student_id=g.student_id AND e.workplace_id=g.workplace_id
 WHERE e.teacher_id=p_teacher AND e.id=p_parent
  AND (g.workplace_enrollment_id=e.id OR g.start_date_unknown)
  AND g.cancelled_at IS NULL AND (g.ends_on IS NULL OR g.ends_on>=p_today)
$group_closure_plan$;
REVOKE ALL ON FUNCTION public.ccp_coaching_group_closure_plan(uuid,uuid,date) FROM PUBLIC,anon,authenticated,service_role;
