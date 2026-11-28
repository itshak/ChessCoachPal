import "server-only";
import {createHmac,createHash,timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {libraryRevision} from "@/lib/material-library-review-contract";
import {MaterialLibraryError} from "@/lib/server/material-library-mutations";
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const schema=z.object({v:z.literal(1),owner:z.string().uuid(),filter:digest,revision:libraryRevision,
 snapshot:digest,offset:z.number().int().min(1).max(102000),expiresAt:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)}).strict();
export const LIBRARY_CURSOR_TTL_MS=10*60*1000;
function fail():never{throw new MaterialLibraryError("STALE_CURSOR",409);}
function sign(body:string){
 const root=process.env.TOKEN_ENCRYPTION_KEY??"";
 if(!/^[a-f0-9]{64}$/i.test(root))throw new MaterialLibraryError("RETRYABLE_CONFLICT",503);
 const key=createHmac("sha256",Buffer.from(root,"hex")).update("ChessCoachPal/material-library/page-cursor/v1").digest();
 return createHmac("sha256",key).update(body,"ascii").digest();
}
function canonical(v:unknown):unknown{
 if(Array.isArray(v))return v.map(canonical);
 if(v!==null&&typeof v==="object")return Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined)
  .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,x])=>[k,canonical(x)]));
 return v;
}
export function libraryFilterDigest(value:unknown){return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");}
export function sealLibraryCursor(owner:string,filter:string,revision:number,snapshot:string,offset:number,now:number){
 const payload=schema.parse({v:1,owner:owner.toLowerCase(),filter,revision,snapshot,offset,expiresAt:now+LIBRARY_CURSOR_TTL_MS});
 const body=Buffer.from(JSON.stringify(payload)).toString("base64url");
 return body+"."+sign(body).toString("base64url");
}
export function openLibraryCursor(token:string,owner:string,filter:string,now:number){
 if(token.length>2048)return fail();
 const parts=token.split(".");
 if(parts.length!==2||!/^[A-Za-z0-9_-]+$/.test(parts[0])||!/^[A-Za-z0-9_-]{43}$/.test(parts[1]))return fail();
 const [body,signature]=parts;const bytes=Buffer.from(signature,"base64url"),expected=sign(body);
 if(bytes.length!==expected.length||bytes.toString("base64url")!==signature||!timingSafeEqual(bytes,expected))return fail();
 let value:unknown;
 try{const decoded=Buffer.from(body,"base64url");if(decoded.toString("base64url")!==body)return fail();value=JSON.parse(decoded.toString("utf8"));}catch{return fail();}
 const parsed=schema.safeParse(value);
 if(!parsed.success||parsed.data.owner!==owner.toLowerCase()||parsed.data.filter!==filter||parsed.data.expiresAt<=now)return fail();
 return parsed.data;
}
