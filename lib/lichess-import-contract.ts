import {z} from "zod";
const id=z.string().regex(/^[A-Za-z0-9]{8}$/);
export const lichessImportPreviewSchema=z.object({
 studyId:id,chapterIds:z.array(id).min(1).max(64).optional(),
 destination:z.object({collectionId:z.string().uuid().nullable(),newFolderName:z.string().trim().min(1).max(80).optional()}).strict(),
 confirmedExternal:z.literal(true),
}).strict().superRefine((value,ctx)=>{
 if(value.chapterIds&&new Set(value.chapterIds).size!==value.chapterIds.length)
  ctx.addIssue({code:"custom",path:["chapterIds"],message:"Chapter IDs must be unique"});
 if(!value.destination.collectionId&&!value.destination.newFolderName)
  ctx.addIssue({code:"custom",path:["destination"],message:"Choose a collection or create a folder"});
});
export const lichessImportCommitSchema=z.object({reviewId:z.string().uuid(),confirmed:z.literal(true)}).strict();
const digest=z.string().regex(/^[a-f0-9]{64}$/);
export const lichessImportPlanSchema=z.object({committable:z.boolean(),reviewId:z.string().uuid().nullable(),expiresAt:z.iso.datetime({offset:true}).nullable(),
 libraryRevision:z.number().int().nonnegative(),chapters:z.array(z.object({
 chapterId:id,chapterName:z.string(),digest,materialId:z.string().uuid().nullable(),expectedRevision:z.number().int().nullable(),
 action:z.enum(["create","refresh","reuse","archived_conflict"])
 }).strict()).min(1).max(64)}).strict();
export const lichessImportReceiptSchema=z.object({reviewId:z.string().uuid(),collectionId:z.string().uuid(),libraryRevision:z.number().int().nonnegative(),
 created:z.number().int().nonnegative(),refreshed:z.number().int().nonnegative(),reused:z.number().int().nonnegative(),replayed:z.boolean(),
 chapters:z.array(z.object({chapterId:id,materialId:z.string().uuid(),contentRevision:z.number().int().positive(),digest}).strict()).min(1).max(64)}).strict();
export type LichessImportPreview=z.infer<typeof lichessImportPreviewSchema>;
export type LichessImportCommit=z.infer<typeof lichessImportCommitSchema>;
export type LichessImportPlan=z.infer<typeof lichessImportPlanSchema>;
export type LichessImportReceipt=z.infer<typeof lichessImportReceiptSchema>;
export const lichessImportRequestSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("preview"),input:lichessImportPreviewSchema}).strict(),
 z.object({action:z.literal("commit"),input:lichessImportCommitSchema}).strict(),
]);
export const lichessSnapshotInputSchema=z.object({materialId:z.string().uuid(),contentRevision:z.number().int().positive()}).strict();
