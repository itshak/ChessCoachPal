import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import type {CanonicalCalendarRow} from "./canonical-calendar-read";
import type {FeedLesson} from "@/lib/calendar-feed";
// Stored PostgreSQL UUIDs need not carry RFC variant/version bits.
const storedId=z.guid();
const projection=z.object({
 occurrences:z.array(z.object({seriesId:storedId,slotId:storedId,on:z.iso.date(),startsAt:z.iso.datetime({offset:true}),
  durationMinutes:z.number().int().min(15).max(480),workplaceId:storedId,timezone:z.string(),projected:z.literal(true),
  participants:z.array(z.object({studentId:storedId,name:z.string()}).strict()).min(1)}).strict()).max(5000),
 blocked:z.array(z.object({seriesId:storedId,on:z.iso.date(),reason:z.string()}).strict()).max(5000),
}).strict();
export type FeedProjection=z.infer<typeof projection>;
export function occurrenceIdentity(seriesId:string|null,on:string|null,sessionId:string){
 return seriesId&&on?"series-"+seriesId+"-"+on:sessionId;
}
export class CalendarFeedUnavailable extends Error{
 constructor(public readonly denied:boolean){super("Calendar projection unavailable");}
}
export async function feedProjection(db:SupabaseClient,secret:string,portal:boolean,from:string,to:string):Promise<FeedProjection>{
 const {data,error}=await db.rpc("ccp_coaching_feed_projection",{p_secret:secret,p_portal:portal,p_from:from,p_to:to});
 if(error)throw new CalendarFeedUnavailable(error.code==="42501");
 const parsed=projection.safeParse(data);
 if(!parsed.success)throw new CalendarFeedUnavailable(false);
 return parsed.data;
}
/** A persisted row (including a cancellation) supersedes projected intent.
 * Same stable series/date identity before and after materialization. */
export function mergeFeedLessons(projected:FeedProjection,actual:CanonicalCalendarRow[]):FeedLesson[]{
 const byId=new Map<string,FeedLesson>();
 for(const p of projected.occurrences){
  const id=occurrenceIdentity(p.seriesId,p.on,p.slotId);
  if(byId.has(id))throw new Error("Overlapping calendar projection");
  byId.set(id,{id,starts_at:p.startsAt,duration_minutes:p.durationMinutes,studentName:p.participants.map(x=>x.name).join(", ")});
 }
 for(const s of actual){
  const id=occurrenceIdentity(s.source_series_id,s.slot_occurrence_date,s.id);
  byId.delete(id);
  const active=s.participants.filter(p=>p.attendanceStatus!=="teacher_cancelled"&&p.attendanceStatus!=="student_cancelled");
  if(s.status==="cancelled"||s.status==="superseded"||!active.length)continue;
  byId.set(id,{id,starts_at:s.starts_at,duration_minutes:s.duration_minutes,studentName:active.map(p=>p.name).join(", ")});
 }
 return [...byId.values()].sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));
}
