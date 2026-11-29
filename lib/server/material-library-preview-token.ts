import "server-only";
import {createHmac,timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {LIBRARY_REVIEW_LIMIT,libraryReviewCommitSchema,libraryReviewedPayloadSchema,
 type LibraryReviewedPayload,type LibraryReviewCommit} from "@/lib/material-library-review-contract";

export const LIBRARY_PREVIEW_TTL_MS=10*60*1000;
const envelopeSchema=z.object({
 version:z.literal(1),owner:z.string().uuid(),issuedAt:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
 expiresAt:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
 reviewProof:z.string().regex(/^[0-9a-f]{64}\.[0-9]{13}\.[0-9a-f]{64}$/),review:libraryReviewedPayloadSchema,
}).strict();
export class LibraryPreviewError extends Error {
 constructor(public code:"INVALID_INPUT"|"STALE_PREVIEW"|"PREVIEW_EXPIRED"|"LIMIT_EXCEEDED"|"RETRYABLE_CONFLICT"){
  super(code);
 }
}
const fail=(code:LibraryPreviewError["code"]):never=>{throw new LibraryPreviewError(code);};
function signingKey(){
 // Domain-separate signing from existing token encryption; no browser-visible
 // or provider credential and no fallback to a hard-coded development key.
 const root=process.env.TOKEN_ENCRYPTION_KEY??"";
 if(!/^[a-f0-9]{64}$/i.test(root))return fail("RETRYABLE_CONFLICT");
 return createHmac("sha256",Buffer.from(root,"hex")).update("ChessCoachPal/material-library/preview-signing/v1").digest();
}
function sign(body:string){
 return createHmac("sha256",signingKey()).update(body,"ascii").digest();
}
function checkBound(value:unknown){
 if(Buffer.byteLength(JSON.stringify(value),"utf8")>LIBRARY_REVIEW_LIMIT)fail("LIMIT_EXCEEDED");
}
export function sealLibraryPreview(owner:string,review:LibraryReviewedPayload,reviewProof:string,now=Date.now()){
 // Never advertise a later expiry than the database-issued proof.
 const issuedAt=Math.min(now,Number(reviewProof.split('.')[1]));
 const payload=envelopeSchema.parse({version:1,owner:owner.toLowerCase(),issuedAt,
  expiresAt:issuedAt+LIBRARY_PREVIEW_TTL_MS,reviewProof,review});
 checkBound(payload);
 const body=Buffer.from(JSON.stringify(payload),"utf8").toString("base64url");
 const previewToken=body+"."+sign(body).toString("base64url");
 // The eventual commit root and response must fit the same cap.
 checkBound({requestId:"00000000-0000-4000-8000-000000000000",confirmed:true,
  expectedLibraryRevision:review.input.expectedLibraryRevision,previewToken});
 return {previewToken,expiresAt:new Date(payload.expiresAt).toISOString()};
}
/** Authenticates the complete reviewed envelope including owner, operation
 * and revision. An expired envelope may be passed ONLY to the exact SQL receipt-only
 * branch; never authorize an ordinary mutation from it.
 * No public tool or API is wired to this module in the schema candidate.
 */
export function inspectLibraryPreview(owner:string,operation:LibraryReviewedPayload["operation"],
 raw:LibraryReviewCommit,now=Date.now()){
 checkBound(raw);
 const parsed=libraryReviewCommitSchema.safeParse(raw);
 if(!parsed.success)return fail("INVALID_INPUT");
 const parts=parsed.data.previewToken.split(".");
 if(parts.length!==2||!parts[0]||!parts[1]||
    !/^[A-Za-z0-9_-]+$/.test(parts[0])||!/^[A-Za-z0-9_-]{43}$/.test(parts[1]))
  return fail("STALE_PREVIEW");
 const [body,encodedSignature]=parts;
 const sig=Buffer.from(encodedSignature,"base64url");
 const expected=sign(body);
 if(sig.length!==expected.length||sig.toString("base64url")!==encodedSignature||!timingSafeEqual(sig,expected))
  return fail("STALE_PREVIEW");
 let decoded:unknown;
 try{
  const bytes=Buffer.from(body,"base64url");
  if(bytes.toString("base64url")!==body)return fail("STALE_PREVIEW");
  decoded=JSON.parse(bytes.toString("utf8"));
 }catch{return fail("STALE_PREVIEW");}
 const result=envelopeSchema.safeParse(decoded);
 if(!result.success)return fail("STALE_PREVIEW");
 const envelope=result.data;
 if(envelope.owner!==owner.toLowerCase()||envelope.review.operation!==operation||
    envelope.review.input.expectedLibraryRevision!==parsed.data.expectedLibraryRevision||
    envelope.expiresAt-envelope.issuedAt!==LIBRARY_PREVIEW_TTL_MS||
    envelope.issuedAt>now)
  return fail("STALE_PREVIEW");
 return {envelope,requestId:parsed.data.requestId,expired:now>=envelope.expiresAt};
}
export function requireFreshLibraryPreview(owner:string,operation:LibraryReviewedPayload["operation"],
 raw:LibraryReviewCommit,now=Date.now()){
 const result=inspectLibraryPreview(owner,operation,raw,now);
 if(result.expired)return fail("PREVIEW_EXPIRED");
 return result;
}
