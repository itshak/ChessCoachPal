import {describe,expect,it,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {teacherStudentProfile,teacherStudentStrengthSummaries,teacherStudentsRoster,teacherStudentPatch,teacherStudentChessHistory} from "@/lib/server/student-profile-service";
import {studentUpdateSchema} from "@/lib/server/api-schemas";

type Student={id:string;teacher_id:string;name:string;archived_at:string|null;name_search:string};
function dbWithRows(source:Student[],reads:Array<[number,number]>) {
 return {
   rpc(name:string,args:{p_student_ids:string[]}){
     expect(name).toBe("ccp_student_strength_summary");
     return Promise.resolve({error:null,data:args.p_student_ids.map(studentId=>({studentId,mode:"manual",manualStrength:null,effectiveStrength:null,assessed:0,required:0,sum:0,basis:[]}))});
   },
   from(table:string){
     expect(table).toBe("students");
     let rows=[...source],includeCount=false;
     let rangeStart=0,rangeEnd=999;
     const sortFields:Array<string>=[];
     const q={
       select(_fields:string,opts?:{count?:string}){
         includeCount=opts?.count==="exact";return q;
       },
       eq(k:string,v:unknown){
         rows=rows.filter(x=>(x as unknown as Record<string,unknown>)[k]===v);
         return q;
       },
       is(k:string,v:unknown){
         rows=rows.filter(x=>(x as unknown as Record<string,unknown>)[k]===v);
         return q;
       },
       not(k:string,_op:string,v:unknown){
         rows=rows.filter(x=>(x as unknown as Record<string,unknown>)[k]!==v);
         return q;
       },
       ilike(_key:string,pattern:string){
         const needle=pattern.replaceAll("%","").toLowerCase();
         rows=rows.filter(x=>x.name_search.toLowerCase().includes(needle));
         return q;
       },
       order(k:string){sortFields.push(k);return q;},
       // PostgREST query builders remain chainable after range(), so the
       // service can apply is/not/ilike filters before the query is awaited.
       range(start:number,end:number){
         reads.push([start,end]);rangeStart=start;rangeEnd=end;return q;
       },
       then<T>(resolve:(result:{data:Student[];count:number|null;error:null})=>T){
         const ordered=[...rows].sort((a,b)=>{
           for(const key of sortFields){
             const x=String((a as unknown as Record<string,unknown>)[key]);
             const y=String((b as unknown as Record<string,unknown>)[key]);
             if(x<y)return -1;if(x>y)return 1;
           }
           return 0;
         });
         // Model the hard 1000-row PostgREST cap after all applied filters.
         return Promise.resolve(resolve({data:ordered.slice(rangeStart,
           Math.min(rangeEnd+1,rangeStart+1000)),
           count:includeCount?ordered.length:null,error:null}));
       },
     };
     return q;
   },
 } as unknown as SupabaseClient;
}

describe("complete owner-scoped student paging",()=>{
 const teacher="00000000-0000-0000-0000-000000000001";
 const source=Array.from({length:1205},(_,i)=>({
   id:"10000000-0000-0000-0000-"+String(i).padStart(12,"0"),teacher_id:teacher,
   name:"Learner "+String(i).padStart(5,"0"),name_search:"Learner "+i,
   archived_at:i===0?"2020-01-01T00:00:00Z":null,
 }));
 it("returns the next page at exactly 1000 records instead of hiding 205 students",async()=>{
   const reads:Array<[number,number]>=[];
   const db=dbWithRows(source,reads);
   const first=await teacherStudentsRoster(db,teacher,{
     limit:1000,offset:0,includeArchived:true,
   });
   expect(first.students).toHaveLength(1000);
   expect(first.nextOffset).toBe(1000);
   const second=await teacherStudentsRoster(db,teacher,{
     limit:1000,offset:first.nextOffset!,
     includeArchived:true,
   });
   expect(second.students).toHaveLength(205);
   expect(second.nextOffset).toBeNull();
   expect(reads).toEqual([[0,999],[1000,1999]]);
 });
 it("distinguishes active-only and explicitly archived-only filters",async()=>{
   const db=dbWithRows(source,[]);
   const active=await teacherStudentsRoster(db,teacher,{limit:1000});
   expect(active.students).toHaveLength(1000);
   expect(active.nextOffset).toBe(1000);
   expect(active.students.every(x=>x.archived_at===null)).toBe(true);
   const historical=await teacherStudentsRoster(db,teacher,{archivedOnly:true});
   expect(historical.students).toHaveLength(1);
   expect(historical.students[0].id).toBe(source[0].id);
   expect(historical.nextOffset).toBeNull();
 });
});


describe("retired student pricing fields",()=>{
 it("rejects even well-formed predecessor rates on the shared website/MCP schema",()=>{
  for(const value of [0,4500,null,"4500","",12.4,-100]){
   for(const field of ["defaultRateCents","travelFeeCents"])
    expect(studentUpdateSchema.safeParse({[field]:value}).success).toBe(false);
  }
 });
 it("rejects obsolete fields before any database read or write, including direct service calls",async()=>{
  for(const field of ["defaultRateCents","travelFeeCents"]){
   await expect(teacherStudentPatch({} as SupabaseClient,"teacher","student",{
    [field]:4500,
   } as unknown as Parameters<typeof teacherStudentPatch>[3])).rejects.toMatchObject({code:"VALIDATION_ERROR",status:400});
  }
 });
 it("still accepts the current chess profile and explicit clear fields",()=>{
  expect(studentUpdateSchema.safeParse({name:"Updated learner",strength:8,teacherNotes:null,lichessRating:null}).success).toBe(true);
 });
});

describe("student chess history pagination parity",()=>{
 it("refuses malformed or unbounded browser query parameters before any DB call",async()=>{
  const noDb={} as SupabaseClient;
  for(const paging of [
   {offset:Number.NaN},{offset:-1},{offset:100001},{offset:2.5},
   {limit:0},{limit:101},{limit:Number.POSITIVE_INFINITY},{limit:2.7},
  ]){
   await expect(teacherStudentChessHistory(noDb,"teacher","student",paging))
    .rejects.toMatchObject({status:400,code:"VALIDATION_ERROR"});
  }
 });
});

it("reads PostgreSQL fixture identities without accepting a missing or substituted strength row",async()=>{
 const studentId="10000000-0000-0000-0000-000000000001";
 const row={studentId,mode:"manual",manualStrength:null,effectiveStrength:null,assessed:0,required:1,sum:0,
  basis:[{dimensionId:"a1000000-0000-0000-0000-000000000001",assessmentId:null,rating:null}]};
 const db={rpc:async()=>({data:[row],error:null})} as unknown as SupabaseClient;
 try{
  vi.stubEnv("CI","true");vi.stubEnv("CCP_WORKSPACE_SCHEMA_CANDIDATE","true");vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","http://localhost:54321");
  expect((await teacherStudentStrengthSummaries(db,[studentId])).get(studentId)).toEqual(row);
  await expect(teacherStudentStrengthSummaries(db,["10000000-0000-0000-0000-000000000002"])).rejects.toMatchObject({code:"DATABASE_ERROR"});
  row.basis[0].dimensionId="invalid";
  await expect(teacherStudentStrengthSummaries(db,[studentId])).rejects.toMatchObject({code:"DATABASE_ERROR"});
 }finally{vi.unstubAllEnvs()}
});

it("distinguishes concurrent profile removal from a genuine strength service failure",async()=>{
 const owner="10000000-0000-0000-0000-000000000001",id="10000000-0000-0000-0000-000000000002";
 const make=(removed:boolean)=>{let reads=0;const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({error:null,data:++reads===1?{id}:removed?null:{id}})};return {from:()=>q,rpc:async()=>({data:[],error:null})} as unknown as SupabaseClient};
 await expect(teacherStudentProfile(make(true),owner,id)).rejects.toMatchObject({status:404,code:"NOT_FOUND"});
 await expect(teacherStudentProfile(make(false),owner,id)).rejects.toMatchObject({status:500,code:"DATABASE_ERROR"});
});

it("distinguishes vanished profiles during delete-preview dependencies from actual unavailable evidence",async()=>{
 const {teacherStudentDeleteImpact}=await import("@/lib/server/student-profile-service");
 const teacher="10000000-0000-0000-0000-000000000001",id="10000000-0000-0000-0000-000000000002";
 for(const lane of ["linked","journal","ratings"]){
  for(const state of ["removed","present","lookup-error"]){
   let reads=0;const filters:Array<[string,unknown]>=[];
   const db={
    from(table:string){
     const q={select:()=>q,eq:(key:string,value:unknown)=>{if(table==="students")filters.push([key,value]);return q;},
      maybeSingle:async()=>{expect(table).toBe("students");return ++reads===1?{error:null,data:{id,name:"Fixture"}}:state==="lookup-error"?{error:{message:"unavailable"},data:null}:{error:null,data:state==="removed"?null:{id}};},
      then:(resolve:(value:unknown)=>unknown)=>Promise.resolve(resolve({count:0,error:lane==="linked"&&table==="lesson_slots"||lane==="ratings"&&table==="student_custom_rating_sources"?{message:"unavailable"}:null}))};return q;},
    rpc:async(name:string)=>name==="ccp_student_strength_summary"?{error:null,data:[{studentId:id,mode:"manual",manualStrength:null,effectiveStrength:null,assessed:0,required:0,sum:0,basis:[]}]}:{error:lane==="journal"?{message:"unavailable"}:null,data:0},
   } as unknown as SupabaseClient;
   await expect(teacherStudentDeleteImpact(db,teacher,id)).rejects.toMatchObject(state==="removed"?{status:404,code:"NOT_FOUND"}:{status:503,code:"PREVIEW_UNAVAILABLE"});
   expect(filters).toEqual([["teacher_id",teacher],["id",id],["teacher_id",teacher],["id",id]]);
  }
 }
});
