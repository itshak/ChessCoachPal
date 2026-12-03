import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {coachingSuccessorCall,successorCommands} from "./coaching-successor-service";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const base={agreementId:id(1),versionId:id(2),expectedRevision:2,endsOn:"2027-01-31",reason:"Reviewed end of terms",idempotencyKey:id(3),confirmed:true as const};
describe("immutable native compensation versions",()=>{
 it("uses the exact version, header revision, reason and replay key; never accepts mutable rate fields",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{agreementId:id(1),revision:3,versionId:id(2),endsOn:base.endsOn},error:null});
  const db={rpc} as unknown as SupabaseClient;
  await expect(coachingSuccessorCall(db,"agreement.closeVersion",base)).resolves.toMatchObject({revision:3});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_close_agreement_version",{p_agreement:id(1),p_version:id(2),p_expected_revision:2,p_ends_on:base.endsOn,p_reason:base.reason,p_request:id(3),p_confirmed:true});
  for(const extra of [{rateCents:123},{teacherId:id(4)},{confirmed:false},{expectedRevision:0}]){
   await expect(coachingSuccessorCall(db,"agreement.closeVersion",{...base,...extra})).rejects.toMatchObject({code:"INVALID_INPUT"});
  }
  expect(rpc).toHaveBeenCalledTimes(1);
 });
 it("lists all exact, series, group, learner and workplace versions using one owner-scoped command",async()=>{
  const result={agreements:[{id:id(1),seriesId:id(4),versions:[{id:id(2)}]},{id:id(5),sessionId:id(6),versions:[{id:id(7)}]}],total:2,offset:0,limit:30};
  const rpc=vi.fn().mockResolvedValue({data:result,error:null});
  const input={workplaceId:id(8),agreementId:null,offset:0,limit:30};
  const db={rpc} as unknown as SupabaseClient;
  expect(await coachingSuccessorCall(db,"agreement.list",input)).toEqual(result);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_list_agreements",{p_workplace:id(8),p_agreement:null,p_offset:0,p_limit:30});
  expect(successorCommands["agreement.list"].schema.safeParse({...input,includeArchived:true}).success).toBe(false);
  await expect(coachingSuccessorCall(db,"agreement.list",{...input,limit:101})).rejects.toMatchObject({code:"INVALID_INPUT"});
 });
 it("fails closed on stale closure and cross-owner scope",async()=>{
  const rpc=vi.fn().mockResolvedValueOnce({data:null,error:{code:"23514",message:"STALE_AGREEMENT_REVISION"}}).mockResolvedValueOnce({data:null,error:{code:"42501",message:"AGREEMENT_NOT_OWNED"}});
  const db={rpc} as unknown as SupabaseClient;
  await expect(coachingSuccessorCall(db,"agreement.closeVersion",base)).rejects.toMatchObject({status:409});
  await expect(coachingSuccessorCall(db,"agreement.closeVersion",base)).rejects.toMatchObject({status:403});
 });
});
