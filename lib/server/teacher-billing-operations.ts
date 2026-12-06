import {bulkInvoiceResultSchema} from "@/lib/billing-bulk-contract";
import type {SupabaseClient} from "@supabase/supabase-js";
import {createHash,randomUUID} from "node:crypto";
import {successorCheckout} from "@/lib/server/successor-stripe";
import {sendInvoice} from "@/lib/server/invoice-send";
import {teacherInvoiceSendPreview} from "@/lib/server/teacher-invoice-send-preview";
import {coachingSuccessorCall,SuccessorCommandError,successorCommands,invoiceGenerationChoicesSchema,invoiceGenerationCommitSchema,invoiceRegenerateSchema} from "@/lib/server/coaching-successor-service";
async function nativeBillingResponse(db:SupabaseClient,op:string,input:unknown){
 try{return Response.json(await coachingSuccessorCall(db,op,input),{headers:{"Cache-Control":"no-store"}});}
 catch(e){if(e instanceof SuccessorCommandError)return Response.json({code:e.code,error:e.message},{status:e.status});throw e;}
}
export async function teacherBillingGenerate(db:SupabaseClient,_teacherId:string,input:unknown){
 if(!input||typeof input!=="object"||Array.isArray(input))return Response.json({error:"Review exact invoice sources"},{status:400});
 const {operation,...payload}=input as Record<string,unknown>;
 const invalid=()=>Response.json({code:"VALIDATION_ERROR",error:"Choose native obligations or preview exact pending sources; confirm an explicit draft"},{status:400});
 if(operation==="choices"){
  const parsed=invoiceGenerationChoicesSchema.safeParse(payload);
  return parsed.success?nativeBillingResponse(db,"invoice.choices",parsed.data):invalid();
 }
 if(operation==="sourcePreview"){
  const parsed=successorCommands["invoice.sourcePreview"].schema.safeParse(payload);
  return parsed.success?nativeBillingResponse(db,"invoice.sourcePreview",parsed.data):invalid();
 }
 if(operation==="saveDraft"){
  const parsed=invoiceGenerationCommitSchema.safeParse(payload);
  return parsed.success?nativeBillingResponse(db,"invoice.saveDraft",parsed.data):invalid();
 }
 return invalid();
}
const regenerateSchema=invoiceRegenerateSchema.omit({invoiceId:true});
export async function teacherBillingRegenerate(db:SupabaseClient,teacherId:string,id:string,input:unknown){
 const parsed=regenerateSchema.safeParse(input);
 if(!parsed.success)return Response.json({code:"VALIDATION_ERROR",error:"Review exact invoice revision"},{status:400});
 const {data,error}=await db.from("invoices").select("id").eq("teacher_id",teacherId).eq("id",id).maybeSingle();
 if(error)return Response.json({error:"Invoice unavailable"},{status:503});
 if(!data)return Response.json({error:"Invoice not found"},{status:404});
 return nativeBillingResponse(db,"invoice.saveDraft",{...parsed.data,invoiceId:id});
}
export async function teacherBillingCheckout(db:SupabaseClient,teacherId:string,id:string,origin:string,input?:unknown):Promise<Response>{
 return successorCheckout(db,teacherId,id,origin,input);
}

const ACTIONS = ["send","delete","void"] as const;
type BulkAction=(typeof ACTIONS)[number];
const BULK_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function verifiedBulkIds(ids:unknown):ids is string[]{
 return Array.isArray(ids)&&ids.length>=1&&ids.length<=50&&
  ids.every(id=>typeof id==="string"&&BULK_ID.test(id))&&
  new Set(ids).size===ids.length;
}
/** Privacy-safe, nonmutating, owner-scoped preview with exact recipient
 * fingerprint. Both channels use the same snapshot before external email. */
export async function teacherBillingBulkPreview(
 db:SupabaseClient,teacherId:string,ids:unknown,
 includeRecipients=false,
):Promise<Response>{
 if(!verifiedBulkIds(ids))
  return Response.json({error:"Select 1–50 distinct invoice IDs"},{status:400});
 const results=[];
 for(const id of ids){
  try{
   const item=await teacherInvoiceSendPreview(db,teacherId,id,true);
   if(!item.deliveryPossible){
     results.push({id,ok:false,error:"Billing account has no approved email recipients"});
   }else{
     results.push({id,ok:true,preview:item});
   }
  }catch{
   // Do not reveal whether an invoice belongs to a different teacher.
   results.push({id,ok:false,error:"Invoice unavailable or not sendable"});
  }
 }
 const fingerprint=results.map(item=>({
  id:item.id,ok:item.ok,
  ...(item.ok?{preview:item.preview}:{}),
 }));
 const previewDigest=createHash("sha256").update(JSON.stringify(fingerprint))
   .digest("hex");
 const failed=results.filter(x=>!x.ok).length;
 return Response.json({
  ok:failed===0,ids,
  // A digest is authorization to proceed after reviewing all destinations.
  // The anonymized preview deliberately cannot mint that authorization.
  previewDigest:includeRecipients?previewDigest:null,
  readyCount:results.length-failed,
  failedCount:failed,
  results:results.map(item=>({
   id:item.id,ok:item.ok,
   ...(item.ok?{preview:includeRecipients?item.preview:{
    ...item.preview,recipients:undefined,approvalDigest:null,recipientHash:null,
   }}:{error:item.error}),
  })),
 },{headers:{"Cache-Control":"no-store"}});
}

export async function teacherBillingBulk(supabase:SupabaseClient,teacherId:string,
 teacherEmail:string|undefined,origin:string,body:{
  action?:string;ids?:unknown;confirmedEmail?:boolean;previewDigest?:string,
 }):Promise<Response>{
  if(!body||typeof body!=="object"||Array.isArray(body)||
    Object.keys(body).some(k=>!["action","ids","confirmedEmail","previewDigest"].includes(k))||
    !verifiedBulkIds(body.ids)||!ACTIONS.includes(body.action as BulkAction))
    return Response.json({error:"Invalid invoice bulk request"},{status:400});
  const action=body.action as BulkAction;
  const ids=body.ids;
  if(action!=="send")return Response.json({code:"INDIVIDUAL_DOCUMENT_REVIEW_REQUIRED",error:"Review and void each exact document revision; deletion is not supported."},{status:409});
  const approvals=new Map<string,string>();
  if(action==="send"){
    if(body.confirmedEmail!==true||
       typeof body.previewDigest!=="string"||
       !/^[0-9a-f]{64}$/i.test(body.previewDigest))
      return Response.json({
       error:"Review all family email recipients and confirm sending before bulk delivery",
      },{status:400});
    const previewResponse=await teacherBillingBulkPreview(
      supabase,teacherId,ids,true);
    if(!previewResponse.ok)
      return Response.json({error:"Unable to verify invoice recipients"},{status:409});
    const preview=await previewResponse.json() as {
      ok:boolean;previewDigest:string;results:Array<{id:string;ok:boolean;preview?:{approvalDigest:string|null}}>,
    };
    if(!preview.ok||preview.previewDigest!==body.previewDigest)
      return Response.json({
       error:"Invoice, amount or recipient list changed; review again before sending",
      },{status:409});
    for(const row of preview.results)if(row.ok&&row.preview?.approvalDigest)approvals.set(row.id,row.preview.approvalDigest);
  }
  const results: { id: string; ok: boolean; error?: string }[] = [];

  for (const id of ids) {
    if (action === "send") {
      const result = await sendInvoice(supabase, {
        invoiceId: id,
        teacherId: teacherId,
        teacherEmail: teacherEmail,
        origin,approval:{approvalDigest:approvals.get(id),idempotencyKey:randomUUID(),confirmed:true,confirmedEmail:true},
      });
      results.push({
        id,
        ok: result.ok,
        error:
          result.error ??
          result.emailError ??
          result.checkoutError,
      });
      continue;
    }

  }

  const succeeded = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);

  return Response.json(bulkInvoiceResultSchema.parse({
    ok: failed.length === 0,
    succeeded,
    failed,
    results,
  }),{headers:{"Cache-Control":"no-store"}});
}
