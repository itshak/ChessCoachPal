\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-0000000000d1','skill-scale-a@example.invalid'),
 ('00000000-0000-4000-8000-0000000000d2','skill-scale-b@example.invalid');
INSERT INTO public.teachers(id,email,display_name) SELECT id,email,'Synthetic scale teacher' FROM auth.users WHERE id IN ('00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-0000000000d2');
INSERT INTO public.students(id,teacher_id,name,strength) VALUES
 ('00000000-0000-4000-8000-0000000000d3','00000000-0000-4000-8000-0000000000d1','Synthetic scale learner',7);
INSERT INTO public.skill_dimensions(id,teacher_id,name,sort_order) VALUES
 ('00000000-0000-4000-8000-0000000000d4','00000000-0000-4000-8000-0000000000d1','Tactics',1),
 ('00000000-0000-4000-8000-0000000000d5','00000000-0000-4000-8000-0000000000d2','Foreign skill',1);
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d1',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$ DECLARE i integer; BEGIN
 FOR i IN 1..5 LOOP
 PERFORM public.ccp_skill_assessments_record('00000000-0000-4000-8000-0000000000d3',date '2020-01-01'+i,
 jsonb_build_array(jsonb_build_object('dimensionId','00000000-0000-4000-8000-0000000000d4','rating',i,'note','Legacy '||i)),
 ('00000000-0000-4000-8000-0000000001d'||i)::uuid);
 END LOOP;
END $$;
RESET ROLE;
COMMIT;
