import type {SupabaseClient} from "@supabase/supabase-js";
import {createHash} from "node:crypto";
import {buildStudioExport,parseExportPayload,type StudioDataExport} from "@/lib/data-transfer";
type Db=SupabaseClient;
export class TeacherTransferError extends Error{
 constructor(public status:number,public code:string,message:string){super(message);}
}
const fail=(s:number,c:string,m:string)=>new TeacherTransferError(s,c,m);
export const MAX_MCP_EXPORT_BYTES=512*1024;
export const MAX_MCP_IMPORT_BYTES=2*1024*1024;
export async function teacherExport(db:Db,teacherId:string){return buildStudioExport(db,teacherId);}
const privateFields=/^(private_body|privateBody|privateLocationNote|emailDigest|email|phone|parent_contact|bcc_email|business_contact|address|private_location_note|recipient_email|recipient|recipients|recipient_snapshot|checkout_url|checkout_session_id|meeting_url|transport_reference|pdf_base64|paymentQrCode|payment_qr_code|provider_account|provider_refund_account|provider_refund_id|external_reference|stripe_session_id|stripe_payment_intent_id|payment_intent_id|token_digest|issued_at|access_token|refresh_token|password|client_secret|api_key|.*_secret_key|.*_webhook_secret|.*_publishable_key)$/i;
// Bulk model-visible data is a redacted analysis projection, not a
// restorable exact backup. Suppress provider/capability and contact fields.
export function safeExportValue(value:unknown):unknown{
 if(Array.isArray(value))return value.map(safeExportValue);
 if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).filter(([k])=>!privateFields.test(k)).map(([k,v])=>[k,safeExportValue(v)]));
 return value;
}
export async function teacherSafeExport(db:Db,teacherId:string){
 const full=await teacherExport(db,teacherId);
 const payload=safeExportValue(full);
 const bytes=Buffer.byteLength(JSON.stringify(payload),"utf8");
 if(bytes>MAX_MCP_EXPORT_BYTES)throw fail(413,"EXPORT_TOO_LARGE","Download the exact backup securely from the signed-in website.");
 return {export:payload,restorable:false,portalCredentialsExcluded:true,contactDetailsExcluded:true,bytes};
}
export type TransferPreview={payload:StudioDataExport;sha256:string;counts:Record<string,number>;bytes:number;warnings:string[];operatorRestoreRequired:true};
export function teacherImportPreview(raw:unknown,teacherId:string,maxBytes=MAX_MCP_IMPORT_BYTES):TransferPreview{
 const payload=parseExportPayload(raw);
 if(!payload)throw fail(400,"VALIDATION_ERROR","Backup does not match the current native account contract.");
 if(payload.owner_id!==teacherId)throw fail(403,"BACKUP_OWNER_MISMATCH","Cross-owner restore is not supported.");
 const serialized=JSON.stringify(payload),bytes=Buffer.byteLength(serialized,"utf8");
 if(bytes>maxBytes)throw fail(413,"IMPORT_TOO_LARGE","Backup is too large for this preview. Use the trusted operator restore process.");
 const counts=Object.fromEntries(Object.entries(payload.tables).map(([name,rows])=>[name,rows.length]));
 return {payload,sha256:createHash("sha256").update(serialized).digest("hex"),counts,bytes,operatorRestoreRequired:true,
 warnings:["Review only: envelope, table inventory and owner scope checked. Full column, constraint and source validation requires a verified source, the same owner, an empty target, and an independently authorized trusted operator.","This digest identifies the uploaded JSON preview; it does not attest to source provenance or authorize a restore. Portal links must be reissued."]};
}
export async function teacherImportApply(_db:Db,teacherId:string,raw:unknown,expectedSha256:string):Promise<never>{
 const preview=teacherImportPreview(raw,teacherId);
 if(preview.sha256!==expectedSha256)throw fail(409,"PREVIEW_CHANGED","The uploaded backup differs from the reviewed preview.");
 throw fail(409,"OPERATOR_RESTORE_REQUIRED","Trusted same-owner empty-target restore is required. No records have been modified.");
}
