-- Disposable fresh canonical database only. Roll back all synthetic rows.
BEGIN;
DO $acl$
DECLARE r regclass;
BEGIN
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
INSERT INTO public.learning_materials(id,teacher_id,kind,title,source_url,request_id,request_hash)
 VALUES('f9000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000001','external_link','Synthetic Lucena','https://example.invalid/lucena',gen_random_uuid(),repeat('a',64));
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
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
 PERFORM public.ccp_material_library_membership_add(gen_random_uuid(),3,'f9000000-0000-4000-8000-000000000002',b);
 PERFORM public.ccp_material_library_membership_add(gen_random_uuid(),4,'f9000000-0000-4000-8000-000000000002',c);
 IF (SELECT count(*) FROM public.material_library_memberships)<>2 THEN RAISE EXCEPTION 'MULTIPLE_PLACEMENTS'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_membership_remove(gen_random_uuid(),5,'f9000000-0000-4000-8000-000000000002',b,false);
  RAISE EXCEPTION 'UNCONFIRMED_REMOVE';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.ccp_material_library_membership_remove(gen_random_uuid(),5,'f9000000-0000-4000-8000-000000000002',b,true);
 IF (SELECT count(*) FROM public.material_library_memberships)<>1 OR NOT EXISTS(
  SELECT 1 FROM public.learning_materials WHERE id='f9000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'MATERIAL_DESTROYED'; END IF;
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
 PERFORM public.ccp_material_library_collection_move_commit(gen_random_uuid(),7,b,c,NULL,r->>'impactDigest',true);
 IF NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=b AND parent_id=c) THEN RAISE EXCEPTION 'MOVE_FAILED'; END IF;
 r:=public.ccp_material_library_collection_archive_preview(c,8);
 IF (r->>'affectedCollections')::int<>2 THEN RAISE EXCEPTION 'ARCHIVE_IMPACT'; END IF;
 PERFORM public.ccp_material_library_collection_archive_commit(gen_random_uuid(),8,c,r->>'impactDigest',true);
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
  PERFORM public.ccp_material_library_collection_restore_commit(gen_random_uuid(),9,c,NULL,'Tournament preparation',r->>'impactDigest',true);
  RAISE EXCEPTION 'ALTERED_RESTORE_PLAN_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 PERFORM public.ccp_material_library_collection_restore_commit(gen_random_uuid(),9,c,NULL,'Tournament preparation',r->>'impactDigest',true,
   jsonb_build_array(jsonb_build_object('id',b,'name','Rook endings')));
 IF NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=b AND name='Rook endings' AND archived_at IS NULL)
 THEN RAISE EXCEPTION 'DESCENDANT_RENAME_LOST'; END IF;
 IF EXISTS(SELECT 1 FROM public.material_library_collections WHERE archived_at IS NOT NULL) OR
    NOT EXISTS(SELECT 1 FROM public.material_library_memberships WHERE collection_id=c) THEN RAISE EXCEPTION 'RESTORE_FAILED'; END IF;
 -- Template preview is read-only and commit creates exactly the reviewed tree.
 template_plan:=public.ccp_material_library_template_preview(10,'topics',1,'en',c,template_nodes);
 IF template_plan->>'affectedCollections'<>'2' OR (SELECT count(*) FROM public.material_library_collections)<>3
 THEN RAISE EXCEPTION 'TEMPLATE_PREVIEW_WROTE_OR_WRONG_IMPACT'; END IF;
 IF template_plan IS DISTINCT FROM public.ccp_material_library_template_preview(10,'topics',1,'en',c,template_nodes)
 THEN RAISE EXCEPTION 'TEMPLATE_PREVIEW_NOT_DETERMINISTIC'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,repeat('0',64),true);
  RAISE EXCEPTION 'TEMPLATE_STALE_DIGEST_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,template_plan->>'impactDigest',false);
  RAISE EXCEPTION 'UNCONFIRMED_TEMPLATE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,template_plan->>'impactDigest',true);
 IF r->>'libraryRevision'<>'11' OR r->>'changedCollections'<>'2' OR
  (SELECT count(*) FROM public.material_library_collections)<>5 OR (SELECT count(*) FROM public.material_library_memberships)<>1
 THEN RAISE EXCEPTION 'TEMPLATE_NOT_ATOMIC'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.material_library_collections child JOIN public.material_library_collections parent
   ON child.parent_id=parent.id WHERE child.name='Forks' AND parent.name='Tactical themes' AND parent.parent_id=c)
 THEN RAISE EXCEPTION 'TEMPLATE_WRONG_TREE'; END IF;
 IF public.ccp_material_library_template_apply(template_request,10,'topics',1,'en',c,template_nodes,template_plan->>'impactDigest',true)->>'replayed'<>'true'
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
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $library_bulk$
DECLARE a uuid; c uuid; root_local uuid:=gen_random_uuid(); child_local uuid:=gen_random_uuid();
 root_id uuid; child_id uuid; material uuid:='f9000000-0000-4000-8000-000000000002';
 changes jsonb; plan jsonb; receipt jsonb; req uuid:=gen_random_uuid(); noop jsonb;
BEGIN
 SELECT id INTO STRICT a FROM public.material_library_collections WHERE name='Endgames';
 SELECT id INTO STRICT c FROM public.material_library_collections WHERE name='Tournament preparation';
 changes:=jsonb_build_array(
  jsonb_build_object('type','create','localId',child_local,'parentId',root_local,'name','Calculated lines','description',''),
  jsonb_build_object('type','create','localId',root_local,'parentId',NULL,'name','New course','description',''),
  jsonb_build_object('type','rename','id',c,'name','Course revised','description',''),
  jsonb_build_object('type','move','id',a,'parentId',child_local,'beforeId',NULL),
  jsonb_build_object('type','add','materialId',material,'collectionId',child_local),
  jsonb_build_object('type','remove','materialId',material,'collectionId',c));
 plan:=public.ccp_material_library_restructure_preview(1,changes);
 IF plan IS DISTINCT FROM public.ccp_material_library_restructure_preview(1,changes) OR
  (SELECT count(*) FROM public.material_library_collections)<>5 OR
  plan->>'added'<>'1' OR plan->>'removed'<>'1'
 THEN RAISE EXCEPTION 'BULK_PREVIEW_WRONG'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_restructure_commit(req,1,changes,repeat('0',64),true);
  RAISE EXCEPTION 'BULK_WRONG_DIGEST_ACCEPTED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_restructure_commit(req,1,changes,plan->>'impactDigest',false);
  RAISE EXCEPTION 'BULK_UNCONFIRMED_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 receipt:=public.ccp_material_library_restructure_commit(req,1,changes,plan->>'impactDigest',true);
 SELECT id INTO STRICT root_id FROM public.material_library_collections WHERE name='New course';
 SELECT id INTO STRICT child_id FROM public.material_library_collections WHERE name='Calculated lines';
 IF receipt->>'libraryRevision'<>'2' OR receipt->>'addedMemberships'<>'1' OR receipt->>'removedMemberships'<>'1' OR
  (SELECT count(*) FROM public.material_library_collections)<>7 OR
  NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=child_id AND parent_id=root_id) OR
  NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=a AND parent_id=child_id) OR
  NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE id=c AND name='Course revised') OR
  NOT EXISTS(SELECT 1 FROM public.material_library_memberships WHERE collection_id=child_id AND material_id=material) OR
  EXISTS(SELECT 1 FROM public.material_library_memberships WHERE collection_id=c AND material_id=material)
 THEN RAISE EXCEPTION 'BULK_NOT_ATOMIC'; END IF;
 IF public.ccp_material_library_restructure_commit(req,1,changes,plan->>'impactDigest',true)->>'replayed'<>'true'
 THEN RAISE EXCEPTION 'BULK_REPLAY_FAILED'; END IF;
 noop:=jsonb_build_array(jsonb_build_object('type','add','materialId',material,'collectionId',child_id));
 plan:=public.ccp_material_library_restructure_preview(2,noop);
 IF public.ccp_material_library_restructure_commit(gen_random_uuid(),2,noop,plan->>'impactDigest',true)->>'libraryRevision'<>'2'
 THEN RAISE EXCEPTION 'BULK_NOOP_REVISION'; END IF;
 BEGIN
  PERFORM public.ccp_material_library_restructure_preview(2,noop||noop);
  RAISE EXCEPTION 'BULK_DUPLICATE_PAIR_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.ccp_material_library_restructure_preview(2,jsonb_build_array(
   jsonb_build_object('type','move','id',root_id,'parentId',a,'beforeId',NULL)));
  RAISE EXCEPTION 'BULK_CYCLE_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END
$library_bulk$;
RESET ROLE;
ROLLBACK;
