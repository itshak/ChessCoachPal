import {describe,it,expect,vi,afterEach} from "vitest";
import {randomUUID} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {prepareLibraryReview,executeLibraryReviewedMutation,executeLibraryDirectMutation}
 from "@/lib/server/material-library-mutations";
import {sealLibraryPreview,LIBRARY_PREVIEW_TTL_MS} from "@/lib/server/material-library-preview-token";
import type {LibraryReviewedPayload} from "@/lib/material-library-review-contract";
const owner=randomUUID(),id=randomUUID(),parent=randomUUID(),material=randomUUID(),requestId=randomUUID();
const now=1800000000000,digest="a".repeat(64),proof=digest+"."+now+"."+"b".repeat(64),rev=7;
const expectedLibraryRevision=rev;
afterEach(()=>vi.unstubAllEnvs());
function dbStub(data:unknown,error:null|{code:string;message:string}=null){
 const rpc=vi.fn(async()=>({data,error}));
 return {db:{rpc} as unknown as SupabaseClient,rpc};
}
const commit=(previewToken:string)=>({previewToken,requestId,expectedLibraryRevision,confirmed:true as const});
const key=()=>vi.stubEnv("TOKEN_ENCRYPTION_KEY","1".repeat(64));
function receipt(operation:string,replayed:boolean,extra:Record<string,unknown>={}){
 return {requestId,operation,libraryRevision:8,replayed,changedCollections:1,addedMemberships:0,
 removedMemberships:0,collectionIds:[id],materialIds:[],...extra};
}
describe("shared library mutation boundary",()=>{
 const cases:[LibraryReviewedPayload,string,string,Record<string,unknown>][]=[
  [{operation:"collection_move",input:{expectedLibraryRevision,id,parentId:parent,beforeId:null}},
   "collection_move_preview","collection_move_commit",{p_id:id,p_parent_id:parent,p_before_id:null}],
  [{operation:"collection_archive",input:{expectedLibraryRevision,id}},
   "collection_archive_preview","collection_archive_commit",{p_id:id}],
  [{operation:"collection_restore",input:{expectedLibraryRevision,id,rootParentId:null,rootName:"Restored",
    descendantRenames:[{id:parent,name:"Child"}]}},
   "collection_restore_preview","collection_restore_commit",{p_id:id,p_parent_id:null,p_root_name:"Restored",
    p_descendant_renames:[{id:parent,name:"Child"}]}],
  [{operation:"restructure",input:{expectedLibraryRevision,changes:[{type:"move",id,parentId:parent,beforeId:null}]}},
   "restructure_preview","restructure_commit",{p_changes:[{type:"move",id,parentId:parent,beforeId:null}]}],
  [{operation:"template_apply",input:{expectedLibraryRevision,templateId:"levels",version:2,locale:"he",parentId:parent,
    nodes:[{key:"a",parentKey:null,name:"פתיחות",description:"",order:0}]}},
   "template_preview","template_apply",{p_template_id:"levels",p_template_version:2,p_locale:"he",p_parent_id:parent,
    p_nodes:[{key:"a",parentKey:null,name:"פתיחות",description:"",order:0}]}],
  [{operation:"import",input:{expectedLibraryRevision,format:"library-v1",rows:[{type:"membership",collectionSourceId:id,materialSourceId:material}],
    materialMappings:[{sourceId:material,targetId:material}],collectionMappings:[{sourceId:id,targetId:parent}]}},
   "import_preview","import_commit",{p_rows:[{type:"membership",collectionSourceId:id,materialSourceId:material}],
    p_material_mappings:[{sourceId:material,targetId:material}],p_collection_mappings:[{sourceId:id,targetId:parent}]}],
 ];
 for(const [review,previewName,commitName,args] of cases){
  it("forwards exact reviewed fields and selects receipt-only expiry for "+review.operation,async()=>{
   key();
   const plan={operation:review.operation,libraryRevision:rev,impactDigest:digest,reviewProof:proof,
     affectedCollections:1,affectedMemberships:0,committable:true};
   const {db,rpc}=dbStub(plan);
   const prepared=await prepareLibraryReview(db,owner,review,now);
   const previewArgs={p_expected_revision:rev,...args};
   expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_"+previewName,previewArgs);
   const extra=review.operation==="import"?{collectionMappings:[{sourceId:id,targetId:parent}]}:{};
   const fresh=dbStub(receipt(review.operation,false,extra));
   await executeLibraryReviewedMutation(fresh.db,owner,review.operation,commit(prepared.previewToken),now+1);
   const commitArgs={...previewArgs,p_request_id:requestId,p_review_proof:proof,p_confirmed:true};
   expect(fresh.rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_"+commitName,{...commitArgs,p_replay_only:false});
   const expired=dbStub(receipt(review.operation,true,extra));
   const result=await executeLibraryReviewedMutation(expired.db,owner,review.operation,commit(prepared.previewToken),now+LIBRARY_PREVIEW_TTL_MS);
   expect(result.replayed).toBe(true);
   expect(expired.rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_"+commitName,{...commitArgs,p_replay_only:true});
  });
 }
 it("rejects an expired missing receipt without falling back to a write",async()=>{
  key();
  const review=cases[0][0],previewToken=sealLibraryPreview(owner,review,proof,now).previewToken;
  const {db,rpc}=dbStub(null,{code:"22023",message:"PREVIEW_EXPIRED"});
  await expect(executeLibraryReviewedMutation(db,owner,review.operation,commit(previewToken),now+LIBRARY_PREVIEW_TTL_MS))
    .rejects.toMatchObject({code:"PREVIEW_EXPIRED"});
  expect(rpc).toHaveBeenCalledTimes(1);
 });
 it("rejects an unexpected non-replayed receipt in expired mode and foreign token before RPC",async()=>{
  key();
  const review=cases[0][0],previewToken=sealLibraryPreview(owner,review,proof,now).previewToken;
  const {db,rpc}=dbStub(receipt(review.operation,false));
  await expect(executeLibraryReviewedMutation(db,randomUUID(),review.operation,commit(previewToken),now))
    .rejects.toMatchObject({code:"STALE_PREVIEW"});
  expect(rpc).not.toHaveBeenCalled();
  await expect(executeLibraryReviewedMutation(db,owner,review.operation,commit(previewToken),now+LIBRARY_PREVIEW_TTL_MS))
    .rejects.toMatchObject({code:"RETRYABLE_CONFLICT"});
 });
 it("validates direct mutation inputs and sends empty description as an explicit clear",async()=>{
  const {db,rpc}=dbStub(receipt("collection_rename",false));
  await executeLibraryDirectMutation(db,{operation:"collection_rename",input:{requestId,expectedLibraryRevision,id,description:""}});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_collection_rename",
   {p_request_id:requestId,p_expected_revision:rev,p_id:id,p_name:null,p_description:""});
 });
 it("never exposes an unknown SQL exception",async()=>{
  const {db}=dbStub(null,{code:"XX000",message:"private table and row identifiers"});
  await expect(executeLibraryDirectMutation(db,{operation:"membership_add",input:{requestId,expectedLibraryRevision,materialId:material,collectionId:id}}))
    .rejects.toMatchObject({code:"RETRYABLE_CONFLICT",message:"RETRYABLE_CONFLICT"});
 });
});
