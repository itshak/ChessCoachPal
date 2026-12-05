import {randomUUID} from "node:crypto";
import {expect,type Page} from "@playwright/test";
import type {delegatedTool} from "./delegated-mcp";
import {invoiceTestOrigin,reviewedKey} from "./native-invoice";
import {createNativeLesson,reviewedPlannedTeaching} from "./native-lesson";
import {reviewedJoin} from "./native-membership";
type Call=Awaited<ReturnType<typeof delegatedTool>>;
export function financeClient(page:Page,call:Call){
 const headers={origin:invoiceTestOrigin};
 const run=async(name:string,args:Record<string,unknown>)=>{const r=await call(name,args);expect(r.error,name).toBeUndefined();return r.data;};
 const web=async(operation:string,input:Record<string,unknown>,status=200,path="/api/coaching/"+operation)=>{
  const r=await page.request.post(path,{headers,data:input});expect(r.status(),await r.text()).toBe(status);return r.json();
 };
 const paired=async(operation:string,tool:string,input:Record<string,unknown>)=>{
  const a=await web(operation,input);expect(await run(tool,input)).toEqual(a);return a;
 };
 const save=async(input:Record<string,unknown>)=>{
  const a=await run("ccp_coaching_save_agreement_version",input);expect(await web("agreement.saveVersion",input)).toEqual({...a,replayed:true});return a;
 };
 const coachTerms=(workplaceId:string,billingAccountId:string,from:string,components:Record<string,unknown>[],extra:Record<string,unknown>={})=>({
  agreementId:null,expectedRevision:0,workplaceId,studentId:null,groupId:null,seriesId:null,sessionId:null,
  role:"coach_earning",payerMode:"coach_counterparty",billingAccountId,currency:"USD",model:"coach_compensation",
  from,to:null,periodStart:null,periodEnd:null,note:"Synthetic reviewed compensation",creditPolicy:null,
  attended:true,noShow:false,timelyCancel:false,lateCancel:false,teacherCancel:false,makeup:false,
  components,closePrevious:null,...reviewedKey(),...extra,
 });
 const component=(kind:string,amountMinor:number,extra:Record<string,unknown>={})=>({kind,role:"standalone",eligibility:"all_qualifying",amountMinor,extraAllQualifyingConfirmed:false,...extra});
 const venue=async(currency="USD")=>(await run("ccp_workplaces_create",{name:"Native finance venue "+randomUUID(),timezone:"UTC",currency,idempotencyKey:randomUUID()})).entityId as string;
 const payer=async()=>(await run("ccp_billing_accounts_create",{displayName:"Native counterparty "+randomUUID(),accountKind:"organization",...reviewedKey()})).id as string;
 const learner=async(workplaceId:string)=>{
  const studentId=(await run("ccp_students_create",{name:"Native finance learner "+randomUUID(),idempotencyKey:randomUUID()})).entityId as string;
  await run("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()});return studentId;
 };
 const group=async(workplaceId:string,students:string[])=>{
  const groupId=(await run("ccp_groups_create",{workplaceId,name:"Native finance group "+randomUUID(),idempotencyKey:randomUUID()})).entityId as string;
  for(const studentId of students)await run("ccp_groups_enroll",await reviewedJoin(call,workplaceId,groupId,studentId));
  return groupId;
 };
 const lesson=async(input:{workplaceId:string;studentId?:string;groupId?:string;adHocStudents?:string[];startsAt:string;durationMinutes:number},students:string[],complete=true)=>{
  const saved=await createNativeLesson(call,{...input,title:"Native finance lesson "+randomUUID()});
  if(complete)await run("ccp_sessions_complete",{sessionId:saved.id,expectedUpdatedAt:saved.updated_at,
   observations:reviewedPlannedTeaching(saved),attendance:students.map(studentId=>({studentId,status:"present",note:"Synthetic observed attendance",expectedUpdatedAt:null})),...reviewedKey()});
  return saved.id;
 };
 const source=(sessionId:string,studentId:string|null=null)=>({sessionId,studentId,role:studentId===null?"coach_earning":"participant_charge",selectedExtras:[]});
 const review=async(sessionId:string,studentId:string|null=null)=>{
  const input={sessionId,studentId,role:studentId===null?"coach_earning":"participant_charge"};
  const p=await paired("terms.preview","ccp_coaching_preview_terms_review",input);
  const approval={...input,expectedHash:p.previewHash,reason:"Explicit synthetic terms review",...reviewedKey()};
  const a=await web("terms.commit",approval);expect(await run("ccp_coaching_commit_terms_review",approval)).toEqual({...a,replayed:true});return a;
 };
 const occurrence=(sessionId:string,studentId:string|null=null)=>paired("occurrence.preview","ccp_coaching_preview_occurrence",source(sessionId,studentId));
 const ledger=async()=>{
  const r=await page.request.get("/api/finance-ledger");expect(r.status(),await r.text()).toBe(200);
  const a=await r.json();expect(await run("ccp_finance_ledger_list",{})).toEqual(a);return a;
 };
 return {headers,run,web,paired,save,coachTerms,component,venue,payer,learner,group,lesson,source,review,occurrence,ledger};
}
export function packageInput(input:{studentId:string;workplaceId:string;billingAccountId:string;startsOn:string;expiresOn:string|null;quantity:number;priceMinor:number;currency?:string}){
 return {...input,currency:input.currency??"USD",groupId:null,scope:"private",unit:"lesson_count",deduction:1,
  blockMinutes:null,requiredDuration:null,durationBasis:null,rounding:null,purchaseOn:input.priceMinor?input.startsOn:null,
  cancellationDeduction:null,noShow:false,timelyCancel:false,lateCancel:false,teacherCancel:false,makeup:false,...reviewedKey()};
}
