import {z} from "zod";

// Shared strict root inputs for the reviewed material library operations.
// SQL remains the authority for Unicode name keys, ownership and tree rules.
export const libraryRevision=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const uuid=z.string().uuid();
const nullableUuid=uuid.nullable();
const scalarText=(min:number,max:number)=>z.string().refine(
 value=>Array.from(value.normalize("NFC")).length>=min&&Array.from(value.normalize("NFC")).length<=max,
 {message:"Invalid text length"});
export const libraryName=scalarText(1,80).refine(value=>value.trim().length>0&&
 !/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(value),
 {message:"Invalid collection name"});
const name=libraryName;
const description=scalarText(0,500);
const expected={expectedLibraryRevision:libraryRevision};
const mapping=z.object({sourceId:uuid,targetId:uuid}).strict();
const mappings=z.array(mapping).max(100).superRefine((values,ctx)=>{
 if(new Set(values.map(v=>v.sourceId.toLowerCase())).size!==values.length||
    new Set(values.map(v=>v.targetId.toLowerCase())).size!==values.length)
  ctx.addIssue({code:"custom",message:"Mappings must be one-to-one"});
});
const change=z.discriminatedUnion("type",[
 z.object({type:z.literal("create"),localId:uuid,parentId:nullableUuid,name,description}).strict(),
 z.object({type:z.literal("rename"),id:uuid,name,description}).strict(),
 z.object({type:z.literal("move"),id:uuid,parentId:nullableUuid,beforeId:nullableUuid}).strict(),
 z.object({type:z.literal("add"),materialId:uuid,collectionId:uuid}).strict(),
 z.object({type:z.literal("remove"),materialId:uuid,collectionId:uuid}).strict(),
]);
export const libraryExportRowSchema=z.discriminatedUnion("type",[
 z.object({type:z.literal("collection"),sourceId:uuid,parentSourceId:nullableUuid,name,description,
  sortOrder:z.number().int().min(0).max(249),archivedAt:z.iso.datetime({offset:true}).nullable(),archiveBatchId:nullableUuid}).strict(),
 z.object({type:z.literal("membership"),collectionSourceId:uuid,materialSourceId:uuid}).strict(),
]);
export const libraryTemplateNodeSchema=z.object({key:z.string().min(1).max(64),parentKey:z.string().min(1).max(64).nullable(),
 name,description,order:z.number().int().min(0).max(99)}).strict();
export const libraryMovePreviewSchema=z.object({...expected,id:uuid,parentId:nullableUuid,beforeId:nullableUuid}).strict();
export const libraryArchivePreviewSchema=z.object({...expected,id:uuid}).strict();
export const libraryRestorePreviewSchema=z.object({...expected,id:uuid,rootName:name.optional(),
 rootParentId:nullableUuid.optional(),descendantRenames:z.array(z.object({id:uuid,name}).strict()).max(100).optional()}).strict();
export const libraryRestructurePreviewSchema=z.object({...expected,changes:z.array(change).min(1).max(100)}).strict();
export const libraryTemplatePreviewSchema=z.object({...expected,templateId:z.enum(["topics","levels","course"]),
 version:z.number().int().positive().max(2147483647),locale:z.enum(["en","he","ru"]),parentId:nullableUuid,
 nodes:z.array(libraryTemplateNodeSchema).min(1).max(100)}).strict();
export const libraryImportPreviewSchema=z.object({...expected,format:z.literal("library-v1"),
 rows:z.array(libraryExportRowSchema).min(1).max(100),materialMappings:mappings,collectionMappings:mappings}).strict();
export const LIBRARY_REVIEW_LIMIT=2*1024*1024;
export const libraryReviewCommitSchema=z.object({...expected,requestId:uuid,
 previewToken:z.string().min(1).max(LIBRARY_REVIEW_LIMIT),confirmed:z.literal(true)}).strict();
export const libraryReviewedPayloadSchema=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("collection_move"),input:libraryMovePreviewSchema}).strict(),
 z.object({operation:z.literal("collection_archive"),input:libraryArchivePreviewSchema}).strict(),
 z.object({operation:z.literal("collection_restore"),input:libraryRestorePreviewSchema}).strict(),
 z.object({operation:z.literal("restructure"),input:libraryRestructurePreviewSchema}).strict(),
 z.object({operation:z.literal("template_apply"),input:libraryTemplatePreviewSchema}).strict(),
 z.object({operation:z.literal("import"),input:libraryImportPreviewSchema}).strict(),
]);
export type LibraryReviewedPayload=z.infer<typeof libraryReviewedPayloadSchema>;
export type LibraryReviewCommit=z.infer<typeof libraryReviewCommitSchema>;

const write={...expected,requestId:uuid};
export const libraryCollectionCreateSchema=z.object({...write,parentId:nullableUuid,name,
 description:description.default(""),beforeId:nullableUuid.default(null)}).strict();
export const libraryCollectionRenameSchema=z.object({...write,id:uuid,name:name.optional(),description:description.optional()})
 .strict().refine(v=>v.name!==undefined||v.description!==undefined,{message:"Provide a name or description"});
export const libraryMembershipAddSchema=z.object({...write,materialId:uuid,collectionId:uuid}).strict();
export const libraryMembershipRemoveSchema=libraryMembershipAddSchema.extend({confirmed:z.literal(true)}).strict();

export const libraryDirectMutationSchema=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("collection_create"),input:libraryCollectionCreateSchema}).strict(),
 z.object({operation:z.literal("collection_rename"),input:libraryCollectionRenameSchema}).strict(),
 z.object({operation:z.literal("membership_add"),input:libraryMembershipAddSchema}).strict(),
 z.object({operation:z.literal("membership_remove"),input:libraryMembershipRemoveSchema}).strict(),
]);
export type LibraryDirectMutation=z.infer<typeof libraryDirectMutationSchema>;
const count=z.number().int().min(0).max(100000);
export const libraryReceiptSchema=z.object({
 requestId:uuid,operation:z.enum(["collection_create","collection_rename","membership_add","membership_remove",
 "collection_move","collection_archive","collection_restore","restructure","template_apply","import"]),
 libraryRevision,replayed:z.boolean(),changedCollections:count,addedMemberships:count,removedMemberships:count,
 collectionIds:z.array(uuid).max(2000),materialIds:z.array(uuid).max(100),
 collectionMappings:mappings.optional(),
}).strict();
export type LibraryReceipt=z.infer<typeof libraryReceiptSchema>;
