import {z} from "zod";
const uuid=z.string().uuid(),instant=z.iso.datetime({offset:true});
const scope=z.union([z.literal("lesson"),uuid]);
export const lessonHandoverReadSchema=z.object({sessionId:uuid,direction:z.enum(["source","target"]),confirmedPrivate:z.literal(true)}).strict();
export const lessonHandoverSaveSchema=z.object({
 sourceSessionId:uuid,studentId:uuid.nullable(),expectedRevision:z.number().int().min(0).max(2147483646),
 expectedSourceUpdatedAt:instant,privateBody:z.string().max(5000),requestId:uuid,confirmed:z.literal(true),
}).strict();
export const lessonHandoverAckSchema=z.object({
 sourceSessionId:uuid,scopeKey:scope,revision:z.number().int().positive().max(2147483647),
 targetSessionId:uuid,expectedTargetUpdatedAt:instant,requestId:uuid,confirmed:z.literal(true),
}).strict();
export const lessonHandoverRequestSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("read"),input:lessonHandoverReadSchema}).strict(),
 z.object({action:z.literal("save"),input:lessonHandoverSaveSchema}).strict(),
 z.object({action:z.literal("acknowledge"),input:lessonHandoverAckSchema}).strict(),
]);
export const lessonHandoverRowsSchema=z.array(z.object({
 sourceSessionId:uuid,sourceTitle:z.string(),sourceStartsAt:instant,scopeKey:scope,scopeKind:z.enum(["group","private","learner"]),
 learnerId:uuid.nullable(),revision:z.number().int().positive(),privateBody:z.string().max(5000),
 targetSessionId:uuid.nullable(),acknowledged:z.boolean(),
}).strict()).max(100);
export const lessonHandoverSaveReceiptSchema=z.object({sourceSessionId:uuid,scopeKey:scope,revision:z.number().int().positive(),cleared:z.boolean(),replayed:z.boolean()}).strict();
export const lessonHandoverAckReceiptSchema=z.object({sourceSessionId:uuid,scopeKey:scope,revision:z.number().int().positive(),targetSessionId:uuid,acknowledged:z.literal(true),replayed:z.boolean()}).strict();
export type LessonHandoverRow=z.infer<typeof lessonHandoverRowsSchema>[number];

export const lessonHandoverSummarySchema=z.object({pending:z.number().int().min(0).max(100),acknowledged:z.number().int().min(0).max(100)}).strict().refine(x=>x.pending+x.acknowledged<=100);
export type LessonHandoverSummary={status:"ready";pending:number;acknowledged:number}|{status:"unavailable";pending:null;acknowledged:null};
