import type {SupabaseClient} from "@supabase/supabase-js";
import {toLocalDateString} from "@/lib/schedule";

/** Evaluate date-only memberships in the owned workplace's local calendar. */
export async function workplaceRosterDate(db:SupabaseClient,teacherId:string,workplaceId:string){
  const {data,error}=await db.from("workplaces").select("timezone")
    .eq("teacher_id",teacherId).eq("id",workplaceId).maybeSingle();
  if(error)throw new Error("WORKPLACE_STUDENT_SCOPE_UNAVAILABLE");
  return data?toLocalDateString(new Date(),data.timezone):null;
}

/**
 * Return the set of current students assigned to a specific owned workplace.
 * This is a VIEW/FILTER, never authorization: teachers remain owners of their
 * complete histories, and a student in two workplaces has one canonical ID.
 * Historical lesson attribution stays on the session itself.
 */
export async function workplaceCurrentStudentIds(db:SupabaseClient,
  teacherId:string,workplaceId:string):Promise<Set<string>> {
  const result=new Set<string>();
  const pageSize=500,maxRows=20000;
  const today=await workplaceRosterDate(db,teacherId,workplaceId);
  if(!today)throw new Error("WORKPLACE_STUDENT_SCOPE_UNAVAILABLE");
  for(let offset=0;offset<=maxRows;offset+=pageSize){
    const {data,error}=await db.from("workplace_enrollments")
      .select("id,student_id").eq("teacher_id",teacherId)
      .eq("workplace_id",workplaceId).is("cancelled_at",null)
      .or(`starts_on.is.null,starts_on.lte.${today}`)
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .order("id").range(offset,offset+pageSize-1);
    if(error)throw new Error("WORKPLACE_STUDENT_SCOPE_UNAVAILABLE");
    if(offset+(data?.length??0)>maxRows)
      throw new Error("WORKPLACE_STUDENT_SCOPE_TOO_LARGE");
    const studentIds=[...new Set((data??[]).map(x=>x.student_id))];
    if(studentIds.length){
      const {data:active,error:studentError}=await db.from("students")
        .select("id").eq("teacher_id",teacherId).is("archived_at",null)
        .in("id",studentIds);
      if(studentError)throw new Error("WORKPLACE_STUDENT_SCOPE_UNAVAILABLE");
      for(const student of active??[])result.add(student.id);
    }
    if((data?.length??0)<pageSize)break;
  }
  return result;
}

/** Current venue choices for one owned active learner. Keep the same civil
 * interval semantics as the canonical enrollment writer, roster and portal
 * authorization. Historical assignments remain readable outside this filter. */
export async function studentCurrentWorkplaces(db:SupabaseClient,
 teacherId:string,studentId:string,now=new Date()):Promise<{id:string;name:string}[]>{
 const {data:student,error:studentError}=await db.from("students")
  .select("id").eq("teacher_id",teacherId).eq("id",studentId).is("archived_at",null).maybeSingle();
 if(studentError)throw new Error("WORKPLACE_STUDENT_SCOPE_UNAVAILABLE");
 if(!student)return [];
 const venues=new Map<string,{id:string;name:string;today:string}>();
 const pageSize=500,maxRows=20000;
 for(let offset=0;;offset+=pageSize){
  const {data,error}=await db.from("workplaces").select("id,name,timezone")
   .eq("teacher_id",teacherId).is("archived_at",null).order("id").range(offset,offset+pageSize-1);
  if(error)throw new Error("WORKPLACE_STUDENT_SCOPE_UNAVAILABLE");
  if(offset+(data?.length??0)>maxRows)throw new Error("WORKPLACE_STUDENT_SCOPE_TOO_LARGE");
  for(const row of data??[])venues.set(row.id,{id:row.id,name:row.name,today:toLocalDateString(now,row.timezone)});
  if((data?.length??0)<pageSize)break;
 }
 const current=new Map<string,{id:string;name:string}>();
 for(let offset=0;venues.size>0;offset+=pageSize){
  const {data,error}=await db.from("workplace_enrollments").select("id,workplace_id,starts_on,ends_on")
   .eq("teacher_id",teacherId).eq("student_id",studentId).is("cancelled_at",null)
   .order("id").range(offset,offset+pageSize-1);
  if(error)throw new Error("WORKPLACE_STUDENT_SCOPE_UNAVAILABLE");
  if(offset+(data?.length??0)>maxRows)throw new Error("WORKPLACE_STUDENT_SCOPE_TOO_LARGE");
  for(const row of data??[]){
   const venue=venues.get(row.workplace_id);
   if(venue&&(!row.starts_on||row.starts_on<=venue.today)&&(!row.ends_on||row.ends_on>=venue.today)){
    current.set(venue.id,{id:venue.id,name:venue.name});venues.delete(venue.id);
   }
  }
  if((data?.length??0)<pageSize)break;
 }
 return [...current.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
