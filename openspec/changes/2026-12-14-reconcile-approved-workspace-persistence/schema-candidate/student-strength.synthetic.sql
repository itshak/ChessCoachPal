\set ON_ERROR_STOP on
BEGIN;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d1',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE s uuid:='00000000-0000-4000-8000-0000000000d3'; d uuid:='00000000-0000-4000-8000-0000000000d4'; d2 uuid:=gen_random_uuid(); d3 uuid:=gen_random_uuid(); r jsonb; BEGIN
 r:=public.ccp_student_strength_summary(ARRAY[s])->0;
 IF r->>'mode'<>'manual' OR (r->>'effectiveStrength')::numeric<>7 OR (r->>'required')::integer<>1 OR (r->>'sum')::integer<>10 THEN RAISE EXCEPTION 'Manual strength not preserved'; END IF;
 UPDATE public.students SET strength_mode='auto' WHERE id=s;
 r:=public.ccp_student_strength_summary(ARRAY[s])->0;
 IF (r->>'effectiveStrength')::numeric<>10 OR (r->>'manualStrength')::integer<>7 THEN RAISE EXCEPTION 'Auto single axis failed'; END IF;
 INSERT INTO public.skill_dimensions(id,teacher_id,name,sort_order) VALUES(d2,auth.uid(),'Calculation',2),(d3,auth.uid(),'Endgame',3);
 r:=public.ccp_student_strength_summary(ARRAY[s])->0;
 IF r->'effectiveStrength'<>'null'::jsonb OR (r->>'assessed')::integer<>1 OR (r->>'required')::integer<>3 THEN RAISE EXCEPTION 'Missing axis must be unknown'; END IF;
 PERFORM public.ccp_skill_assessments_record(s,current_date,jsonb_build_array(jsonb_build_object('dimensionId',d2,'rating',6,'scale',10),jsonb_build_object('dimensionId',d3,'rating',7,'scale',10)),gen_random_uuid());
 r:=public.ccp_student_strength_summary(ARRAY[s])->0;
 IF (r->>'sum')::integer<>23 OR (r->>'assessed')::integer<>3 OR abs((r->>'effectiveStrength')::numeric-23::numeric/3)>0.000000000001 OR jsonb_array_length(r->'basis')<>3 THEN RAISE EXCEPTION 'Fractional mean or basis incorrect'; END IF;
 PERFORM public.ccp_skill_assessments_record(s,date '2019-01-01',jsonb_build_array(jsonb_build_object('dimensionId',d,'rating',1,'scale',10)),gen_random_uuid());
 IF (public.ccp_student_strength_summary(ARRAY[s])->0->>'sum')::integer<>23 THEN RAISE EXCEPTION 'Backdated grade superseded current'; END IF;
 UPDATE public.skill_dimensions SET name='Renamed calculation' WHERE id=d2;
 IF (public.ccp_student_strength_summary(ARRAY[s])->0->>'sum')::integer<>23 THEN RAISE EXCEPTION 'Rename changed score'; END IF;
 UPDATE public.students SET strength_mode='manual' WHERE id=s;
 r:=public.ccp_student_strength_summary(ARRAY[s])->0;
 IF (r->>'effectiveStrength')::integer<>7 OR (SELECT count(*) FROM public.student_chess_profile_history WHERE student_id=s AND field_name='strength_mode')<>2 THEN RAISE EXCEPTION 'Manual restoration or audit failed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d2',true);
DO $$ BEGIN
 IF public.ccp_student_strength_summary(ARRAY['00000000-0000-4000-8000-0000000000d3'::uuid])<>'[]'::jsonb THEN RAISE EXCEPTION 'Foreign strength exposed'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
\echo STUDENT_STRENGTH_SYNTHETIC_OK
