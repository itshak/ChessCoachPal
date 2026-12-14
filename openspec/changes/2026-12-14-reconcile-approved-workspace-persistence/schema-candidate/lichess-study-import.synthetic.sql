-- Disposable PostgreSQL acceptance. Run only after loading the locked baseline
-- and the inactive candidate into a fresh synthetic cluster.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-0000000000a1','owner-a@example.invalid'),
 ('00000000-0000-4000-8000-0000000000b2','owner-b@example.invalid');
INSERT INTO public.teachers(id,email) SELECT id,email FROM auth.users WHERE id IN ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b2');
INSERT INTO public.teacher_lichess_connections(teacher_id,lichess_username,scopes,token_ciphertext,token_sha256)
 VALUES('00000000-0000-4000-8000-0000000000a1','synthetic-owner',ARRAY['study:read'],'enc.v1.synthetic',repeat('a',64));
CREATE FUNCTION pg_temp.chapter(cid text,p text) RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('chapterId',cid,'chapterName','Synthetic '||cid,
  'pgn',p,'digest',encode(extensions.digest(convert_to(p,'UTF8'),'sha256'),'hex'))
$$;
-- Store only synthetic input in psql session GUCs so we can use real API roles.
SELECT set_config('ccp_test.chapters',jsonb_build_array(pg_temp.chapter('Ch000001','1. e4 *'),pg_temp.chapter('Ch000002','1. d4 *'))::text,false);
SELECT set_config('ccp_test.refresh',jsonb_build_array(pg_temp.chapter('Ch000001','1. e4 e5 *'))::text,false);
SELECT set_config('ccp_test.stale',jsonb_build_array(pg_temp.chapter('Ch000003','1. c4 *'),pg_temp.chapter('Ch000001','1. e4 e5 *'))::text,false);

DO $$ BEGIN
 IF has_table_privilege('authenticated','public.lichess_chapter_snapshots','SELECT')
 OR has_table_privilege('authenticated','public.lichess_import_reviews','SELECT')
 OR has_function_privilege('authenticated','public.ccp_lichess_import_stage(uuid,text,text,uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.ccp_lichess_snapshot_read(uuid,uuid,bigint)','EXECUTE')
 OR has_function_privilege('anon','public.ccp_lichess_import_commit(uuid,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Private provider surface exposed'; END IF;
END $$;

SET ROLE service_role;
SELECT set_config('ccp_test.review',public.ccp_lichess_import_stage(
 '00000000-0000-4000-8000-0000000000a1','StUd1234',repeat('a',64),NULL,'Endgames',
 current_setting('ccp_test.chapters')::jsonb)::text,false);
DO $$ DECLARE review jsonb:=current_setting('ccp_test.review')::jsonb; BEGIN
 IF review->>'committable'<>'true' OR jsonb_array_length(review->'chapters')<>2
 OR review::text LIKE '%"pgn"%' OR review->'chapters'->0->>'action'<>'create'
 THEN RAISE EXCEPTION 'Unexpected reviewed plan'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000b2',false);
DO $$ BEGIN
 BEGIN
  PERFORM public.ccp_lichess_import_commit((current_setting('ccp_test.review')::jsonb->>'reviewId')::uuid,true);
  RAISE EXCEPTION 'Foreign commit accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',false);
SELECT set_config('ccp_test.receipt',public.ccp_lichess_import_commit((current_setting('ccp_test.review')::jsonb->>'reviewId')::uuid,true)::text,false);
DO $$ DECLARE rec jsonb:=current_setting('ccp_test.receipt')::jsonb; again jsonb; BEGIN
 IF rec->>'created'<>'2' OR rec->>'replayed'<>'false' OR rec::text LIKE '%"pgn"%' THEN RAISE EXCEPTION 'Unexpected import receipt: %',rec; END IF;
 again:=public.ccp_lichess_import_commit((rec->>'reviewId')::uuid,true);
 IF again IS DISTINCT FROM rec||jsonb_build_object('replayed',true) THEN RAISE EXCEPTION 'Exact replay failed'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE rec jsonb:=current_setting('ccp_test.receipt')::jsonb; BEGIN
 IF (SELECT count(*) FROM public.learning_materials WHERE teacher_id='00000000-0000-4000-8000-0000000000a1')<>2
 OR (SELECT count(*) FROM public.material_library_memberships WHERE collection_id=(rec->>'collectionId')::uuid)<>2
 OR (SELECT count(*) FROM public.lichess_chapter_snapshots)<>2
 OR (SELECT count(*) FROM public.lichess_study_collections WHERE collection_id=(rec->>'collectionId')::uuid)<>1
 OR EXISTS(SELECT 1 FROM public.lichess_import_reviews WHERE id=(rec->>'reviewId')::uuid AND payload IS NOT NULL)
 THEN RAISE EXCEPTION 'Persistence/placement/receipt custody failed'; END IF;
END $$;

-- Import the same provider snapshots into the same collection: retain identities.
SET ROLE service_role;
SELECT set_config('ccp_test.review',public.ccp_lichess_import_stage(
 '00000000-0000-4000-8000-0000000000a1','StUd1234',repeat('a',64),
 (current_setting('ccp_test.receipt')::jsonb->>'collectionId')::uuid,NULL,
 current_setting('ccp_test.chapters')::jsonb)::text,false);
RESET ROLE;
SET ROLE authenticated;
DO $$ DECLARE rec jsonb; BEGIN
 rec:=public.ccp_lichess_import_commit((current_setting('ccp_test.review')::jsonb->>'reviewId')::uuid,true);
 IF rec->>'reused'<>'2' OR rec->>'created'<>'0'
 OR rec->'chapters'->0->>'materialId' IS DISTINCT FROM current_setting('ccp_test.receipt')::jsonb->'chapters'->0->>'materialId'
 THEN RAISE EXCEPTION 'Reimport duplicated a material'; END IF;
END $$;
RESET ROLE;

-- Refresh first chapter and keep prior content and local teaching identity.
SET ROLE service_role;
SELECT set_config('ccp_test.review',public.ccp_lichess_import_stage(
 '00000000-0000-4000-8000-0000000000a1','StUd1234',repeat('a',64),
 (current_setting('ccp_test.receipt')::jsonb->>'collectionId')::uuid,NULL,
 current_setting('ccp_test.refresh')::jsonb)::text,false);
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('ccp_test.refresh_receipt',public.ccp_lichess_import_commit((current_setting('ccp_test.review')::jsonb->>'reviewId')::uuid,true)::text,false);
RESET ROLE;
DO $$ DECLARE before_rec jsonb:=current_setting('ccp_test.receipt')::jsonb; after_rec jsonb:=current_setting('ccp_test.refresh_receipt')::jsonb; mid uuid; BEGIN
 mid:=(before_rec->'chapters'->0->>'materialId')::uuid;
 IF after_rec->>'refreshed'<>'1' OR after_rec->'chapters'->0->>'materialId'<>mid::text
 OR (SELECT count(*) FROM public.lichess_chapter_snapshots WHERE material_id=mid)<>2
 OR (SELECT current_content_revision FROM public.learning_materials WHERE id=mid)<>2
 THEN RAISE EXCEPTION 'Refresh did not preserve identity/history'; END IF;
END $$;
SET ROLE service_role;
DO $$ DECLARE rec jsonb:=current_setting('ccp_test.receipt')::jsonb; mid uuid; old jsonb; newer jsonb; BEGIN
 mid:=(rec->'chapters'->0->>'materialId')::uuid;
 old:=public.ccp_lichess_snapshot_read('00000000-0000-4000-8000-0000000000a1',mid,1);
 newer:=public.ccp_lichess_snapshot_read('00000000-0000-4000-8000-0000000000a1',mid,2);
 IF old->>'pgn'<>'1. e4 *' OR newer->>'pgn'<>'1. e4 e5 *'
 OR public.ccp_lichess_snapshot_read('00000000-0000-4000-8000-0000000000b2',mid,1) IS NOT NULL
 THEN RAISE EXCEPTION 'Versioned read / owner isolation failed'; END IF;
END $$;
-- Stage a new folder and two chapters; change existing material AFTER preview.
SELECT set_config('ccp_test.review',public.ccp_lichess_import_stage(
 '00000000-0000-4000-8000-0000000000a1','StUd1234',repeat('a',64),NULL,'Stale folder',
 current_setting('ccp_test.stale')::jsonb)::text,false);
RESET ROLE;
SET ROLE authenticated;
DO $$ DECLARE m public.learning_materials%ROWTYPE; BEGIN
 SELECT * INTO m FROM public.learning_materials WHERE id=(current_setting('ccp_test.receipt')::jsonb->'chapters'->0->>'materialId')::uuid;
 PERFORM public.ccp_material_catalog_update(m.id,m.revision,'study_chapter','Local teacher title',m.description,m.source_url,
  jsonb_build_object('provider','lichess','studyId','StUd1234','chapterId','Ch000001'),gen_random_uuid());
 BEGIN
  PERFORM public.ccp_lichess_import_commit((current_setting('ccp_test.review')::jsonb->>'reviewId')::uuid,true);
  RAISE EXCEPTION 'Stale review committed';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.material_library_collections WHERE name='Stale folder')
 OR EXISTS(SELECT 1 FROM public.chess_study_chapters WHERE chapter_id='Ch000003')
 OR (SELECT count(*) FROM public.lichess_chapter_snapshots)<>3
 THEN RAISE EXCEPTION 'Failed second chapter did not roll back earlier writes'; END IF;
 IF (SELECT title FROM public.learning_materials WHERE id=(current_setting('ccp_test.receipt')::jsonb->'chapters'->0->>'materialId')::uuid)<>'Local teacher title'
 THEN RAISE EXCEPTION 'Local title not retained'; END IF;
END $$;
-- An archived identity must never silently be cloned or restored by import.
SET ROLE authenticated;
DO $$ DECLARE m public.learning_materials%ROWTYPE; BEGIN
 SELECT * INTO m FROM public.learning_materials WHERE id=(current_setting('ccp_test.receipt')::jsonb->'chapters'->0->>'materialId')::uuid;
 PERFORM public.ccp_material_lifecycle_change(m.id,m.revision,'archive',gen_random_uuid());
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$ DECLARE plan jsonb; BEGIN
 plan:=public.ccp_lichess_import_stage(
 '00000000-0000-4000-8000-0000000000a1','StUd1234',repeat('a',64),NULL,'Archived conflict folder',
 current_setting('ccp_test.refresh')::jsonb);
 IF plan->>'committable'<>'false' OR plan->>'reviewId' IS NOT NULL OR plan->'chapters'->0->>'action'<>'archived_conflict'
 OR plan->'chapters'->0->>'materialId' IS DISTINCT FROM current_setting('ccp_test.receipt')::jsonb->'chapters'->0->>'materialId'
 THEN RAISE EXCEPTION 'Archived identity was not resolved as a conflict'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
DO $$ DECLARE m public.learning_materials%ROWTYPE; BEGIN
 SELECT * INTO m FROM public.learning_materials WHERE id=(current_setting('ccp_test.receipt')::jsonb->'chapters'->0->>'materialId')::uuid;
 IF m.archived_at IS NULL THEN RAISE EXCEPTION 'Import changed archive state'; END IF;
 PERFORM public.ccp_material_lifecycle_change(m.id,m.revision,'restore',gen_random_uuid());
END $$;
RESET ROLE;
-- An expired review cannot create or place anything.
SET ROLE service_role;
SELECT set_config('ccp_test.expired',public.ccp_lichess_import_stage(
 '00000000-0000-4000-8000-0000000000a1','StUd1234',repeat('a',64),NULL,'Expired folder',
 current_setting('ccp_test.refresh')::jsonb)::text,false);
RESET ROLE;
UPDATE public.lichess_import_reviews SET expires_at=clock_timestamp()-interval '1 second'
 WHERE id=(current_setting('ccp_test.expired')::jsonb->>'reviewId')::uuid;
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.ccp_lichess_import_commit((current_setting('ccp_test.expired')::jsonb->>'reviewId')::uuid,true);
  RAISE EXCEPTION 'Expired review committed';
 EXCEPTION WHEN invalid_parameter_value THEN
  IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.material_library_collections WHERE name IN ('Expired folder','Archived conflict folder'))
 THEN RAISE EXCEPTION 'Conflicted or expired review wrote a folder'; END IF;
 IF (SELECT count(*) FROM public.learning_materials WHERE teacher_id='00000000-0000-4000-8000-0000000000a1')<>2
 THEN RAISE EXCEPTION 'Archived review duplicated the canonical identity'; END IF;
END $$;

-- Revocation after review invalidates uncommitted imports.
SET ROLE service_role;
SELECT set_config('ccp_test.review',public.ccp_lichess_import_stage(
 '00000000-0000-4000-8000-0000000000a1','StUd1234',repeat('a',64),NULL,'Revoked folder',
 current_setting('ccp_test.refresh')::jsonb)::text,false);
RESET ROLE;
DELETE FROM public.teacher_lichess_connections WHERE teacher_id='00000000-0000-4000-8000-0000000000a1';
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.ccp_lichess_import_commit((current_setting('ccp_test.review')::jsonb->>'reviewId')::uuid,true);
  RAISE EXCEPTION 'Revoked connection accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.material_library_collections WHERE name='Revoked folder')
 THEN RAISE EXCEPTION 'Revoked review wrote collection'; END IF;
END $$;
-- Exact canonical backup and restore after revocation, on a disposable owner.
-- The surrounding synthetic transaction rolls back all fixtures.
SET CONSTRAINTS ALL IMMEDIATE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE b jsonb; req uuid:=gen_random_uuid(); BEGIN
 b:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF jsonb_array_length(b->'tables'->'lichess_chapter_snapshots')<>3
 OR jsonb_array_length(b->'tables'->'lichess_study_collections')<>1
 OR b->'tables'?'lichess_import_reviews' OR b->'tables'?'teacher_lichess_connections'
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(b->'tables'->'lichess_chapter_snapshots') s WHERE s->>'private_pgn'='1. e4 e5 *')
 THEN RAISE EXCEPTION 'Private snapshot recovery inventory incorrect'; END IF;
 PERFORM public.ccp_teacher_account_erasure_request(req,true,'DELETE MY ACCOUNT');
 PERFORM set_config('ccp_test.backup',b::text,true);
 PERFORM set_config('ccp_test.erase',req::text,true);
END $$;
RESET ROLE;
SELECT set_config('ccp_test.backup_hash',public.ccp_coaching_command_hash(current_setting('ccp_test.backup')::jsonb),true);
SELECT set_config('ccp_test.bad_backup',jsonb_set(current_setting('ccp_test.backup')::jsonb,'{tables,lichess_chapter_snapshots,0,study_id}','"Else1234"')::text,true);
SELECT set_config('ccp_test.bad_hash',public.ccp_coaching_command_hash(current_setting('ccp_test.bad_backup')::jsonb),true);
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $$ DECLARE t uuid:='00000000-0000-4000-8000-0000000000a1'; result jsonb; BEGIN
 result:=public.ccp_teacher_account_erase(t,current_setting('ccp_test.erase')::uuid);
 IF result->>'ownerDataErased'<>'true' THEN RAISE EXCEPTION 'Account erasure failed'; END IF;
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_restore(t,current_setting('ccp_test.bad_backup')::jsonb,current_setting('ccp_test.bad_hash'));
  RAISE EXCEPTION 'Invalid snapshot provenance restored';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM<>'LICHESS_SNAPSHOT_PROVENANCE_MISMATCH' THEN RAISE; END IF;
 END;
 result:=public.ccp_successor_teacher_backup_restore(t,current_setting('ccp_test.backup')::jsonb,current_setting('ccp_test.backup_hash'));
 IF result->>'exactDomainReadback'<>'true' THEN RAISE EXCEPTION 'Exact restore failed'; END IF;
END $$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE b jsonb:=current_setting('ccp_test.backup')::jsonb; restored jsonb; BEGIN
 restored:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF restored->'tables' IS DISTINCT FROM b->'tables' OR restored->'teacher_profile' IS DISTINCT FROM b->'teacher_profile'
 THEN RAISE EXCEPTION 'Stored study backup differed after restore'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.lichess_import_reviews) OR EXISTS(SELECT 1 FROM public.teacher_lichess_connections)
 THEN RAISE EXCEPTION 'Transient or credential state survived erasure/restore'; END IF;
 IF (SELECT count(*) FROM public.lichess_chapter_snapshots)<>3 THEN RAISE EXCEPTION 'Lost stored chapter revision'; END IF;
END $$;
\echo LICHESS_NATIVE_RECOVERY_OK
-- Optional exact synthetic transfer for a separate disposable target.
\if :{?backup_output}
\o :backup_output
\pset tuples_only on
\pset format unaligned
SELECT replace(encode(convert_to(current_setting('ccp_test.backup'),'UTF8'),'base64'),chr(10),'');
\o
\endif
ROLLBACK;
\echo LICHESS_CANDIDATE_SYNTHETIC_OK
