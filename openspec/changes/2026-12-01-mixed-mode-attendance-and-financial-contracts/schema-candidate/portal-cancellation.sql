-- Scoped contact cancellation is reported evidence, never teacher-observed
-- attendance or automatic billability. Assemble after the portal-grant
-- identities and teaching-corrections.sql.
ALTER TABLE public.session_attendance
 ADD COLUMN reported_contact_id uuid,
 ADD COLUMN reported_grant_id uuid,
 ADD CONSTRAINT coaching_attendance_contact_owner_fk FOREIGN KEY(reported_contact_id,teacher_id)
  REFERENCES public.contacts(id,teacher_id) ON DELETE RESTRICT,
 ADD CONSTRAINT coaching_attendance_grant_owner_fk FOREIGN KEY(reported_grant_id,teacher_id)
  REFERENCES public.portal_access_grants(id,teacher_id) ON DELETE RESTRICT,
 ADD CONSTRAINT coaching_contact_report_shape CHECK(
  (status_origin='contact_reported' AND num_nonnulls(reported_contact_id,reported_grant_id)=2 AND marked_by IS NULL)
  OR (status_origin<>'contact_reported' AND num_nonnulls(reported_contact_id,reported_grant_id)=0));

CREATE FUNCTION public.ccp_coaching_contact_report_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $contact_report_guard$
BEGIN
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN
  IF NEW.status_origin='contact_reported' AND NOT EXISTS(
   SELECT 1 FROM public.portal_access_grants g JOIN public.teaching_sessions s
    ON s.teacher_id=g.teacher_id AND s.workplace_id=g.workplace_id
   WHERE g.teacher_id=NEW.teacher_id AND g.id=NEW.reported_grant_id AND g.contact_id=NEW.reported_contact_id
    AND g.student_id=NEW.student_id AND s.id=NEW.session_id AND 'cancel'=ANY(g.permissions)) THEN
   RAISE EXCEPTION 'RESTORED_CONTACT_REPORT_SCOPE_MISMATCH' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.status_origin='contact_reported' THEN
  IF coalesce(auth.role(),'')<>'service_role' OR NOT EXISTS(
   SELECT 1 FROM public.portal_access_grants g JOIN public.teaching_sessions s
    ON s.teacher_id=g.teacher_id AND s.workplace_id=g.workplace_id
   WHERE g.teacher_id=NEW.teacher_id AND g.id=NEW.reported_grant_id AND g.contact_id=NEW.reported_contact_id
    AND g.student_id=NEW.student_id AND s.id=NEW.session_id AND 'cancel'=ANY(g.permissions)
    AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()) THEN
   RAISE EXCEPTION 'SCOPED_CONTACT_REPORT_REQUIRED' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN NEW;
END;
$contact_report_guard$;
CREATE TRIGGER coaching_contact_report_guard BEFORE INSERT OR UPDATE ON public.session_attendance
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_contact_report_guard();

-- Keep the established portal cancellation API because this operation
-- remains a scoped contact action, not a legacy billing compatibility path.
CREATE FUNCTION public.ccp_scoped_portal_cancel(
 p_grant_secret text,p_session_id uuid,p_student_id uuid,p_cancel_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET TimeZone='UTC' AS $portal_cancel$
DECLARE t uuid; digest text; g public.portal_access_grants%ROWTYPE; s public.teaching_sessions%ROWTYPE;
 a public.session_attendance%ROWTYPE; learner_name text; service_day date; local_today date; now_at timestamptz;
 notify_email boolean;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' OR p_grant_secret IS NULL OR p_grant_secret !~ '^[A-Za-z0-9_-]{43}$'
  OR p_session_id IS NULL OR p_student_id IS NULL THEN RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF p_cancel_reason IS NULL OR length(p_cancel_reason)>1000 THEN RAISE EXCEPTION 'PORTAL_INVALID_NOTE' USING ERRCODE='22023'; END IF;
 digest:=encode(extensions.digest(p_grant_secret,'sha256'),'hex');
 SELECT teacher_id INTO t FROM public.portal_access_grants WHERE token_digest=digest AND student_id=p_student_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 -- Discover owner without lock, then acquire the canonical owner lock
 -- before rechecking every grant and session condition under row lock.
 PERFORM public.ccp_coaching_lock_owner(t);
 SELECT * INTO g FROM public.portal_access_grants WHERE teacher_id=t AND token_digest=digest AND student_id=p_student_id
  AND revoked_at IS NULL AND expires_at>clock_timestamp() AND 'cancel'=ANY(permissions) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.teaching_sessions WHERE teacher_id=t AND id=p_session_id AND workplace_id=g.workplace_id FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.session_participants WHERE teacher_id=t AND session_id=s.id AND student_id=p_student_id) THEN
  RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 service_day:=(s.starts_at AT TIME ZONE s.local_timezone)::date;
 SELECT (statement_timestamp() AT TIME ZONE w.timezone)::date INTO local_today FROM public.workplaces w
 WHERE w.teacher_id=t AND w.id=g.workplace_id AND w.archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 SELECT name INTO learner_name FROM public.students WHERE teacher_id=t AND id=p_student_id AND archived_at IS NULL;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.contacts WHERE teacher_id=t AND id=g.contact_id AND status='active')
  OR NOT EXISTS(SELECT 1 FROM public.workplaces WHERE teacher_id=t AND id=g.workplace_id AND archived_at IS NULL)
  OR NOT EXISTS(SELECT 1 FROM public.student_contacts c WHERE c.teacher_id=t AND c.student_id=g.student_id AND c.contact_id=g.contact_id
   AND (c.active_from IS NULL OR c.active_from<=(statement_timestamp() AT TIME ZONE 'UTC')::date) AND c.active_to IS NULL)
  OR NOT EXISTS(SELECT 1 FROM public.workplace_enrollments e WHERE e.teacher_id=t AND e.student_id=g.student_id AND e.workplace_id=g.workplace_id
   AND e.cancelled_at IS NULL AND (e.starts_on IS NULL OR e.starts_on<=least(local_today,service_day))
   AND (e.ends_on IS NULL OR e.ends_on>=greatest(local_today,service_day)))
  OR (g.billing_account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.billing_accounts WHERE teacher_id=t AND id=g.billing_account_id AND status='active')) THEN
  RAISE EXCEPTION 'PORTAL_NOT_FOUND' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.session_attendance WHERE teacher_id=t AND session_id=s.id AND student_id=p_student_id;
 IF FOUND THEN
  IF a.status='student_cancelled' THEN RETURN jsonb_build_object('ok',true,'replayed',true,'noticeAt',a.notice_at,'sessionId',s.id,'studentId',p_student_id,'teacherId',t); END IF;
  RAISE EXCEPTION 'PORTAL_ALREADY_MARKED' USING ERRCODE='23514';
 END IF;
 IF s.status<>'scheduled' OR s.starts_at<=clock_timestamp() THEN RAISE EXCEPTION 'PORTAL_TOO_LATE' USING ERRCODE='22023'; END IF;
 now_at:=clock_timestamp();
 INSERT INTO public.session_attendance(teacher_id,session_id,student_id,status,status_origin,actual_attended_minutes,
  notice_at,cancelled_by,cancel_reason,marked_at,marked_by,updated_at,reported_contact_id,reported_grant_id)
 VALUES(t,s.id,p_student_id,'student_cancelled','contact_reported',0,now_at,'student',p_cancel_reason,now_at,NULL,now_at,g.contact_id,g.id)
 RETURNING * INTO a;
 INSERT INTO public.notifications(teacher_id,type,title,body,href)
 VALUES(t,'portal_cancel','Student cancelled a chess lesson',learner_name||' cancelled the lesson on '||s.starts_at::text,'/schedule');
 SELECT CASE WHEN jsonb_typeof(w.policy->'notifyEmailPortalCancel')='boolean'
  THEN (w.policy->>'notifyEmailPortalCancel')::boolean ELSE false END INTO notify_email
 FROM public.workplaces w WHERE w.teacher_id=t AND w.id=g.workplace_id;
 IF coalesce(notify_email,false) THEN
  INSERT INTO public.ccp_delivery_outbox(teacher_id,session_id,student_id,event_key,kind,payload)
  VALUES(t,s.id,p_student_id,'portal-cancel:'||s.id::text||':'||p_student_id::text,'portal_cancel_teacher',
   jsonb_build_object('sessionId',s.id,'studentId',p_student_id,'studentName',learner_name,'startsAt',s.starts_at,'cancelReason',p_cancel_reason,'noticeAt',now_at));
 END IF;
 RETURN jsonb_build_object('ok',true,'replayed',false,'noticeAt',a.notice_at,'sessionId',s.id,'studentId',p_student_id,'teacherId',t);
END;
$portal_cancel$;

REVOKE ALL ON FUNCTION public.ccp_coaching_contact_report_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.ccp_scoped_portal_cancel(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_scoped_portal_cancel(text,uuid,uuid,text) TO service_role;
