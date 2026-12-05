import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {mergeTeacherCalendar,teacherCalendarProjection,type TeacherProjectedOccurrence} from "./teacher-calendar-projection";
import {calendarDetailHash,calendarDetailId} from "@/components/teacher/schedule/calendar-view";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const on="2045-01-01",at=on+"T10:00:00Z";
const projected:TeacherProjectedOccurrence={seriesId:id(1),slotId:id(2),on,slotRevision:at,startsAt:at,
 durationMinutes:60,workplaceId:id(3),timezone:"UTC",title:"Lesson",projected:true,participants:[{studentId:id(4),name:"Learner"}]};
describe("teacher calendar projection",()=>{
 it("exposes a stable navigation key and explicit booking revision, not a session UUID",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{occurrences:[projected],blocked:[]},error:null});
  const result=await teacherCalendarProjection({rpc} as unknown as SupabaseClient,id(3),on,on);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_preview_calendar",{p_workplace:id(3),p_student:null,p_from:on,p_to:on});
  const row=mergeTeacherCalendar([],result.occurrences)[0];
  expect(row.id).toBe("series-"+id(1)+"-"+on);
  expect(calendarDetailId(calendarDetailHash(row.id))).toBe(row.id);
  expect(row.projection).toEqual({seriesId:id(1),on,slotRevision:at});
  expect(row.participants[0].attendanceStatus).toBeNull();
 });
 it("does not duplicate or resurrect a persisted occurrence, including a cancelled one",()=>{
  const row=mergeTeacherCalendar([],[projected])[0];
  const saved={...row,id:id(5),projection:undefined,status:"cancelled" as const};
  expect(mergeTeacherCalendar([saved],[projected])).toEqual([saved]);
  expect(mergeTeacherCalendar([],[projected,projected])).toHaveLength(1);
 });
 it("accepts stored PostgreSQL UUIDs without RFC version bits but rejects malformed identifiers",async()=>{
  const stored={...projected,seriesId:"60000000-0000-0000-0000-000000000001",slotId:"60000000-0000-0000-0000-000000000001",participants:[{studentId:"10000000-0000-0000-0000-000000000001",name:"Synthetic learner"}]};
  const rpc=vi.fn().mockResolvedValue({data:{occurrences:[stored],blocked:[{seriesId:stored.seriesId,on,reason:"Reviewed unavailable occurrence"}]},error:null});
  const db={rpc} as unknown as SupabaseClient;
  expect((await teacherCalendarProjection(db,null,on,on)).occurrences).toEqual([stored]);
  rpc.mockResolvedValue({data:{occurrences:[{...stored,slotId:"not-an-id"}],blocked:[]},error:null});
  await expect(teacherCalendarProjection(db,null,on,on)).rejects.toThrow();
 });
 it("requires a valid revision in the projection response",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{occurrences:[{...projected,slotRevision:null}],blocked:[]},error:null});
  await expect(teacherCalendarProjection({rpc} as unknown as SupabaseClient,id(3),on,on)).rejects.toThrow();
 });
});
