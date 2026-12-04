import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import type {TestMcpReply} from "./delegated-mcp";
type Call=(name:string,args:Record<string,unknown>)=>Promise<TestMcpReply>;
export async function reviewedJoin(call:Call,workplaceId:string,groupId:string,studentId:string){
 // Explicit separate workplace enrollment, never a side effect of joining a class.
 const parent=await call("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()});
 expect(parent.error).toBeUndefined();
 const day=await call("ccp_coaching_list_group_memberships",{groupId,on:null,includeHistory:true});
 expect(day.error).toBeUndefined();
 return {groupId,studentId,startsOn:day.data.on,endsOn:null,idempotencyKey:randomUUID(),confirmed:true as const};
}
export async function reviewedWorkplaceEnd(call:Call,workplaceId:string,studentId:string){
 const read=await call("ccp_workplaces_unenroll_preview",{workplaceId,studentId});
 expect(read.error).toBeUndefined();
 return {workplaceId,studentId,expectedRevision:read.data.revision,groupReviews:read.data.affectedGroupMemberships,
  reason:"Synthetic reviewed workplace closure",idempotencyKey:randomUUID(),confirmed:true as const};
}
export async function reviewedGroupEnd(call:Call,groupId:string,studentId:string,endsOn?:string){
 const read=await call("ccp_groups_members",{groupId,includeHistory:true});
 expect(read.error).toBeUndefined();
 const rows=read.data.filter((r:{student_id:string;effectiveOnDate:boolean})=>r.student_id===studentId&&r.effectiveOnDate);
 expect(rows).toHaveLength(1);const m=rows[0];
 const cancel=!endsOn&&m.starts_on===m.asOf&&!m.start_date_unknown;
 return {membershipId:m.id,expectedRevision:m.revision,mode:cancel?"cancel":"end",
  endsOn:cancel?null:endsOn??new Date(Date.parse(m.asOf+"T00:00:00Z")-86400000).toISOString().slice(0,10),
  reason:"Synthetic reviewed group closure",idempotencyKey:randomUUID(),confirmed:true as const};
}
