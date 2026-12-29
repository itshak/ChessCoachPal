import {z} from "zod";
import {coachingLocationSchema} from "@/lib/coaching-location";
const uuid=z.string().uuid();
const ids=z.array(uuid).min(1).max(50).refine(v=>new Set(v).size===v.length,"Duplicate learner IDs");
const guests=z.array(uuid).max(50).refine(v=>new Set(v).size===v.length,"Duplicate guest IDs");
const digest=z.string().regex(/^[0-9a-f]{64}$/);
const confirmed={idempotencyKey:uuid,confirmed:z.literal(true)};
export const groupRosterPreviewSchema=z.object({workplaceId:uuid,groupId:uuid,occurrenceDate:z.iso.date()}).strict();
export const groupRosterPreviewResultSchema=groupRosterPreviewSchema.extend({rosterDigest:digest,members:z.array(z.object({studentId:uuid,membershipId:uuid,membershipRevision:z.number().int().positive(),startDateUnknown:z.boolean()}).strict())}).strict();
export const occurrenceCreateSchema=z.object({workplaceId:uuid.nullable(),groupId:uuid.nullable(),studentIds:ids,guestIds:guests,rosterDigest:digest.nullable(),date:z.iso.date(),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),title:z.string().trim().min(1).max(160),location:coachingLocationSchema.nullable(),durationResolution:z.enum(["inherit","specified","unspecified"]),durationMinutes:z.number().int().min(15).max(480).nullable(),...confirmed}).strict().superRefine((v,ctx)=>{
 if(v.groupId){if(!v.workplaceId||!v.rosterDigest||v.guestIds.some(id=>!v.studentIds.includes(id)))ctx.addIssue({code:"custom",message:"Group roster requires an exact dated review and explicit guests"});}
 else if(v.guestIds.length||v.rosterDigest||(!v.workplaceId&&v.studentIds.length!==1))ctx.addIssue({code:"custom",message:"Independent multi-learner lessons require an explicit workplace"});
});
export const occurrenceMaterializeSchema=z.object({seriesId:uuid,occurrenceDate:z.iso.date(),expectedSlotRevision:z.iso.datetime({offset:true}),studentIds:ids,guestIds:guests,rosterDigest:digest,...confirmed}).strict().refine(v=>v.guestIds.every(id=>v.studentIds.includes(id)),"Guest IDs must be selected");
export const occurrenceCorrectSchema=z.object({sessionId:uuid,studentIds:ids,addedGuestIds:guests,expectedUpdatedAt:z.iso.datetime({offset:true}),reason:z.string().trim().min(8).max(1000),...confirmed}).strict().refine(v=>v.addedGuestIds.every(id=>v.studentIds.includes(id)),"Guest IDs must be selected");
export const occurrenceInspectSchema=z.object({source:z.enum(["session","series"]),sessionId:uuid.optional(),seriesId:uuid.optional(),occurrenceDate:z.iso.date().optional(),expectedSlotRevision:z.iso.datetime({offset:true}).optional()}).strict().superRefine((x,ctx)=>{
 if(x.source==="session"?(!x.sessionId||!!x.seriesId||!!x.occurrenceDate||!!x.expectedSlotRevision):(!x.seriesId||!x.occurrenceDate||!x.expectedSlotRevision||!!x.sessionId))ctx.addIssue({code:"custom",message:"Use exactly one session or projected series occurrence"});
});
export const occurrenceInspectResultSchema=z.object({workplaceId:uuid,groupId:uuid.nullable(),occurrenceDate:z.iso.date(),studentIds:z.array(uuid),guestIds:z.array(uuid),rosterDigest:digest.nullable(),memberIds:z.array(uuid),expectedUpdatedAt:z.iso.datetime({offset:true}),guestCoachPolicy:z.enum(["include","exclude"]).nullable(),canEdit:z.boolean()}).strict();
export const guestCompensationReviewSchema=z.object({sessionId:uuid,expectedUpdatedAt:z.iso.datetime({offset:true}),policy:z.enum(["include","exclude"]),reason:z.string().trim().min(8).max(1000),...confirmed}).strict();
export type OccurrenceInspect=z.infer<typeof occurrenceInspectResultSchema>;
const combinationBooking=z.object({sessionId:uuid,expectedUpdatedAt:z.iso.datetime({offset:true})}).strict();
export const combinationPreviewSchema=z.object({bookings:z.array(combinationBooking).min(2).max(10).refine(v=>new Set(v.map(x=>x.sessionId)).size===v.length,"Duplicate booking"),anchorSessionId:uuid,title:z.string().trim().min(1).max(160)}).strict();
export const combinationCommitSchema=combinationPreviewSchema.extend({expectedHash:digest,reason:z.string().trim().min(8).max(1000),...confirmed}).strict();
export const combinationPreviewResultSchema=z.object({anchorSessionId:uuid,workplaceId:uuid,groupId:uuid.nullable(),startsAt:z.iso.datetime({offset:true}),durationMinutes:z.number().int().min(15).max(480),location:coachingLocationSchema,title:z.string(),bookings:z.array(z.object({sessionId:uuid,updatedAt:z.iso.datetime({offset:true}),title:z.string(),startsAt:z.iso.datetime({offset:true}),durationMinutes:z.number(),groupId:uuid.nullable(),studentIds:z.array(uuid)}).strict()),studentIds:ids,guestIds:guests,groupRosterDigest:digest.nullable(),retainGroupHost:z.boolean(),financialDisposition:z.literal("review_new_occurrence_terms_no_posting"),previewHash:digest}).strict();
export type CombinationPreview=z.infer<typeof combinationPreviewResultSchema>;
export const occurrenceRosterRequestSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("combinePreview"),input:combinationPreviewSchema}).strict(),z.object({action:z.literal("combineCommit"),input:combinationCommitSchema}).strict(),
 z.object({action:z.literal("inspect"),input:occurrenceInspectSchema}).strict(),z.object({action:z.literal("reviewCompensation"),input:guestCompensationReviewSchema}).strict(),
 z.object({action:z.literal("preview"),input:groupRosterPreviewSchema}).strict(),z.object({action:z.literal("create"),input:occurrenceCreateSchema}).strict(),z.object({action:z.literal("materialize"),input:occurrenceMaterializeSchema}).strict(),z.object({action:z.literal("correct"),input:occurrenceCorrectSchema}).strict(),
]);
export type OccurrenceRosterRequest=z.input<typeof occurrenceRosterRequestSchema>;
export type GroupRosterPreview=z.infer<typeof groupRosterPreviewResultSchema>;
