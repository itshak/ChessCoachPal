import {describe,expect,it} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {teacherPolicyUpdate} from "@/lib/server/teacher-policy-service";

// Invalid website inputs must be rejected before any fetch or write can occur.
const noDb={} as SupabaseClient;
async function invalid(body:Record<string,unknown>,fragment:string){
 const response=await teacherPolicyUpdate(noDb,"teacher-one",undefined,body);
 expect(response.status).toBe(400);
 const data=await response.json();
 expect(data.error).toContain(fragment);
}
describe("studio policy website/MCP field validation",()=>{
 it("rejects unknown fields and invalid studio strings before persistence",async()=>{
  await invalid({imaginaryPolicy:"ignored"},"Unsupported policy field");
  await invalid({businessName:{value:"Not a string"}},"businessName");
  await invalid({businessWebsite:"x".repeat(301)},"businessWebsite");
  await invalid({lessonLabel:42},"lessonLabel");
 });
 it("does not turn string false into a true reminder or notification flag",async()=>{
  for(const field of ["notifyInApp","teacherCancelEarnsMakeup","bccContactEmails"]){
   await invalid({[field]:"false"},field);
  }
 });
 it("never treats an invalid credential-clearing flag as an approval",async()=>{
  for(const field of ["clearStripeSecretKey","clearStripeWebhookSecret","clearAiApiKey"]){
   await invalid({[field]:"false"},field);
   await invalid({[field]:false},field);
  }
 });
 it("rejects all retired global financial authorities, even valid former values",async()=>{
  const obsolete={defaultRateCents:5400,travelFeeCents:500,durationRateCents:{"45":3000},rateBasis:"per_hour",
   billAttended:true,billNoShow:true,billTeacherCancel:false,billTimelyStudentCancel:false,billLateStudentCancel:true,billMakeup:false};
  for(const [field,value] of Object.entries(obsolete))
   await invalid({[field]:value},"Unsupported policy field: "+field);
 });
 it("rejects invalid duration blocks, expiry and currency instead of coercing",async()=>{
  for(const duration of [[15,"20"],[0,60],[60,245],[],Array(21).fill(45)]){
   await invalid({lessonDurationOptions:duration},"time blocks");
  }
  await invalid({makeupCreditExpiryDays:2.5},"expiry");
  await invalid({cancellationWindowHours:"10"},"window");
  await invalid({currency:"USDollars"},"Currency");
 });
});
