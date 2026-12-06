import {teacherBillingGenerate} from "./teacher-billing-operations";
import {z} from "zod";
import {exposedTools,toolScopeByName} from "./agent-tools";
import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {coachingSuccessorCall,isSuccessorOperation,successorCommands} from "./coaching-successor-service";
import {canonicalAttendanceSet,canonicalAttendanceSetSchema} from "./canonical-session-attendance";

const id="00000000-0000-4000-8000-000000000001";
const other="00000000-0000-4000-8000-000000000002";
const request="00000000-0000-4000-8000-000000000003";
const at="2026-11-15T12:00:00.000Z";
const candidate=resolve("openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/schema-candidate/assembled-draft.sql");

describe("successor shared RPC contracts",()=>{
 it("rejects a non-null generation hash before calling the native writer",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{invoiceId:id,replayed:false},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const draft={operation:"saveDraft",invoiceId:null,expectedHash:null,billingAccountId:id,currency:"USD",periodStart:"2026-11-01",periodEnd:"2026-11-30",obligationIds:[other],sources:[],notes:"Reviewed",idempotencyKey:request,confirmed:true};
  const denied=await teacherBillingGenerate(db,id,{...draft,expectedHash:"a".repeat(64)});
  expect(denied.status).toBe(400);
  expect(await denied.json()).toMatchObject({code:"VALIDATION_ERROR"});
  expect(rpc).not.toHaveBeenCalled();
  const accepted=await teacherBillingGenerate(db,id,draft);
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toMatchObject({invoiceId:id});
  expect(rpc).toHaveBeenCalledTimes(1);
 });

 it("maps every browser command to exactly one discoverable native MCP contract and scope",()=>{
  const source=readFileSync(resolve("e2e/parity-coaching-successor.spec.ts"),"utf8");
  const literal=source.match(/const map:Record<string,string>=\{([^]*?)\n  \};/);
  expect(literal).not.toBeNull();
  const successorToolMap=Object.fromEntries([...literal![1].matchAll(/"([^"]+)":"([^"]+)"/g)].map(m=>[m[1],m[2]]));

  expect(Object.keys(successorToolMap).sort()).toEqual(Object.keys(successorCommands).sort());
  expect(new Set(Object.values(successorToolMap)).size).toBe(Object.keys(successorCommands).length);
  for(const [operation,name] of Object.entries(successorToolMap)){
   const spec=successorCommands[operation as keyof typeof successorCommands];
   const tool=exposedTools.find(t=>t.name===name);
   expect(tool,operation).toBeDefined();
   expect(tool?.inputSchema,operation).toEqual(z.toJSONSchema(spec.schema));
   expect(toolScopeByName.get(name),operation).toBe(spec.readOnly?"coach:read":"coach:write");
  }
 });

 it("forwards exact combined content and instructor evidence and rejects stale reviewed content safely",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{contentRevision:3,instructorOutcome:"worked",replayed:false},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const input={sessionId:id,workplaceId:other,contextWorkplaceId:other,expectedUpdatedAt:at,lessonNote:"Reviewed",
   attendance:[{studentId:other,status:"present",note:"",expectedUpdatedAt:null}],
   materialId:id,materialRevision:4,contentRevision:3,instructorObservation:{instructorOutcome:"worked",instructorOutcomeNote:"Reviewed service"},
   taughtStudents:[other],occurredOn:"2026-11-15",idempotencyKey:request,confirmed:true};
  await expect(coachingSuccessorCall(db,"daily.completeWithMaterial",input)).resolves.toMatchObject({contentRevision:3});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_daily_complete_with_material",{
   p_session:id,p_workplace:other,p_context_workplace:other,p_expected_revision:at,p_lesson_note:"Reviewed",
   p_attendance:input.attendance,p_material:id,p_material_revision:4,p_content_revision:3,
   p_instructor_observation:input.instructorObservation,p_taught_students:[other],p_occurred_on:"2026-11-15",p_request:request,p_confirmed:true});
  await expect(coachingSuccessorCall(db,"daily.completeWithMaterial",{...input,contentRevision:undefined})).rejects.toMatchObject({code:"INVALID_INPUT"});
  await expect(coachingSuccessorCall(db,"daily.completeWithMaterial",{...input,instructorObservation:{instructorOutcome:"worked"}})).rejects.toMatchObject({code:"INVALID_INPUT"});
  rpc.mockResolvedValueOnce({data:null,error:{code:"23505",message:"STALE_DAILY_MATERIAL_REVISION"}});
  await expect(coachingSuccessorCall(db,"daily.completeWithMaterial",input)).rejects.toMatchObject({code:"STALE_DAILY_MATERIAL_REVISION",status:409});
 });

 it("shares a note-only correction without replacing actual observation fields",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{session:{id},replayed:false},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const input={studentId:other,status:"present" as const,note:"Reviewed note",noticeAt:null,cancelReason:"",
    expectedUpdatedAt:at,expectedSessionUpdatedAt:at,idempotencyKey:request,confirmed:true as const};
  expect(canonicalAttendanceSetSchema.parse(input)).toEqual(input);
  await canonicalAttendanceSet(db,id,id,input);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_commit_lesson_observations",{
   p_session:id,p_expected_revision:at,p_changes:{},p_attendance:[{studentId:other,status:"present",note:"Reviewed note",
    noticeAt:null,cancelReason:"",expectedUpdatedAt:at}],p_request:request,p_confirmed:true});
  expect(canonicalAttendanceSetSchema.safeParse({...input,confirmed:false}).success).toBe(false);
 });

 it("covers exactly the authenticated coaching command grants with the full argument list",()=>{
  const sql=readFileSync(candidate,"utf8");
  const granted=new Set([...sql.matchAll(/GRANT EXECUTE ON FUNCTION public\.(ccp_coaching_[a-z_]+)\([^;]*?\)\s+TO authenticated;/g)].map(m=>m[1]));
  const commands=Object.values(successorCommands);
  expect(new Set(commands.map(x=>x.rpc))).toEqual(granted);
  expect(new Set(commands.map(x=>x.rpc)).size).toBe(commands.length);
  for(const spec of commands){
   const signature=sql.match(new RegExp("CREATE FUNCTION public\\."+spec.rpc+"\\(([^]*?)\\)\\s*RETURNS"));
   expect(signature,spec.rpc).not.toBeNull();
   const args=[...signature![1].matchAll(/\b(p_[a-z_]+)\s+[a-z]/g)].map(m=>m[1]);
   expect([...spec.argumentNames].sort(),spec.rpc).toEqual(args.sort());
   expect(new Set(spec.argumentNames).size,spec.rpc).toBe(spec.argumentNames.length);
  }
 });
 it("forwards receipt method, exact amount, timestamps, nullable evidence and confirmation",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{payment:{id},replayed:false},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const input={billingAccountId:id,currency:"ILS",amountMinor:12345,receivedAt:at,method:"wallet" as const,
   methodLabel:"Bit",reference:"synthetic reference",note:"Received",idempotencyKey:request,confirmed:true as const};
  await expect(coachingSuccessorCall(db,"receipt.record",input)).resolves.toMatchObject({replayed:false});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_record_receipt",{
   p_account:id,p_currency:"ILS",p_amount_minor:12345,p_received_at:at,p_method:"wallet",
   p_method_label:"Bit",p_reference:"synthetic reference",p_note:"Received",p_request:request,p_confirmed:true});
  await expect(coachingSuccessorCall(db,"receipt.record",{...input,teacherId:other})).rejects.toMatchObject({code:"INVALID_INPUT"});
  await expect(coachingSuccessorCall(db,"receipt.record",{...input,confirmed:false})).rejects.toMatchObject({code:"INVALID_INPUT"});
  expect(rpc).toHaveBeenCalledTimes(1);
 });
 it("preserves independently observed lesson and attendance evidence, not schedule-derived defaults",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{session:{id}},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const changes={status:"completed",actualDuration:47,actualDurationOrigin:"teacher_observed"};
  const attendance=[{studentId:other,expectedUpdatedAt:null,status:"late",note:"Synthetic",
   actualMode:"video",attendedMinutes:35,leftEarly:true,deliveryOrigin:"teacher_observed",durationOrigin:"teacher_observed"}];
  await coachingSuccessorCall(db,"lesson.observe",{sessionId:id,expectedUpdatedAt:at,changes,attendance,idempotencyKey:request,confirmed:true});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_commit_lesson_observations",{
   p_session:id,p_expected_revision:at,p_changes:changes,p_attendance:attendance,p_request:request,p_confirmed:true});
  await expect(coachingSuccessorCall(db,"lesson.observe",{sessionId:id,expectedUpdatedAt:at,
   changes:{actualDuration:47},attendance,idempotencyKey:request,confirmed:true})).rejects.toMatchObject({code:"INVALID_INPUT"});
 });
 it("forwards reviewed package portions without combining independent settlements",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{quantity:2},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const input={sessionId:id,studentId:other,packageId:null,periodObligationId:null,selectedExtras:[],allowResidual:false,packagePortions:[{packageId:id,quantity:1},{packageId:other,quantity:1}]};
  await expect(coachingSuccessorCall(db,"coverage.preview",input)).resolves.toEqual({quantity:2});
  expect(rpc).toHaveBeenCalledWith("ccp_coaching_preview_coverage",{p_session:id,p_student:other,p_package:null,p_period_obligation:null,p_selected_extras:[],p_allow_residual:false,p_package_portions:input.packagePortions,p_liability_portions:null});
  await expect(coachingSuccessorCall(db,"coverage.preview",{...input,packagePortions:[input.packagePortions[0],input.packagePortions[0]]})).rejects.toMatchObject({code:"INVALID_INPUT"});
  expect(rpc).toHaveBeenCalledTimes(1);
 });
 it("passes explicit economic refund time to the native reversal command",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{reversal:{id}},error:null});
  await coachingSuccessorCall({rpc} as unknown as SupabaseClient,"finance.reverse",{kind:"payment_refund",targetId:id,amountMinor:100,reason:"Reviewed manual refund",effectiveAt:at,idempotencyKey:request,confirmed:true});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_reverse_finance",{p_kind:"payment_refund",p_target:id,p_amount_minor:100,p_reason:"Reviewed manual refund",p_effective_at:at,p_request:request,p_confirmed:true});
 });
 it("forwards the exact historical reporting cutoff without an economic-date inference",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{settlementBasis:"recorded_as_of"},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const scope={workplaceId:id,from:"2026-11-01",to:"2026-11-30",currency:"ILS",billingAccountId:null};
  await coachingSuccessorCall(db,"finance.read",{...scope,recordedAsOf:at});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_obligation_read",{p_workplace:id,p_from:scope.from,p_to:scope.to,p_currency:"ILS",p_account:null,p_recorded_as_of:at});
  await coachingSuccessorCall(db,"finance.read",scope);
  expect(rpc).toHaveBeenLastCalledWith("ccp_coaching_obligation_read",{p_workplace:id,p_from:scope.from,p_to:scope.to,p_currency:"ILS",p_account:null,p_recorded_as_of:null});
  await expect(coachingSuccessorCall(db,"finance.read",{...scope,recordedAsOf:"2026-11-15"})).rejects.toMatchObject({code:"INVALID_INPUT"});
  expect(rpc).toHaveBeenCalledTimes(2);
 });
 it("binds exact reviewed liability portions to preview and posting",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{amountMinor:10000},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const input={sessionId:id,studentId:other,role:"participant_charge",selectedExtras:[],liabilityPortions:[{billingAccountId:id,amountMinor:6000,reason:"Reviewed parent contribution"},{billingAccountId:other,amountMinor:4000,reason:"Reviewed sponsor contribution"}]};
  await coachingSuccessorCall(db,"occurrence.preview",input);
  expect(rpc).toHaveBeenCalledWith("ccp_coaching_preview_occurrence",{p_session:id,p_student:other,p_role:"participant_charge",p_selected_extras:[],p_liability_portions:input.liabilityPortions});
  await coachingSuccessorCall(db,"occurrence.post",{...input,expectedHash:"a".repeat(64),idempotencyKey:request,confirmed:true});
  expect(rpc).toHaveBeenLastCalledWith("ccp_coaching_post_occurrence",{p_session:id,p_student:other,p_role:"participant_charge",p_selected_extras:[],p_liability_portions:input.liabilityPortions,p_expected_hash:"a".repeat(64),p_request:request,p_confirmed:true});
  await expect(coachingSuccessorCall(db,"occurrence.preview",{...input,liabilityPortions:[input.liabilityPortions[0],input.liabilityPortions[0]]})).rejects.toMatchObject({code:"INVALID_INPUT"});
  expect(rpc).toHaveBeenCalledTimes(2);
 });
 it("forwards split period and grouped reversal through the shared command contract",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{assessment:{id}},error:null});
  const db={rpc} as unknown as SupabaseClient;
  const input={versionId:id,studentId:other,groupId:null,periodStart:"2026-11-01",periodEnd:"2026-11-30",slices:null,
   liabilityPortions:[{billingAccountId:id,amountMinor:7000,reason:"Reviewed parent share"},{billingAccountId:other,amountMinor:5000,reason:"Reviewed sponsor share"}]};
  await coachingSuccessorCall(db,"period.preview",input);
  expect(rpc).toHaveBeenCalledWith("ccp_coaching_preview_period",{p_version:id,p_student:other,p_group:null,p_start:input.periodStart,p_end:input.periodEnd,p_slices:null,p_liability_portions:input.liabilityPortions});
  await coachingSuccessorCall(db,"period.reverseSplit",{assessmentId:id,reason:"Reviewed period reversal",idempotencyKey:request,confirmed:true});
  expect(rpc).toHaveBeenLastCalledWith("ccp_coaching_reverse_period_liabilities",{p_assessment:id,p_reason:"Reviewed period reversal",p_request:request,p_confirmed:true});
 });
 it("rejects arbitrary operations and redacts unexpected database failures",async()=>{
  expect(isSuccessorOperation("__proto__")).toBe(false);
  expect(isSuccessorOperation("ccp_coaching_claim_invoice_delivery")).toBe(false);
  const rpc=vi.fn().mockResolvedValue({data:null,error:{code:"42P01",message:"private relation detail"}});
  await expect(coachingSuccessorCall({rpc} as unknown as SupabaseClient,"invoice.preview",{invoiceId:id}))
   .rejects.toMatchObject({code:"SUCCESSOR_UNAVAILABLE",message:"Coaching operation unavailable."});
 });
});
