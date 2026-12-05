import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {createAssignedPayer} from "./helpers/canonical-payer";
import {invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";

test("PARITY:PARITY-billing-generation-regeneration reconciles period, attendance and changed lesson rates",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const run=async(name:string,args:Record<string,unknown>)=>{const reply=await call(name,args);expect(reply.error,name).toBeUndefined();return reply.data;};
 const headers={origin:invoiceTestOrigin};
 const post=async(path:string,data:Record<string,unknown>,status=200)=>{
  const r=await page.request.post(path,{headers,data});expect(r.status(),await r.text()).toBe(status);return r.json();
 };
 const studentId=(await run("ccp_students_create",{name:"Invoice-rate pupil "+randomUUID(),idempotencyKey:randomUUID()})).entityId;
 const workplaceId=(await run("ccp_workplaces_create",{name:"Invoice-rate studio "+randomUUID(),timezone:"UTC",currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID()})).entityId;
 const day=new Date(Date.now()-2*86400000).toISOString().slice(0,10);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const owner=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
 expect(owner.error).toBeNull();
 expect((await admin.from("workplace_enrollments").insert({teacher_id:owner.data!.id,workplace_id:workplaceId,student_id:studentId,starts_on:day,source:"reimport"})).error).toBeNull();
 const {billingAccountId}=await createAssignedPayer(call,{studentId,workplaceId,effectiveFrom:day,contactEmail:"rate-"+randomUUID()+"@example.invalid"});
 const terms=(amountMinor:number,student:string|null,sessionId:string|null)=>({
  agreementId:null,expectedRevision:0,workplaceId,studentId:student,groupId:null,seriesId:null,sessionId,
  role:"participant_charge",payerMode:sessionId?"exact":"assignment",billingAccountId:sessionId?billingAccountId:null,currency:"USD",model:"per_lesson",
  from:day,to:day,periodStart:null,periodEnd:null,note:"Reviewed lesson rate",creditPolicy:null,
  attended:true,noShow:false,timelyCancel:false,lateCancel:false,teacherCancel:false,makeup:false,
  components:[{kind:"per_session",role:"standalone",eligibility:"all_qualifying",amountMinor,extraAllQualifyingConfirmed:false}],closePrevious:null,...reviewedKey()
 });
 await run("ccp_coaching_save_agreement_version",terms(6000,null,null));
 const start=day+"T13:00:00Z";
 const lesson=await run("ccp_sessions_create",{groupId:null,adHocStudents:null,location:null,durationResolution:"specified",
  workplaceId,studentId,title:"Rate-driven individual lesson",startsAt:start,durationMinutes:60,lessonNote:"",...reviewedKey()});
 const sessionId=lesson.session.id;
 await run("ccp_sessions_complete",{sessionId,expectedUpdatedAt:lesson.session.updated_at,
  observations:{actualStart:start,actualStartOrigin:"teacher_observed",actualDuration:60,actualDurationOrigin:"teacher_observed",instructorOutcome:"worked",instructorOutcomeNote:"Reviewed lesson"},
  attendance:[{studentId,status:"present",note:"Observed attendance",expectedUpdatedAt:null}],...reviewedKey()});
 const scope={billingAccountId,currency:"USD",periodStart:day,periodEnd:day};
 const choices={...scope,invoiceId:null,offset:0,limit:30};
 const recipe={kind:"occurrence",sessionId,studentId,role:"participant_charge",selectedExtras:[]};
 const previewSource=async(amount:number)=>{
  const web=await post("/api/billing/generate",{operation:"sourcePreview",recipe});
  expect(await run("ccp_coaching_preview_invoice_source",{recipe})).toEqual(web);
  expect(web.amountMinor).toBe(amount);return {recipe,previewHash:web.previewHash};
 };
 const read=async(id:string)=>{
  const r=await page.request.get("/api/billing/invoices/"+id);expect(r.status(),await r.text()).toBe(200);
  const snap=await r.json();expect(await run("ccp_billing_invoice_detail",{invoiceId:id,includePrivate:true,confirmed:true})).toEqual(snap);return snap;
 };
 const initial=await post("/api/billing/generate",{operation:"choices",...choices});
 expect(await run("ccp_billing_generation_preview",choices)).toEqual(initial);
 expect(initial.total).toBe(0);
 const first=await previewSource(6000);
 const draft={...scope,invoiceId:null,expectedHash:null,obligationIds:[],sources:[first],notes:"Reviewed initial charge",...reviewedKey()};
 const generated=await run("ccp_billing_generation_commit",draft);
 expect(await post("/api/billing/generate",{operation:"saveDraft",...draft})).toEqual({...generated,replayed:true});
 const invoiceId=generated.invoiceId,path="/api/billing/invoices/"+invoiceId;
 let snap=await read(invoiceId);
 expect(snap).toMatchObject({status:"draft",previewTotalMinor:6000,balance:{net_due:0},pendingSources:[{displayMinor:6000}]});
 // More specific agreements do not retroactively change the frozen terms.
 // Only explicit, independently reviewed selection changes the pending recipe.
 const reviewTerms=async()=>{
  const input={sessionId,studentId,role:"participant_charge"};
  const web=await post("/api/coaching/terms.preview",input);
  expect(await run("ccp_coaching_preview_terms_review",input)).toEqual(web);
  const change={...input,expectedHash:web.previewHash,reason:"Reviewed corrected lesson rate",...reviewedKey()};
  const result=await post("/api/coaching/terms.commit",change);
  expect(await run("ccp_coaching_commit_terms_review",change)).toEqual({...result,replayed:true});
 };
 await post("/api/coaching/agreement.saveVersion",terms(7200,studentId,null));
 await previewSource(6000);
 await reviewTerms();
 const stale={...scope,invoiceId,expectedHash:snap.previewHash,obligationIds:[],sources:[first],notes:"Stale source",...reviewedKey()};
 expect((await call("ccp_billing_invoice_regenerate",stale)).error?.code).toBe("CONFLICT");
 expect(await read(invoiceId)).toEqual(snap);
 const next={...stale,sources:[await previewSource(7200)],notes:"Reviewed second rate",...reviewedKey()};
 const revised=await run("ccp_billing_invoice_regenerate",next);
 const {invoiceId:_id,...nextBody}=next;
 expect(await post(path+"/regenerate",nextBody)).toEqual({...revised,replayed:true});
 snap=await read(invoiceId);
 expect(snap).toMatchObject({previewTotalMinor:7200,balance:{net_due:0},pendingSources:[{displayMinor:7200}]});
 await run("ccp_coaching_save_agreement_version",terms(8100,studentId,sessionId));
 await previewSource(7200);
 await reviewTerms();
 const last={...scope,expectedHash:snap.previewHash,obligationIds:[],sources:[await previewSource(8100)],notes:"Final reviewed rate",...reviewedKey()};
 const invalid=await page.request.post(path+"/regenerate",{headers,data:{...last,invoiceId:randomUUID()}});
 expect(invalid.status()).toBe(400);expect(await read(invoiceId)).toEqual(snap);
 const lastReceipt=await post(path+"/regenerate",last);
 expect(await run("ccp_billing_invoice_regenerate",{invoiceId,...last})).toEqual({...lastReceipt,replayed:true});
 snap=await read(invoiceId);expect(snap.previewTotalMinor).toBe(8100);
 expect(snap.balance.net_due).toBe(0);
 // Actual debt is created only upon approved delivery, using isolated SMTP.
 const delivery=await run("ccp_billing_invoice_send_preview",{invoiceId,includeRecipients:true,confirmed:true});
 await post(path+"/send",{approvalDigest:delivery.approvalDigest,confirmedEmail:true,...reviewedKey()});
 const final=await read(invoiceId);
 expect(final).toMatchObject({status:"sent",previewTotalMinor:8100,balance:{net_due:8100},pendingSources:[],items:[{netDue:8100}]});
 const debt=await admin.from("financial_obligations").select("id,amount_cents,session_id,student_id").eq("teacher_id",owner.data!.id).eq("session_id",sessionId);
 expect(debt.error).toBeNull();expect(debt.data).toEqual([{id:final.items[0].obligationId,amount_cents:8100,session_id:sessionId,student_id:studentId}]);
 const after=await post("/api/billing/generate",{operation:"choices",...choices});
 expect(await run("ccp_billing_generation_preview",choices)).toEqual(after);expect(after.total).toBe(0);
 const duplicate={...scope,invoiceId:null,expectedHash:null,obligationIds:[final.items[0].obligationId],sources:[],notes:"Duplicate",...reviewedKey()};
 expect((await page.request.post("/api/billing/generate",{headers,data:{operation:"saveDraft",...duplicate}})).status()).toBe(409);
 expect((await call("ccp_billing_generation_commit",duplicate)).error?.code).toBe("CONFLICT");
 expect(await read(invoiceId)).toEqual(final);
});
