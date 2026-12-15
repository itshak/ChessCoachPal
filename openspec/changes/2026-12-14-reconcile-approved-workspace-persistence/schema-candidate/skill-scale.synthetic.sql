\set ON_ERROR_STOP on
BEGIN;
DO $$ DECLARE grades integer[]; originals integer[]; BEGIN
 SELECT array_agg(rating ORDER BY assessed_on),array_agg(original_rating ORDER BY assessed_on)
 INTO grades,originals FROM public.skill_assessments WHERE student_id='00000000-0000-4000-8000-0000000000d3';
 IF grades IS DISTINCT FROM ARRAY[1,3,6,8,10] OR originals IS DISTINCT FROM ARRAY[1,2,3,4,5] THEN RAISE EXCEPTION 'Incorrect legacy mapping'; END IF;
 IF EXISTS(SELECT 1 FROM public.skill_assessments WHERE student_id='00000000-0000-4000-8000-0000000000d3' AND (recorded_scale<>5 OR note<>('Legacy '||original_rating) OR assessed_on<>date '2020-01-01'+original_rating)) THEN RAISE EXCEPTION 'Lost provenance'; END IF;
 IF (SELECT count(*) FROM public.skill_assessment_write_receipts r JOIN public.skill_assessments a ON a.id=(r.result->0->>'id')::uuid WHERE r.student_id='00000000-0000-4000-8000-0000000000d3' AND (r.result->0->>'rating')::integer=a.original_rating AND r.result->0->>'note'=a.note AND r.result->0->>'assessed_on'=a.assessed_on::text AND (r.result->0->>'created_at')::timestamptz=a.created_at)<>5 THEN RAISE EXCEPTION 'Legacy receipts or identities changed'; END IF;
 IF (SELECT strength FROM public.students WHERE id='00000000-0000-4000-8000-0000000000d3')<>7 THEN RAISE EXCEPTION 'Manual strength changed'; END IF;
 IF has_table_privilege('authenticated','public.skill_assessments','UPDATE') OR has_table_privilege('authenticated','public.skill_assessments','INSERT') OR has_function_privilege('anon','public.ccp_skill_assessments_record(uuid,date,jsonb,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unreviewed write exposed'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d1',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE s uuid:='00000000-0000-4000-8000-0000000000d3'; d uuid:='00000000-0000-4000-8000-0000000000d4'; req uuid; a jsonb; r jsonb; i integer; BEGIN
 a:=jsonb_build_array(jsonb_build_object('dimensionId',d,'rating',3,'note','Legacy 3','scale',10));
 BEGIN PERFORM public.ccp_skill_assessments_record(s,current_date,a,'00000000-0000-4000-8000-0000000001d3'); RAISE EXCEPTION 'Legacy receipt reused'; EXCEPTION WHEN unique_violation THEN NULL; END;
 FOR i IN 1..10 LOOP
 req:=gen_random_uuid(); a:=jsonb_build_array(jsonb_build_object('dimensionId',d,'rating',i,'scale',10));
 r:=public.ccp_skill_assessments_record(s,current_date,a,req);
 IF (r->0->>'rating')::integer<>i OR r->0->>'recorded_scale'<>'10' OR r->0->'original_rating'<>'null'::jsonb THEN RAISE EXCEPTION 'Wrong new assessment'; END IF;
 IF public.ccp_skill_assessments_record(s,current_date+1,a,req) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Replay changed'; END IF;
 END LOOP;
 FOREACH i IN ARRAY ARRAY[0,11] LOOP
 BEGIN PERFORM public.ccp_skill_assessments_record(s,current_date,jsonb_build_array(jsonb_build_object('dimensionId',d,'rating',i,'scale',10)),gen_random_uuid()); RAISE EXCEPTION 'Out of range accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 BEGIN PERFORM public.ccp_skill_assessments_record(s,current_date,jsonb_build_array(jsonb_build_object('dimensionId',d,'rating',6)),gen_random_uuid()); RAISE EXCEPTION 'Untagged rating accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.ccp_skill_assessments_record(s,current_date,jsonb_build_array(jsonb_build_object('dimensionId',d,'rating',6.5,'scale',10)),gen_random_uuid()); RAISE EXCEPTION 'Fractional rating accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.ccp_skill_assessments_record(s,current_date,jsonb_build_array(jsonb_build_object('dimensionId','00000000-0000-4000-8000-0000000000d5','rating',8,'scale',10)),gen_random_uuid()); RAISE EXCEPTION 'Foreign dimension accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM public.skill_assessments WHERE student_id=s)<>15 THEN RAISE EXCEPTION 'Duplicate or missing grades'; END IF;
 IF jsonb_array_length(public.ccp_successor_teacher_backup_export(auth.uid())->'tables'->'skill_assessments')<>15 THEN RAISE EXCEPTION 'Backup missing assessments'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d2',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.skill_assessments WHERE student_id='00000000-0000-4000-8000-0000000000d3') THEN RAISE EXCEPTION 'Foreign history exposed'; END IF;
 BEGIN PERFORM public.ccp_skill_assessments_record('00000000-0000-4000-8000-0000000000d3',current_date,jsonb_build_array(jsonb_build_object('dimensionId','00000000-0000-4000-8000-0000000000d5','rating',8,'scale',10)),gen_random_uuid()); RAISE EXCEPTION 'Foreign write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo SKILL_SCALE_SYNTHETIC_OK
