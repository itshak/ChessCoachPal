import {describe,expect,it} from "vitest";
import {compareJournalTimeline,projectHistoricalGoals,type GoalHistoryRow,type JournalTimelineKey} from "./student-journal-timeline";
describe("unified student journal timeline",()=>{
 it("interleaves loaded sources by civil date and orders private notes by recorded instant",()=>{
  const rows:JournalTimelineKey[]=[
   {id:"past",kind:"lesson",date:"2026-12-12"},
   {id:"new",kind:"private",date:"2026-12-14",recordedAt:"2026-12-14T21:00:00+02:00"},
   {id:"material",kind:"material",date:"2026-12-13"},
   {id:"old",kind:"private",date:"2026-12-14",recordedAt:"2026-12-14T20:00:00+02:00"},
   {id:"skill",kind:"progress",date:"2026-12-15"},
  ];
  expect(rows.sort(compareJournalTimeline).map(x=>x.id)).toEqual(["skill","new","old","material","past"]);
 });
 it("uses a deterministic source and ID tie-break without fabricating times for date-only evidence",()=>{
  const rows:JournalTimelineKey[]=[
   {id:"b",kind:"lesson",date:"2026-12-14"},
   {id:"a",kind:"private",date:"2026-12-14",recordedAt:"2026-12-14T01:00:00Z"},
   {id:"a",kind:"lesson",date:"2026-12-14"},
  ];
  expect(rows.sort(compareJournalTimeline).map(x=>x.kind+":"+x.id)).toEqual(["lesson:a","lesson:b","private:a"]);
 });
 it("projects only nonempty previous goals at their replacement instant, deduplicated by event identity",()=>{
  const created_at="2026-12-14T23:30:00Z";
  const rows:GoalHistoryRow[]=[
   {id:"replace",field_name:"chess_goals",previous_value:"Practice Lucena",created_at},
   {id:"replace",field_name:"chess_goals",previous_value:"Practice Lucena",created_at},
   {id:"first",field_name:"chess_goals",previous_value:null,created_at},
   {id:"blank",field_name:"chess_goals",previous_value:"   ",created_at},
   {id:"rating",field_name:"strength",previous_value:6,created_at},
   {id:"invalid",field_name:"chess_goals",previous_value:"Unknown date",created_at:"invalid"},
  ];
  expect(projectHistoricalGoals(rows,"Asia/Jerusalem")).toEqual([
   {id:"replace",body:"Practice Lucena",date:"2026-12-15",recordedAt:created_at},
  ]);
 });
 it("keeps separate replacements of the same goal text as distinct evidence",()=>{
  const rows:GoalHistoryRow[]=["first","second"].map(id=>({id,field_name:"chess_goals",previous_value:"Tactics",created_at:"2026-12-13T12:00:00Z"}));
  expect(projectHistoricalGoals(rows,"UTC").map(x=>x.id)).toEqual(["first","second"]);
 });
});
