import {describe,expect,it} from "vitest";
import {compareJournalTimeline,type JournalTimelineKey} from "./student-journal-timeline";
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
});
