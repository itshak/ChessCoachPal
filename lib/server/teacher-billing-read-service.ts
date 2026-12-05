import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {oneToOne} from "@/lib/schedule";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";

type Db=SupabaseClient;
export class TeacherBillingError extends Error {
 constructor(public status:number,public code:string,message:string){super(message);}
}
const failure=(status:number,code:string,message:string)=>new TeacherBillingError(status,code,message);
const money=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const uuid=z.string().uuid();
const invoiceSchema=z.object({
 invoiceId:uuid,accountId:uuid,currency:z.string().regex(/^[A-Z]{3}$/),
 periodStart:z.iso.date(),periodEnd:z.iso.date(),status:z.enum(["draft","sent","void"]),
 revision:z.number().int().positive(),notes:z.string(),sentAt:z.string().nullable(),voidedAt:z.string().nullable(),
 balance:z.object({net_due:money,net_allocated:money,outstanding:money,settled:z.boolean()}),
 previewTotalMinor:money,previewOutstandingMinor:money,previewHash:z.string().regex(/^[a-f0-9]{64}$/),
 items:z.array(z.object({lineId:uuid,obligationId:uuid,description:z.string(),displayMinor:money,netDue:money,netAllocated:money})),
 pendingSources:z.array(z.object({lineId:uuid,displayMinor:money,previewHash:z.string().regex(/^[a-f0-9]{64}$/),recipe:z.unknown()})),
}).refine(x=>x.balance.net_due-x.balance.net_allocated===x.balance.outstanding&&
 x.previewTotalMinor===x.balance.net_due+x.pendingSources.reduce((s,r)=>s+r.displayMinor,0)&&
 x.previewOutstandingMinor===x.balance.outstanding+x.pendingSources.reduce((s,r)=>s+r.displayMinor,0),"Inconsistent invoice balance");
type Snapshot=z.infer<typeof invoiceSchema>;
const accountSchema=z.object({id:uuid,display_name:z.string(),account_kind:z.string(),contact_id:uuid.nullable()});
export async function readInvoiceSnapshot(db:Db,id:string):Promise<Snapshot>{
 try{
  const checked=invoiceSchema.safeParse(await coachingSuccessorCall(db,"invoice.preview",{invoiceId:id}));
  if(!checked.success||checked.data.invoiceId!==id)throw failure(503,"INVOICE_BALANCE_UNAVAILABLE","Invoice balance unavailable");
  return checked.data;
 }catch(error){
  if(error instanceof SuccessorCommandError)throw failure(error.status===403?404:error.status,error.status===403?"NOT_FOUND":error.code,error.message);
  throw error;
 }
}
export async function teacherInvoiceDetail(db:Db,teacherId:string,id:string){
 const invoice=await readInvoiceSnapshot(db,id);
 const {data,error}=await db.from("billing_accounts").select("id,display_name,account_kind,contact_id")
  .eq("teacher_id",teacherId).eq("id",invoice.accountId).maybeSingle();
 const payer=accountSchema.safeParse(data);
 if(error||!payer.success)throw failure(503,"INVOICE_ACCOUNT_UNAVAILABLE","Invoice billing account unavailable");
 return {...invoice,billingAccount:{id:payer.data.id,displayName:payer.data.display_name,accountKind:payer.data.account_kind,contactId:payer.data.contact_id}};
}
type Detail=Awaited<ReturnType<typeof teacherInvoiceDetail>>;
/** Model-facing detail: no account contact ID or private notes unless explicitly requested.
 * Snapshot schemas intentionally strip source hashes, provider IDs and URLs. */
export function safeInvoice(invoice:Detail,showPrivate=false){
 const {billingAccount:{contactId,...account},notes,...snapshot}=invoice;
 return {...snapshot,billingAccount:{...account,...(showPrivate?{contactId}:{})},...(showPrivate?{notes}:{})};
}
export async function teacherInvoicesList(db:Db,teacherId:string,opts:{status?:string;offset?:number;limit?:number}={}){
 const limit=Math.min(100,Math.max(1,opts.limit??50)),offset=Math.max(0,opts.offset??0);
 if(opts.status&&!["draft","sent","void"].includes(opts.status))throw failure(400,"INVALID_DOCUMENT_STATUS","Filter by document status, not settlement");
 let q=db.from("invoices").select("id,created_at,billing_accounts(display_name)")
  .eq("teacher_id",teacherId).order("created_at",{ascending:false}).order("id").range(offset,offset+limit);
 if(opts.status)q=q.eq("document_status",opts.status);
 const {data,error}=await q;
 if(error)throw failure(503,"INVOICES_UNAVAILABLE","Invoices unavailable");
 const invoices=[];
 // Limit concurrent queries; each balance is a single SQL snapshot.
 const page=(data??[]).slice(0,limit);
 for(let i=0;i<page.length;i+=8){
  const batch=await Promise.all(page.slice(i,i+8).map(async row=>{
   const snap=await readInvoiceSnapshot(db,row.id);
   const payer=oneToOne(row.billing_accounts as {display_name:string}|{display_name:string}[]|null);
   if(!payer)throw failure(503,"INVOICE_ACCOUNT_UNAVAILABLE","Invoice billing account unavailable");
   return {id:snap.invoiceId,billingAccountId:snap.accountId,billingAccountName:payer.display_name,
    status:snap.status,revision:snap.revision,currency:snap.currency,periodStart:snap.periodStart,periodEnd:snap.periodEnd,
    createdAt:row.created_at,sentAt:snap.sentAt,balance:snap.balance,
    previewTotalMinor:snap.previewTotalMinor,previewOutstandingMinor:snap.previewOutstandingMinor,
    pendingSourceCount:snap.pendingSources.length};
  }));
  invoices.push(...batch);
 }
 return {invoices,nextOffset:(data?.length??0)>limit?offset+limit:null};
}

const datePattern=/^\d{4}-\d{2}-\d{2}$/;
function csvValue(input:unknown){
 let value=String(input??"");
 if(/^[\s\u0000-\u001f]*[=+@-]/.test(value))value="'"+value;
 if(/[",\n\r]/.test(value))return '"'+value.replace(/"/g,'""')+'"';
 return value;
}
/** Export cash events, never invoice totals or allocations as cash.
 * Refunds are separate dated rows with their source receipt ID.
 * Amounts are in exact minor currency units, including zero-decimal currencies. */
export async function teacherPaymentsExport(db:Db,teacherId:string,opts:{from?:string;to?:string}={}){
 if((opts.from&&(!datePattern.test(opts.from)||!z.iso.date().safeParse(opts.from).success))||
  (opts.to&&(!datePattern.test(opts.to)||!z.iso.date().safeParse(opts.to).success))||
  (opts.from&&opts.to&&opts.from>opts.to))
  throw failure(400,"VALIDATION_ERROR","Provide an ordered YYYY-MM-DD accounting date range");
 const end=opts.to?new Date(Date.parse(opts.to+"T00:00:00Z")+86400000).toISOString():null;
 const records:{at:string;id:string;cells:unknown[]}[]=[];
 for(const event of ["receipt","refund"] as const){
  for(let offset=0;;offset+=500){
   if(offset>100000)throw failure(413,"EXPORT_TOO_LARGE","Use a narrower accounting date range");
   if(event==="receipt"){
    let q=db.from("received_payments").select("id,received_at,created_at,billing_account_id,amount_cents,currency,method,method_label,provenance,external_reference,note,billing_accounts(display_name)")
     .eq("teacher_id",teacherId).order("received_at").order("id").range(offset,offset+499);
    if(opts.from)q=q.gte("received_at",opts.from+"T00:00:00Z");
    if(end)q=q.lt("received_at",end);
    const {data,error}=await q;
    if(error)throw failure(503,"EXPORT_UNAVAILABLE","Unable to export receipts");
    for(const p of data??[]){
     const payer=oneToOne(p.billing_accounts as {display_name:string}|{display_name:string}[]|null);
     records.push({at:p.received_at,id:p.id,cells:[p.received_at,"receipt",p.id,p.id,p.billing_account_id,payer?.display_name??"",p.amount_cents,p.currency,p.method,p.method_label,p.provenance,p.external_reference,p.note,p.created_at]});
    }
    if((data?.length??0)<500)break;
   }else{
    let q=db.from("financial_reversals").select("id,effective_at,created_at,amount_cents,reason,received_payment_id")
     .eq("teacher_id",teacherId).eq("kind","payment_refund").order("effective_at").order("id").range(offset,offset+499);
    if(opts.from)q=q.gte("effective_at",opts.from+"T00:00:00Z");
    if(end)q=q.lt("effective_at",end);
    const {data,error}=await q;
    if(error)throw failure(503,"EXPORT_UNAVAILABLE","Unable to export refund evidence");
    const ids=[...new Set((data??[]).map(r=>r.received_payment_id as string))];
    const receipts=ids.length?await db.from("received_payments").select("id,billing_account_id,currency,method,method_label,provenance,billing_accounts(display_name)").eq("teacher_id",teacherId).in("id",ids):{data:[],error:null};
    if(receipts.error)throw failure(503,"EXPORT_UNAVAILABLE","Unable to verify refund source");
    const byId=new Map((receipts.data??[]).map(r=>[r.id,r]));
    for(const r of data??[]){
     const p=byId.get(r.received_payment_id);
     if(!p)throw failure(503,"EXPORT_UNAVAILABLE","Missing refund source");
     const payer=oneToOne(p.billing_accounts as {display_name:string}|{display_name:string}[]|null);
     // Positive magnitude plus explicit event kind avoids misleading sign or
     // spreadsheet formula execution. Economic time is separate from record time.
     records.push({at:r.effective_at,id:r.id,cells:[r.effective_at,"refund",r.id,r.received_payment_id,p.billing_account_id,payer?.display_name??"",r.amount_cents,p.currency,p.method,p.method_label,p.provenance,"",r.reason,r.created_at]});
    }
    if((data?.length??0)<500)break;
   }
  }
 }
 records.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id));
 const header="event_at,event_kind,event_id,receipt_id,billing_account_id,billing_account,amount_minor,currency,method,method_label,receipt_provenance,external_reference,note,recorded_at";
 return {csv:[header,...records.map(r=>r.cells.map(csvValue).join(","))].join("\n")+"\n",rowCount:records.length};
}
