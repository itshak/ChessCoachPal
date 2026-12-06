import {createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {beforeEach,describe,expect,it,vi} from "vitest";
import {deliverCanonicalOutbox} from "./canonical-delivery-outbox";

const {send}=vi.hoisted(()=>({send:vi.fn()}));
vi.mock("@/lib/email",()=>({sendEmail:send}));
vi.mock("@/lib/server/scheduling",()=>({getPolicy:async()=>({business_name:"Synthetic studio",timezone:"UTC",bcc_contact_emails:false})}));
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const teacher=id(1),session=id(2),student=id(3),contact=id(4),link=id(5);
const startsAt="2063-05-12T09:00:00Z",revision="2026-12-02T10:00:00Z",email="guardian@example.invalid";
type Row=Record<string,unknown>;
function fixture(){
 const payload:Row={sessionId:session,studentId:student,approvedBy:teacher,contactId:contact,linkId:link,linkRevision:1,attendanceUpdatedAt:revision,startsAt,timezone:"UTC",emailDigest:createHash("sha256").update(email).digest("hex"),cancelReason:"Private reason must never be sent"};
 const rows:Record<string,Row[]>={
  teaching_sessions:[{id:session,teacher_id:teacher,student_id:student,starts_at:startsAt,local_timezone:"UTC"}],
  teachers:[{id:teacher,email:"coach@example.invalid",display_name:"Synthetic coach",preferred_locale:"en"}],
  session_participants:[{session_id:session,teacher_id:teacher,student_id:student}],
  students:[{id:student,teacher_id:teacher,name:"Synthetic learner"}],
  student_contacts:[{id:link,revision:1,teacher_id:teacher,student_id:student,contact_id:contact,may_receive_messages:true,active_from:null,active_to:null}],
  contacts:[{id:contact,teacher_id:teacher,display_name:"Synthetic guardian",email,preferred_locale:"en",status:"active"}],
  session_attendance:[{id:id(6),teacher_id:teacher,session_id:session,student_id:student,status:"teacher_cancelled",updated_at:revision}],
 };
 const ack=vi.fn();
 const db={
  from(table:string){
   const predicates:((row:Row)=>boolean)[]=[];
   let limit=Infinity;
   const result=()=>rows[table].filter(r=>predicates.every(p=>p(r))).slice(0,limit);
   const query={
    select:()=>query,order:()=>query,
    eq:(key:string,value:unknown)=>{predicates.push(r=>r[key]===value);return query;},
    in:(key:string,values:unknown[])=>{predicates.push(r=>values.includes(r[key]));return query;},
    limit:(n:number)=>{limit=n;return query;},
    maybeSingle:async()=>({data:result()[0]??null,error:null}),
    then:(resolve:(value:{data:Row[];error:null})=>unknown)=>Promise.resolve({data:result(),error:null}).then(resolve),
   };
   return query;
  },
  rpc:async(name:string,args:Row)=>{
   if(name==="ccp_outbox_claim")return {data:[{id:id(7),teacher_id:teacher,session_id:session,student_id:student,event_key:"synthetic-cancel",kind:"session_cancel_contacts",claim_token:id(8),attempts:1,payload}],error:null};
   expect(name).toBe("ccp_outbox_ack");ack(args);return {data:null,error:null};
  },
 } as unknown as SupabaseClient;
 return {db,rows,payload,ack};
}
describe("reviewed teacher cancellation delivery",()=>{
 beforeEach(()=>{send.mockReset();send.mockResolvedValue({sent:true});});
 it("delivers only to the bound address without the private reason",async()=>{
  const f=fixture();
  expect(await deliverCanonicalOutbox(f.db)).toEqual({claimed:1,sent:1,retried:0,cancelled:0});
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toMatchObject({to:email,idempotencyKey:"ccp-outbox-synthetic-cancel-contact-"+contact});
  expect(send.mock.calls[0][0].text).not.toContain(f.payload.cancelReason);
  expect(f.ack).toHaveBeenCalledWith(expect.objectContaining({p_outcome:"sent"}));
 });
 it.each([
  ["attendance revision","session_attendance","updated_at","2026-12-03T10:00:00Z"],
  ["attendance decision","session_attendance","status","present"],
  ["session time","teaching_sessions","starts_at","2063-05-12T10:00:00Z"],
  ["session zone","teaching_sessions","local_timezone","Europe/Paris"],
  ["consent revision","student_contacts","revision",2],
  ["consent flag","student_contacts","may_receive_messages",false],
  ["ended consent","student_contacts","active_to","2026-12-01"],
  ["recipient address","contacts","email","changed@example.invalid"],
  ["recipient status","contacts","status","archived"],
 ] as const)("cancels when %s changes",async(_label,table,key,value)=>{
  const f=fixture();f.rows[table][0][key]=value;
  expect(await deliverCanonicalOutbox(f.db)).toEqual({claimed:1,sent:0,retried:0,cancelled:1});
  expect(send).not.toHaveBeenCalled();
  expect(f.ack).toHaveBeenCalledWith(expect.objectContaining({p_outcome:"cancelled"}));
 });
 it("does not substitute another consented contact",async()=>{
  const f=fixture();
  f.rows.student_contacts[0].may_receive_messages=false;
  f.rows.student_contacts.push({...f.rows.student_contacts[0],id:id(9),contact_id:id(10),may_receive_messages:true});
  f.rows.contacts.push({...f.rows.contacts[0],id:id(10),email:"other@example.invalid"});
  expect((await deliverCanonicalOutbox(f.db)).cancelled).toBe(1);
  expect(send).not.toHaveBeenCalled();
 });
 it("acknowledges a provider failure as retry, not sent",async()=>{
  const f=fixture();send.mockResolvedValue({sent:false});
  expect((await deliverCanonicalOutbox(f.db)).retried).toBe(1);
  expect(f.ack).toHaveBeenCalledWith(expect.objectContaining({p_outcome:"retry"}));
 });
});
