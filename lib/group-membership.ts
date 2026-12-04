import {z} from "zod";
const id=z.string().uuid(),day=z.iso.date();
const approval={idempotencyKey:id,confirmed:z.literal(true)};
export const groupMembershipJoinSchema=z.object({
 groupId:id,studentId:id,startsOn:day,endsOn:day.nullable(),...approval,
}).strict().refine(v=>v.endsOn===null||v.endsOn>=v.startsOn,"Membership end must be on or after its start");
export const groupMembershipCloseSchema=z.object({
 membershipId:id,expectedRevision:z.number().int().positive(),mode:z.enum(["end","cancel"]),
 endsOn:day.nullable(),reason:z.string().trim().min(8).max(1000),...approval,
}).strict().refine(v=>(v.mode==="end")===(v.endsOn!==null),"An end requires an inclusive date; cancellation has no end date");
export const groupMembershipReadSchema=z.object({
 groupId:id,on:day.nullable().default(null),includeHistory:z.boolean().default(false),
}).strict();
export const groupMembershipResultSchema=z.object({
 groupId:id,on:day,memberships:z.array(z.object({
  id,student_id:id,revision:z.number().int().positive(),starts_on:day.nullable(),
  ends_on:day.nullable(),start_date_unknown:z.boolean(),cancelled_at:z.string().nullable(),
  effectiveOnDate:z.boolean(),studentName:z.string(),
 })),
});
export type GroupMemberRow=Omit<z.infer<typeof groupMembershipResultSchema>["memberships"][number],"studentName">&{students:{name:string};asOf:string};
