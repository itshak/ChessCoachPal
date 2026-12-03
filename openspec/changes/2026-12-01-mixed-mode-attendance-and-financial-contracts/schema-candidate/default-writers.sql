-- Default context changes are one reviewed command with owner/revision
-- validation and one request receipt. The existing materialized snapshots
-- are deliberately not rewritten by changes to a default.
CREATE FUNCTION public.ccp_coaching_save_defaults(
 p_scope text,p_scope_id uuid,p_expected_revision bigint,p_location public.coaching_location,
 p_duration_resolution public.coaching_default_resolution,p_duration_minutes integer,
 p_request uuid,p_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $defaults_save$
DECLARE t uuid:=auth.uid(); h text; replay jsonb; result jsonb; rev bigint;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_scope IS NULL OR p_scope NOT IN ('workplace','group','student','student_workplace')
  OR p_scope_id IS NULL OR p_expected_revision IS NULL OR p_expected_revision<1
  OR NOT public.ccp_coaching_duration_default_valid(p_duration_resolution,p_duration_minutes)
  OR (p_location IS DISTINCT FROM NULL AND NOT public.ccp_coaching_location_valid(p_location)) THEN
  RAISE EXCEPTION 'INVALID_COACHING_DEFAULTS' USING ERRCODE='22023'; END IF;
 h:=public.ccp_coaching_command_hash(jsonb_build_object('scope',p_scope,'scopeId',p_scope_id,'revision',p_expected_revision,
  'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,'durationMinutes',p_duration_minutes));
 replay:=public.ccp_coaching_begin_command('coaching.defaults.save',p_request,h);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 CASE p_scope
 WHEN 'workplace' THEN
  UPDATE public.workplaces SET default_location=p_location,default_duration_resolution=p_duration_resolution,
   default_duration_minutes=p_duration_minutes WHERE teacher_id=t AND id=p_scope_id
   AND archived_at IS NULL AND coaching_defaults_revision=p_expected_revision RETURNING coaching_defaults_revision INTO rev;
 WHEN 'group' THEN
  UPDATE public.class_groups SET default_location=p_location,default_duration_resolution=p_duration_resolution,
   default_duration_minutes=p_duration_minutes WHERE teacher_id=t AND id=p_scope_id AND coaching_defaults_revision=p_expected_revision
   AND EXISTS(SELECT 1 FROM public.workplaces w WHERE w.teacher_id=t AND w.id=class_groups.workplace_id AND w.archived_at IS NULL)
   RETURNING coaching_defaults_revision INTO rev;
 WHEN 'student' THEN
  UPDATE public.students SET default_location=p_location,default_duration_resolution=p_duration_resolution,
   default_duration_minutes=p_duration_minutes WHERE teacher_id=t AND id=p_scope_id
   AND archived_at IS NULL AND coaching_defaults_revision=p_expected_revision RETURNING coaching_defaults_revision INTO rev;
 WHEN 'student_workplace' THEN
  UPDATE public.workplace_enrollments SET default_location=p_location,default_duration_resolution=p_duration_resolution,
   default_duration_minutes=p_duration_minutes WHERE teacher_id=t AND id=p_scope_id AND cancelled_at IS NULL
   AND coaching_defaults_revision=p_expected_revision
   AND EXISTS(SELECT 1 FROM public.students st WHERE st.teacher_id=t AND st.id=workplace_enrollments.student_id AND st.archived_at IS NULL)
   RETURNING coaching_defaults_revision INTO rev;
 END CASE;
 IF rev IS NULL THEN RAISE EXCEPTION 'STALE_OR_UNAVAILABLE_DEFAULT_SCOPE' USING ERRCODE='23514'; END IF;
 result:=jsonb_build_object('scope',p_scope,'scopeId',p_scope_id,'revision',rev,
  'location',to_jsonb(p_location),'durationResolution',p_duration_resolution,'durationMinutes',p_duration_minutes,
  'existingSessionsRewritten',false);
 RETURN public.ccp_coaching_finish_command('coaching.defaults.save',p_request,h,result);
END;
$defaults_save$;

CREATE FUNCTION public.ccp_coaching_preview_context(
 p_workplace uuid,p_student uuid,p_group uuid,p_slot uuid,p_on date,
 p_location public.coaching_location,p_duration_resolution public.coaching_default_resolution,p_duration_minutes integer
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $context_preview$
DECLARE t uuid:=auth.uid(); ctx record;
BEGIN
 IF t IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF num_nonnulls(p_student,p_group)>1 OR p_on IS NULL OR NOT isfinite(p_on) THEN
  RAISE EXCEPTION 'INVALID_CONTEXT_SCOPE' USING ERRCODE='22023'; END IF;
 IF num_nonnulls(p_student,p_group)=1 THEN
  PERFORM public.ccp_coaching_validate_schedule_scope(t,p_workplace,p_student,p_group,p_on);
 ELSIF NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=p_workplace AND archived_at IS NULL) THEN
  RAISE EXCEPTION 'WORKPLACE_NOT_OWNED' USING ERRCODE='42501';
 END IF;
 SELECT * INTO ctx FROM public.ccp_coaching_resolve_context(t,p_workplace,p_student,p_group,p_slot,p_on,
  p_location,p_duration_resolution,p_duration_minutes,30);
 RETURN to_jsonb(ctx)||jsonb_build_object('serviceOn',p_on,'workplaceId',p_workplace);
END;
$context_preview$;

REVOKE ALL ON FUNCTION public.ccp_coaching_save_defaults(text,uuid,bigint,public.coaching_location,public.coaching_default_resolution,integer,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_save_defaults(text,uuid,bigint,public.coaching_location,public.coaching_default_resolution,integer,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.ccp_coaching_preview_context(uuid,uuid,uuid,uuid,date,public.coaching_location,public.coaching_default_resolution,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_preview_context(uuid,uuid,uuid,uuid,date,public.coaching_location,public.coaching_default_resolution,integer) TO authenticated;


-- Owner-scoped inventory of mutable defaults. Values remain typed; a
-- null location is not the same as an explicit unspecified location.
CREATE FUNCTION public.ccp_coaching_list_defaults(p_scope text,p_student uuid,p_workplace uuid,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $list_defaults$
DECLARE t uuid:=auth.uid(); result jsonb; total bigint;
BEGIN
 IF t IS NULL OR (p_student IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.students WHERE teacher_id=t AND id=p_student))
 OR (p_workplace IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=p_workplace)) THEN
  RAISE EXCEPTION 'DEFAULT_SCOPE_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF p_scope IS NULL OR p_scope NOT IN ('workplace','group','student','student_workplace')
 OR p_offset IS NULL OR p_offset<0 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
  RAISE EXCEPTION 'INVALID_DEFAULT_SCOPE' USING ERRCODE='22023'; END IF;
 WITH choices AS (
 SELECT w.id,w.name AS label,w.id AS workplace_id,NULL::uuid AS student_id,w.coaching_defaults_revision AS revision,
  to_jsonb(w.default_location) AS location,w.default_duration_resolution AS resolution,w.default_duration_minutes AS minutes
  FROM public.workplaces w WHERE p_scope='workplace' AND w.teacher_id=t AND w.archived_at IS NULL
   AND (p_workplace IS NULL OR w.id=p_workplace) AND p_student IS NULL
 UNION ALL
 SELECT g.id,g.name,g.workplace_id,NULL::uuid,g.coaching_defaults_revision,to_jsonb(g.default_location),g.default_duration_resolution,g.default_duration_minutes
  FROM public.class_groups g JOIN public.workplaces w ON w.teacher_id=g.teacher_id AND w.id=g.workplace_id
  WHERE p_scope='group' AND g.teacher_id=t AND w.archived_at IS NULL AND (p_workplace IS NULL OR g.workplace_id=p_workplace) AND p_student IS NULL
 UNION ALL
 SELECT s.id,s.name,NULL::uuid,s.id,s.coaching_defaults_revision,to_jsonb(s.default_location),s.default_duration_resolution,s.default_duration_minutes
  FROM public.students s WHERE p_scope='student' AND s.teacher_id=t AND s.archived_at IS NULL
   AND (p_student IS NULL OR s.id=p_student) AND p_workplace IS NULL
 UNION ALL
 SELECT e.id,s.name||' · '||w.name||' · '||coalesce(e.starts_on::text,'?')||' – '||coalesce(e.ends_on::text,'∞'),
  e.workplace_id,e.student_id,e.coaching_defaults_revision,to_jsonb(e.default_location),e.default_duration_resolution,e.default_duration_minutes
  FROM public.workplace_enrollments e JOIN public.students s ON s.teacher_id=e.teacher_id AND s.id=e.student_id
  JOIN public.workplaces w ON w.teacher_id=e.teacher_id AND w.id=e.workplace_id
  WHERE p_scope='student_workplace' AND e.teacher_id=t AND e.cancelled_at IS NULL AND s.archived_at IS NULL AND w.archived_at IS NULL
   AND (p_student IS NULL OR e.student_id=p_student) AND (p_workplace IS NULL OR e.workplace_id=p_workplace)
 ), page AS (SELECT * FROM choices ORDER BY label,id OFFSET p_offset LIMIT p_limit)
 SELECT (SELECT count(*) FROM choices),coalesce(jsonb_agg(jsonb_build_object('id',x.id,'label',x.label,
  'workplaceId',x.workplace_id,'studentId',x.student_id,'revision',x.revision,'location',x.location,
  'durationResolution',x.resolution,'durationMinutes',x.minutes) ORDER BY x.label,x.id),'[]'::jsonb)
 INTO total,result FROM page x;
 RETURN jsonb_build_object('scope',p_scope,'total',total,'offset',p_offset,'limit',p_limit,'items',result);
END;
$list_defaults$;
REVOKE ALL ON FUNCTION public.ccp_coaching_list_defaults(text,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_coaching_list_defaults(text,uuid,uuid,integer,integer) TO authenticated;
