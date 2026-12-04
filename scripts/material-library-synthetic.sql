-- Disposable fresh canonical database only. Roll back all synthetic rows.
BEGIN;
-- Test-only privileged signer, rolled back with this disposable fixture.
CREATE FUNCTION public.ccp_test_library_aged_proof(op text,rev bigint,plan jsonb,payload jsonb,age_ms bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $test_proof$
DECLARE issued bigint:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint-age_ms; impact text:=plan->>'impactDigest';
BEGIN RETURN impact||'.'||issued::text||'.'||ccp_library_internal.review_mac(auth.uid(),op,rev,impact,issued,payload); END
$test_proof$;
REVOKE ALL ON FUNCTION public.ccp_test_library_aged_proof(text,bigint,jsonb,jsonb,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ccp_test_library_aged_proof(text,bigint,jsonb,jsonb,bigint) TO authenticated;
DO $acl$
DECLARE r regclass; client_role text;
BEGIN
 FOREACH client_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_schema_privilege(client_role,'ccp_library_internal','USAGE') OR
     has_table_privilege(client_role,'ccp_library_internal.review_signing_key','SELECT,INSERT,UPDATE,DELETE') OR
     has_function_privilege(client_role,'ccp_library_internal.review_mac(uuid,text,bigint,text,bigint,jsonb)','EXECUTE')
  THEN RAISE EXCEPTION 'LIBRARY_SIGNING_KEY_ACCESS %',client_role; END IF;
 END LOOP;
 FOREACH r IN ARRAY ARRAY['public.material_library_state'::regclass,'public.material_library_collections'::regclass,
 'public.material_library_memberships'::regclass,'public.material_library_receipts'::regclass] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=r AND relrowsecurity) OR
    has_any_column_privilege('anon',r,'SELECT,INSERT,UPDATE') OR has_table_privilege('anon',r,'DELETE') OR
    has_any_column_privilege('authenticated',r,'INSERT,UPDATE') OR has_table_privilege('authenticated',r,'DELETE') OR
    has_any_column_privilege('service_role',r,'SELECT,INSERT,UPDATE') OR has_table_privilege('service_role',r,'DELETE')
  THEN RAISE EXCEPTION 'LIBRARY_ACL_MISMATCH %',r; END IF;
 END LOOP;
 IF has_table_privilege('authenticated','public.material_library_receipts','SELECT') OR
    has_function_privilege('anon','public.ccp_material_library_collection_create(uuid,bigint,uuid,text,text,uuid)','EXECUTE') OR
    has_function_privilege('service_role','public.ccp_material_library_collection_create(uuid,bigint,uuid,text,text,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'LIBRARY_PRIVATE_ACCESS'; END IF;
 IF EXISTS(SELECT 1 FROM public.material_library_collections) OR EXISTS(SELECT 1 FROM public.material_library_state) THEN
  RAISE EXCEPTION 'UNREQUESTED_LIBRARY_DEFAULTS'; END IF;
END
$acl$;
INSERT INTO auth.users(id,email,raw_app_meta_data,raw_user_meta_data,aud,role)
 VALUES('f9000000-0000-4000-8000-000000000001','material-library-foreign@example.invalid','{}','{}','authenticated','authenticated');
INSERT INTO public.teachers(id,email,display_name)
 VALUES('f9000000-0000-4000-8000-000000000001','material-library-foreign@example.invalid','Synthetic foreign coach');
SELECT to_regprocedure('public.ccp_successor_teacher_backup_restore(uuid,jsonb,text)') IS NOT NULL AS successor_library_restore \gset
\if :successor_library_restore
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('ccp.test_library_material_id',public.ccp_material_catalog_create(
 'external_link','Synthetic Lucena','','https://example.invalid/lucena','{}'::jsonb,gen_random_uuid())->>'id',true);
\else
INSERT INTO public.learning_materials(id,teacher_id,kind,title,source_url,request_id,request_hash)
 VALUES('f9000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000001','external_link','Synthetic Lucena','https://example.invalid/lucena',gen_random_uuid(),repeat('a',64));
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT set_config('ccp.test_library_material_id','f9000000-0000-4000-8000-000000000002',true);
\endif
DO $proof$
DECLARE a uuid;b uuid;c uuid;r jsonb;k uuid:=gen_random_uuid();
 template_request uuid:=gen_random_uuid(); template_plan jsonb; template_nodes jsonb:='[{"key":"root","parentKey":null,"name":"Tactical themes","description":"","order":0},{"key":"child","parentKey":"root","name":"Forks","description":"","order":0}]'::jsonb;
BEGIN
 r:=public.ccp_material_library_collection_create(k,0,NULL,'Endgames');
 a:=(r->'collectionIds'->>0)::uuid;
 IF (r->>'libraryRevision')::int<>1 THEN RAISE EXCEPTION 'CREATE_REVISION'; END IF;
 IF public.ccp_material_library_collection_create(k,0,NULL,'Endgames')->>'replayed'<>'true' THEN RAISE EXCEPTION 'CREATE_REPLAY'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_create(k,0,NULL,'Other');
  RAISE EXCEPTION 'REUSED_REQUEST_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_collection_create(gen_random_uuid(),1,NULL,U&'endgames\00A0');
  RAISE EXCEPTION 'NORMALIZED_DUPLICATE_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 r:=public.ccp_material_library_collection_create(gen_random_uuid(),1,a,'Rook endgames');
 b:=(r->'collectionIds'->>0)::uuid;
 r:=public.ccp_material_library_collection_create(gen_random_uuid(),2,NULL,'Advanced course');
 c:=(r->'collectionIds'->>0)::uuid;
 PERFORM public.ccp_material_library_membership_add(gen_random_uuid(),3,current_setting('ccp.test_library_material_id')::uuid,b);
 PERFORM public.ccp_material_library_membership_add(gen_random_uuid(),4,current_setting('ccp.test_library_material_id')::uuid,c);
 IF (SELECT count(*) FROM public.material_library_memberships)<>2 THEN RAISE EXCEPTION 'MULTIPLE_PLACEMENTS'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_membership_remove(gen_random_uuid(),5,current_setting('ccp.test_library_material_id')::uuid,b,false);
  RAISE EXCEPTION 'UNCONFIRMED_REMOVE';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.ccp_material_library_membership_remove(gen_random_uuid(),5,current_setting('ccp.test_library_material_id')::uuid,b,true);
 IF (SELECT count(*) FROM public.material_library_memberships)<>1 OR NOT EXISTS(
  SELECT 1 FROM public.learning_materials WHERE id=current_setting('ccp.test_library_material_id')::uuid) THEN RAISE EXCEPTION 'MATERIAL_DESTROYED'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_create(gen_random_uuid(),0,NULL,'Stale');
  RAISE EXCEPTION 'STALE_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 -- Explicit rename, move and archive/restore exercise the same owner lock.
 r:=public.ccp_material_library_collection_rename(gen_random_uuid(),6,c,'Tournament prep');
 IF (r->>'libraryRevision')::int<>7 THEN RAISE EXCEPTION 'RENAME_REVISION'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_move_preview(a,b,NULL,7);
  RAISE EXCEPTION 'CYCLE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.ccp_material_library_collection_move_preview(b,c,NULL,7);
 BEGIN
  PERFORM public.ccp_material_library_collection_move_commit(gen_random_uuid(),7,b,c,NULL,r->>'impactDigest',true);
  RAISE EXCEPTION 'UNSIGNED_COLLECTION_MOVE_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN IF SQLERRM<>'STALE_PREVIEW' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_collection_move_commit(gen_random_uuid(),7,b,c,NULL,public.ccp_test_library_aged_proof('collection_move',7,r,jsonb_build_array(b,c,NULL),600001),true);
  RAISE EXCEPTION 'EXPIRED_COLLECTION_MOVE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_collection_move_commit(gen_random_uuid(),7,b,c,NULL,
   left(r->>'reviewProof',length(r->>'reviewProof')-1)||CASE WHEN right(r->>'reviewProof',1)='a' THEN 'b' ELSE 'a' END,true,false);
  RAISE EXCEPTION 'FORGED_MOVE_PROOF_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN IF SQLERRM<>'STALE_PREVIEW' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_collection_move_commit(gen_random_uuid(),7,b,c,NULL,
   public.ccp_test_library_aged_proof('collection_move',7,r,jsonb_build_array(b,c,NULL),600001),true,false);
  RAISE EXCEPTION 'EXPIRED_MOVE_EXPLICIT_FALSE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub','f9000000-0000-4000-8000-000000000001',true);
 BEGIN
  PERFORM public.ccp_material_library_collection_move_commit(gen_random_uuid(),7,b,c,NULL,r->>'reviewProof',true,false);
  RAISE EXCEPTION 'FOREIGN_SIGNED_MOVE_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN IF SQLERRM<>'STALE_PREVIEW' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 PERFORM public.ccp_material_library_collection_move_commit(gen_random_uuid(),7,b,c,NULL,r->>'reviewProof',true);
 IF NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=b AND parent_id=c) THEN RAISE EXCEPTION 'MOVE_FAILED'; END IF;
 r:=public.ccp_material_library_collection_archive_preview(c,8);
 IF (r->>'affectedCollections')::int<>2 THEN RAISE EXCEPTION 'ARCHIVE_IMPACT'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_archive_commit(gen_random_uuid(),8,c,r->>'impactDigest',true);
  RAISE EXCEPTION 'UNSIGNED_COLLECTION_ARCHIVE_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN IF SQLERRM<>'STALE_PREVIEW' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_collection_archive_commit(gen_random_uuid(),8,c,public.ccp_test_library_aged_proof('collection_archive',8,r,jsonb_build_array(c),600001),true);
  RAISE EXCEPTION 'EXPIRED_COLLECTION_ARCHIVE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF; END;
 PERFORM public.ccp_material_library_collection_archive_commit(gen_random_uuid(),8,c,r->>'reviewProof',true);
 IF (SELECT count(*) FROM public.material_library_collections WHERE archived_at IS NOT NULL)<>2 OR
    (SELECT count(*) FROM public.material_library_memberships)<>1 THEN RAISE EXCEPTION 'ARCHIVE_LOST_DATA'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_restore_preview(c,NULL,'Tournament preparation',9,
    jsonb_build_array(jsonb_build_object('id',a,'name','Not in batch')));
  RAISE EXCEPTION 'OUTSIDE_BATCH_RENAME_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.ccp_material_library_collection_restore_preview(c,NULL,'Tournament preparation',9,
   jsonb_build_array(jsonb_build_object('id',b,'name','Rook endings')));
 IF NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=b AND name='Rook endgames' AND archived_at IS NOT NULL)
 THEN RAISE EXCEPTION 'RESTORE_PREVIEW_WROTE'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_restore_commit(gen_random_uuid(),9,c,NULL,'Tournament preparation',r->>'reviewProof',true);
  RAISE EXCEPTION 'ALTERED_RESTORE_PLAN_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_collection_restore_commit(gen_random_uuid(),9,c,NULL,'Tournament preparation',r->>'impactDigest',true,
   jsonb_build_array(jsonb_build_object('id',b,'name','Rook endings')));
  RAISE EXCEPTION 'UNSIGNED_COLLECTION_RESTORE_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN IF SQLERRM<>'STALE_PREVIEW' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_collection_restore_commit(gen_random_uuid(),9,c,NULL,'Tournament preparation',public.ccp_test_library_aged_proof('collection_restore',9,r,jsonb_build_array(c,NULL,'Tournament preparation',jsonb_build_array(jsonb_build_object('id',b,'name','Rook endings'))),600001),true,
   jsonb_build_array(jsonb_build_object('id',b,'name','Rook endings')));
  RAISE EXCEPTION 'EXPIRED_COLLECTION_RESTORE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF; END;
 PERFORM public.ccp_material_library_collection_restore_commit(gen_random_uuid(),9,c,NULL,'Tournament preparation',r->>'reviewProof',true,
   jsonb_build_array(jsonb_build_object('id',b,'name','Rook endings')));
 IF NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=b AND name='Rook endings' AND archived_at IS NULL)
 THEN RAISE EXCEPTION 'DESCENDANT_RENAME_LOST'; END IF;
 IF EXISTS(SELECT 1 FROM public.material_library_collections WHERE archived_at IS NOT NULL) OR
    NOT EXISTS(SELECT 1 FROM public.material_library_memberships WHERE collection_id=c) THEN RAISE EXCEPTION 'RESTORE_FAILED'; END IF;
 -- Template preview is read-only and commit creates exactly the reviewed tree.
 template_plan:=public.ccp_material_library_template_preview(10,'topics',1,'en',c,template_nodes);
 IF template_plan->>'affectedCollections'<>'2' OR (SELECT count(*) FROM public.material_library_collections)<>3
 THEN RAISE EXCEPTION 'TEMPLATE_PREVIEW_WROTE_OR_WRONG_IMPACT'; END IF;
 IF (template_plan-'reviewProof') IS DISTINCT FROM (public.ccp_material_library_template_preview(10,'topics',1,'en',c,template_nodes)-'reviewProof')
 THEN RAISE EXCEPTION 'TEMPLATE_PREVIEW_NOT_DETERMINISTIC'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,repeat('0',64),true);
  RAISE EXCEPTION 'TEMPLATE_STALE_DIGEST_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,template_plan->>'reviewProof',false);
  RAISE EXCEPTION 'UNCONFIRMED_TEMPLATE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,template_plan->>'impactDigest',true);
  RAISE EXCEPTION 'UNSIGNED_TEMPLATE_APPLY_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN IF SQLERRM<>'STALE_PREVIEW' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,public.ccp_test_library_aged_proof('template_apply',10,template_plan,jsonb_build_array('topics',1,'en',c,template_nodes),600001),true);
  RAISE EXCEPTION 'EXPIRED_TEMPLATE_APPLY_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF; END;
 r:=public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,template_plan->>'reviewProof',true);
 IF r->>'libraryRevision'<>'11' OR r->>'changedCollections'<>'2' OR
  (SELECT count(*) FROM public.material_library_collections)<>5 OR (SELECT count(*) FROM public.material_library_memberships)<>1
 THEN RAISE EXCEPTION 'TEMPLATE_NOT_ATOMIC'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.material_library_collections child JOIN public.material_library_collections parent
   ON child.parent_id=parent.id WHERE child.name='Forks' AND parent.name='Tactical themes' AND parent.parent_id=c)
 THEN RAISE EXCEPTION 'TEMPLATE_WRONG_TREE'; END IF;
 IF public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,template_plan->>'reviewProof',true)->>'replayed'<>'true'
 THEN RAISE EXCEPTION 'TEMPLATE_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_template_preview(11,'topics',1,'en',c,template_nodes);
  RAISE EXCEPTION 'DUPLICATE_TEMPLATE_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_template_preview(11,'topics',1,'en',c,
   '[{"key":"a","parentKey":"b","name":"A","description":"","order":0},{"key":"b","parentKey":"a","name":"B","description":"","order":0}]'::jsonb);
  RAISE EXCEPTION 'CYCLIC_TEMPLATE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub','f9000000-0000-4000-8000-000000000001',true);
 IF EXISTS(SELECT 1 FROM public.material_library_collections) OR EXISTS(SELECT 1 FROM public.material_library_memberships) THEN
  RAISE EXCEPTION 'FOREIGN_VISIBILITY';
 END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_create(gen_random_uuid(),0,a,'Foreign parent');
  RAISE EXCEPTION 'FOREIGN_PARENT_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END
$proof$;

-- Exercise the actual recovery contract installed on this disposable database.
RESET ROLE;
SELECT to_regprocedure('public.ccp_successor_teacher_backup_restore(uuid,jsonb,text)') IS NOT NULL AS successor_library_restore \gset
\if :successor_library_restore
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $native_library_backup$
DECLARE b jsonb; req uuid:=gen_random_uuid();
BEGIN
 b:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF jsonb_array_length(b->'tables'->'material_library_collections')<>5
 OR jsonb_array_length(b->'tables'->'material_library_memberships')<>1
 OR b->'tables'->'material_library_state'->0->>'revision'<>'11'
 THEN RAISE EXCEPTION 'NATIVE_LIBRARY_BACKUP_COUNT'; END IF;
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_restore(auth.uid(),b,repeat('1',64));
  RAISE EXCEPTION 'CLIENT_LIBRARY_RESTORE_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_export('f9000000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FOREIGN_LIBRARY_EXPORT_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.ccp_teacher_account_erasure_request(req,true,'DELETE MY ACCOUNT');
 PERFORM set_config('ccp.test_library_backup',b::text,true);
 PERFORM set_config('ccp.test_library_erase_request',req::text,true);
END
$native_library_backup$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
SELECT set_config('ccp.test_library_digest',public.ccp_coaching_command_hash(current_setting('ccp.test_library_backup')::jsonb),true);
SELECT set_config('ccp.test_library_bad_digest',public.ccp_coaching_command_hash(jsonb_set(current_setting('ccp.test_library_backup')::jsonb,'{tables,material_library_memberships,0,material_id}',to_jsonb('f9000000-0000-4000-8000-000000000099'::uuid))),true);
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
DO $native_library_restore$
DECLARE t uuid:='00000000-0000-0000-0000-000000000001';
 b jsonb:=current_setting('ccp.test_library_backup')::jsonb;
 digest text:=current_setting('ccp.test_library_digest');
 bad jsonb:=jsonb_set(b,'{tables,material_library_memberships,0,material_id}',to_jsonb('f9000000-0000-4000-8000-000000000099'::uuid));
 req uuid:=current_setting('ccp.test_library_erase_request')::uuid; r jsonb;
BEGIN
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_restore(t,b,digest);
  RAISE EXCEPTION 'POPULATED_LIBRARY_RESTORE_ACCEPTED';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM NOT LIKE '%RESTORE_TARGET_NOT_EMPTY%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_restore('f9000000-0000-4000-8000-000000000001',b,digest);
  RAISE EXCEPTION 'FOREIGN_LIBRARY_RESTORE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.ccp_teacher_account_erase(t,req);
 IF (r->>'ownerDataErased')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'NATIVE_LIBRARY_ERASURE_FAILED'; END IF;
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_restore(t,b,repeat('0',64));
  RAISE EXCEPTION 'WRONG_LIBRARY_DIGEST_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.ccp_successor_teacher_backup_restore(t,bad,current_setting('ccp.test_library_bad_digest'));
  SET CONSTRAINTS ALL IMMEDIATE;
  RAISE EXCEPTION 'INVALID_LIBRARY_REFERENCE_RESTORED';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 r:=public.ccp_successor_teacher_backup_restore(t,b,digest);
 IF (r->>'replayed')::boolean IS DISTINCT FROM false OR
  (public.ccp_successor_teacher_backup_restore(t,b,digest)->>'replayed')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'NATIVE_LIBRARY_REPLAY_FAILED'; END IF;
END
$native_library_restore$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $native_library_readback$
DECLARE b jsonb:=current_setting('ccp.test_library_backup')::jsonb; after jsonb;
BEGIN
 after:=public.ccp_successor_teacher_backup_export(auth.uid());
 IF after->'tables' IS DISTINCT FROM b->'tables' OR after->'teacher_profile' IS DISTINCT FROM b->'teacher_profile'
 THEN RAISE EXCEPTION 'NATIVE_LIBRARY_RESTORE_READBACK'; END IF;
END
$native_library_readback$;
-- Model the next normal request: constraints that are initially deferred
-- can assemble a new material revision, then validate its final state.
SET CONSTRAINTS ALL DEFERRED;
\else
-- Portable same-owner restore through the canonical backup transaction.
RESET ROLE;
CREATE TEMP TABLE material_library_portable_fixture(payload jsonb) ON COMMIT DROP;
GRANT SELECT ON material_library_portable_fixture TO authenticated;
INSERT INTO material_library_portable_fixture
SELECT jsonb_build_object(
 'material_library_collections',(SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.material_library_collections c
   WHERE teacher_id='00000000-0000-0000-0000-000000000001'),
 'material_library_memberships',(SELECT jsonb_agg(to_jsonb(m) ORDER BY collection_id,material_id) FROM public.material_library_memberships m
   WHERE teacher_id='00000000-0000-0000-0000-000000000001'));
DELETE FROM public.material_library_memberships WHERE teacher_id='00000000-0000-0000-0000-000000000001';
DELETE FROM public.material_library_collections WHERE teacher_id='00000000-0000-0000-0000-000000000001';
DELETE FROM public.material_library_receipts WHERE teacher_id='00000000-0000-0000-0000-000000000001';
DELETE FROM public.material_library_state WHERE teacher_id='00000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $library_portable$
DECLARE p jsonb; r jsonb; bad jsonb; current_rev bigint;
BEGIN
 SELECT payload INTO STRICT p FROM material_library_portable_fixture;
 r:=public.ccp_teacher_backup_restore(p,NULL,repeat('1',64));
 IF r->'counts'->>'material_library_collections'<>'5' OR r->'counts'->>'material_library_memberships'<>'1' OR
    (SELECT count(*) FROM public.material_library_collections)<>5 OR (SELECT count(*) FROM public.material_library_memberships)<>1
 THEN RAISE EXCEPTION 'PORTABLE_LIBRARY_COUNT'; END IF;
 SELECT revision INTO current_rev FROM public.material_library_state;
 IF current_rev<>1 THEN RAISE EXCEPTION 'PORTABLE_LIBRARY_REVISION'; END IF;
 IF public.ccp_teacher_backup_restore(p,NULL,repeat('1',64)) IS DISTINCT FROM r OR
    public.ccp_teacher_backup_restore(p,NULL,repeat('2',64)) IS DISTINCT FROM r OR
    (SELECT revision FROM public.material_library_state)<>current_rev
 THEN RAISE EXCEPTION 'PORTABLE_LIBRARY_REPLAY'; END IF;
 bad:=jsonb_set(p,'{material_library_collections,0,name}','"Unexpected rename"');
 BEGIN
  PERFORM public.ccp_teacher_backup_restore(bad,NULL,repeat('3',64));
  RAISE EXCEPTION 'PORTABLE_LIBRARY_OVERWRITE_ACCEPTED';
 EXCEPTION WHEN unique_violation OR invalid_parameter_value THEN NULL; END;
 bad:=jsonb_set(p,'{material_library_collections,0,archived_at}','"2026-11-01T00:00:00Z"');
 BEGIN
  PERFORM public.ccp_teacher_backup_restore(bad,NULL,repeat('4',64));
  RAISE EXCEPTION 'PORTABLE_LIBRARY_ARCHIVE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN
  IF SQLERRM<>'IMPORT_ARCHIVED_LIBRARY_REQUIRES_OPERATOR' THEN RAISE; END IF;
 END;
 bad:=jsonb_set(p,'{material_library_memberships,0,material_id}',to_jsonb(gen_random_uuid()));
 BEGIN
  PERFORM public.ccp_teacher_backup_restore(bad,NULL,repeat('5',64));
  RAISE EXCEPTION 'PORTABLE_LIBRARY_FOREIGN_MATERIAL_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.teacher_backup_import_receipts WHERE teacher_id=auth.uid()
   AND digest IN (repeat('3',64),repeat('4',64),repeat('5',64))) OR
    (SELECT revision FROM public.material_library_state)<>current_rev
 THEN RAISE EXCEPTION 'PORTABLE_LIBRARY_FAILURE_NOT_ATOMIC'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f9000000-0000-4000-8000-000000000001',true);
 BEGIN
  PERFORM public.ccp_teacher_backup_restore(p,NULL,repeat('6',64));
  RAISE EXCEPTION 'PORTABLE_LIBRARY_FOREIGN_OWNER_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$library_portable$;
\endif
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $library_bulk$
DECLARE a uuid; c uuid; root_local uuid:=gen_random_uuid(); child_local uuid:=gen_random_uuid();
 root_id uuid; child_id uuid; material uuid:=current_setting('ccp.test_library_material_id')::uuid;
 changes jsonb; plan jsonb; receipt jsonb; req uuid:=gen_random_uuid(); noop jsonb; initial_revision bigint;
BEGIN
 SELECT revision INTO STRICT initial_revision FROM public.material_library_state WHERE teacher_id=auth.uid();
 SELECT id INTO STRICT a FROM public.material_library_collections WHERE name='Endgames';
 SELECT id INTO STRICT c FROM public.material_library_collections WHERE name='Tournament preparation';
 changes:=jsonb_build_array(
  jsonb_build_object('type','create','localId',child_local,'parentId',root_local,'name','Calculated lines','description',''),
  jsonb_build_object('type','create','localId',root_local,'parentId',NULL,'name','New course','description',''),
  jsonb_build_object('type','rename','id',c,'name','Course revised','description',''),
  jsonb_build_object('type','move','id',a,'parentId',child_local,'beforeId',NULL),
  jsonb_build_object('type','add','materialId',material,'collectionId',child_local),
  jsonb_build_object('type','remove','materialId',material,'collectionId',c));
 plan:=public.ccp_material_library_restructure_preview(initial_revision,changes);
 IF plan IS DISTINCT FROM public.ccp_material_library_restructure_preview(initial_revision,changes) OR
  (SELECT count(*) FROM public.material_library_collections)<>5 OR
  plan->>'added'<>'1' OR plan->>'removed'<>'1'
 THEN RAISE EXCEPTION 'BULK_PREVIEW_WRONG'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_restructure_commit(req,initial_revision,changes,repeat('0',64),true);
  RAISE EXCEPTION 'BULK_WRONG_DIGEST_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_restructure_commit(req,initial_revision,changes,plan->>'reviewProof',false);
  RAISE EXCEPTION 'BULK_UNCONFIRMED_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_restructure_commit(req,initial_revision,changes,plan->>'impactDigest',true);
  RAISE EXCEPTION 'UNSIGNED_RESTRUCTURE_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN IF SQLERRM<>'STALE_PREVIEW' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_restructure_commit(req,initial_revision,changes,public.ccp_test_library_aged_proof('restructure',initial_revision,plan,jsonb_build_array(changes),600001),true);
  RAISE EXCEPTION 'EXPIRED_RESTRUCTURE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF; END;
 receipt:=public.ccp_material_library_restructure_commit(req,initial_revision,changes,plan->>'reviewProof',true);
 SELECT id INTO STRICT root_id FROM public.material_library_collections WHERE name='New course';
 SELECT id INTO STRICT child_id FROM public.material_library_collections WHERE name='Calculated lines';
 IF (receipt->>'libraryRevision')::bigint<>initial_revision+1 OR receipt->>'addedMemberships'<>'1' OR receipt->>'removedMemberships'<>'1' OR
  (SELECT count(*) FROM public.material_library_collections)<>7 OR
  NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=child_id AND parent_id=root_id) OR
  NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=a AND parent_id=child_id) OR
  NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=c AND name='Course revised') OR
  NOT EXISTS(SELECT 1 FROM public.material_library_memberships WHERE collection_id=child_id AND material_id=material) OR
  EXISTS(SELECT 1 FROM public.material_library_memberships WHERE collection_id=c AND material_id=material)
 THEN RAISE EXCEPTION 'BULK_NOT_ATOMIC'; END IF;
 IF public.ccp_material_library_restructure_commit(req,initial_revision,changes,plan->>'reviewProof',true)->>'replayed'<>'true'
 THEN RAISE EXCEPTION 'BULK_REPLAY_FAILED'; END IF;
 noop:=jsonb_build_array(jsonb_build_object('type','add','materialId',material,'collectionId',child_id));
 plan:=public.ccp_material_library_restructure_preview(initial_revision+1,noop);
 IF (public.ccp_material_library_restructure_commit(gen_random_uuid(),initial_revision+1,noop,plan->>'reviewProof',true)->>'libraryRevision')::bigint<>initial_revision+1
 THEN RAISE EXCEPTION 'BULK_NOOP_REVISION'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_restructure_preview(initial_revision+1,noop||noop);
  RAISE EXCEPTION 'BULK_DUPLICATE_PAIR_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_restructure_preview(initial_revision+1,jsonb_build_array(
   jsonb_build_object('type','move','id',root_id,'parentId',a,'beforeId',NULL)));
  RAISE EXCEPTION 'BULK_CYCLE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END
$library_bulk$;
DO $library_import$
DECLARE root_source uuid; child_source uuid:=gen_random_uuid(); material_source uuid:=gen_random_uuid();
 material_target uuid:=current_setting('ccp.test_library_material_id')::uuid; root_target uuid; child_target uuid;
 rows_in jsonb; material_map jsonb; collection_map jsonb; plan jsonb; receipt jsonb; req uuid:=gen_random_uuid(); initial_revision bigint;
BEGIN
 SELECT revision INTO STRICT initial_revision FROM public.material_library_state WHERE teacher_id=auth.uid();
 -- Source ID intentionally equals an existing owned ID: do not adopt it.
 SELECT id INTO STRICT root_source FROM public.material_library_collections WHERE name='New course';
 rows_in:=jsonb_build_array(jsonb_build_object('type','collection','sourceId',root_source,'parentSourceId',NULL,
  'name','Imported course','description','Imported root','sortOrder',0,'archivedAt',NULL,'archiveBatchId',NULL));
 plan:=public.ccp_material_library_import_preview(initial_revision,rows_in,'[]'::jsonb,'[]'::jsonb);
 IF plan IS DISTINCT FROM public.ccp_material_library_import_preview(initial_revision,rows_in,'[]'::jsonb,'[]'::jsonb)
 OR (SELECT count(*) FROM public.material_library_collections)<>7 THEN RAISE EXCEPTION 'IMPORT_PREVIEW_MUTATED'; END IF;
 root_target:=(plan->'collectionMappings'->0->>'targetId')::uuid;
 IF root_target=root_source THEN RAISE EXCEPTION 'IMPORT_REUSED_SOURCE_ID'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_import_commit(req,initial_revision,rows_in,'[]'::jsonb,'[]'::jsonb,plan->>'impactDigest',true);
  RAISE EXCEPTION 'UNSIGNED_IMPORT_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN IF SQLERRM<>'STALE_PREVIEW' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_import_commit(req,initial_revision,rows_in,'[]'::jsonb,'[]'::jsonb,public.ccp_test_library_aged_proof('import',initial_revision,plan,jsonb_build_array(rows_in,'[]'::jsonb,'[]'::jsonb),600001),true);
  RAISE EXCEPTION 'EXPIRED_IMPORT_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF; END;
 receipt:=public.ccp_material_library_import_commit(req,initial_revision,rows_in,'[]'::jsonb,'[]'::jsonb,plan->>'reviewProof',true);
 IF (receipt->>'libraryRevision')::bigint<>initial_revision+1 OR receipt->'collectionMappings' IS DISTINCT FROM plan->'collectionMappings'
 THEN RAISE EXCEPTION 'IMPORT_MAPPING_RECEIPT'; END IF;
 IF public.ccp_material_library_import_commit(req,initial_revision,rows_in,'[]'::jsonb,'[]'::jsonb,plan->>'reviewProof',true)->>'replayed'<>'true'
 THEN RAISE EXCEPTION 'IMPORT_REPLAY'; END IF;
 collection_map:=receipt->'collectionMappings';
 material_map:=jsonb_build_array(jsonb_build_object('sourceId',material_source,'targetId',material_target));
 rows_in:=jsonb_build_array(
  jsonb_build_object('type','membership','collectionSourceId',child_source,'materialSourceId',material_source),
  jsonb_build_object('type','collection','sourceId',child_source,'parentSourceId',root_source,'name','Imported child',
   'description','','sortOrder',0,'archivedAt',NULL,'archiveBatchId',NULL));
 BEGIN
  PERFORM public.ccp_material_library_import_preview(initial_revision+1,rows_in,'[]'::jsonb,collection_map);
  RAISE EXCEPTION 'IMPORT_UNMAPPED_MATERIAL_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_import_preview(initial_revision+1,rows_in,material_map,'[]'::jsonb);
  RAISE EXCEPTION 'IMPORT_UNMAPPED_PARENT_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 plan:=public.ccp_material_library_import_preview(initial_revision+1,rows_in,material_map,collection_map);
 child_target:=(plan->'collectionMappings'->0->>'targetId')::uuid;
 BEGIN
  PERFORM public.ccp_material_library_import_commit(gen_random_uuid(),initial_revision+1,rows_in,material_map,collection_map,repeat('0',64),true);
  RAISE EXCEPTION 'IMPORT_WRONG_DIGEST_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 receipt:=public.ccp_material_library_import_commit(gen_random_uuid(),initial_revision+1,rows_in,material_map,collection_map,plan->>'reviewProof',true);
 IF (receipt->>'libraryRevision')::bigint<>initial_revision+2 OR receipt->>'addedMemberships'<>'1' OR
  NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=child_target AND parent_id=root_target) OR
  NOT EXISTS(SELECT 1 FROM public.material_library_memberships WHERE collection_id=child_target AND material_id=material_target)
 THEN RAISE EXCEPTION 'IMPORT_CHUNK_NOT_ATOMIC'; END IF;
 collection_map:=collection_map||(receipt->'collectionMappings');
 plan:=public.ccp_material_library_import_preview(initial_revision+2,rows_in,material_map,collection_map);
 IF (public.ccp_material_library_import_commit(gen_random_uuid(),initial_revision+2,rows_in,material_map,collection_map,plan->>'reviewProof',true)->>'libraryRevision')::bigint<>initial_revision+2
 THEN RAISE EXCEPTION 'IMPORT_MAPPED_NOOP_CHANGED_REVISION'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_import_preview(initial_revision+2,jsonb_set(rows_in,'{1,name}','"Changed definition"'),material_map,collection_map);
  RAISE EXCEPTION 'IMPORT_OVERWROTE_MAPPED_DEFINITION';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_import_preview(initial_revision+2,jsonb_set(rows_in,'{1,archivedAt}','"2026-11-01T00:00:00Z"'),material_map,collection_map);
  RAISE EXCEPTION 'IMPORT_ARCHIVED_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub','f9000000-0000-4000-8000-000000000001',true);
 BEGIN
  PERFORM public.ccp_material_library_import_preview(0,rows_in,material_map,collection_map);
  RAISE EXCEPTION 'IMPORT_FOREIGN_MAPPING_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END
$library_import$;
-- Explicit receipt-only paths run without a writer lock or new state.
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $library_expired_replay$
DECLARE root uuid; req uuid:=gen_random_uuid(); absent uuid:=gen_random_uuid();
 plan jsonb; receipt jsonb; changes jsonb; original_revision bigint;
BEGIN
 SELECT id INTO STRICT root FROM public.material_library_collections WHERE name='Imported course';
 SELECT revision INTO original_revision FROM public.material_library_state WHERE teacher_id=auth.uid();
 plan:=public.ccp_material_library_collection_move_preview(root,NULL,NULL,original_revision);
 plan:=plan||jsonb_build_object('reviewProof',public.ccp_test_library_aged_proof('collection_move',original_revision,plan,jsonb_build_array(root,NULL,NULL),595000));
 receipt:=public.ccp_material_library_collection_move_commit(req,original_revision,root,NULL,NULL,plan->>'reviewProof',true);
 PERFORM pg_sleep(5.1);
 IF public.ccp_material_library_collection_move_commit(req,original_revision,root,NULL,NULL,plan->>'reviewProof',true,false)
    IS DISTINCT FROM (receipt||jsonb_build_object('replayed',true)) THEN RAISE EXCEPTION 'EXPIRED_MOVE_DEFAULT_REPLAY'; END IF;
 IF public.ccp_material_library_collection_move_commit(req,original_revision,root,NULL,NULL,plan->>'reviewProof',true,true)
    IS DISTINCT FROM (receipt||jsonb_build_object('replayed',true)) THEN RAISE EXCEPTION 'EXPIRED_MOVE_REPLAY'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_move_commit(req,original_revision,root,NULL,NULL,repeat('0',64),true,true);
  RAISE EXCEPTION 'EXPIRED_CHANGED_DIGEST_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN
  IF SQLERRM<>'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF;
 END;
 SELECT revision INTO original_revision FROM public.material_library_state WHERE teacher_id=auth.uid();
 changes:=jsonb_build_array(jsonb_build_object('type','rename','id',root,'name','Must not write','description',''));
 plan:=public.ccp_material_library_restructure_preview(original_revision,changes);
 BEGIN
  PERFORM public.ccp_material_library_restructure_commit(absent,original_revision,changes,plan->>'reviewProof',true,true);
  RAISE EXCEPTION 'EXPIRED_NEW_MUTATION_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN
  IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF;
 END;
 IF NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=root AND name='Imported course') OR
    (SELECT revision FROM public.material_library_state WHERE teacher_id=auth.uid())<>original_revision
 THEN RAISE EXCEPTION 'EXPIRED_REPLAY_CHANGED_TREE'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f9000000-0000-4000-8000-000000000001',true);
 BEGIN
  PERFORM public.ccp_material_library_collection_move_commit(req,original_revision,root,NULL,NULL,repeat('0',64),true,true);
  RAISE EXCEPTION 'EXPIRED_FOREIGN_RECEIPT_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN
  IF SQLERRM<>'PREVIEW_EXPIRED' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.material_library_state WHERE teacher_id=auth.uid()) THEN
  RAISE EXCEPTION 'EXPIRED_REPLAY_CREATED_STATE';
 END IF;
END
$library_expired_replay$;
RESET ROLE;
DO $library_expired_receipt_check$
BEGIN
 IF EXISTS(SELECT 1 FROM public.material_library_receipts WHERE teacher_id='f9000000-0000-4000-8000-000000000001') THEN
  RAISE EXCEPTION 'EXPIRED_REPLAY_CREATED_RECEIPT';
 END IF;
END
$library_expired_receipt_check$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $library_reads$
DECLARE root uuid; child uuid; material uuid:=current_setting('ccp.test_library_material_id')::uuid;
 page jsonb; next_page jsonb; before_page jsonb; after_page jsonb; rev bigint;
BEGIN
 SELECT id INTO STRICT root FROM public.material_library_collections WHERE name='Imported course';
 SELECT id INTO STRICT child FROM public.material_library_collections WHERE name='Imported child';
 SELECT revision INTO STRICT rev FROM public.material_library_state WHERE teacher_id=auth.uid();
 page:=public.ccp_material_library_collection_get(child);
 IF page->'items'->0->'path' IS DISTINCT FROM '["Imported course","Imported child"]'::jsonb OR
  page->'items'->0->>'directActiveMaterialCount'<>'1' THEN RAISE EXCEPTION 'READ_PATH_COUNT'; END IF;
 page:=public.ccp_material_library_collection_resolve(NULL,ARRAY['  IMPORTED COURSE  ','Imported child'],NULL,false,0,1);
 IF page->>'total'<>'1' OR page->'items'->0->>'id'<>child::text THEN RAISE EXCEPTION 'READ_NORMALIZED_PATH'; END IF;
 page:=public.ccp_material_library_collections_list(root,true,false,NULL,0,1);
 IF page->>'total'<>'1' OR page->'items'->0->>'id'<>child::text THEN RAISE EXCEPTION 'READ_CHILDREN'; END IF;
 page:=public.ccp_material_library_materials_list('collection',root,true,NULL,NULL,'active',false,0,1);
 IF page->>'total'<>'1' OR page->'items'->0->>'id'<>material::text THEN RAISE EXCEPTION 'READ_DESCENDANT_MATERIAL'; END IF;
 page:=public.ccp_material_library_memberships_list(material,false,0,1);
 next_page:=public.ccp_material_library_memberships_list(material,false,1,1);
 IF (page->>'total')::integer<2 OR page->>'snapshotDigest' IS DISTINCT FROM next_page->>'snapshotDigest'
  OR page->'items'->0->>'id'=next_page->'items'->0->>'id' THEN RAISE EXCEPTION 'READ_MEMBERSHIP_PAGING'; END IF;
 before_page:=public.ccp_material_library_export_page(true,0,1);
 next_page:=public.ccp_material_library_export_page(true,1,1);
 IF before_page->>'snapshotDigest' IS DISTINCT FROM next_page->>'snapshotDigest' OR
  before_page->'items'->0->>'sourceId'=next_page->'items'->0->>'sourceId' THEN RAISE EXCEPTION 'READ_EXPORT_PAGING'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_export_page(false,0,1);
  RAISE EXCEPTION 'READ_EXPORT_WITHOUT_CONFIRMATION';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT revision FROM public.material_library_state WHERE teacher_id=auth.uid())<>rev THEN RAISE EXCEPTION 'READ_MUTATION'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f9000000-0000-4000-8000-000000000001',true);
 page:=public.ccp_material_library_collections_list(NULL,false,true,NULL,0,100);
 IF page->>'total'<>'0' THEN RAISE EXCEPTION 'READ_FOREIGN_TREE'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_collection_get(child);
  RAISE EXCEPTION 'READ_FOREIGN_COLLECTION';
 EXCEPTION WHEN invalid_parameter_value THEN
  IF SQLERRM<>'NOT_FOUND' THEN RAISE; END IF;
 END;
END
$library_reads$;
RESET ROLE;
-- Material catalog edits are not necessarily organization mutations, but
-- their revision still invalidates a library export snapshot.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
CREATE TEMP TABLE library_export_read_stamp AS SELECT public.ccp_material_library_export_page(true,0,1) AS value;
\if :successor_library_restore
SELECT public.ccp_material_catalog_update(current_setting('ccp.test_library_material_id')::uuid,1,'external_link','Synthetic Lucena','Reviewed description','https://example.invalid/lucena','{}'::jsonb,gen_random_uuid());
\else
RESET ROLE;
UPDATE public.learning_materials SET revision=revision+1 WHERE id=current_setting('ccp.test_library_material_id')::uuid;
SET LOCAL ROLE authenticated;
\endif
DO $library_export_stamp$
DECLARE before_page jsonb; after_page jsonb;
BEGIN
 SELECT value INTO STRICT before_page FROM library_export_read_stamp;
 after_page:=public.ccp_material_library_export_page(true,0,1);
 IF before_page->>'libraryRevision' IS DISTINCT FROM after_page->>'libraryRevision' OR
  before_page->>'snapshotDigest' IS NOT DISTINCT FROM after_page->>'snapshotDigest'
 THEN RAISE EXCEPTION 'READ_EXPORT_MATERIAL_STAMP'; END IF;
END
$library_export_stamp$;
DO $library_suggestions$
DECLARE material uuid:=current_setting('ccp.test_library_material_id')::uuid;
 rev bigint; plan jsonb; hit uuid; other uuid; kind_hit uuid; partial_hit uuid; empty_hit uuid; title_hit uuid;
BEGIN
 SELECT revision INTO STRICT rev FROM public.material_library_state WHERE teacher_id=auth.uid();
 plan:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,NULL,'Lucena','',NULL);
 hit:=(plan->'collectionIds'->>0)::uuid;
 rev:=(plan->>'libraryRevision')::bigint;
 plan:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,NULL,'Context only','',NULL);
 other:=(plan->'collectionIds'->>0)::uuid;
 rev:=(plan->>'libraryRevision')::bigint;
 plan:=public.ccp_material_library_classification_suggest(ARRAY[material],'Context only',5);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'items'->0->'candidates') e(v) WHERE v->>'collectionId'=hit::text)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'items'->0->'candidates') e(v) WHERE v->>'collectionId'=other::text)
 OR plan->'items'->0->>'uncategorizedAllowed'<>'true'
 OR (SELECT revision FROM public.material_library_state WHERE teacher_id=auth.uid())<>rev
 THEN RAISE EXCEPTION 'SUGGEST_METADATA_ONLY'; END IF;
 IF public.ccp_material_library_classification_suggest(ARRAY[material],'Context only',5) IS DISTINCT FROM plan
 THEN RAISE EXCEPTION 'SUGGEST_NONDETERMINISTIC'; END IF;
 -- Regression: normalized punctuation/case, complete words only, empty
 -- normalized phrases excluded, context ranks eligible metadata matches.
 plan:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,NULL,'External-Link','',NULL);
 kind_hit:=(plan->'collectionIds'->>0)::uuid; rev:=(plan->>'libraryRevision')::bigint;
 plan:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,NULL,'Luc','',NULL);
 partial_hit:=(plan->'collectionIds'->>0)::uuid; rev:=(plan->>'libraryRevision')::bigint;
 plan:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,NULL,'!!!','',NULL);
 empty_hit:=(plan->'collectionIds'->>0)::uuid; rev:=(plan->>'libraryRevision')::bigint;
 plan:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,NULL,'Synthetic','',NULL);
 title_hit:=(plan->'collectionIds'->>0)::uuid; rev:=(plan->>'libraryRevision')::bigint;
 plan:=public.ccp_material_library_classification_suggest(ARRAY[material],'LUCENA!',20);
 IF plan->'items'->0->'candidates'->0->>'collectionId' IS DISTINCT FROM hit::text
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'items'->0->'candidates') e(v) WHERE v->>'collectionId'=kind_hit::text AND v->>'reason'='Collection name matches the verified material kind.')
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'items'->0->'candidates') e(v) WHERE v->>'collectionId'=title_hit::text AND v->>'reason'='Collection name matches the material title.')
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'items'->0->'candidates') e(v) WHERE v->>'collectionId' IN (partial_hit::text,empty_hit::text,other::text))
 THEN RAISE EXCEPTION 'SUGGEST_NORMALIZED_RANKING'; END IF;
 PERFORM public.ccp_material_library_membership_add(gen_random_uuid(),rev,material,hit);
 plan:=public.ccp_material_library_classification_suggest(ARRAY[material],NULL,5);
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'items'->0->'candidates') e(v) WHERE v->>'collectionId'=hit::text)
 THEN RAISE EXCEPTION 'SUGGEST_EXISTING_MEMBERSHIP'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f9000000-0000-4000-8000-000000000001',true);
 BEGIN
  PERFORM public.ccp_material_library_classification_suggest(ARRAY[material],NULL,5);
  RAISE EXCEPTION 'SUGGEST_FOREIGN_MATERIAL';
 EXCEPTION WHEN invalid_parameter_value THEN
  IF SQLERRM<>'NOT_FOUND' THEN RAISE; END IF;
 END;
END
$library_suggestions$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $library_conflict_detail$
DECLARE rev bigint; root uuid; child uuid; detail_text text; plan jsonb; fresh uuid:=gen_random_uuid();
BEGIN
 SELECT revision INTO STRICT rev FROM public.material_library_state WHERE teacher_id=auth.uid();
 SELECT id INTO STRICT root FROM public.material_library_collections WHERE name='Imported course';
 SELECT id INTO STRICT child FROM public.material_library_collections WHERE name='Imported child';
 BEGIN
  PERFORM public.ccp_material_library_restructure_preview(rev,jsonb_build_array(
   jsonb_build_object('type','create','localId',fresh,'parentId',root,'name','Imported child','description','')));
  RAISE EXCEPTION 'CONFLICT_BULK_NOT_REJECTED';
 EXCEPTION WHEN unique_violation THEN
  GET STACKED DIAGNOSTICS detail_text=PG_EXCEPTION_DETAIL;
  IF detail_text::jsonb->'libraryConflictPath' IS DISTINCT FROM '["Imported course","Imported child"]'::jsonb
   THEN RAISE EXCEPTION 'CONFLICT_BULK_PATH'; END IF;
 END;
 BEGIN
  PERFORM public.ccp_material_library_template_preview(rev,'course',1,'en',root,
   '[{"key":"a","parentKey":null,"name":"Imported child","description":"","order":0}]'::jsonb);
  RAISE EXCEPTION 'CONFLICT_TEMPLATE_NOT_REJECTED';
 EXCEPTION WHEN unique_violation THEN
  GET STACKED DIAGNOSTICS detail_text=PG_EXCEPTION_DETAIL;
  IF detail_text::jsonb->'libraryConflictPath' IS DISTINCT FROM '["Imported course","Imported child"]'::jsonb
   THEN RAISE EXCEPTION 'CONFLICT_TEMPLATE_PATH'; END IF;
 END;
 plan:=public.ccp_material_library_collection_create(gen_random_uuid(),rev,NULL,'Imported child','',NULL);
 rev:=(plan->>'libraryRevision')::bigint;
 BEGIN
  PERFORM public.ccp_material_library_collection_move_preview(child,NULL,NULL,rev);
  RAISE EXCEPTION 'CONFLICT_MOVE_NOT_REJECTED';
 EXCEPTION WHEN unique_violation THEN
  GET STACKED DIAGNOSTICS detail_text=PG_EXCEPTION_DETAIL;
  IF detail_text::jsonb->'libraryConflictPath' IS DISTINCT FROM '["Imported child"]'::jsonb
   THEN RAISE EXCEPTION 'CONFLICT_MOVE_PATH'; END IF;
 END;
 IF (SELECT revision FROM public.material_library_state WHERE teacher_id=auth.uid())<>rev
 THEN RAISE EXCEPTION 'CONFLICT_PREVIEW_MUTATED'; END IF;
END
$library_conflict_detail$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
SELECT 'MATERIAL_LIBRARY_SYNTHETIC_OK';
