import {expect,it} from "vitest";
import {matchesLessonReview} from "./lesson-review";

it("requires exact frozen membership, explicit decisions and matching attendance revisions",()=>{
 const participants=[{studentId:"a"},{studentId:"b"}];
 const review={participants,sessionId:"s",updatedAt:"v1",status:"scheduled"};
 const choices=participants.map(({studentId})=>({studentId,status:"late",expectedUpdatedAt:null}));
 const current={...review,attendance:participants.map(p=>({student_id:p.studentId,updated_at:null})).reverse()};
 expect(matchesLessonReview(current,review,choices)).toBe(true);
 for(const change of [
  {participants:[participants[0],{studentId:"c"}]}, {status:"cancelled"}, {status:"completed"},
  {sessionId:"other"}, {updatedAt:"v2"}, {attendance:[]},
  {attendance:[current.attendance[0],current.attendance[0]]},
  {attendance:[current.attendance[0],{student_id:"a",updated_at:"changed"}]},
 ])expect(matchesLessonReview({...current,...change},review,choices)).toBe(false);
 for(const status of ["","unmarked","student_cancelled"])
  expect(matchesLessonReview(current,review,[choices[0],{...choices[1],status}])).toBe(false);
});
