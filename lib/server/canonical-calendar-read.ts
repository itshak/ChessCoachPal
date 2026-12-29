import type {Tables,CompositeTypes} from "@/lib/supabase/successor-database.generated";
import type {SupabaseClient} from "@supabase/supabase-js";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {toLocalDateString,addDays} from "@/lib/schedule";

type Db=SupabaseClient;
type Location=CompositeTypes<"coaching_location">;
type Session=Pick<Tables<"teaching_sessions">,"id"|"title"|"starts_at"|"duration_minutes"|"updated_at"|"status"|"workplace_id"|"local_timezone"|"slot_id"|"source_series_id"|"slot_occurrence_date"|"planned_location"|"actual_starts_at"|"actual_duration_minutes"|"actual_location"|"actual_start_origin"|"actual_duration_origin"|"actual_location_origin"|"planned_location_source"|"planned_duration_source"|"makeup_for_session_id">;
export type CanonicalCalendarRow=Omit<Session,"planned_location"|"actual_location"|"actual_start_origin"|"actual_duration_origin"|"actual_location_origin"|"planned_location_source"|"planned_duration_source"|"actual_starts_at"|"actual_duration_minutes"> & {
 planned_location?:Location;actual_location?:Location|null;
 actual_starts_at?:string|null;actual_duration_minutes?:number|null;
 actual_start_origin?:Session["actual_start_origin"];actual_duration_origin?:Session["actual_duration_origin"];actual_location_origin?:Session["actual_location_origin"];
 planned_location_source?:Session["planned_location_source"];planned_duration_source?:Session["planned_duration_source"];
 /** Present only for read-only recurrence intent. id is then a series/date
  * UI key, not a teaching_sessions UUID. Never use it in session RPCs. */
 projection?:{seriesId:string;on:string;slotRevision:string};
 instructor_outcome?:"unknown"|"worked"|"available"|"not_performed";
 instructor_outcome_note?:string;financial_service_date_basis?:"planned"|"actual"|null;
 participants:{studentId:string;name:string;isGroupGuest?:boolean;attendanceStatus:string|null;
  noticeAt:string|null;updatedAt:string|null;note:string;cancelReason:string}[];
};
type InstructorEvidence=Pick<CanonicalCalendarRow,"instructor_outcome"|"instructor_outcome_note"|"financial_service_date_basis">;
type Person={session_id:string;student_id:string;is_group_guest?:boolean};
type Mark={session_id:string;student_id:string;status:string;notice_at:string|null;updated_at:string;note:string;cancel_reason:string};
const PAGE=500;
async function pages<T>(
 fn:(offset:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null;count?:number|null}>,
 context:string,max=20000,strict=false
){
 const out:T[]=[];
 let expectedCount:number|undefined;
 for(let offset=0;;offset+=PAGE){
  const {data,error,count}=await fn(offset);
  if(error)throw new Error("Unable to read "+context+": "+error.message);
  if(strict){
   if(count===null||count===undefined||(expectedCount!==undefined&&count!==expectedCount)||
      data?.length!==Math.min(PAGE,count-offset))
    throw new Error("Incomplete "+context);
   expectedCount=count;
  }
  out.push(...(data??[]));
  if(out.length>max)throw new RangeError(context+" exceeds safe pagination size");
  if((data?.length??0)<PAGE||(strict&&out.length===count))break;
 }
 return out;
}
/** Load a bounded local-date window from only the canonical actual
 * session table. Roster is frozen; never derive historic group membership.
 * Both token-bound calendar feeds and teacher pages call this reader.
 */
export async function canonicalCalendarWindow(
 db:Db,teacherId:string,from:string,to:string,
 timezone:string,studentIds?:string[],workplaceTimezones?:Readonly<Record<string,string>>,
 options?:{strictWorkplaceId:string}
):Promise<CanonicalCalendarRow[]>{
 if(from>to||!Number.isFinite(Date.parse(from+"T00:00:00Z"))||
   !Number.isFinite(Date.parse(to+"T00:00:00Z")))
  throw new RangeError("Invalid calendar window");
 if((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000>366)
  throw new RangeError("Calendar window exceeds one year");
 if(studentIds?.length===0)return [];
 const earliest=addDays(from,-2)+"T00:00:00Z";
 const latest=addDays(to,3)+"T00:00:00Z";
 const exact=options?{count:"exact" as const}:undefined;
 const exposeGuestOrigin=workspaceSchemaCandidateEnabled()&&!studentIds&&!options;
 const sessions=await pages<Session & InstructorEvidence>(offset=>{
  let q=db.from("teaching_sessions")
   .select("id,title,starts_at,duration_minutes,updated_at,status,workplace_id,local_timezone,slot_id,source_series_id,slot_occurrence_date,planned_location,actual_starts_at,actual_duration_minutes,actual_location,actual_start_origin,actual_duration_origin,actual_location_origin,planned_location_source,planned_duration_source,makeup_for_session_id,instructor_outcome,instructor_outcome_note,financial_service_date_basis",exact)
   .eq("teacher_id",teacherId).gte("starts_at",earliest).lt("starts_at",latest);
  if(options)q=q.eq("workplace_id",options.strictWorkplaceId);
  return q.order("starts_at").order("id").range(offset,offset+PAGE-1);
 },"canonical calendar sessions",20000,Boolean(options));
 if(!sessions.length)return [];
 const ids=sessions.map(x=>x.id);
 const people:Person[]=[],marks:Mark[]=[];
 for(let i=0;i<ids.length;i+=60){
  const chunk=ids.slice(i,i+60);
  const [roster,decisions]=await Promise.all([
   pages<Person>(offset=>(exposeGuestOrigin?db.from("session_participants").select("session_id,student_id,is_group_guest",exact):db.from("session_participants").select("session_id,student_id",exact)).eq("teacher_id",teacherId)
    .in("session_id",chunk).order("session_id").order("student_id")
    .range(offset,offset+PAGE-1),"canonical calendar frozen roster",20000,Boolean(options)),
   pages<Mark>(offset=>db.from("session_attendance")
    .select("session_id,student_id,status,notice_at,updated_at,note,cancel_reason",exact)
    .eq("teacher_id",teacherId).in("session_id",chunk)
    .order("session_id").order("student_id").range(offset,offset+PAGE-1),
    "canonical attendance calendar"),
  ]);
  people.push(...roster);marks.push(...decisions);
 }
 const wanted=studentIds?new Set(studentIds):null;
 const visible=people.filter(x=>!wanted||wanted.has(x.student_id));
 const idSet=[...new Set(visible.map(x=>x.student_id))];
 const names=new Map<string,string>();
 for(let i=0;i<idSet.length;i+=100){
  const {data,error}=await db.from("students")
   .select("id,name").eq("teacher_id",teacherId)
   .in("id",idSet.slice(i,i+100));
  if(error)throw new Error("Unable to read calendar student names");
  for(const r of data??[])names.set(r.id,r.name);
 }
 const marksByKey=new Map(marks.map(x=>[
  x.session_id+":"+x.student_id,x,
 ]));
 const peopleBySession=new Map<string,CanonicalCalendarRow["participants"]>();
 for(const p of visible){
  const x=marksByKey.get(p.session_id+":"+p.student_id);
  const group=peopleBySession.get(p.session_id)??[];
  group.push({studentId:p.student_id,name:names.get(p.student_id)??"Student",...(exposeGuestOrigin?{isGroupGuest:p.is_group_guest===true}:{}),
   attendanceStatus:x?.status??null,noticeAt:x?.notice_at??null,
   updatedAt:x?.updated_at??null,note:x?.note??"",cancelReason:x?.cancel_reason??""});
  peopleBySession.set(p.session_id,group);
 }
 return sessions.filter(s=>{
  const localDate=toLocalDateString(new Date(s.starts_at),s.local_timezone||workplaceTimezones?.[s.workplace_id]||timezone);
  return from<=localDate&&localDate<=to&&peopleBySession.has(s.id)&&(!(studentIds||options)||s.status!=="superseded");
 }).map(s=>{
  const {planned_location,actual_location,actual_starts_at,actual_duration_minutes,actual_start_origin,actual_duration_origin,actual_location_origin,planned_location_source,planned_duration_source,instructor_outcome,instructor_outcome_note,financial_service_date_basis,...row}=s;
  // Scoped calendar feeds never receive private location addresses or meeting URLs.
  return {...row,...(!studentIds?{planned_location,actual_location,actual_starts_at,actual_duration_minutes,actual_start_origin,actual_duration_origin,actual_location_origin,planned_location_source,planned_duration_source,instructor_outcome,instructor_outcome_note,financial_service_date_basis}:{}),participants:peopleBySession.get(s.id)!};
 });
}
