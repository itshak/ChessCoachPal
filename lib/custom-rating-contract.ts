import {z} from "zod";
const uuid=z.uuid();
export const customRatingReadSchema=z.object({studentId:uuid,sourceId:uuid.optional(),limit:z.number().int().min(1).max(100).default(50),offset:z.number().int().min(0).max(100000).default(0)}).strict();
export const customRatingSourceSchema=z.object({studentId:uuid,sourceId:uuid,name:z.string().trim().min(1).max(80),requestId:uuid,confirmed:z.literal(true)}).strict();
export const customRatingRecordSchema=z.object({studentId:uuid,sourceId:uuid,observationId:uuid,rating:z.number().int().min(0).max(4000),observedOn:z.string().date(),requestId:uuid,confirmed:z.literal(true)}).strict();
export const customRatingRequestSchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("read"),input:customRatingReadSchema}).strict(),
 z.object({action:z.literal("create"),input:customRatingSourceSchema}).strict(),
 z.object({action:z.literal("record"),input:customRatingRecordSchema}).strict(),
]);
export const customRatingPageSchema=z.object({studentId:uuid,sources:z.array(z.object({id:uuid,name:z.string(),unit:z.literal("points")})),sourceId:uuid.nullable(),observations:z.array(z.object({id:uuid,rating:z.number().int().min(0).max(4000),observed_on:z.string().date(),created_at:z.iso.datetime({offset:true})})),nextOffset:z.number().int().nullable()});
export type CustomRatingPage=z.infer<typeof customRatingPageSchema>;
