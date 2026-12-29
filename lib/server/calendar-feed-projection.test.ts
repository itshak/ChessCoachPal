import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {CanonicalCalendarRow} from "./canonical-calendar-read";
import {feedProjection,mergeFeedLessons,occurrenceIdentity,type FeedProjection} from "./calendar-feed-projection";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const day="2045-01-01",start=day+"T10:00:00Z";
const projected:FeedProjection={occurrences:[{seriesId:id(1),slotId:id(2),on:day,startsAt:start,durationMinutes:60,workplaceId:id(3),timezone:"UTC",projected:true,participants:[{studentId:id(4),name:"Learner"}]}],blocked:[]};
const actual:CanonicalCalendarRow={id:id(5),title:"Lesson",starts_at:day+"T12:00:00Z",duration_minutes:45,updated_at:start,status:"scheduled",workplace_id:id(3),local_timezone:"UTC",slot_id:id(2),source_series_id:id(1),slot_occurrence_date:day,makeup_for_session_id:null,participants:[{studentId:id(4),name:"Learner",attendanceStatus:null,noticeAt:null,updatedAt:null,note:"",cancelReason:""}]};
describe("native calendar feed projection",()=>{
 it("keeps the same UID and uses persisted evidence on materialization or reschedule",()=>{
  const first=mergeFeedLessons(projected,[]),second=mergeFeedLessons(projected,[actual]);
  expect(first).toHaveLength(1);expect(second).toHaveLength(1);
  expect(first[0].id).toBe(second[0].id);
  expect(second[0]).toMatchObject({starts_at:actual.starts_at,duration_minutes:45});
  expect(occurrenceIdentity(null,null,id(5))).toBe(id(5));
 });
 it("suppresses a projection even if its persisted occurrence was cancelled",()=>{
  expect(mergeFeedLessons(projected,[{...actual,status:"cancelled"}])).toEqual([]);
  expect(mergeFeedLessons(projected,[{...actual,participants:[{...actual.participants[0],attendanceStatus:"student_cancelled"}]}])).toEqual([]);
 });
 it("does not publish superseded originals or restore their projection",()=>{
  const result=mergeFeedLessons(projected,[{...actual,status:"superseded"},{...actual,id:id(6),source_series_id:null,slot_occurrence_date:null,slot_id:null}]);
  expect(result).toHaveLength(1);expect(result[0].id).toBe(id(6));
 });
 it("accepts stored GUIDs without relaxing the private-field boundary",async()=>{
  const stored={...projected,occurrences:[{...projected.occurrences[0],seriesId:"60000000-0000-0000-0000-000000000001",slotId:"60000000-0000-0000-0000-000000000001"}]};
  const rpc=vi.fn().mockResolvedValue({data:stored,error:null});
  const db={rpc} as unknown as SupabaseClient;
  expect(await feedProjection(db,"synthetic",true,day,day)).toEqual(stored);
  rpc.mockResolvedValue({data:{...stored,occurrences:[{...stored.occurrences[0],studentSecret:"private"}]},error:null});
  await expect(feedProjection(db,"synthetic",true,day,day)).rejects.toMatchObject({denied:false});
  rpc.mockResolvedValue({data:null,error:{code:"42501",message:"private scope"}});
  await expect(feedProjection(db,"synthetic",true,day,day)).rejects.toMatchObject({denied:true});
 });
 it("passes the original secret to a service-only read and rejects extra private fields",async()=>{
  const rpc=vi.fn().mockResolvedValueOnce({data:projected,error:null}).mockResolvedValueOnce({data:{...projected,occurrences:[{...projected.occurrences[0],meeting_url:"https://private.example.test"}]},error:null});
  const db={rpc} as unknown as SupabaseClient;
  expect(await feedProjection(db,"synthetic",true,day,day)).toEqual(projected);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_feed_projection",{p_secret:"synthetic",p_portal:true,p_from:day,p_to:day});
  await expect(feedProjection(db,"synthetic",true,day,day)).rejects.toThrow("Calendar projection unavailable");
 });
});
