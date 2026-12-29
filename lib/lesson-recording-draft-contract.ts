import {z} from "zod";
const uuid=z.string().uuid(),instant=z.iso.datetime({offset:true});
export const recordingDraftPayloadSchema=z.object({
 attendance:z.array(z.object({studentId:uuid,status:z.enum(["","present","late","absent","excused"]),note:z.string().max(5000),expectedUpdatedAt:instant.nullable()}).strict()).min(1).max(50),
 lessonNote:z.string().max(10000),instructor:z.object({outcome:z.enum(["keep","unknown","worked","available","not_performed"]),note:z.string().max(1000)}).strict(),
 materials:z.array(z.object({materialId:uuid,learners:z.array(z.object({studentId:uuid,note:z.string().max(2000)}).strict()).max(50)}).strict()).max(10),
 guideIndex:z.number().int().min(0).max(50).nullable(),
}).strict().refine(x=>new Set(x.attendance.map(a=>a.studentId)).size===x.attendance.length&&
 (x.guideIndex===null||x.guideIndex<=x.attendance.length)&&new Set(x.materials.map(m=>m.materialId)).size===x.materials.length&&
 x.materials.every(m=>new Set(m.learners.map(l=>l.studentId)).size===m.learners.length&&m.learners.every(l=>x.attendance.some(a=>a.studentId===l.studentId&&(a.status==="present"||a.status==="late")))),"Review unique frozen learners and taught decisions");
export const recordingDraftReadSchema=z.object({sessionId:uuid,confirmedPrivate:z.literal(true)}).strict();
export const recordingDraftSaveSchema=z.object({sessionId:uuid,expectedRevision:z.number().int().min(0).max(2147483646),sourceUpdatedAt:instant,privatePayload:recordingDraftPayloadSchema,requestId:uuid,confirmed:z.literal(true)}).strict();
export const recordingDraftDiscardSchema=z.object({sessionId:uuid,expectedRevision:z.number().int().min(0).max(2147483646),requestId:uuid,confirmed:z.literal(true)}).strict();
export const recordingDraftRequestSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("read"),input:recordingDraftReadSchema}).strict(),
 z.object({action:z.literal("save"),input:recordingDraftSaveSchema}).strict(),
 z.object({action:z.literal("discard"),input:recordingDraftDiscardSchema}).strict(),
]);
export const recordingDraftSnapshotSchema=z.object({sessionId:uuid,revision:z.number().int().nonnegative(),state:z.enum(["ready","stale","empty"]),
 sourceUpdatedAt:instant.nullable(),currentSessionUpdatedAt:instant,privatePayload:recordingDraftPayloadSchema.nullable(),materialTitles:z.array(z.object({id:uuid,title:z.string()}).strict()).max(10)}).strict();
export const recordingDraftReceiptSchema=z.object({sessionId:uuid,revision:z.number().int().nonnegative(),cleared:z.boolean(),replayed:z.boolean()}).strict();
export type RecordingDraftPayload=z.infer<typeof recordingDraftPayloadSchema>;
export type RecordingDraftSnapshot=z.infer<typeof recordingDraftSnapshotSchema>;
