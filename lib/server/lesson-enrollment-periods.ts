import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";

export class LessonTimingError extends Error {
  constructor(public code:string,message:string){super(message);}
}

type Period={
  student_id:string;workplace_id:string;starts_on:string|null;ends_on:string|null;
};

export async function lessonEnrollmentPeriods(db:SupabaseClient,teacherId:string,
  studentIds:string[],workplaceId?:string){
  const periods:Period[]=[];
  const batch=250;
  for(let offset=0;offset<20000;offset+=batch){
    let query=db.from("workplace_enrollments")
      .select("student_id,workplace_id,starts_on,ends_on")
      .eq("teacher_id",teacherId).in("student_id",studentIds).is("cancelled_at",null);
    if(workplaceId)query=query.eq("workplace_id",workplaceId);
    // Period identity is the unique tie breaker for historical rows.
    const {data,error}=await query.order("id").range(offset,offset+batch-1);
    if(error||!data)throw new LessonTimingError("ENROLLMENTS_UNAVAILABLE",
      "Cannot verify workplace enrollment safely");
    periods.push(...data as Period[]);
    if(data.length<batch)return periods;
  }
  throw new LessonTimingError("ENROLLMENTS_LIMIT",
    "Too many enrollment periods for an unambiguous preview");
}

export function effectiveLessonWorkplaces(periods:Period[],studentId:string,date?:string){
  return new Set(periods.filter(period=>period.student_id===studentId&&
    (date===undefined||((period.starts_on===null||period.starts_on<=date)&&
    (period.ends_on===null||period.ends_on>=date)))).map(period=>period.workplace_id));
}
