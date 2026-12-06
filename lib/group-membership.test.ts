import {describe,it,expect} from "vitest";
import {groupMembershipJoinSchema,groupMembershipCloseSchema,groupMembershipReadSchema,workplaceMembershipEndSchema,workplaceMembershipEndPreviewSchema} from "./group-membership";
const id="00000000-0000-4000-8000-000000000001";
const approval={confirmed:true,idempotencyKey:id};
describe("dated group membership contracts",()=>{
 it("requires explicitly reviewed inclusive dates and rejects implicit enrollment",()=>{
  const join={groupId:id,studentId:id,startsOn:"2026-12-01",endsOn:"2026-12-01",...approval};
  expect(groupMembershipJoinSchema.safeParse(join).success).toBe(true);
  expect(groupMembershipJoinSchema.safeParse({...join,endsOn:null}).success).toBe(true);
  expect(groupMembershipJoinSchema.safeParse({...join,endsOn:"2026-11-30"}).success).toBe(false);
  expect(groupMembershipJoinSchema.safeParse({...join,startsOn:undefined}).success).toBe(false);
  expect(groupMembershipJoinSchema.safeParse({...join,confirmed:false}).success).toBe(false);
  expect(groupMembershipJoinSchema.safeParse({...join,teacherId:id}).success).toBe(false);
 });
 it("requires a revision, reason, and distinct cancellation versus ending semantics",()=>{
  const close={membershipId:id,expectedRevision:1,mode:"end",endsOn:"2026-12-01",reason:"Reviewed last day",...approval};
  expect(groupMembershipCloseSchema.safeParse(close).success).toBe(true);
  expect(groupMembershipCloseSchema.safeParse({...close,expectedRevision:0}).success).toBe(false);
  expect(groupMembershipCloseSchema.safeParse({...close,reason:"short"}).success).toBe(false);
  expect(groupMembershipCloseSchema.safeParse({...close,endsOn:null}).success).toBe(false);
  expect(groupMembershipCloseSchema.safeParse({...close,mode:"cancel"}).success).toBe(false);
  expect(groupMembershipCloseSchema.safeParse({...close,mode:"cancel",endsOn:null}).success).toBe(true);
 });
 it("defaults reads to the current effective roster, with opt-in history",()=>{
  expect(groupMembershipReadSchema.parse({groupId:id})).toEqual({groupId:id,on:null,includeHistory:false});
  expect(groupMembershipReadSchema.parse({groupId:id,on:"2026-12-01",includeHistory:true}).includeHistory).toBe(true);
 });
});

describe("reviewed workplace closure contract",()=>{
 const groupReview={membershipId:id,groupId:id,expectedRevision:2,mode:"end",endsOn:"2026-12-01"};
 const review={workplaceId:id,studentId:id,expectedRevision:3,reason:"Reviewed all dependent changes",...approval,groupReviews:[groupReview]};
 it("requires revision and reason and preserves the exact reviewed child intervals",()=>{
  expect(workplaceMembershipEndSchema.parse(review)).toEqual(review);
  expect(workplaceMembershipEndSchema.safeParse({...review,expectedRevision:undefined}).success).toBe(false);
  expect(workplaceMembershipEndSchema.safeParse({...review,reason:undefined}).success).toBe(false);
  expect(workplaceMembershipEndSchema.safeParse({...review,groupReviews:[groupReview,groupReview]}).success).toBe(false);
  expect(workplaceMembershipEndSchema.safeParse({...review,groupReviews:[{...groupReview,mode:"cancel"}]}).success).toBe(false);
 });
 it("refuses incomplete affected-group preview evidence",()=>{
  const preview={membershipId:id,workplaceId:id,studentId:id,revision:3,startsOn:"2026-11-01",endOn:"2026-12-01",
   activeGroups:1,futureSessions:0,activeSlots:0,canEnd:false,canEndAfterGroupReview:true,sameDayCancellation:false,
   affectedGroupMemberships:[groupReview],creditPolicy:"hold_without_refund_transfer_or_expiry_change"};
  expect(workplaceMembershipEndPreviewSchema.safeParse(preview).success).toBe(true);
  expect(workplaceMembershipEndPreviewSchema.safeParse({...preview,affectedGroupMemberships:[]}).success).toBe(false);
 });
});
