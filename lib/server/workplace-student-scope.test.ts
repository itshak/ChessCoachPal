import {describe,expect,it} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {studentCurrentWorkplaces} from "./workplace-student-scope";

const owner="teacher-a",learner="learner-a";
type Row=Record<string,unknown>;
function fixture(archived=false){
 const venues=[
  {id:"east",name:"Eastern classroom",timezone:"Pacific/Kiritimati",teacher_id:owner,archived_at:null},
  {id:"west",name:"Western classroom",timezone:"Etc/GMT+12",teacher_id:owner,archived_at:null},
  {id:"future",name:"Future classroom",timezone:"Pacific/Kiritimati",teacher_id:owner,archived_at:null},
  {id:"cancelled",name:"Cancelled classroom",timezone:"UTC",teacher_id:owner,archived_at:null},
  {id:"closed",name:"Archived classroom",timezone:"UTC",teacher_id:owner,archived_at:"2025-01-01"},
  {id:"foreign",name:"Foreign classroom",timezone:"UTC",teacher_id:"teacher-b",archived_at:null},
 ];
 const membership=(id:string,workplace_id:string,starts_on:string|null,ends_on:string|null,extra:Row={})=>
  ({id,teacher_id:owner,student_id:learner,workplace_id,starts_on,ends_on,cancelled_at:null,...extra});
 const rows:Record<string,Row[]>={
  students:[{id:learner,teacher_id:owner,archived_at:archived?"2025-01-01":null}],
  workplaces:venues,
  workplace_enrollments:[
   ...Array.from({length:510},(_,i)=>membership("a"+String(i).padStart(4,"0"),"east","2024-01-01","2024-01-02")),
   membership("b0","east","2026-12-07","2026-12-07"),
   membership("b1","west",null,"2026-12-05"),
   membership("b2","future","2026-12-08",null),
   membership("b3","cancelled",null,null,{cancelled_at:"2026-12-05"}),
   membership("b4","closed",null,null),
   membership("b5","foreign",null,null,{teacher_id:"teacher-b"}),
   membership("b6","future",null,null,{student_id:"another-learner"}),
  ],
 };
 const queries:string[]=[];
 const db={from(table:string){
  queries.push(table);
  const filters:((r:Row)=>boolean)[]=[];
  let order="id";
  const matching=()=>rows[table].filter(r=>filters.every(f=>f(r))).sort((a,b)=>String(a[order]).localeCompare(String(b[order])));
  const q={select:()=>q,eq:(key:string,val:unknown)=>{filters.push(r=>r[key]===val);return q;},
   is:(key:string,val:unknown)=>{filters.push(r=>r[key]===val);return q;},
   order:(key:string)=>{order=key;return q;},
   maybeSingle:async()=>({data:matching()[0]??null,error:null}),
   range:async(start:number,end:number)=>({data:matching().slice(start,end+1),error:null})};
  return q;
 }} as unknown as SupabaseClient;
 return {db,queries};
}
describe("student workplace choices",()=>{
 it("uses each current venue's date across the date line, inclusive endpoints and paginated history",async()=>{
  const {db,queries}=fixture();
  expect(await studentCurrentWorkplaces(db,owner,learner,new Date("2026-12-06T10:30:00Z"))).toEqual([
   {id:"east",name:"Eastern classroom"},{id:"west",name:"Western classroom"},
  ]);
  expect(queries.filter(x=>x==="workplace_enrollments")).toHaveLength(2);
 });
 it("excludes archived learners even when historic enrollment remains open",async()=>{
  const {db,queries}=fixture(true);
  expect(await studentCurrentWorkplaces(db,owner,learner,new Date("2026-12-06T10:30:00Z"))).toEqual([]);
  expect(queries).toEqual(["students"]);
 });
 it("does not reveal venue choices for a learner outside the owner scope",async()=>{
  const {db}=fixture();
  expect(await studentCurrentWorkplaces(db,"teacher-b",learner)).toEqual([]);
 });
});
