import {describe,expect,it} from "vitest";
import {summarizeFrozenAttendance} from "../frozen-attendance-summary";
describe("native frozen attendance summary",()=>{
 it("counts unmarked participants without exposing private evidence",()=>{
  const summary=summarizeFrozenAttendance([{student_id:"a",decision:{student_id:"a",status:"present"}},
    {student_id:"b",decision:[]},{student_id:"c",decision:null}]);
  expect(summary).toEqual({decisions:[{student_id:"a",status:"present"}],missingCount:2,hasCancellation:false});
 });
 it("keeps cancellation separate from unmarked attendance",()=>{
  expect(summarizeFrozenAttendance([{student_id:"a",decision:[{student_id:"a",status:"teacher_cancelled"}]}]))
   .toMatchObject({missingCount:0,hasCancellation:true});
 });
 it("rejects incomplete, duplicated, or foreign relationship evidence",()=>{
  expect(()=>summarizeFrozenAttendance([{student_id:"a",decision:null},{student_id:"a",decision:null}])).toThrow();
  expect(()=>summarizeFrozenAttendance([{student_id:"a",decision:{student_id:"b",status:"present"}}])).toThrow();
  expect(()=>summarizeFrozenAttendance([{student_id:"a",decision:[{student_id:"a",status:"present"},{student_id:"a",status:"late"}]}])).toThrow();
  expect(()=>summarizeFrozenAttendance([{student_id:"a",decision:{student_id:"a",status:"unmarked"}}])).toThrow();
 });
});
