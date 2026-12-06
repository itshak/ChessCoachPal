import {describe,expect,it,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
const mocks=vi.hoisted(()=>({send:vi.fn(),native:vi.fn()}));
vi.mock("@/lib/server/invoice-send",async(importOriginal)=>{
 const actual=await importOriginal<typeof import("./invoice-send")>();
 return {...actual,sendInvoice:mocks.send};
});
vi.mock("@/lib/server/coaching-successor-service",async(importOriginal)=>{
 const actual=await importOriginal<typeof import("./coaching-successor-service")>();
 return {...actual,coachingSuccessorCall:mocks.native};
});
import {teacherBillingRegenerate} from "./teacher-billing-operations";
import {SuccessorCommandError} from "./coaching-successor-service";
import {teacherManualPaymentRecord,teacherManualPaymentDelete,type ManualPaymentInput} from "./teacher-manual-payments";
import {teacherInvoiceDraftUpdate,teacherInvoiceVoid,teacherInvoiceSend,type InvoiceDraftEdit} from "./teacher-invoice-actions";
const id="00000000-0000-4000-8000-000000000001",owner="00000000-0000-4000-8000-000000000002",request="00000000-0000-4000-8000-000000000003";
const approval={approvalDigest:"a".repeat(64),idempotencyKey:request,confirmed:true,confirmedEmail:true};
const edit:InvoiceDraftEdit={expectedHash:"b".repeat(64),billingAccountId:owner,currency:"USD",periodStart:"2026-11-01",periodEnd:"2026-11-30",obligationIds:[id],sources:[],notes:"Reviewed",idempotencyKey:request,confirmed:true};
function database(data:unknown,error:unknown=null){
 const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data,error})};
 const from=vi.fn().mockReturnValue(q);return {db:{from} as unknown as SupabaseClient,q,from};
}
describe("native invoice action owner boundary",()=>{
 it("regeneration rejects body identity overrides and missing revision before reading ownership",async()=>{
  const {db,from}=database({id});mocks.native.mockClear();
  for(const invalid of [{...edit,invoiceId:id},{...edit,expectedHash:null},{...edit,confirmed:false},{...edit,unexpected:"x"}]){
   const result=await teacherBillingRegenerate(db,owner,id,invalid);
   expect(result.status).toBe(400);
  }
  expect(from).not.toHaveBeenCalled();expect(mocks.native).not.toHaveBeenCalled();
 });
 it("regeneration retains opaque owner denial and sends exactly the reviewed native payload",async()=>{
  mocks.native.mockReset().mockResolvedValue({replayed:false});
  const missing=database(null);
  expect((await teacherBillingRegenerate(missing.db,owner,id,edit)).status).toBe(404);
  expect(mocks.native).not.toHaveBeenCalled();
  const owned=database({id});
  expect((await teacherBillingRegenerate(owned.db,owner,id,edit)).status).toBe(200);
  expect(mocks.native).toHaveBeenCalledExactlyOnceWith(owned.db,"invoice.saveDraft",{...edit,invoiceId:id});
 });
 it("rejects malformed send confirmation before accessing the database or transport",async()=>{
  mocks.send.mockClear();const {db,from}=database({id});
  await expect(teacherInvoiceSend(db,owner,id,undefined,"https://example.invalid",{confirmed:true})).rejects.toMatchObject({status:400,code:"VALIDATION_ERROR"});
  expect(from).not.toHaveBeenCalled();expect(mocks.send).not.toHaveBeenCalled();
 });
 it("returns one opaque not-found response for inaccessible documents before any write",async()=>{
  mocks.native.mockClear();mocks.send.mockClear();
  const {db,q}=database(null);
  await expect(teacherInvoiceDraftUpdate(db,owner,id,edit)).rejects.toMatchObject({status:404,code:"NOT_FOUND"});
  await expect(teacherInvoiceVoid(db,owner,id,{expectedRevision:1,idempotencyKey:request,confirmed:true})).rejects.toMatchObject({status:404,code:"NOT_FOUND"});
  await expect(teacherInvoiceSend(db,owner,id,undefined,"https://example.invalid",approval)).rejects.toMatchObject({status:404,code:"NOT_FOUND"});
  expect(q.eq).toHaveBeenCalledWith("teacher_id",owner);expect(q.eq).toHaveBeenCalledWith("id",id);
  expect(mocks.native).not.toHaveBeenCalled();expect(mocks.send).not.toHaveBeenCalled();
 });
 it("preserves exact reviewed edit and send approval for an owned document",async()=>{
  mocks.native.mockReset().mockResolvedValue({replayed:false});mocks.send.mockReset().mockResolvedValue({ok:true,emailed:true});
  const {db}=database({id});
  await expect(teacherInvoiceDraftUpdate(db,owner,id,edit)).resolves.toEqual({replayed:false});
  expect(mocks.native).toHaveBeenCalledExactlyOnceWith(db,"invoice.saveDraft",{...edit,invoiceId:id});
  await expect(teacherInvoiceSend(db,owner,id,undefined,"https://example.invalid",approval)).resolves.toMatchObject({emailed:true});
  expect(mocks.send).toHaveBeenCalledExactlyOnceWith(db,{invoiceId:id,teacherId:owner,teacherEmail:undefined,origin:"https://example.invalid",approval});
 });
});

describe("native manual payment owner and allocation boundary",()=>{
 const pay:ManualPaymentInput={expectedHash:"a".repeat(64),amountMinor:500,receivedAt:"2026-11-30T09:00:00Z",method:"cash",methodLabel:null,reference:null,note:"Reviewed cash",allocations:[{lineId:id,amountMinor:500}],idempotencyKey:request,confirmed:true};
 const correction={allocationId:id,amountMinor:500,reason:"Reviewed allocation correction",idempotencyKey:request,confirmed:true as const};
 it("denies inaccessible invoice and receipt before invoking a writer",async()=>{
  mocks.native.mockClear();const {db,q}=database(null);
  await expect(teacherManualPaymentRecord(db,owner,id,pay)).rejects.toMatchObject({status:404,code:"NOT_FOUND"});
  await expect(teacherManualPaymentDelete(db,owner,id,request,correction)).rejects.toMatchObject({status:404,code:"NOT_FOUND"});
  expect(q.eq).toHaveBeenCalledWith("teacher_id",owner);expect(q.eq).toHaveBeenCalledWith("received_payment_id",request);
  expect(mocks.native).not.toHaveBeenCalled();
 });
 it("uses the exact preview and normalizes the dedicated conflict response",async()=>{
  const {db}=database({id});mocks.native.mockReset().mockRejectedValue(new SuccessorCommandError("23514",409,"Reviewed record changed"));
  await expect(teacherManualPaymentRecord(db,owner,id,pay)).rejects.toMatchObject({status:409,code:"CONFLICT"});
  expect(mocks.native).toHaveBeenCalledExactlyOnceWith(db,"invoice.recordPayment",{...pay,invoiceId:id});
  await expect(teacherInvoiceDraftUpdate(db,owner,id,edit)).rejects.toMatchObject({status:409,code:"CONFLICT"});
 });
 it("only unallocates the exact receipt and invoice association, without a refund",async()=>{
  const allocation=database({id,obligation_id:request});
  const line={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[{id}],error:null})};
  const from=vi.fn().mockImplementation((table:string)=>table==="payment_allocations"?allocation.q:line);
  const db={from} as unknown as SupabaseClient;mocks.native.mockReset().mockResolvedValue({replayed:false});
  await teacherManualPaymentDelete(db,owner,id,request,correction);
  expect(line.eq).toHaveBeenCalledWith("invoice_id",id);expect(line.eq).toHaveBeenCalledWith("obligation_id",request);
  expect(mocks.native).toHaveBeenCalledExactlyOnceWith(db,"finance.reverse",{kind:"allocation_reversal",targetId:id,amountMinor:500,reason:correction.reason,idempotencyKey:request,confirmed:true});
 });
});
