import {z} from "zod";
import {libraryName,libraryRevision,libraryExportRowSchema} from "@/lib/material-library-review-contract";
const uuid=z.string().uuid();
const page={limit:z.number().int().min(1).max(100).default(30),cursor:z.string().min(1).max(2048).optional()};
const archiveFlag={includeArchived:z.boolean().default(false)};
const query=z.string().max(160).optional();
const path=z.array(libraryName).min(1).max(12);
export const libraryCollectionListSchema=z.object({...page,...archiveFlag,parentId:uuid.nullable().optional(),query}).strict();
export const libraryCollectionGetSchema=z.object({id:uuid}).strict();
const ref=z.union([z.object({id:uuid}).strict(),z.object({name:libraryName}).strict(),z.object({path}).strict()]);
export const libraryCollectionResolveSchema=z.object({...page,...archiveFlag,ref}).strict();
export const libraryMembershipListSchema=z.object({...page,...archiveFlag,materialId:uuid}).strict();
export const libraryMaterialKind=z.enum(["game","puzzle","drill","study_chapter","external_link"]);
export const libraryMaterialsListSchema=z.object({...page,view:z.enum(["all","uncategorized","collection"]),
 collectionId:uuid.optional(),descendants:z.boolean().optional(),includeArchivedCollection:z.boolean().optional(),
 kind:libraryMaterialKind.optional(),query,archive:z.enum(["active","archived","all"]).default("active")})
 .strict().superRefine((v,ctx)=>{
  if((v.view==="collection")!==!!v.collectionId||
    (v.view!=="collection"&&(v.descendants!==undefined||v.includeArchivedCollection!==undefined)))
   ctx.addIssue({code:"custom",message:"Collection-only filters require the collection view"});
 });
export const libraryExportPageSchema=z.object({...page,format:z.literal("library-v1"),confirmed:z.literal(true)}).strict();
export const libraryCollectionSchema=z.object({id:uuid,parentId:uuid.nullable(),name:libraryName,description:z.string().max(1000),
 sortOrder:z.number().int().min(0).max(249),revision:libraryRevision,archivedAt:z.iso.datetime({offset:true}).nullable(),path,
 childCount:z.number().int().min(0).max(250),directActiveMaterialCount:z.number().int().min(0).max(100000)}).strict();
export const libraryMaterialSummarySchema=z.object({id:uuid,title:z.string(),kind:libraryMaterialKind,revision:libraryRevision,
 archivedAt:z.iso.datetime({offset:true}).nullable(),activeCollectionCount:z.number().int().min(0).max(100)}).strict();
export {libraryExportRowSchema};
export type LibraryCollection=z.infer<typeof libraryCollectionSchema>;
export type LibraryMaterialSummary=z.infer<typeof libraryMaterialSummarySchema>;
export type LibraryExportRow=z.infer<typeof libraryExportRowSchema>;
export const libraryReadRequestSchema=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("collections_list"),input:libraryCollectionListSchema}).strict(),
 z.object({operation:z.literal("collection_get"),input:libraryCollectionGetSchema}).strict(),
 z.object({operation:z.literal("collection_resolve"),input:libraryCollectionResolveSchema}).strict(),
 z.object({operation:z.literal("memberships_list"),input:libraryMembershipListSchema}).strict(),
 z.object({operation:z.literal("materials_list"),input:libraryMaterialsListSchema}).strict(),
 z.object({operation:z.literal("export_page"),input:libraryExportPageSchema}).strict(),
]);
export type LibraryReadRequest=z.input<typeof libraryReadRequestSchema>;
