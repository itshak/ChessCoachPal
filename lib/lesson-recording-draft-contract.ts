import {z} from "zod";
const uuid=z.string().uuid(),instant=z.iso.datetime({offset:true});
export const recordingDraftPayloadSchema=z.object({
 attendance:z.array(z.object({studentId:uuid,status:z.enum(["","present","late","absent","excused"]),note:z.string().max(5000),expectedUpdatedAt:instant.nullable()}).strict()).min(1).max(50),
 lessonNote:z.string().max(10000),instructor:z.object({outcome:z.enum(["keep","unknown","worked","available","not_performed"]),note:z.string().max(1000)}).strict(),
 material:z.object({materialId:uuid.nullable(),taughtStudentIds:z.array(uuid).max(50)}).strict().nullable(),
 guideIndex:z.number().int().min(0).max(50).nullable(),
}).strict().refine(x=>new Set(x.attendance.map(a=>a.studentId)).size===x.attendance.length&&
 (x.guideIndex===null||x.guideIndex<=x.attendance.length)&&(!x.material||
 (new Set(x.material.taughtStudentIds).size===x.material.taughtStudentIds.length&&x.material.taughtStudentIds.every(id=>x.attendance.some(a=>a.studentId===id&&(a.status==="present"||a.status==="late"))))),"Review unique frozen learners and taught decisions");
export const recordingDraftReadSchema=z.object({sessionId:uuid,confirmedPrivate:z.literal(true)}).strict();
export const recordingDraftSaveSchema=z.object({sessionId:uuid,expectedRevision:z.number().int().min(0).max(2147483646),sourceUpdatedAt:instant,privatePayload:recordingDraftPayloadSchema,requestId:uuid,confirmed:z.literal(true)}).strict();
export const recordingDraftDiscardSchema=z.object({sessionId:uuid,expectedRevision:z.number().int().min(0).max(2147483646),requestId:uuid,confirmed:z.literal(true)}).strict();
export const recordingDraftRequestSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("read"),input:recordingDraftReadSchema}).strict(),
 z.object({action:z.literal("save"),input:recordingDraftSaveSchema}).strict(),
 z.object({action:z.literal("discard"),input:recordingDraftDiscardSchema}).strict(),
]);
export const recordingDraftSnapshotSchema=z.object({sessionId:uuid,revision:z.number().int().nonnegative(),state:z.enum(["ready","stale","empty"]),
 sourceUpdatedAt:instant.nullable(),currentSessionUpdatedAt:instant,privatePayload:recordingDraftPayloadSchema.nullable(),materialTitle:z.string().nullable()}).strict();
export const recordingDraftReceiptSchema=z.object({sessionId:uuid,revision:z.number().int().nonnegative(),cleared:z.boolean(),replayed:z.boolean()}).strict();
export type RecordingDraftPayload=z.infer<typeof recordingDraftPayloadSchema>;
export type RecordingDraftSnapshot=z.infer<typeof recordingDraftSnapshotSchema>;
