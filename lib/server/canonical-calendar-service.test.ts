import {describe,it,expect} from "vitest";
import {planSeriesDates,type NativeSeriesRule} from "./canonical-calendar-service";
const owner="00000000-0000-4000-8000-000000000001";
const series="00000000-0000-4000-8000-000000000002";
const rule:NativeSeriesRule={id:series,teacher_id:owner,series_id:series,day_of_week:1,
 start_date:"2027-03-01",end_date:null,active:true,updated_at:"2027-01-01T00:00:00Z"};
const plan=(rules=[rule],from="2027-03-01",to="2027-03-15",occupied=new Set<string>())=>planSeriesDates(owner,rules,from,to,occupied);
describe("native recurrence identity",()=>{
 it("retains original wall-date identity through DST, with deterministic request keys",()=>{
  const result=plan();
  expect(result.map(r=>r.on)).toEqual(["2027-03-01","2027-03-08","2027-03-15"]);
  expect(result.every(r=>r.series_id===series)).toBe(true);
  expect(plan()).toEqual(result);
  expect(new Set(result.map(r=>r.request)).size).toBe(3);
 });
 it("preserves root identity across nonoverlapping future segments",()=>{
  const result=plan([{...rule,end_date:"2027-03-07"},{...rule,id:owner,start_date:"2027-03-08",updated_at:"2027-02-01T00:00:00Z"}]);
  expect(result.map(r=>[r.series_id,r.on])).toEqual(plan().map(r=>[r.series_id,r.on]));
  expect(result[0].request).toBe(plan()[0].request);
  expect(result[1].request).not.toBe(plan()[1].request);
 });
 it("skips cancelled and already materialized identities, never silently tolerates duplicates",()=>{
  expect(plan([rule],"2027-03-01","2027-03-15",new Set([series+":2027-03-01",series+":2027-03-15"])).map(r=>r.on)).toEqual(["2027-03-08"]);
  expect(plan([{...rule,active:false}])).toEqual([]);
  expect(()=>plan([rule,rule])).toThrow("Overlapping");
  expect(()=>plan([{...rule,teacher_id:series}])).toThrow("Cross-owner");
 });
 it("rejects malformed or excessive windows",()=>{
  expect(()=>plan([rule],"2027-03-30","2027-03-01")).toThrow("window");
  expect(()=>plan([rule],"2027-03-01","2028-04-01")).toThrow("window");
 });
});
