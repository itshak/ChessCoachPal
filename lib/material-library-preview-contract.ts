import {z} from "zod";
import {libraryName,libraryRevision} from "@/lib/material-library-review-contract";
const uuid=z.string().uuid(),parentId=uuid.nullable(),path=z.array(libraryName).min(1).max(12);
export const libraryPreviewChangeSchema=z.discriminatedUnion("type",[
 z.object({type:z.literal("create"),collectionId:uuid,parentId,name:libraryName,resultingPath:path}).strict(),
 z.object({type:z.literal("rename"),collectionId:uuid,name:libraryName,previousPath:path,resultingPath:path}).strict(),
 z.object({type:z.literal("move"),collectionId:uuid,parentId,previousPath:path,resultingPath:path}).strict(),
 z.object({type:z.literal("add"),collectionId:uuid,materialId:uuid,resultingPath:path}).strict(),
 z.object({type:z.literal("remove"),collectionId:uuid,materialId:uuid,previousPath:path}).strict(),
 z.object({type:z.literal("archive"),collectionId:uuid,previousPath:path}).strict(),
 z.object({type:z.literal("restore"),collectionId:uuid,previousPath:path,resultingPath:path}).strict(),
]);
export type LibraryPreviewChange=z.infer<typeof libraryPreviewChangeSchema>;
export const libraryPublicPlanSchema=z.object({
 token:z.string().min(1).max(2*1024*1024),expiresAt:z.iso.datetime({offset:true}),libraryRevision,
 affectedCollections:z.number().int().min(0).max(2000),affectedMemberships:z.number().int().min(0).max(100000),
 added:z.number().int().min(0).max(100000),removed:z.number().int().min(0).max(100000),
 conflicts:z.array(z.object({code:z.string(),path}).strict()).max(100),committable:z.literal(true),
 previewChanges:z.array(libraryPreviewChangeSchema).max(100),moreChanges:z.boolean(),
}).strict();
