-- Inactive construction candidate. Compose AFTER lichess-study-import.sql.
-- Not a migration. All notes are coach-private and never shared with contacts.
CREATE TABLE public.lesson_handover_revisions (
 teacher_id uuid NOT NULL,
 source_session_id uuid NOT NULL,
 scope_key text NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 workplace_id uuid NOT NULL,
 scope_kind text NOT NULL CHECK(scope_kind IN ('group','private','learner')),
 group_id uuid,
 learner_id uuid,
 private_body text NOT NULL CHECK(length(private_body)<=5000 AND private_body=btrim(private_body)),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(teacher_id,source_session_id,scope_key,revision),
 FOREIGN KEY(source_session_id,teacher_id) REFERENCES public.teaching_sessions(id,teacher_id),
 FOREIGN KEY(workplace_id,teacher_id) REFERENCES public.workplaces(id,teacher_id),
 FOREIGN KEY(group_id,teacher_id,workplace_id) REFERENCES public.class_groups(id,teacher_id,workplace_id),
 FOREIGN KEY(learner_id,teacher_id) REFERENCES public.students(id,teacher_id),
 CHECK((scope_kind='group' AND scope_key='lesson' AND group_id IS NOT NULL AND learner_id IS NULL)
 OR (scope_kind='private' AND scope_key='lesson' AND group_id IS NULL AND learner_id IS NOT NULL)
 OR (scope_kind='learner' AND scope_key=learner_id::text AND group_id IS NULL AND learner_id IS NOT NULL))
);
CREATE INDEX lesson_handover_scope_idx ON public.lesson_handover_revisions(teacher_id,workplace_id,source_session_id,scope_key,revision DESC);
CREATE TABLE public.lesson_handover_acknowledgments (
 teacher_id uuid NOT NULL,
 source_session_id uuid NOT NULL,
 scope_key text NOT NULL,
 revision integer NOT NULL,
 target_session_id uuid NOT NULL,
 acknowledged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(teacher_id,source_session_id,scope_key,revision,target_session_id),
 FOREIGN KEY(teacher_id,source_session_id,scope_key,revision)
  REFERENCES public.lesson_handover_revisions(teacher_id,source_session_id,scope_key,revision),
 FOREIGN KEY(target_session_id,teacher_id) REFERENCES public.teaching_sessions(id,teacher_id),
 CHECK(source_session_id<>target_session_id)
);
ALTER TABLE public.lesson_handover_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_handover_acknowledgments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_handover_revisions,public.lesson_handover_acknowledgments FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_lesson_handover_immutable() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'HANDOVER_IMMUTABLE' USING ERRCODE='23514';
END $$;
CREATE TRIGGER lesson_handover_revision_immutable BEFORE UPDATE OR DELETE ON public.lesson_handover_revisions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_lesson_handover_immutable();
CREATE TRIGGER lesson_handover_ack_immutable BEFORE UPDATE OR DELETE ON public.lesson_handover_acknowledgments
 FOR EACH ROW EXECUTE FUNCTION public.ccp_lesson_handover_immutable();

-- The relationship is frozen at note creation, and a later correction to
-- the source/target may suspend the note rather than transfer it silently.
CREATE FUNCTION public.ccp_lesson_handover_matches(h public.lesson_handover_revisions,s public.teaching_sessions)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(s.teacher_id=h.teacher_id AND s.workplace_id=h.workplace_id AND
 CASE h.scope_kind
 WHEN 'group' THEN s.group_id=h.group_id AND s.roster_mode='standard'
 WHEN 'private' THEN s.student_id=h.learner_id AND s.roster_mode='standard' AND s.group_id IS NULL
 WHEN 'learner' THEN EXISTS(SELECT 1 FROM public.session_participants p WHERE p.teacher_id=h.teacher_id AND p.session_id=s.id AND p.student_id=h.learner_id)
 ELSE false END,false)
$$;

-- Returns the exact currently relevant target and its acknowledgment state.
-- A valid earlier acknowledgment remains historical even after completion;
-- cancellation or a relationship correction reopens the same source revision.
CREATE FUNCTION public.ccp_lesson_handover_target(h public.lesson_handover_revisions)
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
 AND s.status<>'cancelled' AND s.starts_at>=cutoff AND public.ccp_lesson_handover_matches(h,s)
 ORDER BY a.acknowledged_at,a.target_session_id LIMIT 1;
 IF FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT s.id,false FROM public.teaching_sessions s
 WHERE s.teacher_id=h.teacher_id AND s.workplace_id=h.workplace_id AND s.status='scheduled'
 AND s.id<>h.source_session_id AND s.starts_at>=cutoff AND public.ccp_lesson_handover_matches(h,s)
 ORDER BY s.starts_at,s.id LIMIT 1;
END $$;

CREATE FUNCTION public.ccp_lesson_handover_save(p_source uuid,p_student uuid,p_expected_revision integer,p_source_updated_at timestamptz,p_body text,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE owner uuid:=auth.uid(); source public.teaching_sessions%ROWTYPE; h public.lesson_handover_revisions%ROWTYPE;
 scope text:=coalesce(p_student::text,'lesson'); kind text; learner uuid; group_value uuid;
 latest integer; digest text; prior jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_source IS NULL OR p_expected_revision IS NULL OR p_expected_revision<0
 OR p_source_updated_at IS NULL OR p_body IS NULL OR length(p_body)>5000 THEN
  RAISE EXCEPTION 'INVALID_HANDOVER' USING ERRCODE='22023';
 END IF;
 digest:=public.ccp_coaching_command_hash(jsonb_build_object('source',p_source,'student',p_student,'expectedRevision',p_expected_revision,'sourceUpdatedAt',p_source_updated_at,'body',btrim(p_body)));
 prior:=public.ccp_coaching_begin_command('coaching.handover.save',p_request,digest);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO source FROM public.teaching_sessions WHERE teacher_id=owner AND id=p_source FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'HANDOVER_SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 IF source.status='cancelled' OR source.updated_at IS DISTINCT FROM p_source_updated_at THEN
  RAISE EXCEPTION 'STALE_HANDOVER_SOURCE' USING ERRCODE='40001';
 END IF;
 IF p_student IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.session_participants WHERE teacher_id=owner AND session_id=p_source AND student_id=p_student) THEN
   RAISE EXCEPTION 'HANDOVER_PARTICIPANT_NOT_OWNED' USING ERRCODE='42501';
  END IF;
  kind:='learner';learner:=p_student;
 ELSIF source.roster_mode='standard' AND source.group_id IS NOT NULL THEN
  kind:='group';group_value:=source.group_id;
 ELSIF source.roster_mode='standard' AND source.student_id IS NOT NULL THEN
  kind:='private';learner:=source.student_id;
 ELSE RAISE EXCEPTION 'HANDOVER_REQUIRES_LEARNER_SCOPE' USING ERRCODE='22023';
 END IF;
 SELECT * INTO h FROM public.lesson_handover_revisions
 WHERE teacher_id=owner AND source_session_id=p_source AND scope_key=scope ORDER BY revision DESC LIMIT 1;
 latest:=coalesce(h.revision,0);
 IF latest<>p_expected_revision THEN RAISE EXCEPTION 'STALE_HANDOVER_REVISION' USING ERRCODE='40001'; END IF;
 IF latest=0 AND btrim(p_body)='' THEN RAISE EXCEPTION 'EMPTY_HANDOVER' USING ERRCODE='22023'; END IF;
 -- Same content and same relationship is a no-op, preserving acknowledgment.
 IF latest=0 OR (h.private_body,h.workplace_id,h.scope_kind,h.group_id,h.learner_id)
 IS DISTINCT FROM (btrim(p_body),source.workplace_id,kind,group_value,learner) THEN
  INSERT INTO public.lesson_handover_revisions(teacher_id,source_session_id,scope_key,revision,workplace_id,scope_kind,group_id,learner_id,private_body)
  VALUES(owner,p_source,scope,latest+1,source.workplace_id,kind,group_value,learner,btrim(p_body)) RETURNING * INTO h;
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.handover.save',p_request,digest,
 jsonb_build_object('sourceSessionId',h.source_session_id,'scopeKey',h.scope_key,'revision',h.revision,'cleared',h.private_body=''));
END $$;

-- Private read is explicit, matching existing teacher-private notes consent.
-- No foreign source IDs, raw receipts, or contact sharing.
CREATE FUNCTION public.ccp_lesson_handover_read(p_session uuid,p_direction text,p_confirmed_private boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE owner uuid:=auth.uid(); session_row public.teaching_sessions%ROWTYPE; result jsonb;
BEGIN
 IF owner IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 IF p_confirmed_private IS DISTINCT FROM true OR p_direction IS NULL OR p_direction NOT IN ('source','target') THEN
  RAISE EXCEPTION 'HANDOVER_PRIVATE_CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT * INTO session_row FROM public.teaching_sessions WHERE teacher_id=owner AND id=p_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'HANDOVER_SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(q.item ORDER BY q.source_start,q.source_id,q.scope_key),'[]'::jsonb) INTO result
 FROM (
  SELECT s.starts_at source_start,s.id source_id,h.scope_key,
   jsonb_build_object('sourceSessionId',s.id,'sourceTitle',s.title,'sourceStartsAt',s.starts_at,
    'scopeKey',h.scope_key,'scopeKind',h.scope_kind,'learnerId',h.learner_id,'revision',h.revision,
    'privateBody',h.private_body,'targetSessionId',t.target_id,'acknowledged',coalesce(t.acknowledged,false)) item
  FROM (SELECT DISTINCT ON (source_session_id,scope_key) * FROM public.lesson_handover_revisions
   WHERE teacher_id=owner AND (p_direction='target' OR source_session_id=p_session)
   ORDER BY source_session_id,scope_key,revision DESC) h
  JOIN public.teaching_sessions s ON (s.id,s.teacher_id)=(h.source_session_id,h.teacher_id)
  LEFT JOIN LATERAL public.ccp_lesson_handover_target(h) t ON true
  WHERE p_direction='source' OR (h.workplace_id=session_row.workplace_id AND t.target_id=p_session)
  ORDER BY s.starts_at,s.id,h.scope_key LIMIT 101
 ) q;
 IF jsonb_array_length(result)>100 THEN RAISE EXCEPTION 'HANDOVER_RESULT_LIMIT' USING ERRCODE='54000'; END IF;
 RETURN result;
END $$;

CREATE FUNCTION public.ccp_lesson_handover_ack(p_source uuid,p_scope text,p_revision integer,p_target uuid,p_target_updated_at timestamptz,p_request uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE owner uuid:=auth.uid(); h public.lesson_handover_revisions%ROWTYPE; target public.teaching_sessions%ROWTYPE;
 destination uuid; already boolean; digest text; prior jsonb;
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR p_source IS NULL OR p_scope IS NULL OR p_revision IS NULL OR p_revision<1 OR p_target IS NULL OR p_target_updated_at IS NULL
 THEN RAISE EXCEPTION 'INVALID_HANDOVER_ACK' USING ERRCODE='22023'; END IF;
 digest:=public.ccp_coaching_command_hash(jsonb_build_object('source',p_source,'scope',p_scope,'revision',p_revision,'target',p_target,'targetUpdatedAt',p_target_updated_at));
 prior:=public.ccp_coaching_begin_command('coaching.handover.ack',p_request,digest);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 SELECT * INTO target FROM public.teaching_sessions WHERE teacher_id=owner AND id=p_target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'HANDOVER_SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.lesson_handover_revisions WHERE teacher_id=owner AND source_session_id=p_source AND scope_key=p_scope ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'HANDOVER_NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF h.revision<>p_revision OR target.updated_at IS DISTINCT FROM p_target_updated_at THEN RAISE EXCEPTION 'STALE_HANDOVER_REVISION' USING ERRCODE='40001'; END IF;
 SELECT target_id,acknowledged INTO destination,already FROM public.ccp_lesson_handover_target(h);
 IF destination IS DISTINCT FROM p_target THEN RAISE EXCEPTION 'STALE_HANDOVER_TARGET' USING ERRCODE='40001'; END IF;
 IF NOT already THEN
  INSERT INTO public.lesson_handover_acknowledgments(teacher_id,source_session_id,scope_key,revision,target_session_id)
  VALUES(owner,p_source,p_scope,p_revision,p_target);
 END IF;
 RETURN public.ccp_coaching_finish_command('coaching.handover.ack',p_request,digest,
 jsonb_build_object('sourceSessionId',p_source,'scopeKey',p_scope,'revision',p_revision,'targetSessionId',p_target,'acknowledged',true));
END $$;

REVOKE ALL ON FUNCTION public.ccp_lesson_handover_immutable(),public.ccp_lesson_handover_matches(public.lesson_handover_revisions,public.teaching_sessions),public.ccp_lesson_handover_target(public.lesson_handover_revisions),public.ccp_lesson_handover_save(uuid,uuid,integer,timestamptz,text,uuid,boolean),public.ccp_lesson_handover_read(uuid,text,boolean),public.ccp_lesson_handover_ack(uuid,text,integer,uuid,timestamptz,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_lesson_handover_save(uuid,uuid,integer,timestamptz,text,uuid,boolean),public.ccp_lesson_handover_read(uuid,text,boolean),public.ccp_lesson_handover_ack(uuid,text,integer,uuid,timestamptz,uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.ccp_successor_backup_tables()
RETURNS text[] LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog AS $backup_tables$
 SELECT ARRAY[
  'teacher_settings','contacts','students','student_contacts','billing_accounts',
  'workplaces','ccp_historical_attendance_evidence','class_groups',
  'workplace_enrollments','group_enrollments','group_membership_events','student_billing_assignments',
  'teacher_study_preferences','chess_skill_categories','skill_dimensions',
  'chess_observations','skill_assessments','student_federation_memberships',
  'events','event_students','portal_access_grants','portal_event_invitations',
  'learning_materials','material_content_revisions','chess_games','chess_puzzles','chess_drills',
  'chess_study_chapters','lichess_chapter_snapshots','lichess_study_collections','learning_material_relations',
  'material_library_collections','material_library_memberships','material_links',
  'material_teaching_evidence','training_assignments','assignment_attempts',
  'assignment_reviews','student_training_plans','student_training_plan_revisions',
  'lesson_slots','teaching_sessions','session_participants','session_attendance',
  'session_notes','lesson_handover_revisions','lesson_handover_acknowledgments','compensation_agreements','compensation_agreement_versions',
  'compensation_version_closures','compensation_agreement_components',
  'session_financial_terms_snapshots','invoices','credit_packages',
  'period_liability_assessments','financial_obligations','received_payments','payment_allocations',
  'financial_reversals','compensation_revenue_evidence','invoice_items',
  'participant_financial_decisions','participant_financial_decision_reversals',
  'credit_redemptions','credit_redemption_returns','credit_adjustment_events',
  'credit_entitlement_lots','credit_entitlement_lot_debits',
  'invoice_delivery_claims','invoice_draft_sources','invoice_document_revisions','invoice_checkout_attempts','event_email_deliveries',
 'ccp_session_attendance_audit','ccp_session_note_audit','chess_material_defaults','chess_material_default_history',
 'material_library_state','report_publications','report_publication_audiences','report_publication_snapshots',
 'session_amendment_events','session_roster_corrections','slot_occurrence_exceptions','student_chess_profile_history',
 'student_rating_snapshots','rating_snapshot_request_claims','teacher_study_chapter_index'
 ]::text[]
$backup_tables$;
REVOKE ALL ON FUNCTION public.ccp_successor_backup_tables() FROM PUBLIC,anon,authenticated,service_role;

-- Preparation metadata never returns private note text. Resolve through the
-- same canonical target function, with the same bounded result contract.
CREATE FUNCTION public.ccp_lesson_handover_summary(p_session uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE owner uuid:=auth.uid(); target public.teaching_sessions%ROWTYPE; pending integer; done integer;
BEGIN
 IF owner IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 SELECT * INTO target FROM public.teaching_sessions WHERE teacher_id=owner AND id=p_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'HANDOVER_SESSION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 SELECT count(*) FILTER(WHERE NOT q.acknowledged),count(*) FILTER(WHERE q.acknowledged)
 INTO pending,done
 FROM (
  SELECT t.acknowledged
  FROM (SELECT DISTINCT ON(source_session_id,scope_key) *
   FROM public.lesson_handover_revisions WHERE teacher_id=owner
   ORDER BY source_session_id,scope_key,revision DESC) h
  CROSS JOIN LATERAL public.ccp_lesson_handover_target(h) t
  WHERE h.workplace_id=target.workplace_id AND t.target_id=p_session LIMIT 101
 ) q;
 IF pending+done>100 THEN RAISE EXCEPTION 'HANDOVER_RESULT_LIMIT' USING ERRCODE='54000'; END IF;
 RETURN jsonb_build_object('pending',pending,'acknowledged',done);
END $$;
REVOKE ALL ON FUNCTION public.ccp_lesson_handover_summary(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_lesson_handover_summary(uuid) TO authenticated;
