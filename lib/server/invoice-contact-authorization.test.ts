import {describe,expect,it} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {approvedInvoiceRecipient,type InvoiceBillingContact} from "@/lib/server/invoice-contact-authorization";
const teacherId="00000000-0000-4000-8000-000000000001",contactId="00000000-0000-4000-8000-000000000002";
const one="00000000-0000-4000-8000-000000000003",two="00000000-0000-4000-8000-000000000004";
const invoiceId="00000000-0000-4000-8000-000000000005",accountId="00000000-0000-4000-8000-000000000006";
const account:InvoiceBillingContact={id:accountId,display_name:"School",account_kind:"organization",contact_id:contactId,
 contacts:{id:contactId,display_name:"Coordinator",email:"school@example.invalid",preferred_locale:"he",status:"active"}};
type Row=Record<string,unknown>;
function fakeDb(lines:Row[],obligations:Row[],links:Row[],failTable?:string,incomplete=false):SupabaseClient{
 const rows:Record<string,Row[]>={invoice_items:lines,financial_obligations:obligations,student_contacts:links};
 return {from(table:string){
  let data=[...(rows[table]??[])];
  const q={select(){return q;},eq(k:string,v:unknown){data=data.filter(r=>r[k]===v);return q;},
   is(k:string,v:unknown){data=data.filter(r=>r[k]===v);return q;},
   in(k:string,v:unknown[]){data=data.filter(r=>v.includes(r[k]));return q;},limit(){return q;},
   then(resolve:(v:unknown)=>void){resolve({data,error:failTable===table?{message:"failure"}:null,count:data.length+(incomplete&&table==="invoice_items"?1:0)});}
  };return q;
 }} as unknown as SupabaseClient;
}
const line=(id:string):Row=>({teacher_id:teacherId,invoice_id:invoiceId,obligation_id:id,released_at:null});
const obligation=(id:string,studentId:string|null):Row=>({id,teacher_id:teacherId,student_id:studentId});
const allow=(studentId:string):Row=>({teacher_id:teacherId,contact_id:contactId,student_id:studentId,may_receive_messages:true,active_from:null,active_to:null});
const lines=[line("first"),line("second")],obligations=[obligation("first",one),obligation("second",two)];
describe("native invoice recipient authorization",()=>{
 it("requires complete active scope for every posted obligation",async()=>{
  await expect(approvedInvoiceRecipient(fakeDb(lines,obligations,[allow(one),allow(two)]),teacherId,invoiceId,account,"UTC",["first","second"]))
   .resolves.toEqual({email:"school@example.invalid",displayName:"Coordinator",locale:"he"});
  for(const links of [[allow(one)],[allow(one),{...allow(two),may_receive_messages:false}],[allow(one),{...allow(two),active_to:"2000-01-01"}]])
   await expect(approvedInvoiceRecipient(fakeDb(lines,obligations,links),teacherId,invoiceId,account)).resolves.toBeNull();
 });
 it("does not authorize a missing or partial relation set, or stale line selection",async()=>{
  for(const db of [fakeDb(lines,obligations.slice(0,1),[allow(one)]),fakeDb(lines,obligations,[allow(one),allow(two)],undefined,true)])
   await expect(approvedInvoiceRecipient(db,teacherId,invoiceId,account)).resolves.toBeNull();
  await expect(approvedInvoiceRecipient(fakeDb(lines,obligations,[allow(one),allow(two)]),teacherId,invoiceId,account,"UTC",["first"])).resolves.toBeNull();
 });
 it("allows aggregate non-student obligations only for an explicit organization contact",async()=>{
  const db=fakeDb([line("first")],[obligation("first",null)],[]);
  await expect(approvedInvoiceRecipient(db,teacherId,invoiceId,account)).resolves.toMatchObject({email:"school@example.invalid"});
  await expect(approvedInvoiceRecipient(db,teacherId,invoiceId,{...account,account_kind:"person"})).resolves.toBeNull();
  await expect(approvedInvoiceRecipient(db,teacherId,invoiceId,{...account,contacts:null})).resolves.toBeNull();
 });
 it("fails closed on permission lookup failures",async()=>{
  await expect(approvedInvoiceRecipient(fakeDb(lines,obligations,[allow(one),allow(two)],"student_contacts"),teacherId,invoiceId,account)).rejects.toThrow(/permission/i);
 });
});
