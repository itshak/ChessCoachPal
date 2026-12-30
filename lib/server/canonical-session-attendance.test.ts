import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {canonicalAttendanceList,canonicalAttendanceSetSchema} from "./canonical-session-attendance";

const owner="10000000-0000-4000-8000-000000000001";
const stored="70000000-0000-0000-0000-000000000001";
const student="10000000-0000-0000-0000-000000000001";
const at="2026-12-30T10:00:00.000Z";
function database(owned=true,after=at,complete=true){
 const eq=vi.fn(),from=vi.fn(),rpc=vi.fn();let seen=0;
 from.mockImplementation((table:string)=>{
  const b={select:vi.fn(),eq:vi.fn(),maybeSingle:vi.fn(),order:vi.fn(),limit:vi.fn()};
  b.select.mockReturnValue(b);b.eq.mockImplementation((column:string,value:string)=>{eq(table,column,value);return b;});b.order.mockReturnValue(b);
  b.maybeSingle.mockImplementation(async()=>({data:owned?{id:stored,updated_at:seen++===0?at:after,status:"completed"}:null,error:null}));
  b.limit.mockResolvedValue({data:table==="session_participants"?[{student_id:student}]:[{student_id:student,status:"present"}],count:complete?1:2,error:null});
  return b;
 });
 return {db:{from,rpc} as unknown as SupabaseClient,from,eq,rpc};
}
describe("explicit owned stored history attendance read",()=>{
 it("does not relax default input or mutation validation",async()=>{
  const {db,from}=database();
  await expect(canonicalAttendanceList(db,owner,stored)).rejects.toMatchObject({status:400});
  await expect(canonicalAttendanceList(db,owner,"not-a-uuid",{storedHistoryId:true})).rejects.toMatchObject({status:400});
  expect(from).not.toHaveBeenCalled();
  expect(canonicalAttendanceSetSchema.safeParse({studentId:student,status:"present",note:"",noticeAt:null,cancelReason:"",expectedUpdatedAt:at,expectedSessionUpdatedAt:at,idempotencyKey:owner,confirmed:true}).success).toBe(false);
 });
 it("reads exact owned stored roster and verified marked attendance without writes",async()=>{
  const {db,eq,rpc}=database();
  await expect(canonicalAttendanceList(db,owner,stored,{storedHistoryId:true})).resolves.toMatchObject([{studentId:student,status:"present",sessionUpdatedAt:at}]);
  for(const table of ["teaching_sessions","session_participants","session_attendance"]){expect(eq).toHaveBeenCalledWith(table,"teacher_id",owner);expect(eq).toHaveBeenCalledWith(table,table==="teaching_sessions"?"id":"session_id",stored);}
  expect(rpc).not.toHaveBeenCalled();
 });
 it("never reads foreign roster and rejects stale or incomplete register",async()=>{
  const denied=database(false);
  await expect(canonicalAttendanceList(denied.db,owner,stored,{storedHistoryId:true})).rejects.toMatchObject({status:404});
  expect(denied.from).toHaveBeenCalledExactlyOnceWith("teaching_sessions");
  await expect(canonicalAttendanceList(database(true,"2026-12-30T10:01:00.000Z").db,owner,stored,{storedHistoryId:true})).rejects.toMatchObject({status:409});
  await expect(canonicalAttendanceList(database(true,at,false).db,owner,stored,{storedHistoryId:true})).rejects.toMatchObject({status:500});
 });
});
