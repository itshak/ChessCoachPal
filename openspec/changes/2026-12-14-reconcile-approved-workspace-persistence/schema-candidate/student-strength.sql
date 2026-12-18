-- Inactive candidate, compose after skill-scale.sql; no stored derived grade.
BEGIN;
ALTER TABLE public.students ADD COLUMN strength_mode text NOT NULL DEFAULT 'manual' CHECK(strength_mode IN ('manual','auto'));
ALTER TABLE public.student_chess_profile_history DROP CONSTRAINT student_chess_profile_history_field_name_check;
ALTER TABLE public.student_chess_profile_history ADD CONSTRAINT student_chess_profile_history_field_name_check
 CHECK(field_name IN ('strength','strength_mode','chess_goals','lichess_username','chesscom_username','lichess_rating','chesscom_rating','chess_ratings','fide_id','fide_federation_code','national_federation_preference'));
CREATE OR REPLACE FUNCTION public.ccp_student_chess_history_capture()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.teacher_id<>OLD.teacher_id THEN
   RAISE EXCEPTION 'STUDENT_OWNER_CANNOT_CHANGE' USING ERRCODE='42501';
 END IF;
 IF NEW.strength_mode IS DISTINCT FROM OLD.strength_mode THEN
   INSERT INTO public.student_chess_profile_history(teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'strength_mode',to_jsonb(OLD.strength_mode),to_jsonb(NEW.strength_mode));
 END IF;
 IF NEW.strength IS DISTINCT FROM OLD.strength THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'strength',to_jsonb(OLD.strength),to_jsonb(NEW.strength));
 END IF;
 IF NEW.chess_goals IS DISTINCT FROM OLD.chess_goals THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'chess_goals',to_jsonb(OLD.chess_goals),to_jsonb(NEW.chess_goals));
 END IF;
 IF NEW.lichess_username IS DISTINCT FROM OLD.lichess_username THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'lichess_username',to_jsonb(OLD.lichess_username),to_jsonb(NEW.lichess_username));
 END IF;
 IF NEW.chesscom_username IS DISTINCT FROM OLD.chesscom_username THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'chesscom_username',to_jsonb(OLD.chesscom_username),to_jsonb(NEW.chesscom_username));
 END IF;
 IF NEW.lichess_rating IS DISTINCT FROM OLD.lichess_rating THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'lichess_rating',to_jsonb(OLD.lichess_rating),to_jsonb(NEW.lichess_rating));
 END IF;
 IF NEW.chesscom_rating IS DISTINCT FROM OLD.chesscom_rating THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'chesscom_rating',to_jsonb(OLD.chesscom_rating),to_jsonb(NEW.chesscom_rating));
 END IF;
 IF NEW.chess_ratings IS DISTINCT FROM OLD.chess_ratings THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'chess_ratings',OLD.chess_ratings,NEW.chess_ratings);
 END IF;
 IF NEW.fide_id IS DISTINCT FROM OLD.fide_id THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'fide_id',to_jsonb(OLD.fide_id),to_jsonb(NEW.fide_id));
 END IF;
 IF NEW.fide_federation_code IS DISTINCT FROM OLD.fide_federation_code THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'fide_federation_code',
     to_jsonb(OLD.fide_federation_code),to_jsonb(NEW.fide_federation_code));
 END IF;
 IF NEW.national_federation_preference IS DISTINCT FROM OLD.national_federation_preference THEN
   INSERT INTO public.student_chess_profile_history
    (teacher_id,student_id,field_name,previous_value,next_value)
   VALUES(NEW.teacher_id,NEW.id,'national_federation_preference',
     to_jsonb(OLD.national_federation_preference),to_jsonb(NEW.national_federation_preference));
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER ccp_student_chess_history ON public.students;
CREATE TRIGGER ccp_student_chess_history
 AFTER UPDATE OF strength,strength_mode,chess_goals,chess_ratings,lichess_username,
  chesscom_username,lichess_rating,chesscom_rating,fide_id,fide_federation_code,national_federation_preference ON public.students
 FOR EACH ROW EXECUTE FUNCTION public.ccp_student_chess_history_capture();
-- Invoker rights and explicit owner scope; one statement snapshot of the
-- configured axes and the latest dated observation of each. Exact sum/count
-- are returned as the calculation basis, never persisted as a rounded grade.
CREATE FUNCTION public.ccp_student_strength_summary(p_student_ids uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
 'studentId',s.id,'mode',s.strength_mode,'manualStrength',s.strength,
 'effectiveStrength',CASE WHEN s.strength_mode='manual' THEN s.strength::numeric
  WHEN b.required>0 AND b.assessed=b.required THEN b.total::numeric/b.required ELSE NULL END,
 'assessed',b.assessed,'required',b.required,'sum',b.total,
 'basis',b.basis) ORDER BY s.id),'[]'::jsonb)
 FROM public.students s
 CROSS JOIN LATERAL (
 SELECT count(*)::integer AS required,count(a.id)::integer AS assessed,
 coalesce(sum(a.rating),0)::integer AS total,
 coalesce(jsonb_agg(jsonb_build_object('dimensionId',d.id,'assessmentId',a.id,'rating',a.rating)
 ORDER BY d.sort_order,d.id),'[]'::jsonb) AS basis
 FROM public.skill_dimensions d
 LEFT JOIN LATERAL (
 SELECT x.id,x.rating FROM public.skill_assessments x
 WHERE x.student_id=s.id AND x.dimension_id=d.id
 ORDER BY x.assessed_on DESC,x.created_at DESC,x.id DESC LIMIT 1
 ) a ON true
 WHERE d.teacher_id=s.teacher_id
 ) b
 WHERE s.teacher_id=auth.uid() AND s.id=ANY(p_student_ids)
 AND cardinality(p_student_ids) BETWEEN 1 AND 1000;
$$;
REVOKE ALL ON FUNCTION public.ccp_student_strength_summary(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ccp_student_strength_summary(uuid[]) TO authenticated;
COMMIT;
