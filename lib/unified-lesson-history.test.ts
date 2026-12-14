import {describe,it,expect} from "vitest";
import {unionMinutes,lessonRecordingStatus,type LessonTimelineItem} from "./unified-lesson-history";

const entry=(id:string,start:string,minutes:number,studentIds:string[],
 delivered=true):LessonTimelineItem=>({
 id,kind:"coaching",title:id,timeZone:"UTC",startsAt:start,durationMinutes:minutes,
 status:delivered?"completed":"scheduled",recordingStatus:delivered?"completed":"scheduled",studentIds,workplaceId:"wp",
 booked:true,delivered,actualStartsAt:delivered?start:null,actualDurationMinutes:delivered?minutes:null,
});
describe("canonical instructor minutes",()=>{
 it("counts a group lesson once, independent of frozen-roster size",()=>{
  const group=entry("grp","2027-04-12T13:00:00.000Z",90,["a","b","c"]);
  expect(unionMinutes([group],"booked")).toBe(90);
 });
 it("merges overlapping canonical sessions without adding student minutes",()=>{
  const first=entry("a","2027-04-12T13:00:00.000Z",60,["a"]);
  const second=entry("b","2027-04-12T13:45:00.000Z",60,["b"]);
  expect(unionMinutes([first,second],"booked")).toBe(105);
 });
 it("does not present a booked-only session as delivered teaching",()=>{
  const booked=entry("n","2027-04-12T13:00:00.000Z",60,["a"],false);
  expect(unionMinutes([booked],"booked")).toBe(60);
  expect(unionMinutes([booked],"delivered")).toBe(0);
 });
 it("uses actual intervals only, without inventing starts or duration",()=>{
  const first={...entry("a","2027-04-12T13:00:00.000Z",60,["a"]),actualStartsAt:"2027-04-12T15:00:00Z",actualDurationMinutes:20};
  const second={...entry("b","2027-04-12T14:00:00.000Z",60,["b"]),actualStartsAt:"2027-04-12T15:10:00Z",actualDurationMinutes:30};
  const unknown={...entry("c","2027-04-12T16:00:00.000Z",60,["c"]),actualStartsAt:null};
  expect(unionMinutes([first,second,unknown],"delivered")).toBe(40);
 });
 it("handles sequential sessions and empty periods deterministically",()=>{
  expect(unionMinutes([],"booked")).toBe(0);
  const a=entry("a","2027-04-12T13:00:00.000Z",30,["a"]);
  const b=entry("b","2027-04-12T13:30:00.000Z",30,["b"]);
  expect(unionMinutes([a,b],"booked")).toBe(60);
 });
});

describe("derived lesson recording state",()=>{
 it("changes only at the exact scheduled end, independent of the original timezone offset",()=>{
  const start="2027-04-12T15:00:00+02:00",end=Date.parse("2027-04-12T14:00:00Z");
  expect(lessonRecordingStatus("scheduled",start,60,end-1)).toBe("scheduled");
  expect(lessonRecordingStatus("scheduled",start,60,end)).toBe("awaiting_recording");
  expect(lessonRecordingStatus("completed",start,60,end)).toBe("completed");
  expect(lessonRecordingStatus("cancelled",start,60,end)).toBe("cancelled");
 });
 it("does not infer completion or overdue status from malformed or unknown evidence",()=>{
  expect(lessonRecordingStatus("scheduled","invalid",60,Date.now())).toBe("scheduled");
  expect(lessonRecordingStatus("scheduled","2020-01-01T00:00:00Z",0,Date.now())).toBe("scheduled");
  expect(lessonRecordingStatus("unknown","2020-01-01T00:00:00Z",60,Date.now())).toBe("unknown");
 });
});
