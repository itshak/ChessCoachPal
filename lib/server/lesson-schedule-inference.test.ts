import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {TeacherProjectedOccurrence} from "./teacher-calendar-projection";
import type {CanonicalCalendarRow} from "./canonical-calendar-read";
const actual=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/server/canonical-calendar-read",()=>({canonicalCalendarWindow:actual}));
import {inferOwnedWeeklyLessonTime,lessonIntervalConflicts} from "./lesson-schedule-inference";
import {mergeTeacherCalendar} from "./teacher-calendar-projection";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const teacher=id(1),workplace={id:id(2),timezone:"UTC"},on="2045-01-01",at=on+"T10:00:00Z";
const projected:TeacherProjectedOccurrence={seriesId:id(3),slotId:id(3),on,slotRevision:at,startsAt:at,
 durationMinutes:60,workplaceId:workplace.id,timezone:"UTC",title:"Group lesson",projected:true,
 participants:[{studentId:id(4),name:"A"},{studentId:id(5),name:"B"}]};
const roster=[id(4),id(5)];
function database(rows:TeacherProjectedOccurrence[],saved:CanonicalCalendarRow[]=[]){
 actual.mockReset().mockResolvedValue(saved);
 const rpc=vi.fn().mockResolvedValue({data:{occurrences:rows,blocked:[]},error:null});
 const q={select:()=>q,eq:()=>q,neq:()=>q,gte:()=>q,lt:()=>q,order:()=>q,range:async()=>({data:[],error:null})};
 return {db:{rpc,from:()=>q} as unknown as SupabaseClient,rpc};
}
describe("canonical capture booking review",()=>{
 it("matches exact full roster once without creating or returning a duplicate ad-hoc candidate",async()=>{
  const {db,rpc}=database([projected]);
  const review=await inferOwnedWeeklyLessonTime(db,teacher,workplace,on,roster);
  expect(review.issues[0].code).toBe("SCHEDULE_CONFLICT");
  expect(review.timing?.existingBooking).toMatchObject({studentIds:roster,occurrence:{seriesId:id(3),on,slotRevision:at},calendarPath:"/schedule?week="+on+"&view=day#calendar-detail-series-"+id(3)+"-"+on});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_preview_calendar",{p_workplace:workplace.id,p_student:null,p_from:on,p_to:on});
 });
 it("rejects partial rosters and multiple matching bookings rather than guessing",async()=>{
  const partial=database([projected]);
  expect(await inferOwnedWeeklyLessonTime(partial.db,teacher,workplace,on,[id(4)])).toMatchObject({timing:null,issues:[{code:"TIME_AMBIGUOUS"}]});
  const multiple=database([projected,{...projected,seriesId:id(6),slotId:id(6),startsAt:on+"T12:00:00Z"}]);
  expect(await inferOwnedWeeklyLessonTime(multiple.db,teacher,workplace,on,roster)).toMatchObject({timing:null,issues:[{code:"TIME_AMBIGUOUS"}]});
 });
 it("prefers a saved recurrence over its projection, including a cancellation",async()=>{
  const row=mergeTeacherCalendar([],[projected])[0];
  const saved={...row,id:id(7),projection:undefined,status:"cancelled" as const};
  const {db}=database([projected],[saved]);
  expect(await inferOwnedWeeklyLessonTime(db,teacher,workplace,on,roster)).toMatchObject({timing:{existingBooking:{id:id(7),occurrence:null,status:"cancelled"}},issues:[{code:"SCHEDULE_CONFLICT"}]});
 });
 it("does not rediscover an original combined booking as a live lesson",async()=>{
  const row=mergeTeacherCalendar([],[projected])[0];
  const old={...row,id:id(7),projection:undefined,status:"superseded" as const};
  expect(mergeTeacherCalendar([old],[projected])).toEqual([]);
 });
 it("blocks explicit creation in a projected instructor interval but not adjacent times",async()=>{
  const {db}=database([projected]);
  const timing={startsAt:at,durationMinutes:30,timeSource:"explicit" as const,slotIds:[]};
  expect(await lessonIntervalConflicts(db,teacher,timing)).toMatchObject([{code:"SCHEDULE_CONFLICT"}]);
  expect(await lessonIntervalConflicts(db,teacher,{...timing,startsAt:on+"T11:00:00Z"})).toEqual([]);
 });
});
