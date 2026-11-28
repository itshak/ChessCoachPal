import "server-only";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {libraryName,libraryRevision,LIBRARY_REVIEW_LIMIT,type LibraryReviewedPayload} from "@/lib/material-library-review-contract";
import {libraryPublicPlanSchema,libraryPreviewChangeSchema,type LibraryPreviewChange} from "@/lib/material-library-preview-contract";
import {prepareLibraryReview,MaterialLibraryError} from "@/lib/server/material-library-mutations";
const uuid=z.string().uuid(),parentId=uuid.nullable();
const nodeSchema=z.object({id:uuid,parent_id:parentId,name:libraryName,archived_at:z.iso.datetime({offset:true}).nullable()}).strict();
type Node=z.infer<typeof nodeSchema>;
const counts=z.object({operation:z.enum(["collection_move","collection_archive","collection_restore","template_apply","restructure","import"]),
 libraryRevision,affectedCollections:z.number().int().min(0).max(2000),affectedMemberships:z.number().int().min(0).max(100000),
 added:z.number().int().min(0).max(100000).optional(),removed:z.number().int().min(0).max(100000).optional()}).passthrough();
const treePlan=z.object({collectionId:uuid,parentId,rootName:libraryName.nullable(),collectionIds:z.array(uuid).min(1).max(2000),
 descendantRenames:z.array(z.object({id:uuid,name:libraryName}).strict()).max(100)}).passthrough();
const templatePlan=z.object({nodes:z.array(z.object({id:uuid,parentId,name:libraryName}).passthrough()).min(1).max(100)}).passthrough();
const actions=z.discriminatedUnion("type",[
 z.object({type:z.literal("create"),collectionId:uuid,parentId,name:libraryName}).passthrough(),
 z.object({type:z.literal("rename"),collectionId:uuid,name:libraryName}).passthrough(),
 z.object({type:z.literal("move"),collectionId:uuid,parentId}).passthrough(),
 z.object({type:z.literal("add"),collectionId:uuid,materialId:uuid,effective:z.boolean()}).passthrough(),
 z.object({type:z.literal("remove"),collectionId:uuid,materialId:uuid,effective:z.boolean()}).passthrough(),
]);
const bulkPlan=z.object({actions:z.array(actions).max(100)}).passthrough();
const fail=(code:"RETRYABLE_CONFLICT"|"STALE_PREVIEW"|"LIMIT_EXCEEDED",status:number):never=>{throw new MaterialLibraryError(code,status);};
function checked<T>(schema:z.ZodType<T>,value:unknown):T{
 const parsed=schema.safeParse(value);if(!parsed.success)return fail("RETRYABLE_CONFLICT",503);return parsed.data;
}
/** Pure bounded projection of exact SQL targets. Never invent or resolve a
 * collection by title. Work from the already-authorized tree and SQL actions.
 */
export function projectLibraryPlan(raw:unknown,rows:Node[]){
 const header=checked(counts,raw);
 const nodes=new Map(rows.map(n=>[n.id,{...n}]));
 if(nodes.size!==rows.length||nodes.size>2000)return fail("RETRYABLE_CONFLICT",503);
 const changes:LibraryPreviewChange[]=[];
 let changeCount=0;
 function emit(change:LibraryPreviewChange){changeCount++;if(changes.length<100)changes.push(change);}
 function node(id:string){
  const n=nodes.get(id);if(!n)return fail("RETRYABLE_CONFLICT",503);return n;
 }
 function path(id:string):string[]{
  const seen=new Set<string>(),parts:string[]=[];
  let current:string|null=id;
  while(current!==null){
   if(seen.has(current)||parts.length>=12)return fail("RETRYABLE_CONFLICT",503);
   seen.add(current);const n=node(current);parts.unshift(n.name);current=n.parent_id;
  }
  return parts;
 }
 function subtreePaths(root:string){
  const children=new Map<string,string[]>();
  for(const n of nodes.values()){
   if(n.parent_id===null)continue;
   const existing=children.get(n.parent_id)??[];existing.push(n.id);children.set(n.parent_id,existing);
  }
  const pending=[root],seen=new Set<string>(),result=new Map<string,string[]>();
  while(pending.length){
   const id=pending.pop()!;
   if(seen.has(id)||seen.size>=2000)return fail("RETRYABLE_CONFLICT",503);
   seen.add(id);result.set(id,path(id));
   const next=(children.get(id)??[]).sort().reverse();
   pending.push(...next);
  }
  return result;
 }
 function inherited(root:string,before:Map<string,string[]>,exclude:ReadonlySet<string>=new Set([root])){
  for(const [id,previousPath] of before){
   if(exclude.has(id))continue;
   const resultingPath=path(id);
   if(JSON.stringify(previousPath)!==JSON.stringify(resultingPath))
    emit({type:"path_change",collectionId:id,causeCollectionId:root,previousPath,resultingPath});
  }
 }
 function create(id:string,parent:string|null,name:string){
  if(nodes.has(id))return fail("RETRYABLE_CONFLICT",503);
  nodes.set(id,{id,parent_id:parent,name,archived_at:null});
  emit({type:"create",collectionId:id,parentId:parent,name,resultingPath:path(id)});
 }
 if(header.operation==="template_apply"){
  const plan=checked(templatePlan,raw);
  for(const n of plan.nodes)create(n.id,n.parentId,n.name);
 }else if(header.operation==="restructure"||header.operation==="import"){
  const plan=checked(bulkPlan,raw);
  for(const a of plan.actions){
   const id=a.collectionId;
   if(a.type==="create"){create(id,a.parentId,a.name);continue;}
   const previousPath=path(id);
   if(a.type==="rename"){
    const before=subtreePaths(id);
    node(id).name=a.name;
    emit({type:"rename",collectionId:id,name:a.name,previousPath,resultingPath:path(id)});
    inherited(id,before);
   }else if(a.type==="move"){
    const before=subtreePaths(id);
    node(id).parent_id=a.parentId;
    emit({type:"move",collectionId:id,parentId:a.parentId,previousPath,resultingPath:path(id)});
    inherited(id,before);
   }else if(a.type==="add"&&a.effective){
    emit({type:"add",collectionId:id,materialId:a.materialId,resultingPath:previousPath});
   }else if(a.type==="remove"&&a.effective){
    emit({type:"remove",collectionId:id,materialId:a.materialId,previousPath});
   }
  }
 }else{
  const plan=checked(treePlan,raw);
  const root=plan.collectionId;
  if(!plan.collectionIds.includes(root)||new Set(plan.collectionIds).size!==plan.collectionIds.length)
   return fail("RETRYABLE_CONFLICT",503);
  const ids=[root,...plan.collectionIds.filter(id=>id!==root)];
  const previous=new Map(ids.map(id=>[id,path(id)]));
  if(header.operation==="collection_archive"){
   for(const id of ids)emit({type:"archive",collectionId:id,previousPath:previous.get(id)!});
  }else{
   const physicalBefore=subtreePaths(root);
   node(root).parent_id=plan.parentId;
   if(header.operation==="collection_restore"){
    if(plan.rootName!==null)node(root).name=plan.rootName;
    for(const rename of plan.descendantRenames){
     if(rename.id===root||!previous.has(rename.id))return fail("RETRYABLE_CONFLICT",503);
     node(rename.id).name=rename.name;
    }
   }
   for(const id of ids){
    const previousPath=previous.get(id)!,resultingPath=path(id);
    if(header.operation==="collection_move"){
     if(id===root)emit({type:"move",collectionId:id,parentId:node(id).parent_id,previousPath,resultingPath});
    }else emit({type:"restore",collectionId:id,previousPath,resultingPath});
   }
   inherited(root,physicalBefore,header.operation==="collection_restore"?new Set(ids):new Set([root]));
  }
 }
 const previewChanges=checked(z.array(libraryPreviewChangeSchema).max(100),changes.slice(0,100));
 return {libraryRevision:header.libraryRevision,affectedCollections:header.affectedCollections,
  affectedMemberships:header.affectedMemberships,added:header.added??0,removed:header.removed??0,
  conflicts:[],committable:true as const,previewChanges,moreChanges:changeCount>100};
}
async function revision(db:SupabaseClient,owner:string){
 const {data,error}=await db.from("material_library_state").select("revision").eq("teacher_id",owner).maybeSingle();
 if(error)return fail("RETRYABLE_CONFLICT",503);
 return checked(libraryRevision,data?.revision??0);
}
async function treeAtRevision(db:SupabaseClient,owner:string,expected:number){
 if(await revision(db,owner)!==expected)return fail("STALE_PREVIEW",409);
 const rows:Node[]=[];
 // At most 2,000 owner rows, five reads including final empty page.
 for(let offset=0;offset<=2000;offset+=500){
  const {data,error}=await db.from("material_library_collections").select("id,parent_id,name,archived_at")
   .eq("teacher_id",owner).order("id").range(offset,offset+499);
  if(error)return fail("RETRYABLE_CONFLICT",503);
  const page=checked(z.array(nodeSchema).max(500),data);
  rows.push(...page);
  if(rows.length>2000)return fail("LIMIT_EXCEEDED",413);
  if(page.length<500)break;
 }
 if(await revision(db,owner)!==expected)return fail("STALE_PREVIEW",409);
 return rows;
}
/** Public-facing projection wrapper for either future transport. The original
 * SQL preview/commit pair remains authoritative. A revision change before
 * or during the owner tree read invalidates the projected preview.
 */
export async function previewMaterialLibrary(db:SupabaseClient,owner:string,review:LibraryReviewedPayload,now=Date.now()){
 let prepared:Awaited<ReturnType<typeof prepareLibraryReview>>;
 try{prepared=await prepareLibraryReview(db,owner,review,now);}
 catch(error){
  if(error instanceof MaterialLibraryError&&error.code==="NAME_CONFLICT"&&error.conflictPath){
   // This is a rejected plan, not an alternative proposal. No executable
   // token or misleading predicted mutation counts are returned.
   if(await revision(db,owner)!==review.input.expectedLibraryRevision)return fail("STALE_PREVIEW",409);
   return checked(libraryPublicPlanSchema,{committable:false,token:null,expiresAt:null,
    libraryRevision:review.input.expectedLibraryRevision,affectedCollections:0,affectedMemberships:0,
    added:0,removed:0,conflicts:[{code:"NAME_CONFLICT",path:error.conflictPath}],previewChanges:[],moreChanges:false});
  }
  throw error;
 }
 const rows=await treeAtRevision(db,owner,prepared.plan.libraryRevision);
 const plan=checked(libraryPublicPlanSchema,{
  token:prepared.previewToken,expiresAt:prepared.expiresAt,...projectLibraryPlan(prepared.plan,rows),
 });
 if(Buffer.byteLength(JSON.stringify(plan),"utf8")>LIBRARY_REVIEW_LIMIT)return fail("LIMIT_EXCEEDED",413);
 return plan;
}
