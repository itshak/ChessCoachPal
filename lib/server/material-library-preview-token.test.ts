import {afterEach,describe,expect,it,vi} from "vitest";
import {randomUUID} from "node:crypto";
import {libraryImportPreviewSchema,libraryRestructurePreviewSchema,
 type LibraryReviewedPayload} from "@/lib/material-library-review-contract";
import {sealLibraryPreview,inspectLibraryPreview,requireFreshLibraryPreview,
 LIBRARY_PREVIEW_TTL_MS} from "@/lib/server/material-library-preview-token";
const owner=randomUUID(),id=randomUUID(),requestId=randomUUID();
const now=1_800_000_000_000;
const reviewed:LibraryReviewedPayload={operation:"collection_move",input:{id,parentId:null,beforeId:null,expectedLibraryRevision:5}};
const digest="a".repeat(64)+"."+now+"."+"b".repeat(64);
afterEach(()=>vi.unstubAllEnvs());
function token(){
 vi.stubEnv("TOKEN_ENCRYPTION_KEY","1".repeat(64));
 return sealLibraryPreview(owner,reviewed,digest,now).previewToken;
}
const commit=(previewToken:string)=>({previewToken,requestId,expectedLibraryRevision:5,confirmed:true as const});
describe("signed material library review envelopes",()=>{
 it("round-trips the exact reviewed operation, owner, revision and SQL digest",()=>{
  const input=commit(token());
  const result=requireFreshLibraryPreview(owner,"collection_move",input,now+1);
  expect(result.envelope.review).toEqual(reviewed);
  expect(result.envelope.reviewProof).toBe(digest);
  expect(result.requestId).toBe(requestId);
  expect(result.expired).toBe(false);
 });
 it("rejects a changed token, owner, operation, revision or confirmation",()=>{
  const original=token(),input=commit(original);
  const [body,sig]=original.split(".");
  const tampered=body.slice(0,-1)+(body.endsWith("A")?"B":"A")+"."+sig;
  expect(()=>requireFreshLibraryPreview(owner,"collection_move",commit(tampered),now)).toThrow("STALE_PREVIEW");
  expect(()=>requireFreshLibraryPreview(randomUUID(),"collection_move",input,now)).toThrow("STALE_PREVIEW");
  expect(()=>requireFreshLibraryPreview(owner,"collection_archive",input,now)).toThrow("STALE_PREVIEW");
  expect(()=>requireFreshLibraryPreview(owner,"collection_move",{...input,expectedLibraryRevision:6},now)).toThrow("STALE_PREVIEW");
  expect(()=>requireFreshLibraryPreview(owner,"collection_move",{...input,confirmed:false} as unknown as typeof input,now)).toThrow("INVALID_INPUT");
 });
 it("never authorizes a new mutation at or after the exact expiry boundary",()=>{
  const input=commit(token());
  const at=now+LIBRARY_PREVIEW_TTL_MS;
  expect(inspectLibraryPreview(owner,"collection_move",input,at).expired).toBe(true);
  expect(()=>requireFreshLibraryPreview(owner,"collection_move",input,at)).toThrow("PREVIEW_EXPIRED");
  expect(requireFreshLibraryPreview(owner,"collection_move",input,at-1).expired).toBe(false);
 });
 it("fails closed without the server key and rejects tokens after key rotation",()=>{
  const input=commit(token());
  vi.stubEnv("TOKEN_ENCRYPTION_KEY","");
  expect(()=>requireFreshLibraryPreview(owner,"collection_move",input,now)).toThrow("RETRYABLE_CONFLICT");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY","2".repeat(64));
  expect(()=>requireFreshLibraryPreview(owner,"collection_move",input,now)).toThrow("STALE_PREVIEW");
 });
 it("rejects unknown root/operation fields, malformed mappings and oversized plans",()=>{
  const base={expectedLibraryRevision:0,changes:[{type:"create",localId:id,parentId:null,name:"Endgames",description:""}]};
  expect(libraryRestructurePreviewSchema.safeParse(base).success).toBe(true);
  expect(libraryRestructurePreviewSchema.safeParse({...base,teacherId:owner}).success).toBe(false);
  expect(libraryRestructurePreviewSchema.safeParse({...base,changes:[{...base.changes[0],archived:true}]}).success).toBe(false);
  expect(libraryRestructurePreviewSchema.safeParse({...base,changes:Array(101).fill(base.changes[0])}).success).toBe(false);
  const mapping={sourceId:id,targetId:randomUUID()};
  expect(libraryImportPreviewSchema.safeParse({format:"library-v1",expectedLibraryRevision:0,
   rows:[{type:"membership",collectionSourceId:id,materialSourceId:id}],
   materialMappings:[mapping,mapping],collectionMappings:[]}).success).toBe(false);
 });
});
