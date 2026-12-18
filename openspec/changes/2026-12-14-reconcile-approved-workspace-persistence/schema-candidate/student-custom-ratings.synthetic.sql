\set ON_ERROR_STOP on
BEGIN;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d1',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE s uuid:='00000000-0000-4000-8000-0000000000d3'; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); r jsonb; BEGIN
 r:=public.ccp_custom_rating_source_create(s,a,'Club points',req,true);
 IF r->>'sourceId'<>a::text THEN RAISE EXCEPTION 'Source receipt incorrect'; END IF;
 IF public.ccp_custom_rating_source_create(s,a,'Club points',req,true)->>'replayed'<>'true' THEN RAISE EXCEPTION 'Source replay failed'; END IF;
 BEGIN PERFORM public.ccp_custom_rating_source_create(s,b,'club points',gen_random_uuid(),true); RAISE EXCEPTION 'Duplicate source accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 PERFORM public.ccp_custom_rating_source_create(s,b,'Tournament points',gen_random_uuid(),true);
 req:=gen_random_uuid();
 PERFORM public.ccp_custom_rating_record(s,a,o,0,date '2020-01-01',req,true);
 IF public.ccp_custom_rating_record(s,a,o,0,date '2020-01-01',req,true)->>'replayed'<>'true' THEN RAISE EXCEPTION 'Observation replay failed'; END IF;
 BEGIN PERFORM public.ccp_custom_rating_record(s,a,o,1,date '2020-01-01',req,true); RAISE EXCEPTION 'Changed retry accepted'; EXCEPTION WHEN unique_violation OR serialization_failure THEN NULL; END;
 PERFORM public.ccp_custom_rating_record(s,a,gen_random_uuid(),4000,date '2020-01-02',gen_random_uuid(),true);
 PERFORM public.ccp_custom_rating_record(s,b,gen_random_uuid(),1500,date '2020-01-02',gen_random_uuid(),true);
 IF (SELECT count(*) FROM public.student_custom_rating_observations WHERE source_id=a)<>2 OR (SELECT count(*) FROM public.student_custom_rating_observations WHERE source_id=b)<>1 THEN RAISE EXCEPTION 'Sources mixed'; END IF;
 BEGIN PERFORM public.ccp_custom_rating_record(s,a,gen_random_uuid(),4001,current_date,gen_random_uuid(),true); RAISE EXCEPTION 'Out of range accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT strength FROM public.students WHERE id=s)<>7 THEN RAISE EXCEPTION 'Manual strength changed'; END IF;
 IF jsonb_array_length(public.ccp_successor_teacher_backup_export(auth.uid())->'tables'->'student_custom_rating_observations')<>3 THEN RAISE EXCEPTION 'Backup missing history'; END IF;
 PERFORM set_config('ccp_test.custom_source',a::text,true);
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d2',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.student_custom_rating_sources) OR EXISTS(SELECT 1 FROM public.student_custom_rating_observations) THEN RAISE EXCEPTION 'Foreign rating leaked'; END IF;
 BEGIN PERFORM public.ccp_custom_rating_record('00000000-0000-4000-8000-0000000000d3',current_setting('ccp_test.custom_source')::uuid,gen_random_uuid(),1000,current_date,gen_random_uuid(),true); RAISE EXCEPTION 'Foreign write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo STUDENT_CUSTOM_RATINGS_SYNTHETIC_OK
