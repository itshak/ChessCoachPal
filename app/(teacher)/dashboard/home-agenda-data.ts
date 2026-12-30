import type {SupabaseClient} from "@supabase/supabase-js";
import {sessionsList,workplacesList} from "@/lib/server/coach-service";
import {teacherDashboardPageModel,teacherDashboardSummary} from "@/lib/server/teacher-overview-service";
import {addDays,isDateString,toLocalDateString} from "@/lib/schedule";
import {teacherCalendarProjection,mergeTeacherCalendar} from "@/lib/server/teacher-calendar-projection";
import {agendaDates,agendaWindowComplete,discoverHome,type AgendaDay,type AgendaRow} from "./home-agenda";

type Daily=NonNullable<Awaited<ReturnType<typeof teacherDashboardPageModel>>["daily"]>;

export async function loadHomeAgenda(db:SupabaseClient,teacherId:string,workplaceId:string|null,daily:Daily,rawStart:unknown,now:Date,nextScheduled:Awaited<ReturnType<typeof teacherDashboardPageModel>>["nextScheduled"]){
 const today=daily.date;
 const start=typeof rawStart==="string"&&isDateString(rawStart)&&rawStart>=today&&rawStart<="9998-12-24"?rawStart:today;
 const horizon=addDays(today,56);
 const [discovery,venues,recurrence,requestedRecurrence]=await Promise.all([
  sessionsList(db,teacherId,workplaceId).catch(()=>null),
  workplacesList(db,teacherId).catch(()=>null),
  teacherCalendarProjection(db,workplaceId,addDays(today,-1),horizon).catch(()=>null),
  start>addDays(horizon,-7)?teacherCalendarProjection(db,workplaceId,addDays(start,-1),addDays(start,7)).catch(()=>null):Promise.resolve(null),
 ]);
 const workplaceNames=Object.fromEntries((venues??[]).map(venue=>[venue.id,venue.name]));
 const projection=discoverHome(discovery,now,daily.timeZone,start);
 if(!projection.futureComplete){
  // A full descending discovery page may omit earlier future sessions.
  // Reuse the existing MCP-backed daily read instead of guessing its boundary.
  const readDay=async(date:string):Promise<AgendaDay>=>{
   try{
    if(date===daily.date)return {date,status:"ready",rows:daily.sessions,nextAfter:daily.nextUpcomingAfter};
    const result=await teacherDashboardSummary(db,teacherId,workplaceId,date);
    if("daily" in result&&result.daily)return {date,status:"ready",rows:result.daily.sessions,nextAfter:result.daily.nextUpcomingAfter};
   }catch{/* The date remains explicitly unavailable. */}
   return {date,status:"unavailable",rows:[]};
  };
  projection.days=await Promise.all(agendaDates(start).map(readDay));

 }
 // The exact projected identity is never treated as a persisted session.
 const convert=(rows:NonNullable<typeof recurrence>["occurrences"]):AgendaRow[]=>
  mergeTeacherCalendar([],rows).filter(row=>Date.parse(row.starts_at)>=now.getTime()).map(row=>({
   id:row.id,title:row.title,starts_at:row.starts_at,duration_minutes:row.duration_minutes,
   learnerNames:row.participants.map(person=>person.name),
   workplace_id:row.workplace_id,sessionTimeZone:row.local_timezone,status:"scheduled",projection:row.projection}));
 const future=convert(recurrence?.occurrences??[]);
 const agenda=convert((start>addDays(horizon,-7)?requestedRecurrence:recurrence)?.occurrences??[]);
 for(const day of projection.days){
  const added=agenda.filter(row=>toLocalDateString(new Date(row.starts_at),daily.timeZone)===day.date);
  day.rows=[...day.rows,...added].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
  if(!(start>addDays(horizon,-7)?requestedRecurrence:recurrence))day.status="unavailable";
 }
 const actualNext:AgendaRow|null=nextScheduled.status==="ready"?nextScheduled.lesson:projection.next;
 const next:AgendaRow|null=[...future,...(actualNext?[actualNext]:[])].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id))[0]??null;
 const completeProjection=!!recurrence&&!recurrence.blocked.length;
 const windowProjection=start>addDays(horizon,-7)?requestedRecurrence:recurrence;
 const windowComplete=agendaWindowComplete(projection.days,!!windowProjection,windowProjection?.blocked.length??0);
 return {...projection,next,windowComplete,nextVerified:completeProjection&&!!next&&Date.parse(next.starts_at)<Date.parse(horizon+"T00:00:00Z")&&(nextScheduled.status==="ready"||projection.futureComplete),
  futureComplete:projection.futureComplete&&completeProjection,start,today,end:addDays(start,6),timeZone:daily.timeZone,workplaceNames};
}
export type HomeAgendaModel=Awaited<ReturnType<typeof loadHomeAgenda>>;
