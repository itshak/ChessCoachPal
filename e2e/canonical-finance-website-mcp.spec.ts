import {reviewedJoin} from "./helpers/native-membership";
import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {createAssignedPayer} from "./helpers/canonical-payer";

test("PARITY: group charge generation uses one canonical occurrence, two frozen students and browser/MCP replay",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const headers={origin:new URL(page.url()).origin};
 const key=()=>({idempotencyKey:randomUUID(),confirmed:true as const});
 const run=async(name:string,input:Record<string,unknown>)=>{
  const r=await call(name,input);expect(r.error,name).toBeUndefined();return r.data;
 };
 const workplaceId=(await run("ccp_workplaces_create",{
  name:"Canonical generation "+randomUUID(),timezone:"UTC",currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 })).entityId as string;
 const groupId=(await run("ccp_groups_create",{workplaceId,name:"One shared teaching event",idempotencyKey:randomUUID()})).entityId as string;
 const day=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
 const students:{studentId:string;billingAccountId:string}[]=[];
 for(let i=0;i<2;i++){
  const studentId=(await run("ccp_students_create",{name:"Canonical finance student "+randomUUID(),idempotencyKey:randomUUID()})).entityId as string;
  await run("ccp_groups_enroll",await reviewedJoin(call,workplaceId,groupId,studentId));
  const {billingAccountId}=await createAssignedPayer(call,{workplaceId,studentId,effectiveFrom:day,contactEmail:"invoice-"+randomUUID()+"@example.invalid"});
  students.push({studentId,billingAccountId});
  await run("ccp_coaching_save_agreement_version",{
   agreementId:null,expectedRevision:0,workplaceId,studentId,groupId:null,seriesId:null,sessionId:null,
   role:"participant_charge",payerMode:"assignment",billingAccountId:null,currency:"USD",model:"per_lesson",
   from:day,to:day,periodStart:null,periodEnd:null,note:"Reviewed per learner group charge",creditPolicy:null,
   attended:true,noShow:false,timelyCancel:false,lateCancel:false,teacherCancel:false,makeup:false,
   components:[{kind:"per_session",role:"standalone",eligibility:"all_qualifying",amountMinor:3000,extraAllQualifyingConfirmed:false}],
   closePrevious:null,...key(),
  });
 }
 const creation={workplaceId,studentId:null,groupId,adHocStudents:null,title:"Shared tactics class",
  startsAt:day+"T13:00:00Z",location:null,durationResolution:"specified",durationMinutes:60,lessonNote:"",...key()};
 const lesson=await run("ccp_sessions_create",creation),sessionId=lesson.session.id as string;
 expect(lesson.session.group_id).toBe(groupId);
 const completed=await run("ccp_sessions_complete",{sessionId,expectedUpdatedAt:lesson.session.updated_at,
  attendance:students.map(({studentId},i)=>({studentId,status:i===0?"present":"late",note:"Explicitly recorded attendance",expectedUpdatedAt:null})),...key()});
 expect(completed.session.status).toBe("completed");
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 expect((await db.auth.signInWithPassword(isolatedTeacher)).error).toBeNull();
 const ids:string[]=[];
 for(const {studentId,billingAccountId} of students){
  const selection={invoiceId:null,billingAccountId,currency:"USD",periodStart:day,periodEnd:day,offset:0,limit:30};
  const webChoices=await page.request.post("/api/billing/generate",{headers,data:{operation:"choices",...selection}});
  expect(webChoices.status(),await webChoices.text()).toBe(200);
  expect(await run("ccp_billing_generation_preview",selection)).toEqual(await webChoices.json());
  const recipe={kind:"occurrence",sessionId,studentId,role:"participant_charge",selectedExtras:[]};
  const pre=await page.request.post("/api/billing/generate",{headers,data:{operation:"sourcePreview",recipe}});
  expect(pre.status(),await pre.text()).toBe(200);
  const preview=await pre.json();
  expect(await run("ccp_coaching_preview_invoice_source",{recipe})).toEqual(preview);
  expect(preview.amountMinor).toBe(3000);
  const draft={invoiceId:null,expectedHash:null,billingAccountId,currency:"USD",periodStart:day,periodEnd:day,
   obligationIds:[],sources:[{recipe,previewHash:preview.previewHash}],notes:"Reviewed group invoice",...key()};
  const [web,agent]=await Promise.all([
   page.request.post("/api/billing/generate",{headers,data:{operation:"saveDraft",...draft}}),
   run("ccp_billing_generation_commit",draft),
  ]);
  expect(web.status(),await web.text()).toBe(200);
  const receipt=await web.json();
  expect(receipt.invoiceId).toBe(agent.invoiceId);
  expect([receipt.replayed,agent.replayed].sort()).toEqual([false,true]);
  expect(receipt.pendingSources).toHaveLength(1);
  expect(receipt.balance.net_due).toBe(0);
  expect(await run("ccp_billing_generation_commit",draft)).toMatchObject({invoiceId:receipt.invoiceId,replayed:true});
  ids.push(receipt.invoiceId);
 }
 expect(new Set(ids).size).toBe(2);
 const pending=await db.from("invoice_draft_sources").select("invoice_id,recipe,source_hash").in("invoice_id",ids);
 expect(pending.error).toBeNull();
 expect(pending.data).toHaveLength(2);
 expect(new Set(pending.data!.map(r=>r.recipe.studentId))).toEqual(new Set(students.map(s=>s.studentId)));
 expect(pending.data!.every(r=>r.recipe.sessionId===sessionId)).toBe(true);
 const obligations=await db.from("financial_obligations").select("id").eq("session_id",sessionId);
 expect(obligations.error).toBeNull();
 expect(obligations.data).toEqual([]);
 const details=await run("ccp_sessions_details",{sessionId});
 expect(details.status).toBe("completed");
 expect(details.participants).toHaveLength(2);
 // The pending invoice drafts are not posted debt. Explicitly issue each
 // approved document through the native promotion command and verify the
 // canonical obligations/line linkage, rather than inserting invoice rows.
 for(const invoiceId of ids){
  const review=await run("ccp_coaching_review_invoice_delivery",{invoiceId,includeRecipient:false});
  const issued=await run("ccp_coaching_issue_invoice",{invoiceId,expectedHash:review.invoice.previewHash,...key()});
  expect(issued).toBeTruthy();
 }
 const posted=await db.from("financial_obligations").select("id,student_id,amount_cents").eq("session_id",sessionId);
 expect(posted.error).toBeNull();expect(posted.data).toHaveLength(2);
 expect(new Set(posted.data!.map(r=>r.student_id))).toEqual(new Set(students.map(s=>s.studentId)));
 expect(posted.data!.reduce((sum,row)=>sum+row.amount_cents,0)).toBe(6000);
 const lines=await db.from("invoice_items").select("invoice_id,obligation_id").in("invoice_id",ids);
 expect(lines.error).toBeNull();expect(lines.data).toHaveLength(2);
 expect(new Set(lines.data!.map(r=>r.obligation_id))).toEqual(new Set(posted.data!.map(r=>r.id)));
});
