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
import {teacherInvoiceDraftUpdate,teacherInvoiceVoid,teacherInvoiceSend,type InvoiceDraftEdit} from "./teacher-invoice-actions";
const id="00000000-0000-4000-8000-000000000001",owner="00000000-0000-4000-8000-000000000002",request="00000000-0000-4000-8000-000000000003";
const approval={approvalDigest:"a".repeat(64),idempotencyKey:request,confirmed:true,confirmedEmail:true};
const edit:InvoiceDraftEdit={expectedHash:"b".repeat(64),billingAccountId:owner,currency:"USD",periodStart:"2026-11-01",periodEnd:"2026-11-30",obligationIds:[id],sources:[],notes:"Reviewed",idempotencyKey:request,confirmed:true};
function database(data:unknown,error:unknown=null){
 const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data,error})};
 const from=vi.fn().mockReturnValue(q);return {db:{from} as unknown as SupabaseClient,q,from};
}
describe("native invoice action owner boundary",()=>{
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
