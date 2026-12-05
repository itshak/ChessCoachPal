-- Maximum-capacity synthetic proof. CI disposable database only; transaction rollback.
BEGIN;
SET LOCAL statement_timeout='30s';
INSERT INTO auth.users(id,email,aud,role) VALUES('f9100000-0000-4000-8000-000000000001','material-capacity@example.invalid','authenticated','authenticated');
INSERT INTO public.teachers(id,email,display_name) VALUES('f9100000-0000-4000-8000-000000000001','material-capacity@example.invalid','Synthetic capacity only');
INSERT INTO public.material_library_state(teacher_id,revision) VALUES('f9100000-0000-4000-8000-000000000001',0);
CREATE TEMP TABLE capacity_collections AS
 SELECT i,('f9110000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid AS id
 FROM generate_series(1,2000) AS g(i);
CREATE TEMP TABLE capacity_materials AS
 SELECT i,('f9120000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid AS id
 FROM generate_series(1,1001) AS g(i);
-- One root, 12 physical levels, eight broad branches, bounded sibling order.
WITH proposed AS (
 SELECT c.i,c.id,CASE WHEN c.i=1 THEN NULL WHEN c.i<=12 THEN c.i-1 WHEN c.i<=20 THEN 1
  WHEN c.i<=270 THEN 13 ELSE 14+((c.i-271)%7) END AS parent_i FROM capacity_collections c
), ranked AS (
 SELECT p.*,row_number() OVER(PARTITION BY parent_i ORDER BY i)-1 AS position FROM proposed p
)
INSERT INTO public.material_library_collections(id,teacher_id,parent_id,name,name_key,sort_order)
 SELECT r.id,'f9100000-0000-4000-8000-000000000001',p.id,'Capacity '||r.i,ccp_library_internal.name_key('Capacity '||r.i),r.position::integer
 FROM ranked r LEFT JOIN capacity_collections p ON p.i=r.parent_i;
INSERT INTO public.learning_materials(id,teacher_id,kind,title,source_url,request_id,request_hash)
 SELECT id,'f9100000-0000-4000-8000-000000000001','external_link','Capacity '||i,'https://example.invalid/capacity',gen_random_uuid(),repeat('a',64)
 FROM capacity_materials;
-- The privileged bulk fixture must satisfy the successor's immutable
-- material content graph before checking the constraints. Fixed IDs are
-- synthetic test identifiers, not a supported production catalog writer.
SELECT to_regprocedure('public.ccp_coaching_capture_material_revision(uuid,uuid,uuid)') IS NOT NULL AS successor_library_capacity \gset
\if :successor_library_capacity
SELECT set_config('request.jwt.claim.sub','f9100000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $capacity_revisions$
DECLARE m record;
BEGIN
 FOR m IN SELECT id FROM capacity_materials ORDER BY i LOOP
  PERFORM public.ccp_coaching_capture_material_revision('f9100000-0000-4000-8000-000000000001',m.id,gen_random_uuid());
 END LOOP;
END
$capacity_revisions$;
\endif
INSERT INTO public.material_library_memberships(teacher_id,collection_id,material_id)
 SELECT 'f9100000-0000-4000-8000-000000000001',
 ('f9110000-0000-4000-8000-'||lpad((((m.i-1)*100+g.j-1)%2000+1)::text,12,'0'))::uuid,m.id
 FROM capacity_materials m CROSS JOIN generate_series(1,100) g(j) WHERE m.i<=1000;
SET CONSTRAINTS ALL IMMEDIATE;
ANALYZE public.material_library_collections;
ANALYZE public.material_library_memberships;
ANALYZE public.learning_materials;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f9100000-0000-4000-8000-000000000001',true);
SET LOCAL statement_timeout='5s';
-- Each query has its own five-second statement budget, not a combined batch budget.
EXPLAIN (ANALYZE,BUFFERS) SELECT public.ccp_material_library_materials_list('collection','f9110000-0000-4000-8000-000000000001',true,NULL,NULL,'active',false,0,100);
EXPLAIN (ANALYZE,BUFFERS) SELECT public.ccp_material_library_export_page(true,101900,100);
EXPLAIN (ANALYZE,BUFFERS) SELECT public.ccp_material_library_collection_archive_preview('f9110000-0000-4000-8000-000000000001',0);
EXPLAIN (ANALYZE,BUFFERS) SELECT public.ccp_material_library_classification_suggest(ARRAY(SELECT ('f9120000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid FROM generate_series(1,20) g(i)),NULL,5);
EXPLAIN (ANALYZE,BUFFERS) SELECT collection_id FROM public.material_library_memberships
 WHERE teacher_id=auth.uid() AND material_id='f9120000-0000-4000-8000-000000000001';
EXPLAIN (ANALYZE,BUFFERS) SELECT id FROM public.material_library_collections
 WHERE teacher_id=auth.uid() AND parent_id='f9110000-0000-4000-8000-000000000001' ORDER BY sort_order,id;
DO $capacity_materials$
DECLARE p jsonb;
BEGIN
 p:=public.ccp_material_library_materials_list('collection','f9110000-0000-4000-8000-000000000001',true,NULL,NULL,'active',false,0,100);
 IF p->>'total'<>'1000' OR jsonb_array_length(p->'items')<>100 THEN RAISE EXCEPTION 'CAPACITY_DISTINCT'; END IF;
 p:=public.ccp_material_library_materials_list('uncategorized',NULL,false,NULL,NULL,'active',false,0,100);
 IF p->>'total'<>'1' THEN RAISE EXCEPTION 'CAPACITY_UNCATEGORIZED'; END IF;
END
$capacity_materials$;
DO $capacity_export$
DECLARE p jsonb;
BEGIN
 p:=public.ccp_material_library_export_page(true,101900,100);
 IF p->>'total'<>'102000' OR jsonb_array_length(p->'items')<>100 THEN RAISE EXCEPTION 'CAPACITY_EXPORT'; END IF;
END
$capacity_export$;
DO $capacity_archive$
DECLARE p jsonb;
BEGIN
 p:=public.ccp_material_library_collection_archive_preview('f9110000-0000-4000-8000-000000000001',0);
 IF p->>'affectedCollections'<>'2000' OR p->>'affectedMemberships'<>'100000' THEN RAISE EXCEPTION 'CAPACITY_ARCHIVE'; END IF;
END
$capacity_archive$;
DO $capacity_bounds$
BEGIN
 BEGIN
  PERFORM public.ccp_material_library_collection_create(gen_random_uuid(),0,'f9110000-0000-4000-8000-000000000012','Too deep');
  RAISE EXCEPTION 'CAPACITY_DEPTH_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'DEPTH_EXCEEDED' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_collection_create(gen_random_uuid(),0,NULL,'Too many collections');
  RAISE EXCEPTION 'CAPACITY_COLLECTION_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'LIMIT_EXCEEDED' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_membership_add(gen_random_uuid(),0,'f9120000-0000-4000-8000-000000001001','f9110000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'CAPACITY_MEMBERSHIP_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'LIMIT_EXCEEDED' THEN RAISE; END IF; END;
 IF (SELECT revision FROM public.material_library_state WHERE teacher_id=auth.uid())<>0 THEN RAISE EXCEPTION 'CAPACITY_PARTIAL_WRITE'; END IF;
END
$capacity_bounds$;
RESET ROLE;
-- Free global capacity without freeing the full sibling set or the selected material cap.
DELETE FROM public.material_library_memberships WHERE teacher_id='f9100000-0000-4000-8000-000000000001' AND collection_id='f9110000-0000-4000-8000-000000002000';
DELETE FROM public.material_library_collections WHERE id='f9110000-0000-4000-8000-000000002000';
SET LOCAL ROLE authenticated;
DO $capacity_specific$
BEGIN
 BEGIN
  PERFORM public.ccp_material_library_collection_create(gen_random_uuid(),0,'f9110000-0000-4000-8000-000000000013','Too many siblings');
  RAISE EXCEPTION 'CAPACITY_SIBLINGS_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'LIMIT_EXCEEDED' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.ccp_material_library_membership_add(gen_random_uuid(),0,'f9120000-0000-4000-8000-000000000001','f9110000-0000-4000-8000-000000000101');
  RAISE EXCEPTION 'CAPACITY_PLACEMENTS_ACCEPTED';
 EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM<>'LIMIT_EXCEEDED' THEN RAISE; END IF; END;
 IF (SELECT revision FROM public.material_library_state WHERE teacher_id=auth.uid())<>0 THEN RAISE EXCEPTION 'CAPACITY_SPECIFIC_PARTIAL_WRITE'; END IF;
END
$capacity_specific$;
RESET ROLE;
ROLLBACK;
SELECT 'MATERIAL_LIBRARY_CAPACITY_OK: 2000 collections, 100000 placements, depth 12, five-second read budgets, explicit +1 rejection';
