-- Construction-stage typed context and effective agreement validation.
-- These helpers are internal; the final narrow authenticated RPCs must
-- acquire the owner lock before any row mutation and enforce replay/audit.

CREATE FUNCTION public.ccp_coaching_default_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $defaults_revision$
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 IF current_user IN ('authenticated','anon','service_role') THEN
  IF TG_OP='INSERT' THEN
   IF NEW.default_location IS DISTINCT FROM NULL OR NEW.default_duration_resolution<>'inherit'
      OR NEW.default_duration_minutes IS NOT NULL THEN
    RAISE EXCEPTION 'DEFAULTS_COMMAND_REQUIRED' USING ERRCODE='42501';
   END IF;
  ELSIF (NEW.default_location,NEW.default_duration_resolution,NEW.default_duration_minutes)
    IS DISTINCT FROM (OLD.default_location,OLD.default_duration_resolution,OLD.default_duration_minutes) THEN
   RAISE EXCEPTION 'DEFAULTS_COMMAND_REQUIRED' USING ERRCODE='42501';
  END IF;
 END IF;
 IF TG_OP='INSERT' THEN
  NEW.coaching_defaults_revision:=1;
 ELSIF (NEW.default_location,NEW.default_duration_resolution,NEW.default_duration_minutes)
    IS DISTINCT FROM (OLD.default_location,OLD.default_duration_resolution,OLD.default_duration_minutes) THEN
  NEW.coaching_defaults_revision:=OLD.coaching_defaults_revision+1;
 ELSE NEW.coaching_defaults_revision:=OLD.coaching_defaults_revision;
 END IF;
 RETURN NEW;
END;
$defaults_revision$;
CREATE TRIGGER workplaces_coaching_default_revision BEFORE INSERT OR UPDATE ON public.workplaces
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_default_revision();
CREATE TRIGGER class_groups_coaching_default_revision BEFORE INSERT OR UPDATE ON public.class_groups
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_default_revision();
CREATE TRIGGER students_coaching_default_revision BEFORE INSERT OR UPDATE ON public.students
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_default_revision();
CREATE TRIGGER workplace_enrollments_coaching_default_revision BEFORE INSERT OR UPDATE ON public.workplace_enrollments
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_default_revision();

CREATE FUNCTION public.ccp_coaching_slot_default_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $slot_defaults_revision$
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  NEW.coaching_defaults_revision:=1;
 ELSIF (NEW.default_location,NEW.duration_resolution,NEW.duration_minutes)
    IS DISTINCT FROM (OLD.default_location,OLD.duration_resolution,OLD.duration_minutes) THEN
  NEW.coaching_defaults_revision:=OLD.coaching_defaults_revision+1;
 ELSE NEW.coaching_defaults_revision:=OLD.coaching_defaults_revision;
 END IF;
 RETURN NEW;
END;
$slot_defaults_revision$;
CREATE TRIGGER lesson_slots_coaching_default_revision BEFORE INSERT OR UPDATE ON public.lesson_slots
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_slot_default_revision();

CREATE TYPE public.coaching_context_candidate AS (
 location public.coaching_location,
 duration_resolution public.coaching_default_resolution,
 duration_minutes integer,
 source_kind public.coaching_context_source,
 source_id uuid,
 source_revision bigint
);

-- Null location means inherit; an explicit 'unspecified' value is retained
-- and stops fallback. Duration is resolved independently. Group occurrence
-- defaults never come from a pupil's profile. An enrollment default is
-- considered only for an owned, known dated membership at this local date.
CREATE FUNCTION public.ccp_coaching_resolve_context(
 p_teacher uuid,p_workplace uuid,p_student uuid,p_group uuid,p_slot uuid,p_on date,
 p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,
 p_duration_minutes integer,p_product_default_minutes integer
) RETURNS TABLE(
 location public.coaching_location,location_source public.coaching_context_source,
 location_source_id uuid,location_source_revision bigint,
 duration_minutes integer,duration_source public.coaching_context_source,
 duration_source_id uuid,duration_source_revision bigint
) LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,public,pg_temp AS $resolve_context$
DECLARE
 v_w public.workplaces%ROWTYPE; v_g public.class_groups%ROWTYPE;
 v_s public.students%ROWTYPE; v_e public.workplace_enrollments%ROWTYPE;
 v_slot public.lesson_slots%ROWTYPE; v_item public.coaching_context_candidate;
 v_choices public.coaching_context_candidate[]:=ARRAY[]::public.coaching_context_candidate[];
 v_have_location boolean:=false; v_have_duration boolean:=false;
BEGIN
 IF p_teacher IS NULL OR p_workplace IS NULL OR p_on IS NULL OR
    p_product_default_minutes IS NULL OR p_product_default_minutes NOT BETWEEN 15 AND 480 OR
    (p_student IS NOT NULL AND p_group IS NOT NULL) OR
    NOT public.ccp_coaching_duration_default_valid(p_duration_resolution,p_duration_minutes) OR
    (p_location IS DISTINCT FROM NULL AND NOT public.ccp_coaching_location_valid(p_location)) THEN
  RAISE EXCEPTION 'INVALID_COACHING_CONTEXT' USING ERRCODE='22023';
 END IF;
 SELECT * INTO v_w FROM public.workplaces WHERE id=p_workplace AND teacher_id=p_teacher;
 IF NOT FOUND THEN RAISE EXCEPTION 'WORKPLACE_NOT_FOUND' USING ERRCODE='42501'; END IF;
 v_choices:=array_append(v_choices,ROW(p_location,p_duration_resolution,p_duration_minutes,
   'occurrence'::public.coaching_context_source,NULL::uuid,NULL::bigint)::public.coaching_context_candidate);
 IF p_slot IS NOT NULL THEN
  SELECT * INTO v_slot FROM public.lesson_slots WHERE id=p_slot AND teacher_id=p_teacher AND workplace_id=p_workplace;
  IF NOT FOUND OR (v_slot.student_id,v_slot.group_id) IS DISTINCT FROM (p_student,p_group) THEN
   RAISE EXCEPTION 'SERIES_SCOPE_MISMATCH' USING ERRCODE='42501';
  END IF;
  v_choices:=array_append(v_choices,ROW(v_slot.default_location,v_slot.duration_resolution,v_slot.duration_minutes,
    'series'::public.coaching_context_source,v_slot.id,v_slot.coaching_defaults_revision)::public.coaching_context_candidate);
 END IF;
 IF p_group IS NOT NULL THEN
  SELECT * INTO v_g FROM public.class_groups WHERE id=p_group AND teacher_id=p_teacher AND workplace_id=p_workplace;
  IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_NOT_FOUND' USING ERRCODE='42501'; END IF;
  v_choices:=array_append(v_choices,ROW(v_g.default_location,v_g.default_duration_resolution,v_g.default_duration_minutes,
    'group'::public.coaching_context_source,v_g.id,v_g.coaching_defaults_revision)::public.coaching_context_candidate);
 ELSIF p_student IS NOT NULL THEN
  SELECT * INTO v_s FROM public.students WHERE id=p_student AND teacher_id=p_teacher;
  IF NOT FOUND THEN RAISE EXCEPTION 'STUDENT_NOT_FOUND' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_e FROM public.workplace_enrollments
   WHERE teacher_id=p_teacher AND workplace_id=p_workplace AND student_id=p_student
     AND cancelled_at IS NULL AND NOT start_date_unknown AND starts_on<=p_on AND (ends_on IS NULL OR ends_on>=p_on);
  IF FOUND THEN
   v_choices:=array_append(v_choices,ROW(v_e.default_location,v_e.default_duration_resolution,v_e.default_duration_minutes,
     'student_workplace'::public.coaching_context_source,v_e.id,v_e.coaching_defaults_revision)::public.coaching_context_candidate);
  END IF;
  v_choices:=array_append(v_choices,ROW(v_s.default_location,v_s.default_duration_resolution,v_s.default_duration_minutes,
    'student'::public.coaching_context_source,v_s.id,v_s.coaching_defaults_revision)::public.coaching_context_candidate);
 END IF;
 v_choices:=array_append(v_choices,ROW(v_w.default_location,v_w.default_duration_resolution,v_w.default_duration_minutes,
   'workplace'::public.coaching_context_source,v_w.id,v_w.coaching_defaults_revision)::public.coaching_context_candidate);
 FOREACH v_item IN ARRAY v_choices LOOP
  IF NOT v_have_location AND (v_item.location).kind IS NOT NULL THEN
   location:=v_item.location; location_source:=v_item.source_kind;
   location_source_id:=v_item.source_id; location_source_revision:=v_item.source_revision; v_have_location:=true;
  END IF;
  IF NOT v_have_duration AND v_item.duration_resolution<>'inherit' THEN
   duration_minutes:=CASE WHEN v_item.duration_resolution='specified' THEN v_item.duration_minutes ELSE p_product_default_minutes END;
   duration_source:=v_item.source_kind; duration_source_id:=v_item.source_id;
   duration_source_revision:=v_item.source_revision; v_have_duration:=true;
  END IF;
  EXIT WHEN v_have_location AND v_have_duration;
 END LOOP;
 IF NOT v_have_location THEN
  location:=ROW('unspecified'::public.coaching_location_kind,'unspecified'::public.coaching_delivery_mode,
   NULL::text,NULL::text,NULL::text,NULL::text)::public.coaching_location;
  location_source:='unspecified'; location_source_id:=NULL; location_source_revision:=NULL;
 END IF;
 IF NOT v_have_duration THEN
  duration_minutes:=p_product_default_minutes; duration_source:='unspecified';
  duration_source_id:=NULL; duration_source_revision:=NULL;
 END IF;
 RETURN NEXT;
END;
$resolve_context$;

CREATE FUNCTION public.ccp_coaching_agreement_scope_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $agreement_scope$
DECLARE v_slot public.lesson_slots%ROWTYPE;
BEGIN
 PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
 IF TG_OP='UPDATE' AND (NEW.teacher_id,NEW.workplace_id,NEW.student_id,NEW.group_id,NEW.series_id,NEW.exact_session_id,NEW.agreement_role)
    IS DISTINCT FROM (OLD.teacher_id,OLD.workplace_id,OLD.student_id,OLD.group_id,OLD.series_id,OLD.exact_session_id,OLD.agreement_role) THEN
  RAISE EXCEPTION 'AGREEMENT_SCOPE_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF NEW.series_id IS NOT NULL THEN
  SELECT * INTO v_slot FROM public.lesson_slots WHERE id=NEW.series_id AND teacher_id=NEW.teacher_id AND workplace_id=NEW.workplace_id;
  IF NOT FOUND OR v_slot.id<>v_slot.series_id THEN RAISE EXCEPTION 'AGREEMENT_SERIES_ROOT_REQUIRED' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END;
$agreement_scope$;
CREATE TRIGGER coaching_agreement_scope_guard BEFORE INSERT OR UPDATE ON public.compensation_agreements
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_agreement_scope_guard();

CREATE FUNCTION public.ccp_coaching_version_owner_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $version_lock$
BEGIN
 PERFORM public.ccp_coaching_lock_owner(NEW.teacher_id);
 RETURN NEW;
END;
$version_lock$;
CREATE TRIGGER coaching_agreement_version_lock BEFORE INSERT ON public.compensation_agreement_versions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_agreement_component_lock BEFORE INSERT ON public.compensation_agreement_components
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_agreement_closure_lock BEFORE INSERT ON public.compensation_version_closures
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();
CREATE TRIGGER coaching_revenue_evidence_lock BEFORE INSERT ON public.compensation_revenue_evidence
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_owner_lock();

CREATE FUNCTION public.ccp_coaching_validate_agreement_version(p_teacher uuid,p_version uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $validate_version$
DECLARE
 v public.compensation_agreement_versions%ROWTYPE; a public.compensation_agreements%ROWTYPE;
 s public.teaching_sessions%ROWTYPE; w public.workplaces%ROWTYPE;
 v_closed date; v_end date; v_day date; v_total integer; v_standalone integer; v_base integer;
 v_extra integer; v_bad integer; cp public.compensation_agreement_components%ROWTYPE; previous record;
BEGIN
 SELECT * INTO v FROM public.compensation_agreement_versions WHERE id=p_version AND teacher_id=p_teacher;
 IF NOT FOUND THEN RAISE EXCEPTION 'AGREEMENT_VERSION_NOT_FOUND' USING ERRCODE='23503'; END IF;
 SELECT * INTO a FROM public.compensation_agreements WHERE id=v.agreement_id AND teacher_id=p_teacher;
 SELECT * INTO w FROM public.workplaces WHERE id=a.workplace_id AND teacher_id=p_teacher;
 IF a.exact_session_id IS NOT NULL THEN
  SELECT * INTO s FROM public.teaching_sessions WHERE id=a.exact_session_id AND teacher_id=p_teacher;
  v_day:=public.ccp_coaching_service_date(s);
  IF v_day IS NULL OR v.effective_from<>v_day OR v.effective_to IS DISTINCT FROM v_day OR
     v.model NOT IN ('coach_compensation','per_lesson','prepaid','waived','unpaid') OR
     (a.agreement_role='participant_charge' AND v.model<>'waived' AND v.payer_mode<>'exact') THEN
   RAISE EXCEPTION 'INVALID_EXACT_AGREEMENT' USING ERRCODE='23514';
  END IF;
 ELSIF v.payer_mode='exact' THEN RAISE EXCEPTION 'EXACT_PAYER_REQUIRES_SESSION' USING ERRCODE='23514';
 END IF;
 IF v.payer_mode='collective' AND (a.group_id IS NULL OR a.agreement_role<>'participant_charge' OR v.model NOT IN ('monthly','term','custom_fixed')) THEN
  RAISE EXCEPTION 'COLLECTIVE_PAYER_REQUIRES_GROUP_PERIOD' USING ERRCODE='23514';
 END IF;
 SELECT ends_on INTO v_closed FROM public.compensation_version_closures WHERE version_id=v.id AND teacher_id=p_teacher;
 IF v_closed IS NOT NULL AND (v_closed<v.effective_from OR (v.effective_to IS NOT NULL AND v_closed>v.effective_to)) THEN
  RAISE EXCEPTION 'INVALID_AGREEMENT_CLOSURE' USING ERRCODE='23514';
 END IF;
 v_end:=least(coalesce(v.effective_to,'infinity'::date),coalesce(v_closed,'infinity'::date));
 -- Equal-priority scopes must not overlap. Archived headers do not erase
 -- historical terms: explicit closure is what changes the effective range.
 IF EXISTS(SELECT 1 FROM public.compensation_agreement_versions other
   JOIN public.compensation_agreements oa ON oa.id=other.agreement_id AND oa.teacher_id=other.teacher_id
   LEFT JOIN public.compensation_version_closures oc ON oc.version_id=other.id AND oc.teacher_id=other.teacher_id
   WHERE other.teacher_id=p_teacher AND other.id<>v.id AND oa.workplace_id=a.workplace_id
    AND oa.agreement_role=a.agreement_role
    AND (oa.student_id,oa.group_id,oa.series_id,oa.exact_session_id)
        IS NOT DISTINCT FROM (a.student_id,a.group_id,a.series_id,a.exact_session_id)
    AND daterange(other.effective_from,least(coalesce(other.effective_to,'infinity'::date),coalesce(oc.ends_on,'infinity'::date)),'[]')
        && daterange(v.effective_from,v_end,'[]')) THEN
  RAISE EXCEPTION 'AGREEMENT_EFFECTIVE_OVERLAP' USING ERRCODE='23P01';
 END IF;
 SELECT count(*)::int,
  count(*) FILTER(WHERE component_role='standalone')::int,
  count(*) FILTER(WHERE component_role='base')::int,
  count(*) FILTER(WHERE component_role='extra')::int
 INTO v_total,v_standalone,v_base,v_extra FROM public.compensation_agreement_components
 WHERE teacher_id=p_teacher AND version_id=v.id;
 -- A component continuation identifies the same contractual stream. Rates
 -- may change; a threshold's unit, basis and rule cannot reset mid-month.
 FOR cp IN SELECT * FROM public.compensation_agreement_components WHERE teacher_id=p_teacher AND version_id=v.id LOOP
  IF cp.previous_component_id IS NOT NULL THEN
   SELECT prior.*,pv.agreement_id,pv.effective_from INTO previous
   FROM public.compensation_agreement_components prior JOIN public.compensation_agreement_versions pv
    ON pv.teacher_id=prior.teacher_id AND pv.id=prior.version_id
   WHERE prior.teacher_id=p_teacher AND prior.id=cp.previous_component_id;
   IF NOT FOUND OR previous.agreement_id<>a.id OR previous.effective_from>=v.effective_from
    OR previous.component_key<>cp.component_key
    OR (previous.kind,previous.component_role,previous.hourly_basis,previous.eligibility,previous.threshold_quantity,previous.period_cadence,previous.revenue_basis)
      IS DISTINCT FROM (cp.kind,cp.component_role,cp.hourly_basis,cp.eligibility,cp.threshold_quantity,cp.period_cadence,cp.revenue_basis) THEN
    RAISE EXCEPTION 'COMPONENT_CONTINUITY_RULE_MISMATCH' USING ERRCODE='23514'; END IF;
  ELSIF cp.eligibility IN ('after_period_minutes','after_period_sessions') AND EXISTS(
   SELECT 1 FROM public.compensation_agreement_components prior JOIN public.compensation_agreement_versions pv
    ON pv.teacher_id=prior.teacher_id AND pv.id=prior.version_id
   LEFT JOIN public.compensation_version_closures cl ON cl.teacher_id=pv.teacher_id AND cl.version_id=pv.id
   WHERE prior.teacher_id=p_teacher AND pv.agreement_id=a.id AND pv.effective_from<v.effective_from
    AND prior.eligibility IN ('after_period_minutes','after_period_sessions')
    AND least(coalesce(pv.effective_to,'infinity'::date),coalesce(cl.ends_on,'infinity'::date))>=date_trunc('month',v.effective_from::timestamp)::date) THEN
   RAISE EXCEPTION 'THRESHOLD_COMPONENT_CONTINUATION_REQUIRED' USING ERRCODE='23514';
  END IF;
 END LOOP;
 IF EXISTS(
  SELECT 1 FROM public.compensation_agreement_components prior JOIN public.compensation_agreement_versions pv
   ON pv.teacher_id=prior.teacher_id AND pv.id=prior.version_id
  LEFT JOIN public.compensation_version_closures cl ON cl.teacher_id=pv.teacher_id AND cl.version_id=pv.id
  WHERE prior.teacher_id=p_teacher AND pv.agreement_id=a.id AND pv.effective_from<v.effective_from
   AND prior.eligibility IN ('after_period_minutes','after_period_sessions')
   AND least(coalesce(pv.effective_to,'infinity'::date),coalesce(cl.ends_on,'infinity'::date))>=date_trunc('month',v.effective_from::timestamp)::date
   AND NOT EXISTS(SELECT 1 FROM public.compensation_agreement_components next_cp WHERE next_cp.teacher_id=p_teacher
     AND next_cp.version_id=v.id AND next_cp.component_key=prior.component_key)) THEN
  RAISE EXCEPTION 'THRESHOLD_COMPONENT_CONTINUATION_REQUIRED' USING ERRCODE='23514';
 END IF;
 IF v.model IN ('waived','unpaid') THEN
  IF v_total<>0 THEN RAISE EXCEPTION 'WAIVER_MUST_NOT_HAVE_PRICE' USING ERRCODE='23514'; END IF;
  RETURN;
 END IF;
 IF v.model='coach_compensation' THEN
  IF NOT ((v_total=1 AND v_standalone=1) OR (v_base=1 AND v_standalone=0 AND v_extra>=1)) THEN
   RAISE EXCEPTION 'INVALID_COACH_COMPONENT_SET' USING ERRCODE='23514';
  END IF;
  SELECT count(*) INTO v_bad FROM public.compensation_agreement_components c WHERE c.teacher_id=p_teacher AND c.version_id=v.id AND
   (c.kind IN ('fixed_course','travel_fee') OR
    (c.kind='hourly' AND c.hourly_basis<>'instructor_actual') OR
    (c.eligibility='after_period_minutes' AND c.kind<>'hourly') OR
    (c.component_role='extra' AND c.kind NOT IN ('hourly','per_session','per_student')) OR
    (a.exact_session_id IS NOT NULL AND c.kind IN ('fixed_period','revenue_share')));
 ELSIF v.model IN ('per_lesson','prepaid') THEN
  IF v_base<>0 OR (v.model='per_lesson' AND v_standalone<>1) OR (v.model='prepaid' AND v_standalone>1) THEN
   RAISE EXCEPTION 'INVALID_PARTICIPANT_COMPONENT_SET' USING ERRCODE='23514';
  END IF;
  SELECT count(*) INTO v_bad FROM public.compensation_agreement_components c WHERE c.teacher_id=p_teacher AND c.version_id=v.id AND
   ((c.component_role='standalone' AND c.kind NOT IN ('hourly','per_session','per_student')) OR
    (c.component_role='extra' AND (c.kind<>'travel_fee' OR c.eligibility<>'teacher_selected')));
 ELSE
  IF v_standalone<>1 OR v_base<>0 THEN RAISE EXCEPTION 'INVALID_PERIOD_COMPONENT_SET' USING ERRCODE='23514'; END IF;
  SELECT count(*) INTO v_bad FROM public.compensation_agreement_components c WHERE c.teacher_id=p_teacher AND c.version_id=v.id AND
   ((c.component_role='standalone' AND
     ((v.model='monthly' AND (c.kind<>'fixed_period' OR c.period_cadence<>'calendar_month')) OR
      (v.model IN ('term','custom_fixed') AND (c.kind<>'fixed_course' OR c.period_cadence<>'contract_period'))))
    OR (c.component_role='extra' AND (c.kind NOT IN ('hourly','per_session','per_student','travel_fee') OR c.eligibility<>'teacher_selected')));
 END IF;
 IF v_bad<>0 OR EXISTS(SELECT 1 FROM public.compensation_agreement_components c
   WHERE c.teacher_id=p_teacher AND c.version_id=v.id AND c.period_cadence='contract_period' AND v.period_start IS NULL) THEN
  RAISE EXCEPTION 'INVALID_AGREEMENT_COMPONENT_BASIS' USING ERRCODE='23514';
 END IF;
END;
$validate_version$;

-- Deferred validation means a version and every component are committed
-- together, not partially activated. Closure events also re-check the
-- effective-date invariant. Writers must lock the teacher first.
CREATE FUNCTION public.ccp_coaching_version_validate_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $version_validate_trigger$
DECLARE v_version uuid; v_from date; v_zone text;
BEGIN
 IF TG_TABLE_NAME='compensation_agreement_versions' THEN v_version:=NEW.id;
 ELSE v_version:=NEW.version_id; END IF;
 IF TG_TABLE_NAME='compensation_version_closures' THEN
  SELECT v.effective_from,w.timezone INTO v_from,v_zone FROM public.compensation_agreement_versions v
   JOIN public.workplaces w ON w.id=v.workplace_id AND w.teacher_id=v.teacher_id
   WHERE v.id=v_version AND v.teacher_id=NEW.teacher_id;
  IF (NOT public.ccp_successor_recovery_active(NEW.teacher_id,'restore') AND NEW.ends_on<(clock_timestamp() AT TIME ZONE v_zone)::date) OR NEW.ends_on<v_from THEN
   RAISE EXCEPTION 'RETROACTIVE_AGREEMENT_CLOSURE_FORBIDDEN' USING ERRCODE='23514';
  END IF;
 END IF;
 PERFORM public.ccp_coaching_validate_agreement_version(NEW.teacher_id,v_version);
 RETURN NEW;
END;
$version_validate_trigger$;
CREATE CONSTRAINT TRIGGER coaching_agreement_version_validate AFTER INSERT ON public.compensation_agreement_versions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_agreement_component_validate AFTER INSERT ON public.compensation_agreement_components
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_validate_trigger();
CREATE CONSTRAINT TRIGGER coaching_agreement_closure_validate AFTER INSERT ON public.compensation_version_closures
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_version_validate_trigger();

REVOKE ALL ON FUNCTION public.ccp_coaching_default_revision() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_slot_default_revision() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_resolve_context(uuid,uuid,uuid,uuid,uuid,date,public.coaching_location,public.coaching_default_resolution,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_agreement_scope_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_version_owner_lock() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_validate_agreement_version(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_coaching_version_validate_trigger() FROM PUBLIC,anon,authenticated,service_role;
