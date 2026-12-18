-- INACTIVE CANDIDATE. Assemble into the next single baseline only after ADR-0020 review.
-- Do not execute against a populated or live service. Existing chapter duplicate identities
-- must be reconciled with historical reference provenance before successor activation.
CREATE UNIQUE INDEX lichess_exact_chapter_identity
 ON public.chess_study_chapters(teacher_id,study_id,chapter_id)
 WHERE provider='lichess' AND study_id ~ '^[A-Za-z0-9]{8}$' AND chapter_id ~ '^[A-Za-z0-9]{8}$';

CREATE TABLE public.lichess_chapter_snapshots (
 teacher_id uuid NOT NULL,
 material_id uuid NOT NULL,
 content_revision bigint NOT NULL,
 study_id text NOT NULL CHECK(study_id ~ '^[A-Za-z0-9]{8}$'),
 chapter_id text NOT NULL CHECK(chapter_id ~ '^[A-Za-z0-9]{8}$'),
 digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
 private_pgn text NOT NULL CHECK(octet_length(private_pgn) BETWEEN 1 AND 150000),
 fetched_at timestamptz NOT NULL,
 PRIMARY KEY(teacher_id,material_id,digest),
 FOREIGN KEY(teacher_id,material_id,content_revision)
 REFERENCES public.material_content_revisions(teacher_id,material_id,revision) ON DELETE CASCADE,
 CHECK(digest=encode(extensions.digest(convert_to(private_pgn,'UTF8'),'sha256'),'hex'))
);

CREATE TABLE public.lichess_study_collections (
 teacher_id uuid NOT NULL,
 study_id text NOT NULL CHECK(study_id ~ '^[A-Za-z0-9]{8}$'),
 collection_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(teacher_id,study_id,collection_id),
 FOREIGN KEY(teacher_id,collection_id) REFERENCES public.material_library_collections(teacher_id,id) ON DELETE CASCADE
);

-- A review is an immutable, short-lived, trusted-server snapshot. The opaque
-- UUID is single use, doubles as the receipt key, and is owner-scoped.
-- After commit discard PGN from review; the immutable snapshots retain content.
CREATE TABLE public.lichess_import_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 study_id text NOT NULL CHECK(study_id ~ '^[A-Za-z0-9]{8}$'),
 expected_library_revision bigint NOT NULL CHECK(expected_library_revision>=0),
 connection_digest text NOT NULL CHECK(connection_digest ~ '^[a-f0-9]{64}$'),
 destination_id uuid,
 new_folder_name text,
 payload jsonb,
 receipt jsonb,
 fetched_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '15 minutes',
 CHECK((payload IS NULL)<>(receipt IS NULL)),
 CHECK(payload IS NULL OR (jsonb_typeof(payload)='array' AND jsonb_array_length(payload) BETWEEN 1 AND 64
 AND octet_length(payload::text)<=2500000)),
 CHECK(receipt IS NULL OR (jsonb_typeof(receipt)='object' AND octet_length(receipt::text)<=100000)),
 CHECK(new_folder_name IS NULL OR char_length(new_folder_name) BETWEEN 1 AND 80)
);
CREATE INDEX lichess_import_reviews_owner ON public.lichess_import_reviews(teacher_id,expires_at);
ALTER TABLE public.lichess_chapter_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lichess_study_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lichess_import_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lichess_chapter_snapshots,public.lichess_study_collections,public.lichess_import_reviews FROM PUBLIC,anon,authenticated,service_role;
-- PGN itself never appears in direct REST table reads or delegated MCP.
CREATE POLICY lichess_study_collections_owner ON public.lichess_study_collections
 FOR SELECT TO authenticated USING(teacher_id=(SELECT auth.uid()));
GRANT SELECT ON public.lichess_study_collections TO authenticated;

-- Only the backend's existing authorized provider adapter may stage content.
-- Browser and MCP supply identities/destination, not trusted PGN or a digest.
CREATE FUNCTION public.ccp_lichess_import_stage(p_teacher uuid,p_study text,p_connection_digest text,
 p_destination uuid,p_new_folder text,p_chapters jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='5s' AS $stage$
DECLARE x jsonb; material public.learning_materials%ROWTYPE; existing_id uuid; existing_revision bigint;
 plan jsonb:='[]'; review_rows jsonb:='[]'; seen text[]:=ARRAY[]::text[];
 chapter text; v_digest text; title text; rev bigint; rid uuid; expires timestamptz; action text;
 folder_name text:=CASE WHEN p_new_folder IS NULL THEN NULL ELSE normalize(btrim(p_new_folder),NFC) END;
BEGIN
 IF p_teacher IS NULL OR p_study IS NULL OR p_study !~ '^[A-Za-z0-9]{8}$'
 OR p_connection_digest IS NULL OR p_connection_digest !~ '^[a-f0-9]{64}$'
 OR p_chapters IS NULL OR jsonb_typeof(p_chapters)<>'array'
 OR (p_destination IS NULL AND folder_name IS NULL)
 OR (folder_name IS NOT NULL AND (char_length(folder_name) NOT BETWEEN 1 AND 80 OR ccp_library_internal.name_key(folder_name)=''
 OR folder_name ~ U&'[\0001-\001F\007F-\009F\061C\200E\200F\202A-\202E\2066-\2069]'))
 THEN RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_chapters) NOT BETWEEN 1 AND 64 OR octet_length(p_chapters::text)>2400000
 THEN RAISE EXCEPTION 'LIMIT_EXCEEDED' USING ERRCODE='22023'; END IF;
 -- Serialize staging with this teacher's library writer/commit, including quota.
 IF NOT EXISTS(SELECT 1 FROM public.teachers WHERE id=p_teacher)
 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501'; END IF;
 INSERT INTO public.material_library_state(teacher_id) VALUES(p_teacher) ON CONFLICT DO NOTHING;
 SELECT revision INTO STRICT rev FROM public.material_library_state WHERE teacher_id=p_teacher FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.teacher_lichess_connections WHERE teacher_id=p_teacher
  AND token_sha256=p_connection_digest AND 'study:read'=ANY(scopes))
 THEN RAISE EXCEPTION 'RECONNECT_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_destination IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.material_library_collections
 WHERE teacher_id=p_teacher AND id=p_destination AND archived_at IS NULL)
 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF folder_name IS NOT NULL AND EXISTS(SELECT 1 FROM public.material_library_collections WHERE teacher_id=p_teacher
 AND parent_id IS NOT DISTINCT FROM p_destination AND archived_at IS NULL AND name_key=ccp_library_internal.name_key(folder_name))
 THEN RAISE EXCEPTION 'NAME_CONFLICT' USING ERRCODE='23505'; END IF;
 DELETE FROM public.lichess_import_reviews WHERE teacher_id=p_teacher AND receipt IS NULL AND expires_at<clock_timestamp();
 IF (SELECT count(*) FROM public.lichess_import_reviews WHERE teacher_id=p_teacher AND receipt IS NULL)>=10
 THEN RAISE EXCEPTION 'LIMIT_EXCEEDED' USING ERRCODE='22023'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_chapters) LOOP
  chapter:=x->>'chapterId';v_digest:=x->>'digest';title:=btrim(x->>'chapterName');
  IF jsonb_typeof(x)<>'object' OR x-ARRAY['chapterId','chapterName','digest','pgn']<>'{}'::jsonb
   OR chapter IS NULL OR chapter !~ '^[A-Za-z0-9]{8}$' OR chapter=ANY(seen)
   OR title IS NULL OR char_length(title) NOT BETWEEN 1 AND 160
   OR x->>'pgn' IS NULL OR octet_length(x->>'pgn') NOT BETWEEN 1 AND 150000
   OR v_digest IS NULL OR v_digest<>encode(extensions.digest(convert_to(x->>'pgn','UTF8'),'sha256'),'hex')
  THEN RAISE EXCEPTION 'INVALID_CHAPTER' USING ERRCODE='22023'; END IF;
  seen:=array_append(seen,chapter);
  SELECT m.* INTO material FROM public.chess_study_chapters c JOIN public.learning_materials m
   ON (m.teacher_id,m.id)=(c.teacher_id,c.material_id)
   WHERE c.teacher_id=p_teacher AND c.provider='lichess' AND c.study_id=p_study AND c.chapter_id=chapter;
  existing_id:=material.id;existing_revision:=material.revision;
  IF existing_id IS NULL THEN action:='create';
  ELSIF material.archived_at IS NOT NULL THEN action:='archived_conflict';
  ELSIF material.external_content_digest IS DISTINCT FROM v_digest OR NOT EXISTS(
   SELECT 1 FROM public.lichess_chapter_snapshots s WHERE s.teacher_id=p_teacher AND s.material_id=existing_id AND s.digest=v_digest)
  THEN action:='refresh';
  ELSE action:='reuse'; END IF;
  plan:=plan||jsonb_build_array(x||jsonb_build_object('materialId',existing_id,'expectedRevision',existing_revision,'action',action));
  review_rows:=review_rows||jsonb_build_array(jsonb_build_object('chapterId',chapter,'chapterName',title,'digest',v_digest,
   'materialId',existing_id,'expectedRevision',existing_revision,'action',action));
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(review_rows) WHERE value->>'action'='archived_conflict') THEN
  RETURN jsonb_build_object('committable',false,'reviewId',null,'expiresAt',null,'libraryRevision',rev,'chapters',review_rows);
 END IF;
 INSERT INTO public.lichess_import_reviews(teacher_id,study_id,expected_library_revision,connection_digest,destination_id,new_folder_name,payload)
 VALUES(p_teacher,p_study,rev,p_connection_digest,p_destination,folder_name,plan) RETURNING id,expires_at INTO rid,expires;
 RETURN jsonb_build_object('committable',true,'reviewId',rid,'expiresAt',expires,'libraryRevision',rev,'chapters',review_rows);
END
$stage$;
REVOKE ALL ON FUNCTION public.ccp_lichess_import_stage(uuid,text,text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_lichess_import_stage(uuid,text,text,uuid,text,jsonb) TO service_role;

-- Commit from the authenticated owner role, never service-role impersonation.
-- All nested catalog, collection and membership commands use the existing
-- canonical SQL transaction boundaries and receipts. The enclosing transaction
-- rolls them all back if any chapter, revision or placement fails.
CREATE FUNCTION public.ccp_lichess_import_commit(p_review_id uuid,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='5s' AS $commit$
DECLARE owner_id uuid:=auth.uid(); stage public.lichess_import_reviews%ROWTYPE;
 material public.learning_materials%ROWTYPE; target uuid; rev bigint; x jsonb;
 mid uuid; chapter text; v_digest text; details jsonb; result jsonb; final_receipt jsonb;
 content_rev bigint; rows jsonb:='[]'; made integer:=0; refreshed integer:=0; reused integer:=0;
BEGIN
 IF owner_id IS NULL OR p_review_id IS NULL OR p_confirmed IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'CONFIRMATION_REQUIRED' USING ERRCODE='22023'; END IF;
 -- First use same canonical library state lock; lock order matches stage.
 INSERT INTO public.material_library_state(teacher_id) VALUES(owner_id) ON CONFLICT DO NOTHING;
 SELECT revision INTO STRICT rev FROM public.material_library_state WHERE teacher_id=owner_id FOR UPDATE;
 SELECT * INTO stage FROM public.lichess_import_reviews WHERE teacher_id=owner_id AND id=p_review_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='42501'; END IF;
 IF stage.receipt IS NOT NULL THEN RETURN stage.receipt||jsonb_build_object('replayed',true); END IF;
 IF stage.expires_at<clock_timestamp() THEN RAISE EXCEPTION 'PREVIEW_EXPIRED' USING ERRCODE='22023'; END IF;
 IF stage.expected_library_revision<>rev THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001'; END IF;
 PERFORM 1 FROM public.teacher_lichess_connections WHERE teacher_id=owner_id AND token_sha256=stage.connection_digest
 AND 'study:read'=ANY(scopes) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'RECONNECT_REQUIRED' USING ERRCODE='42501'; END IF;
 target:=stage.destination_id;
 IF stage.new_folder_name IS NOT NULL THEN
  result:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,target,stage.new_folder_name,'',NULL);
  rev:=(result->>'libraryRevision')::bigint;target:=(result->'collectionIds'->>0)::uuid;
 END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(stage.payload) LOOP
  chapter:=x->>'chapterId';v_digest:=x->>'digest';
  SELECT m.* INTO material FROM public.chess_study_chapters c JOIN public.learning_materials m
   ON (m.teacher_id,m.id)=(c.teacher_id,c.material_id)
   WHERE c.teacher_id=owner_id AND c.provider='lichess' AND c.study_id=stage.study_id AND c.chapter_id=chapter FOR UPDATE OF m;
  IF material.id IS DISTINCT FROM (x->>'materialId')::uuid OR material.revision IS DISTINCT FROM (x->>'expectedRevision')::bigint
   OR material.archived_at IS NOT NULL THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001'; END IF;
  details:=jsonb_build_object('provider','lichess','studyId',stage.study_id,'chapterId',chapter,'sourceDigest',v_digest);
  IF material.id IS NULL THEN
   result:=public.ccp_material_catalog_create('study_chapter',x->>'chapterName','',
    'https://lichess.org/study/'||stage.study_id||'/'||chapter,details,gen_random_uuid());
   mid:=(result->>'id')::uuid;content_rev:=(result->>'contentRevision')::bigint;made:=made+1;
  ELSIF material.external_content_digest IS DISTINCT FROM v_digest OR x->>'action'='refresh' THEN
   -- Retain local name, description, identity, existing placements and all evidence.
   result:=public.ccp_material_catalog_update(material.id,material.revision,'study_chapter',material.title,material.description,
    'https://lichess.org/study/'||stage.study_id||'/'||chapter,details,gen_random_uuid());
   mid:=material.id;content_rev:=(result->>'contentRevision')::bigint;refreshed:=refreshed+1;
  ELSE
   mid:=material.id;content_rev:=material.current_content_revision;reused:=reused+1;
  END IF;
  INSERT INTO public.lichess_chapter_snapshots(teacher_id,material_id,content_revision,study_id,chapter_id,digest,private_pgn,fetched_at)
   VALUES(owner_id,mid,content_rev,stage.study_id,chapter,v_digest,x->>'pgn',stage.fetched_at) ON CONFLICT DO NOTHING;
  result:=public.ccp_material_library_membership_add(gen_random_uuid(),rev,mid,target);
  rev:=(result->>'libraryRevision')::bigint;
  rows:=rows||jsonb_build_array(jsonb_build_object('chapterId',chapter,'materialId',mid,'contentRevision',content_rev,'digest',v_digest));
 END LOOP;
 INSERT INTO public.lichess_study_collections(teacher_id,study_id,collection_id) VALUES(owner_id,stage.study_id,target) ON CONFLICT DO NOTHING;
 final_receipt:=jsonb_build_object('reviewId',stage.id,'collectionId',target,'libraryRevision',rev,'created',made,'refreshed',refreshed,'reused',reused,'chapters',rows,'replayed',false);
 UPDATE public.lichess_import_reviews SET receipt=final_receipt,payload=NULL WHERE id=stage.id AND teacher_id=owner_id;
 RETURN final_receipt;
END
$commit$;
REVOKE ALL ON FUNCTION public.ccp_lichess_import_commit(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_lichess_import_commit(uuid,boolean) TO authenticated;

-- Retain the actual imported bytes across local title/description changes.
-- A different chapter identity needs an explicit new record, not reassignment
-- of an identity already referenced by teaching evidence.
CREATE FUNCTION public.ccp_lichess_preserve_snapshot_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $identity$
BEGIN
 IF EXISTS(SELECT 1 FROM public.lichess_chapter_snapshots WHERE teacher_id=OLD.teacher_id AND material_id=OLD.material_id)
  AND (NEW.provider,NEW.study_id,NEW.chapter_id) IS DISTINCT FROM (OLD.provider,OLD.study_id,OLD.chapter_id)
 THEN RAISE EXCEPTION 'IMPORTED_CHAPTER_IDENTITY_IMMUTABLE' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END
$identity$;
-- Trigger executes in canonical security-definer catalog writers.
REVOKE ALL ON FUNCTION public.ccp_lichess_preserve_snapshot_identity() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER lichess_preserve_snapshot_identity BEFORE UPDATE ON public.chess_study_chapters
 FOR EACH ROW EXECUTE FUNCTION public.ccp_lichess_preserve_snapshot_identity();
CREATE FUNCTION public.ccp_lichess_preserve_snapshot_digest()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $preserve$
BEGIN
 IF OLD.kind='study_chapter' AND OLD.external_content_digest IS NOT NULL AND NEW.external_content_digest IS NULL AND
 EXISTS(SELECT 1 FROM public.lichess_chapter_snapshots s WHERE s.teacher_id=OLD.teacher_id AND s.material_id=OLD.id AND s.digest=OLD.external_content_digest)
 THEN NEW.external_content_digest:=OLD.external_content_digest;NEW.external_content_version:=OLD.external_content_version; END IF;
 RETURN NEW;
END
$preserve$;
REVOKE ALL ON FUNCTION public.ccp_lichess_preserve_snapshot_digest() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER lichess_preserve_snapshot_digest BEFORE UPDATE ON public.learning_materials
 FOR EACH ROW EXECUTE FUNCTION public.ccp_lichess_preserve_snapshot_digest();

-- Server-only owner-bound snapshot transport; read by material's exact pinned
-- revision, NOT by latest provider title or unverified external digest alone.
CREATE FUNCTION public.ccp_lichess_snapshot_read(p_teacher uuid,p_material uuid,p_content_revision bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $read$
 SELECT jsonb_build_object('studyId',s.study_id,'chapterId',s.chapter_id,'digest',s.digest,'pgn',s.private_pgn,'fetchedAt',s.fetched_at)
 FROM public.material_content_revisions r JOIN public.lichess_chapter_snapshots s
 ON (s.teacher_id,s.material_id,s.digest)=(r.teacher_id,r.material_id,r.source_digest)
 WHERE r.teacher_id=p_teacher AND r.material_id=p_material AND r.revision=p_content_revision
$read$;
REVOKE ALL ON FUNCTION public.ccp_lichess_snapshot_read(uuid,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_lichess_snapshot_read(uuid,uuid,bigint) TO service_role;

-- Recovery inventories replace the exact locked source functions in the
-- future consolidated successor. Do not export pending review payloads or
-- provider connection bindings. Only exact browser backup contains PGN.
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
  'session_notes','compensation_agreements','compensation_agreement_versions',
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
CREATE OR REPLACE FUNCTION public.ccp_successor_erasure_tables()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp
AS $erase_tables$
 SELECT ARRAY(SELECT DISTINCT t FROM unnest(public.ccp_successor_backup_tables()||ARRAY[
 'agent_tool_receipts','ccp_event_request_receipts','ccp_session_attendance_audit',
 'ccp_session_note_audit','ccp_student_create_receipts','chess_material_defaults',
 'chess_material_default_history','learning_material_edit_receipts','learning_material_lifecycle_receipts',
 'learning_material_relation_receipts','material_library_receipts','material_library_state',
 'rating_snapshot_request_claims','report_publications','report_publication_audiences','report_publication_snapshots',
 'session_amendment_events','session_roster_corrections','skill_assessment_write_receipts',
 'skill_dimension_create_receipts','slot_occurrence_exceptions','student_chess_profile_history',
 'student_rating_snapshots','student_training_plan_receipts','teacher_study_chapter_index',
 'account_usage_events','account_usage_periods','agent_oauth_codes','agent_oauth_grants',
 'ccp_credit_redemption_return_receipts','ccp_delivery_outbox','ccp_historical_import_stages',
 'entitlement_audit_events','lichess_puzzle_publications','lichess_puzzle_series','notifications',
 'platform_billing_customers','platform_subscriptions','push_subscriptions',
 'student_rating_refresh_jobs','student_rating_refresh_receipts','student_rating_sync_consents',
 'teacher_backup_import_receipts','teacher_entitlement_grants','teacher_lichess_connection_events',
 'teacher_lichess_connections','teacher_spreadsheet_import_receipts','lichess_import_reviews']::text[]) t ORDER BY t)
$erase_tables$;
REVOKE ALL ON FUNCTION public.ccp_successor_backup_tables(),public.ccp_successor_erasure_tables() FROM PUBLIC,anon,authenticated,service_role;

-- Bind imported bytes to the source identity and digest of their immutable
-- canonical revision, including trusted backup restore. A local rename can
-- reuse the same digest; a change of provider identity cannot.
CREATE FUNCTION public.ccp_lichess_snapshot_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
BEGIN
 IF TG_OP='DELETE' AND public.ccp_successor_recovery_active(OLD.teacher_id,'erase') THEN RETURN OLD; END IF;
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'LICHESS_SNAPSHOT_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.material_content_revisions r
  WHERE (r.teacher_id,r.material_id,r.revision)=(NEW.teacher_id,NEW.material_id,NEW.content_revision)
  AND r.kind='study_chapter' AND r.source_digest=NEW.digest
  AND r.payload->'details'->>'provider'='lichess'
  AND r.payload->'details'->>'studyId'=NEW.study_id
  AND r.payload->'details'->>'chapterId'=NEW.chapter_id)
 THEN RAISE EXCEPTION 'LICHESS_SNAPSHOT_PROVENANCE_MISMATCH' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION public.ccp_lichess_snapshot_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER lichess_snapshot_guard BEFORE INSERT OR UPDATE OR DELETE ON public.lichess_chapter_snapshots
 FOR EACH ROW EXECUTE FUNCTION public.ccp_lichess_snapshot_guard();
