-- INACTIVE construction input; apply only after student-journal.sql on a disposable candidate.
-- Legacy receipt payloads/results are preserved verbatim. Scale-tagged new requests
-- cannot replay a legacy receipt (same UUID is a conflict, never another write).
BEGIN;
ALTER TABLE public.skill_assessments ADD COLUMN original_rating integer;
ALTER TABLE public.skill_assessments ADD COLUMN recorded_scale smallint NOT NULL DEFAULT 10;
ALTER TABLE public.skill_assessments DROP CONSTRAINT skill_assessments_rating_check;
UPDATE public.skill_assessments
 SET original_rating=rating,recorded_scale=5,rating=round(1+(rating-1)*9::numeric/4)::integer;
ALTER TABLE public.skill_assessments ADD CONSTRAINT skill_assessments_rating_check CHECK (rating BETWEEN 1 AND 10);
ALTER TABLE public.skill_assessments ADD CONSTRAINT skill_assessments_scale_provenance_check CHECK (
 (recorded_scale=10 AND original_rating IS NULL) OR
 (recorded_scale=5 AND original_rating IS NOT NULL AND original_rating BETWEEN 1 AND 5
  AND rating=round(1+(original_rating-1)*9::numeric/4)::integer)
);
-- The canonical authenticated RPC is the sole ordinary append path.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.skill_assessments FROM authenticated;
DROP POLICY skill_assessments_teacher ON public.skill_assessments;
CREATE POLICY skill_assessments_teacher ON public.skill_assessments FOR SELECT TO authenticated
 USING (EXISTS(SELECT 1 FROM public.students s WHERE s.id=student_id AND s.teacher_id=(SELECT auth.uid()))
 AND EXISTS(SELECT 1 FROM public.skill_dimensions d WHERE d.id=dimension_id AND d.teacher_id=(SELECT auth.uid())));
CREATE OR REPLACE FUNCTION public.ccp_skill_assessments_record(
  p_student_id uuid,p_assessed_on date,p_ratings jsonb,p_request_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_teacher uuid:=auth.uid();
  v_payload jsonb;
  v_old_payload jsonb;v_old_result jsonb;
  v_item jsonb;v_dimension uuid;v_rating integer;v_note text;
  v_dimensions uuid[]:='{}'::uuid[];
  v_locked_count integer;v_record jsonb;
  v_result jsonb:='[]'::jsonb;
BEGIN
  IF v_teacher IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501';
  END IF;
  IF p_student_id IS NULL OR p_assessed_on IS NULL OR p_request_id IS NULL OR
     jsonb_typeof(p_ratings) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'INVALID_ASSESSMENT' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_ratings) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'INVALID_ASSESSMENT_COUNT' USING ERRCODE='22023';
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_ratings) AS item
             WHERE item->'scale' IS DISTINCT FROM '10'::jsonb) THEN
    RAISE EXCEPTION 'EXPLICIT_SKILL_SCALE_REQUIRED' USING ERRCODE='22023';
  END IF;

  -- Do not include today's date in the immutable request payload. An exact
  -- retry after teacher-local midnight must return the original dated rows.
  v_payload:=jsonb_build_object('studentId',p_student_id,'ratings',p_ratings);
  PERFORM pg_advisory_xact_lock(hashtextextended(
    v_teacher::text||':skill-round:'||p_request_id::text,0));
  SELECT payload,result INTO v_old_payload,v_old_result
    FROM public.skill_assessment_write_receipts
    WHERE teacher_id=v_teacher AND idempotency_key=p_request_id;
  IF FOUND THEN
    IF v_old_payload IS DISTINCT FROM v_payload THEN
      RAISE EXCEPTION 'SKILL_REQUEST_CONFLICT' USING ERRCODE='23505';
    END IF;
    RETURN v_old_result;
  END IF;

  PERFORM 1 FROM public.students
    WHERE id=p_student_id AND teacher_id=v_teacher FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'STUDENT_NOT_FOUND' USING ERRCODE='42501';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_ratings) LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' OR
       jsonb_typeof(v_item->'dimensionId') IS DISTINCT FROM 'string' OR
       jsonb_typeof(v_item->'rating') IS DISTINCT FROM 'number' OR
       v_item->'scale' IS DISTINCT FROM '10'::jsonb OR
       (v_item->>'rating')::numeric <> trunc((v_item->>'rating')::numeric) OR
       COALESCE(jsonb_typeof(v_item->'note'),'null') NOT IN ('string','null') THEN
      RAISE EXCEPTION 'INVALID_ASSESSMENT' USING ERRCODE='22023';
    END IF;
    v_dimension:=(v_item->>'dimensionId')::uuid;
    v_rating:=(v_item->>'rating')::integer;
    v_note:=nullif(btrim(v_item->>'note'),'');
    IF v_dimension IS NULL OR v_rating NOT BETWEEN 1 AND 10 OR
       length(v_note)>2000 OR v_dimension=ANY(v_dimensions) THEN
      RAISE EXCEPTION 'INVALID_ASSESSMENT_VALUE' USING ERRCODE='22023';
    END IF;
    v_dimensions:=array_append(v_dimensions,v_dimension);
  END LOOP;

  -- Lock the referenced dimensions before inserting to prevent concurrent
  -- deletion between owner check and the historical rating write.
  SELECT count(*) INTO v_locked_count FROM (
    SELECT id FROM public.skill_dimensions
      WHERE teacher_id=v_teacher AND id=ANY(v_dimensions)
      FOR KEY SHARE
  ) AS owned;
  IF v_locked_count<>jsonb_array_length(p_ratings) THEN
    RAISE EXCEPTION 'SKILL_DIMENSION_NOT_FOUND' USING ERRCODE='42501';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_ratings) LOOP
    v_dimension:=(v_item->>'dimensionId')::uuid;
    v_rating:=(v_item->>'rating')::integer;
    v_note:=nullif(btrim(v_item->>'note'),'');
    INSERT INTO public.skill_assessments(student_id,dimension_id,rating,note,assessed_on)
      VALUES(p_student_id,v_dimension,v_rating,v_note,p_assessed_on)
      RETURNING jsonb_build_object(
        'id',id,'dimension_id',dimension_id,'rating',rating,
        'note',note,'assessed_on',assessed_on,'created_at',created_at,
        'original_rating',original_rating,'recorded_scale',recorded_scale
      ) INTO v_record;
    v_result:=v_result||jsonb_build_array(v_record);
  END LOOP;

  INSERT INTO public.skill_assessment_write_receipts(
    teacher_id,idempotency_key,student_id,payload,result
  ) VALUES(v_teacher,p_request_id,p_student_id,v_payload,v_result);
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.ccp_skill_assessments_record(uuid,date,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ccp_skill_assessments_record(uuid,date,jsonb,uuid) TO authenticated;
COMMIT;
