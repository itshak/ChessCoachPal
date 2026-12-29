import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import type {CanonicalCalendarRow} from "./canonical-calendar-read";
import {occurrenceIdentity} from "./calendar-feed-projection";
import {coachingSuccessorCall} from "./coaching-successor-service";

// Database UUID columns also permit historical/synthetic UUID bit patterns.
// This read-only projection parses stored identifiers, not incoming writes.
const storedId=z.guid();
const occurrence=z.object({
 seriesId:storedId,slotId:storedId,on:z.iso.date(),slotRevision:z.iso.datetime({offset:true}),
 startsAt:z.iso.datetime({offset:true}),durationMinutes:z.number().int().min(15).max(480),
 workplaceId:storedId,timezone:z.string(),title:z.string(),projected:z.literal(true),
 participants:z.array(z.object({studentId:storedId,name:z.string()}).strict()).min(1),
}).strict();
const result=z.object({
 occurrences:z.array(occurrence).max(5000),
 blocked:z.array(z.object({seriesId:storedId,on:z.iso.date(),reason:z.string()}).strict()).max(5000),
}).strict();
export type TeacherProjectedOccurrence=z.infer<typeof occurrence>;
export async function teacherCalendarProjection(db:SupabaseClient,workplaceId:string|null,from:string,to:string){
 return result.parse(await coachingSuccessorCall(db,"calendar.preview",{workplaceId,studentId:null,from,to}));
}
export function mergeTeacherCalendar(actual:CanonicalCalendarRow[],projected:TeacherProjectedOccurrence[]):CanonicalCalendarRow[]{
 const seen=new Set(actual.map(s=>occurrenceIdentity(s.source_series_id,s.slot_occurrence_date,s.id)));
 const rows=actual.filter(s=>s.status!=="superseded");
 for(const p of projected){
  const key=occurrenceIdentity(p.seriesId,p.on,p.slotId);
  // An actual row (even a cancellation) supersedes projection. The two
  // reads may race with an explicit booking; never display two lessons.
  if(seen.has(key))continue;
  seen.add(key);
  rows.push({id:key,title:p.title,starts_at:p.startsAt,duration_minutes:p.durationMinutes,
   updated_at:p.slotRevision,status:"scheduled",workplace_id:p.workplaceId,local_timezone:p.timezone,
   slot_id:p.slotId,source_series_id:p.seriesId,slot_occurrence_date:p.on,makeup_for_session_id:null,
   projection:{seriesId:p.seriesId,on:p.on,slotRevision:p.slotRevision},
   participants:p.participants.map(x=>({...x,attendanceStatus:null,noticeAt:null,updatedAt:null,note:"",cancelReason:""}))});
 }
 return rows.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
}
