import {expect,it} from "vitest";
import {preparationCoverage} from "./preparation-coverage";

it("keeps each frozen learner's strongest explicit stage and ignores unrelated, future and voided records",()=>{
 const row={material_id:"m",session_id:"past",student_id:"a",stage:"taught",voided_at:null,occurred_on:"2026-12-10"};
 expect(preparationCoverage([row,row,{...row,stage:"assigned"},{...row,stage:"completed",student_id:"b"},
  {...row,student_id:"c",stage:"assigned"},{...row,student_id:"foreign"},{...row,student_id:"c",voided_at:"2026-12-12"},
  {...row,student_id:"c",session_id:"current"},{...row,student_id:"c",occurred_on:"2026-12-16"}],
  ["a","b","c","d"],"current","2026-12-15")).toEqual({m:{a:"taught",b:"completed",c:"assigned"}});
});
