import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {createHash} from "node:crypto";
import {buildInvoicePdf} from "@/lib/server/invoice-pdf";
import {loadInvoicePdf} from "@/lib/server/invoice-pdf-data";
const teacherId="00000000-0000-4000-8000-000000000001";
const invoiceId="00000000-0000-4000-8000-000000000002";
const accountId="00000000-0000-4000-8000-000000000003";
const lineId="00000000-0000-4000-8000-000000000004";
const obligationId="00000000-0000-4000-8000-000000000005";
const contactId="00000000-0000-4000-8000-000000000006";
const account={id:accountId,display_name:"Synthetic payer",account_kind:"person",contact_id:contactId,
 contacts:{id:contactId,display_name:"Synthetic recipient",email:"recipient@example.invalid",preferred_locale:"en",status:"active"}};
const snapshot={invoiceId,accountId,status:"sent",revision:2,currency:"USD",periodStart:"2026-08-01",periodEnd:"2026-08-31",
 notes:"Thanks",sentAt:"2026-09-01T00:00:00Z",voidedAt:null,previewHash:"a".repeat(64),
 balance:{net_due:5000,net_allocated:2000,outstanding:3000,settled:false},previewTotalMinor:5000,previewOutstandingMinor:3000,
 items:[{lineId,obligationId,description:"Lesson",displayMinor:5000,netDue:5000,netAllocated:2000}],pendingSources:[]};
const renderPayload={format:1,businessName:"Original studio",familyName:"Original payer",locale:"en" as const,issueOn:"2026-09-01",currency:"USD",currencyExponent:2 as const,paymentInstructions:"Original payment instructions",paymentProvider:"manual",paymentQrCode:null};
const approved={...snapshot,status:"draft",revision:1,sentAt:null};
async function issuedBytes(){
 return buildInvoicePdf({...renderPayload,periodStart:approved.periodStart,periodEnd:approved.periodEnd,items:[{description:"Lesson",quantity:1,unitCents:5000,amountCents:5000}],subtotalCents:5000,paidCents:2000,notes:"Thanks"});
}
function stub(value:unknown=snapshot,opts:{error?:{code:string;message:string};account?:unknown;missingClaim?:boolean;badHash?:boolean}={}){
 const queries:{table:string;eq:[string,unknown][]}[]=[];
 const rpc=vi.fn(async()=>({data:opts.error?null:value,error:opts.error??null}));
 const client={rpc,from(table:string){
  const log:{table:string;eq:[string,unknown][]}={table,eq:[]};queries.push(log);
  const q={select:()=>q,eq:(k:string,v:unknown)=>{log.eq.push([k,v]);return q;},
   maybeSingle:async()=>({data:table==="billing_accounts"?(opts.account===undefined?account:opts.account):
    table==="invoice_delivery_claims"&&!opts.missingClaim?{document_revision:1,document_hash:"a".repeat(64),state:"delivered",pdf_base64:Buffer.from(await issuedBytes()).toString("base64"),pdf_sha256:opts.badHash?"b".repeat(64):createHash("sha256").update(await issuedBytes()).digest("hex")}:
    table==="invoice_document_revisions"?{snapshot:approved,render_payload:renderPayload,snapshot_hash:"a".repeat(64)}:null,error:null}),
   single:async()=>({data:null,error:null})};
  return q;
 }} as unknown as SupabaseClient;
 return {client,queries,rpc};
}
describe("native invoice PDF",()=>{
 it("renders exact native posted and allocated balances for a sent invoice",async()=>{
  const {client,rpc,queries}=stub();
  const result=await loadInvoicePdf(client,{invoiceId,teacherId});
  expect(result.ok).toBe(true);
  if(!result.ok)return;
  expect(result.data.filename).toBe("invoice-2026-08-01.pdf");
  expect(result.data.pdfBytes.byteLength).toBeGreaterThan(500);
  expect(String.fromCharCode(...result.data.pdfBytes.slice(0,4))).toBe("%PDF");
  expect(result.data.invoice).toMatchObject({subtotal_cents:5000,paidCents:2000,balanceCents:3000,obligationIds:[obligationId]});
  expect(rpc).toHaveBeenCalledWith("ccp_coaching_preview_invoice",{p_invoice:invoiceId});
  expect(queries.find(q=>q.table==="billing_accounts")).toEqual({table:"billing_accounts",eq:[["teacher_id",teacherId],["id",accountId]]});
 });
 it("preserves issued bytes after receipt allocation and payer name changes",async()=>{
  const changed={...snapshot,revision:3,balance:{net_due:5000,net_allocated:5000,outstanding:0,settled:true},previewOutstandingMinor:0,items:[{...snapshot.items[0],netAllocated:5000}]};
  const result=await loadInvoicePdf(stub(changed,{account:{...account,display_name:"Changed payer"}}).client,{invoiceId,teacherId});
  expect(result.ok).toBe(true);
  if(result.ok){expect(Buffer.from(result.data.pdfBytes)).toEqual(Buffer.from(await issuedBytes()));expect(result.data.invoice.balanceCents).toBe(3000);}
  expect(await loadInvoicePdf(stub(snapshot,{missingClaim:true}).client,{invoiceId,teacherId})).toEqual({ok:false,code:"db_error"});
  expect(await loadInvoicePdf(stub(snapshot,{badHash:true}).client,{invoiceId,teacherId})).toEqual({ok:false,code:"pdf_failed"});
 });
 it("rejects unposted sources instead of requesting money against a proposal",async()=>{
  const pending={lineId,displayMinor:1000,previewHash:"b".repeat(64),recipe:{kind:"occurrence"}};
  const {client}=stub({...snapshot,status:"draft",sentAt:null,pendingSources:[pending],previewTotalMinor:6000,previewOutstandingMinor:4000});
  expect(await loadInvoicePdf(client,{invoiceId,teacherId})).toEqual({ok:false,code:"no_items"});
 });
 it("rejects empty and inconsistent documents and enforces draft-only sending",async()=>{
  const {client}=stub({...snapshot,status:"draft",sentAt:null,items:[],balance:{net_due:0,net_allocated:0,outstanding:0,settled:false},previewTotalMinor:0,previewOutstandingMinor:0});
  expect(await loadInvoicePdf(client,{invoiceId,teacherId})).toEqual({ok:false,code:"no_items"});
  expect(await loadInvoicePdf(stub().client,{invoiceId,teacherId,requireDraft:true})).toEqual({ok:false,code:"not_draft"});
  const bad=stub({...snapshot,status:"draft",sentAt:null,items:[{...snapshot.items[0],displayMinor:6000}]});
  expect(await loadInvoicePdf(bad.client,{invoiceId,teacherId})).toEqual({ok:false,code:"db_error"});
 });
 it("distinguishes missing/foreign invoice, missing account, and database failure",async()=>{
  expect(await loadInvoicePdf(stub(null,{error:{code:"42501",message:"denied"}}).client,{invoiceId,teacherId})).toEqual({ok:false,code:"not_found"});
  expect(await loadInvoicePdf(stub(snapshot,{account:null}).client,{invoiceId,teacherId})).toEqual({ok:false,code:"no_billing_account"});
  expect(await loadInvoicePdf(stub(null,{error:{code:"42P01",message:"synthetic failure"}}).client,{invoiceId,teacherId})).toEqual({ok:false,code:"db_error"});
 });
});
