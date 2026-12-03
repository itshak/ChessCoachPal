-- Inactive successor: retain the existing typed material catalog as the
-- current editable payload. Immutable content revisions are historical
-- evidence, not a second editable material library.
ALTER TABLE public.learning_materials
 ADD COLUMN current_content_revision bigint NOT NULL DEFAULT 1 CHECK(current_content_revision>=1),
 ADD COLUMN external_content_version text CHECK(external_content_version IS NULL OR length(btrim(external_content_version)) BETWEEN 1 AND 240),
 ADD COLUMN external_content_digest text CHECK(external_content_digest IS NULL OR external_content_digest ~ '^[a-f0-9]{64}$'),
 ADD CONSTRAINT coaching_material_external_metadata CHECK(kind IN ('study_chapter','external_link')
  OR (external_content_version IS NULL AND external_content_digest IS NULL));

CREATE TABLE public.material_content_revisions(
 teacher_id uuid NOT NULL,
 material_id uuid NOT NULL,
 revision bigint NOT NULL CHECK(revision>=1),
 kind text NOT NULL CHECK(kind IN ('game','puzzle','drill','study_chapter','external_link')),
 representation text NOT NULL CHECK(representation IN ('stored_payload','external_reference')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=1048576),
 payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'),
 source_version text CHECK(source_version IS NULL OR length(btrim(source_version)) BETWEEN 1 AND 240),
 source_digest text CHECK(source_digest IS NULL OR source_digest ~ '^[a-f0-9]{64}$'),
 source_provenance text NOT NULL CHECK(source_provenance IN ('stored','external_unknown','external_teacher_reported')),
 request_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(teacher_id,material_id,revision),
 UNIQUE(teacher_id,material_id,request_id),
 FOREIGN KEY(teacher_id,material_id) REFERENCES public.learning_materials(teacher_id,id) ON DELETE RESTRICT,
 CHECK((representation='external_reference')=(kind IN ('study_chapter','external_link'))),
 CHECK((representation='stored_payload' AND source_provenance='stored' AND source_version IS NULL AND source_digest IS NULL)
  OR (representation='external_reference' AND
   ((source_provenance='external_unknown' AND source_version IS NULL AND source_digest IS NULL)
    OR (source_provenance='external_teacher_reported' AND num_nonnulls(source_version,source_digest)>0))))
);
-- The only cycle is explicitly deferred. On restore the root is inserted
-- before historical revisions; on erasure the revisions are deleted before
-- the root, with both constraints checked before the transaction commits.
ALTER TABLE public.learning_materials ADD CONSTRAINT coaching_material_current_content_fk
 FOREIGN KEY(teacher_id,id,current_content_revision)
 REFERENCES public.material_content_revisions(teacher_id,material_id,revision)
 DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE public.material_content_revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY coaching_material_content_owner ON public.material_content_revisions
 FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
REVOKE ALL ON public.material_content_revisions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.material_content_revisions TO authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.learning_materials,public.chess_games,public.chess_puzzles,
 public.chess_drills,public.chess_study_chapters FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE public.material_links
 ADD COLUMN material_content_revision bigint,
 ADD COLUMN content_revision_origin text NOT NULL DEFAULT 'pinned',
 ADD CONSTRAINT coaching_link_revision_origin CHECK(
  (content_revision_origin='pinned' AND material_content_revision IS NOT NULL)
  OR (content_revision_origin='historical_unknown' AND material_content_revision IS NULL)),
 ADD CONSTRAINT coaching_link_content_fk FOREIGN KEY(teacher_id,material_id,material_content_revision)
  REFERENCES public.material_content_revisions(teacher_id,material_id,revision) ON DELETE RESTRICT;
ALTER TABLE public.material_teaching_evidence
 ADD COLUMN material_content_revision bigint,
 ADD COLUMN content_revision_origin text NOT NULL DEFAULT 'pinned',
 ADD CONSTRAINT coaching_evidence_revision_origin CHECK(
  (content_revision_origin='pinned' AND material_content_revision IS NOT NULL)
  OR (content_revision_origin='historical_unknown' AND material_content_revision IS NULL)),
 ADD CONSTRAINT coaching_evidence_content_fk FOREIGN KEY(teacher_id,material_id,material_content_revision)
  REFERENCES public.material_content_revisions(teacher_id,material_id,revision) ON DELETE RESTRICT;
ALTER TABLE public.training_assignments
 ADD COLUMN material_content_revision bigint,
 ADD COLUMN content_revision_origin text NOT NULL DEFAULT 'pinned',
 ADD CONSTRAINT coaching_assignment_revision_origin CHECK(
  (content_revision_origin='pinned' AND material_content_revision IS NOT NULL)
  OR (content_revision_origin='historical_unknown' AND material_content_revision IS NULL)),
 ADD CONSTRAINT coaching_assignment_content_fk FOREIGN KEY(teacher_id,material_id,material_content_revision)
  REFERENCES public.material_content_revisions(teacher_id,material_id,revision) ON DELETE RESTRICT;
ALTER TABLE public.learning_material_edit_receipts
 ADD COLUMN resulting_content_revision bigint NOT NULL CHECK(resulting_content_revision>=1),
 ADD CONSTRAINT coaching_edit_content_fk FOREIGN KEY(teacher_id,material_id,resulting_content_revision)
  REFERENCES public.material_content_revisions(teacher_id,material_id,revision) ON DELETE RESTRICT;
CREATE INDEX coaching_material_links_content_idx ON public.material_links(teacher_id,material_id,material_content_revision);
CREATE INDEX coaching_material_evidence_content_idx ON public.material_teaching_evidence(teacher_id,material_id,material_content_revision);
CREATE INDEX coaching_assignment_content_idx ON public.training_assignments(teacher_id,material_id,material_content_revision);
CREATE INDEX coaching_material_edit_content_idx ON public.learning_material_edit_receipts(teacher_id,material_id,resulting_content_revision);

CREATE FUNCTION public.ccp_coaching_material_payload(p_teacher uuid,p_material uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $material_payload$
DECLARE m public.learning_materials%ROWTYPE; details jsonb;
BEGIN
 SELECT * INTO m FROM public.learning_materials WHERE teacher_id=p_teacher AND id=p_material;
 IF NOT FOUND THEN RAISE EXCEPTION 'MATERIAL_NOT_OWNED' USING ERRCODE='42501'; END IF;
 CASE m.kind
  WHEN 'game' THEN
   SELECT jsonb_build_object('pgn',g.pgn,'whitePlayer',g.white_player,'blackPlayer',g.black_player,'result',g.result)
    INTO details FROM public.chess_games g WHERE g.teacher_id=p_teacher AND g.material_id=p_material;
  WHEN 'puzzle' THEN
   SELECT jsonb_build_object('fen',p.fen,'solution',p.solution,'themes',p.themes)
    INTO details FROM public.chess_puzzles p WHERE p.teacher_id=p_teacher AND p.material_id=p_material;
  WHEN 'drill' THEN
   SELECT jsonb_build_object('instructions',d.instructions,'mode',d.mode,'repetitions',d.repetitions)
    INTO details FROM public.chess_drills d WHERE d.teacher_id=p_teacher AND d.material_id=p_material;
  WHEN 'study_chapter' THEN
   SELECT jsonb_build_object('provider',c.provider,'studyId',c.study_id,'chapterId',c.chapter_id)
    INTO details FROM public.chess_study_chapters c WHERE c.teacher_id=p_teacher AND c.material_id=p_material;
  WHEN 'external_link' THEN details:='{}'::jsonb;
  ELSE RAISE EXCEPTION 'INVALID_MATERIAL_KIND' USING ERRCODE='23514';
 END CASE;
 IF details IS NULL THEN RAISE EXCEPTION 'MATERIAL_SUBTYPE_MISSING' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('format',1,'kind',m.kind,'title',m.title,'description',m.description,
  'sourceUrl',m.source_url,'details',details,'externalVersion',m.external_content_version,
  'externalDigest',m.external_content_digest);
END;
$material_payload$;
REVOKE ALL ON FUNCTION public.ccp_coaching_material_payload(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_capture_material_revision(p_teacher uuid,p_material uuid,p_request uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $capture_material$
DECLARE m public.learning_materials%ROWTYPE; prior public.material_content_revisions%ROWTYPE;
 payload jsonb; h text; next_revision bigint; external boolean;
BEGIN
 IF p_teacher IS DISTINCT FROM auth.uid() OR p_request IS NULL THEN
  RAISE EXCEPTION 'MATERIAL_REVISION_UNAUTHORIZED' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM public.learning_materials WHERE teacher_id=p_teacher AND id=p_material FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MATERIAL_NOT_OWNED' USING ERRCODE='42501'; END IF;
 payload:=public.ccp_coaching_material_payload(p_teacher,p_material);
 h:=public.ccp_coaching_command_hash(payload);
 SELECT * INTO prior FROM public.material_content_revisions
  WHERE teacher_id=p_teacher AND material_id=p_material AND revision=m.current_content_revision;
 IF FOUND AND prior.payload_hash=h THEN RETURN prior.revision; END IF;
 next_revision:=CASE WHEN prior.revision IS NULL THEN 1 ELSE prior.revision+1 END;
 external:=m.kind IN ('study_chapter','external_link');
 INSERT INTO public.material_content_revisions(teacher_id,material_id,revision,kind,representation,payload,payload_hash,
  source_version,source_digest,source_provenance,request_id)
 VALUES(p_teacher,p_material,next_revision,m.kind,
  CASE WHEN external THEN 'external_reference' ELSE 'stored_payload' END,payload,h,
  m.external_content_version,m.external_content_digest,
  CASE WHEN NOT external THEN 'stored'
   WHEN num_nonnulls(m.external_content_version,m.external_content_digest)=0 THEN 'external_unknown'
   ELSE 'external_teacher_reported' END,p_request);
 IF m.current_content_revision<>next_revision THEN
  UPDATE public.learning_materials SET current_content_revision=next_revision
   WHERE teacher_id=p_teacher AND id=p_material;
 END IF;
 RETURN next_revision;
END;
$capture_material$;
REVOKE ALL ON FUNCTION public.ccp_coaching_capture_material_revision(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.ccp_coaching_material_revision_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $revision_guard$
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'MATERIAL_CONTENT_REVISION_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF NEW.payload_hash IS DISTINCT FROM public.ccp_coaching_command_hash(NEW.payload)
  OR NEW.payload->>'kind' IS DISTINCT FROM NEW.kind
  OR NEW.payload->>'externalVersion' IS DISTINCT FROM NEW.source_version
  OR NEW.payload->>'externalDigest' IS DISTINCT FROM NEW.source_digest
  OR NEW.payload->'format' IS DISTINCT FROM '1'::jsonb
  OR jsonb_typeof(NEW.payload->'details') IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'INVALID_MATERIAL_CONTENT_REVISION' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$revision_guard$;
CREATE TRIGGER coaching_material_revision_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.material_content_revisions
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_material_revision_guard();
REVOKE ALL ON FUNCTION public.ccp_coaching_material_revision_guard() FROM PUBLIC,anon,authenticated,service_role;

-- Fail closed even if another trusted writer forgets to record a revision.
-- Check final transaction state, since root and subtype writes are separate.
CREATE FUNCTION public.ccp_coaching_material_current_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $material_current$
DECLARE row_data jsonb; owner_id uuid; v_material uuid; current_rev bigint; saved text;
BEGIN
 row_data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 owner_id:=(row_data->>'teacher_id')::uuid;
 v_material:=coalesce((row_data->>'material_id')::uuid,(row_data->>'id')::uuid);
 IF public.ccp_successor_recovery_active(owner_id,'erase') THEN RETURN NULL; END IF;
 SELECT m.current_content_revision INTO current_rev FROM public.learning_materials m WHERE m.teacher_id=owner_id AND m.id=v_material;
 IF NOT FOUND THEN RAISE EXCEPTION 'MATERIAL_IDENTITY_REMOVAL_REQUIRES_ERASURE' USING ERRCODE='23514'; END IF;
 SELECT r.payload_hash INTO saved FROM public.material_content_revisions r WHERE r.teacher_id=owner_id
  AND r.material_id=v_material AND r.revision=current_rev;
 IF saved IS DISTINCT FROM public.ccp_coaching_command_hash(public.ccp_coaching_material_payload(owner_id,v_material)) THEN
  RAISE EXCEPTION 'MATERIAL_CURRENT_CONTENT_REVISION_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END;
$material_current$;
CREATE CONSTRAINT TRIGGER coaching_material_root_current AFTER INSERT OR UPDATE OR DELETE ON public.learning_materials
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_material_current_guard();
CREATE CONSTRAINT TRIGGER coaching_game_current AFTER INSERT OR UPDATE OR DELETE ON public.chess_games
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_material_current_guard();
CREATE CONSTRAINT TRIGGER coaching_puzzle_current AFTER INSERT OR UPDATE OR DELETE ON public.chess_puzzles
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_material_current_guard();
CREATE CONSTRAINT TRIGGER coaching_drill_current AFTER INSERT OR UPDATE OR DELETE ON public.chess_drills
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_material_current_guard();
CREATE CONSTRAINT TRIGGER coaching_chapter_current AFTER INSERT OR UPDATE OR DELETE ON public.chess_study_chapters
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_material_current_guard();
REVOKE ALL ON FUNCTION public.ccp_coaching_material_current_guard() FROM PUBLIC,anon,authenticated,service_role;

-- All ordinary link/assignment/evidence insertions pin a known revision.
-- An explicit historical reference may pin an existing older version. A
-- retrospective claim predating the selected current revision must not be
-- silently asserted to have taught today's content.
CREATE FUNCTION public.ccp_coaching_pin_material_reference()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $pin_material$
DECLARE m public.learning_materials%ROWTYPE; recorded timestamptz; observed_on date; zone text;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.material_id=OLD.material_id THEN
   IF (NEW.material_content_revision,NEW.content_revision_origin) IS DISTINCT FROM
      (OLD.material_content_revision,OLD.content_revision_origin) THEN
    RAISE EXCEPTION 'MATERIAL_REFERENCE_REVISION_IMMUTABLE' USING ERRCODE='23514'; END IF;
   RETURN NEW;
  ELSIF TG_TABLE_NAME<>'material_links' THEN
   RAISE EXCEPTION 'MATERIAL_REFERENCE_IDENTITY_IMMUTABLE' USING ERRCODE='23514';
  ELSE
   NEW.material_content_revision:=NULL;NEW.content_revision_origin:='pinned';
  END IF;
 END IF;
 IF TG_OP='INSERT' AND public.ccp_successor_recovery_active(NEW.teacher_id,'restore') THEN RETURN NEW; END IF;
 SELECT * INTO m FROM public.learning_materials WHERE teacher_id=NEW.teacher_id AND id=NEW.material_id
  AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MATERIAL_NOT_ACTIVE' USING ERRCODE='23503'; END IF;
 IF TG_TABLE_NAME='material_teaching_evidence' THEN
  observed_on:=(to_jsonb(NEW)->>'occurred_on')::date;
  SELECT coalesce((SELECT w.timezone FROM public.workplaces w WHERE w.teacher_id=NEW.teacher_id
    AND w.id=(to_jsonb(NEW)->>'workplace_id')::uuid),
   (SELECT s.timezone FROM public.teacher_settings s WHERE s.teacher_id=NEW.teacher_id),'UTC') INTO zone;
 END IF;
 IF NEW.content_revision_origin='historical_unknown' THEN
  IF observed_on IS NULL OR observed_on>(clock_timestamp() AT TIME ZONE zone)::date
   OR NEW.material_content_revision IS NOT NULL THEN
   RAISE EXCEPTION 'UNKNOWN_CONTENT_ONLY_FOR_HISTORICAL_EVIDENCE' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.content_revision_origin<>'pinned' THEN
  RAISE EXCEPTION 'INVALID_MATERIAL_REFERENCE_ORIGIN' USING ERRCODE='22023'; END IF;
 IF NEW.material_content_revision IS NULL THEN
  SELECT r.recorded_at INTO recorded FROM public.material_content_revisions r WHERE r.teacher_id=NEW.teacher_id
   AND r.material_id=NEW.material_id AND r.revision=m.current_content_revision;
  IF NOT FOUND THEN RAISE EXCEPTION 'MATERIAL_CURRENT_CONTENT_REVISION_REQUIRED' USING ERRCODE='23514'; END IF;
  IF observed_on IS NOT NULL AND observed_on<(recorded AT TIME ZONE zone)::date THEN
   NEW.content_revision_origin:='historical_unknown';RETURN NEW;
  END IF;
  NEW.material_content_revision:=m.current_content_revision;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.material_content_revisions r WHERE r.teacher_id=NEW.teacher_id
   AND r.material_id=NEW.material_id AND r.revision=NEW.material_content_revision) THEN
   RAISE EXCEPTION 'MATERIAL_CONTENT_REVISION_NOT_OWNED' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END;
$pin_material$;
CREATE TRIGGER coaching_pin_material_link BEFORE INSERT OR UPDATE ON public.material_links
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_pin_material_reference();
CREATE TRIGGER coaching_pin_material_evidence BEFORE INSERT OR UPDATE ON public.material_teaching_evidence
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_pin_material_reference();
CREATE TRIGGER coaching_pin_training_assignment BEFORE INSERT OR UPDATE ON public.training_assignments
 FOR EACH ROW EXECUTE FUNCTION public.ccp_coaching_pin_material_reference();
REVOKE ALL ON FUNCTION public.ccp_coaching_pin_material_reference() FROM PUBLIC,anon,authenticated,service_role;
