import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {materializeCanonicalSessions} from "./canonical-calendar-service";
const day="2027-01-03",teacher="00000000-0000-4000-8000-000000000001";
const id=(i:number)=>"00000000-0000-4000-8000-"+String(i+10).padStart(12,"0");
function fixture(opts:{count?:number;failTable?:string;failPage?:boolean;failRpc?:boolean;end?:string;occupied?:boolean}={}){
 const tables:Record<string,Record<string,unknown>[]>={
 lesson_slots:Array.from({length:opts.count??501},(_,i)=>({id:id(i),series_id:id(i),teacher_id:teacher,active:true,day_of_week:0,start_date:day,end_date:opts.end??day,updated_at:"2027-01-01T00:00:00Z"})),
 teaching_sessions:opts.occupied?[{source_series_id:id(0),slot_occurrence_date:day}]:[],
 slot_occurrence_exceptions:opts.occupied?[{series_id:id(1),original_occurrence_on:day}]:[],
 };
 const pages:Record<string,number[]>={lesson_slots:[],teaching_sessions:[],slot_occurrence_exceptions:[]};
 const rpc=vi.fn(async(_name:string,_args:unknown)=>({data:opts.failRpc?null:{session:{id:id(0)}},error:opts.failRpc?{code:"23514",message:"conflict"}:null}));
 const db={rpc,from(name:string){
  const query={select(){return query},eq(){return query},not(){return query},is(){return query},gte(){return query},lte(){return query},order(){return query},
   async range(start:number,end:number){pages[name].push(start);
    if(opts.failTable===name&&(!opts.failPage||start===500))return {data:null,count:null,error:{message:"inventory unavailable"}};
    return {data:tables[name].slice(start,end+1),count:tables[name].length,error:null};
   }};
  return query;
 }};
 return {db:db as unknown as SupabaseClient,rpc,pages};
}
describe("native recurrence inventory before materialization",()=>{
 it("reads all pages and sends exact per-occurrence owner commands",async()=>{
  const {db,rpc,pages}=fixture({occupied:true});
  await expect(materializeCanonicalSessions(db,teacher,day,day)).resolves.toEqual({planned:499});
  expect(pages.lesson_slots).toEqual([0,500]);
  expect(rpc).toHaveBeenCalledTimes(499);
  expect(rpc.mock.calls.every(([name])=>name==="ccp_coaching_materialize_occurrence")).toBe(true);
  expect(new Set(rpc.mock.calls.map(([,args])=>(args as {p_request:string}).p_request)).size).toBe(499);
 });
 it.each(["lesson_slots","teaching_sessions","slot_occurrence_exceptions"])("fails closed on incomplete %s inventory",async(table)=>{
  const {db,rpc}=fixture({failTable:table,failPage:table==="lesson_slots"});
  await expect(materializeCanonicalSessions(db,teacher,day,day)).rejects.toThrow("Incomplete recurrence inventory");
  expect(rpc).not.toHaveBeenCalled();
 });
 it("rejects excessive plans before writing",async()=>{
  const {db,rpc}=fixture({count:2501,end:"2027-04-01"});
  await expect(materializeCanonicalSessions(db,teacher,day,"2027-04-01")).rejects.toThrow("Too many planned occurrences");
  expect(rpc).not.toHaveBeenCalled();
 });
 it("reports rejected commands",async()=>{
  const {db,rpc}=fixture({failRpc:true});
  await expect(materializeCanonicalSessions(db,teacher,day,day)).rejects.toThrow();
  expect(rpc).toHaveBeenCalledTimes(1);
 });
 it("does not elevate a calendar token into a teacher writer",async()=>{
  const {db,rpc}=fixture();
  await expect(materializeCanonicalSessions(db,teacher,day,day,{trustedServiceRole:true})).rejects.toThrow("owner authorization");
  expect(rpc).not.toHaveBeenCalled();
 });
});
