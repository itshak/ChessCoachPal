import {z} from "zod";
const id=z.string().uuid(),day=z.iso.date();
const approval={idempotencyKey:id,confirmed:z.literal(true)};
export const workplaceMembershipJoinSchema=z.object({workplaceId:id,studentId:id,idempotencyKey:id}).strict();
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

/** Echo the exact SQL review, including its order, rather than infer
 * child membership dates or silently close dependent groups. */
export const groupClosureReviewSchema=z.object({
 membershipId:id,groupId:id,expectedRevision:z.number().int().positive(),
 mode:z.enum(["end","cancel"]),endsOn:day.nullable(),
}).strict().refine(v=>(v.mode==="end")===(v.endsOn!==null),"Invalid group closure date");
export const workplaceMembershipEndSchema=z.object({
 workplaceId:id,studentId:id,expectedRevision:z.number().int().positive(),
 idempotencyKey:id,reason:z.string().trim().min(8).max(1000),confirmed:z.literal(true),
 groupReviews:z.array(groupClosureReviewSchema).default([]),
}).strict().refine(v=>new Set(v.groupReviews.map(g=>g.membershipId)).size===v.groupReviews.length,"Duplicate membership review");
export const workplaceMembershipEndPreviewSchema=z.object({
 membershipId:id,workplaceId:id,studentId:id,revision:z.number().int().positive(),
 startsOn:day.nullable(),endOn:day,activeGroups:z.number().int().nonnegative(),
 futureSessions:z.number().int().nonnegative(),activeSlots:z.number().int().nonnegative(),
 canEnd:z.boolean(),canEndAfterGroupReview:z.boolean(),sameDayCancellation:z.boolean().nullable(),
 affectedGroupMemberships:z.array(groupClosureReviewSchema),creditPolicy:z.literal("hold_without_refund_transfer_or_expiry_change"),
}).refine(v=>v.activeGroups===v.affectedGroupMemberships.length,"Incomplete group review");
export type WorkplaceMembershipEndInput=z.input<typeof workplaceMembershipEndSchema>;
export type WorkplaceMembershipEndPreview=z.infer<typeof workplaceMembershipEndPreviewSchema>;
