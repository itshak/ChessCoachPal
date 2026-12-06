import {createHash,randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {financeClient,packageInput} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";
import {reviewedPlannedTeaching} from "./helpers/native-lesson";
import type {SupabaseClient} from "@supabase/supabase-js";

const origin=new URL(process.env.PLAYWRIGHT_BASE_URL??"http://localhost:3000").origin;
const future=(days:number)=>new Date(Date.now()+days*86400000).toISOString();
/** Only a disposable provider fixture may attest simulated delivery.
 * Approval and issuance still use real native transaction contracts. */
async function issueFixture(admin:SupabaseClient,f:ReturnType<typeof financeClient>,teacherId:string,invoiceId:string){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const preview=await f.run("ccp_coaching_preview_invoice",{invoiceId});
 const approved=await f.run("ccp_coaching_issue_invoice",{invoiceId,expectedHash:preview.previewHash,...reviewedKey()});
 const claim=approved.deliveryClaimId,attempt=randomUUID();
 const payload={p_teacher:teacherId,p_claim:claim,p_attempt:attempt};
 const data=Buffer.from("%PDF-1.7 synthetic isolated portal invoice");
 const digest=createHash("sha256").update(data).digest("hex");
 expect((await admin.rpc("ccp_coaching_claim_invoice_delivery",payload)).error).toBeNull();
 expect((await admin.rpc("ccp_coaching_stage_invoice_pdf",{...payload,p_pdf_base64:data.toString("base64"),p_pdf_sha256:digest})).error).toBeNull();
 expect((await admin.rpc("ccp_coaching_resolve_invoice_delivery",{...payload,p_outcome:"delivered",p_transport_reference:"synthetic-"+randomUUID(),p_pdf_sha256:digest})).error).toBeNull();
 return f.run("ccp_billing_invoice_detail",{invoiceId,includePrivate:true,confirmed:true});
}
async function document(f:ReturnType<typeof financeClient>,billingAccountId:string,date:string,obligationIds:string[]){
 const made=await f.run("ccp_coaching_create_invoice_document",{billingAccountId,currency:"USD",periodStart:date,periodEnd:date,obligationIds,notes:"Private synthetic history item",...reviewedKey()});
 return made.invoice.id as string;
}


test("PARITY: scoped guest sees only complete invoices for the exact authorized payer, learner and venue",async({page,request,playwright,browser,isolatedTeacher})=>{
 test.setTimeout(150_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const f=financeClient(page,call);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
  auth:{persistSession:false,autoRefreshToken:false},
 });
 const owner=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
 expect(owner.error).toBeNull();
 const teacherId=owner.data!.id as string;
 const id=()=>randomUUID();
 const pupil=await call("ccp_students_create",{name:"Portal fixture pupil "+id(),idempotencyKey:id()});
 expect(pupil.error).toBeUndefined();
 const studentId=pupil.data.entityId as string;
 const venue=async(label:string)=>{
  const made=await call("ccp_workplaces_create",{name:label+" "+id(),timezone:"UTC",
   currency:"USD",locale:"en",policy:{},idempotencyKey:id()});
  expect(made.error).toBeUndefined();
  const workplaceId=made.data.entityId as string;
  expect((await call("ccp_workplaces_enroll",{studentId,workplaceId,idempotencyKey:id()})).error)
   .toBeUndefined();
  return workplaceId;
 };
 const school=await venue("School"),privateVenue=await venue("Private");
 const marker=(n:number)=>`2041-02-${String(n).padStart(2,"0")}`;
 const lesson=async(workplaceId:string,day:number,hour="10",learnerId=studentId)=>{
  const created=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified", workplaceId,studentId:learnerId,title:"Synthetic chess "+id(),
   startsAt:marker(day)+"T"+hour+":00:00Z",durationMinutes:45,idempotencyKey:id()});
  expect(created.error).toBeUndefined();
  return created.data.session.id as string;
 };
 const schoolSession=await lesson(school,1),mixedSchool=await lesson(school,2);
 const mixedPrivate=await lesson(privateVenue,2,"12");
 const unattributed=await lesson(school,3),alternateDebtorSession=await lesson(school,4),draftSession=await lesson(school,5);
 const zeroSettledSession=await lesson(school,7),trustedLinkSession=await lesson(school,8);
 const contact=await call("ccp_contacts_create",{displayName:"Synthetic school recipient",
  idempotencyKey:id(),confirmed:true});
 expect(contact.error).toBeUndefined();
 const contactId=contact.data.id as string;
 expect((await call("ccp_student_contacts_link",{studentId,contactId,relationshipLabel:"School liaison",
  idempotencyKey:id(),confirmed:true})).error).toBeUndefined();
 const recipients:string[]=[];
 const account=async(displayName:string)=>{
  const recipient=await f.run("ccp_contacts_create",{displayName:displayName+" recipient",email:id()+"@example.invalid",...reviewedKey()});
  recipients.push(recipient.id);
  await f.run("ccp_student_contacts_link",{studentId,contactId:recipient.id,relationshipLabel:"Approved invoice recipient",mayReceiveMessages:true,...reviewedKey()});
  const result=await call("ccp_billing_accounts_create",{displayName,accountKind:"organization",contactId:recipient.id,
   idempotencyKey:id(),confirmed:true});
  expect(result.error).toBeUndefined();
  return result.data.id as string;
 };
 const debtor=await account("Synthetic school account"),another=await account("Another debtor");
 for(const [workplaceId,billingAccountId,start,end] of [
  [school,debtor,1,3],[privateVenue,debtor,1,3],[school,another,4,4],[school,debtor,5,null],
 ] as const){
  const assigned=await call("ccp_student_billing_assignments_create",{
   studentId,workplaceId,billingAccountId,effectiveFrom:marker(start),
   effectiveTo:end===null?null:marker(end),idempotencyKey:id(),confirmed:true,
  });
  expect(assigned.error).toBeUndefined();
 }
 const otherPupil=await call("ccp_students_create",{name:"Other school pupil "+id(),idempotencyKey:id()});
 expect(otherPupil.error).toBeUndefined();
 const otherStudentId=otherPupil.data.entityId as string;
 expect((await call("ccp_workplaces_enroll",{studentId:otherStudentId,workplaceId:school,idempotencyKey:id()})).error)
  .toBeUndefined();
 expect((await call("ccp_student_billing_assignments_create",{
  studentId:otherStudentId,workplaceId:school,billingAccountId:debtor,
  effectiveFrom:marker(6),idempotencyKey:id(),confirmed:true,
 })).error).toBeUndefined();
 const otherPupilSession=await lesson(school,6,"10",otherStudentId);
 for(const recipient of recipients)await f.run("ccp_student_contacts_link",{studentId:otherStudentId,contactId:recipient,relationshipLabel:"Approved invoice recipient",mayReceiveMessages:true,...reviewedKey()});
 const providerAccount="acct_synthetic_portal",checkoutSession="cs_test_"+id().replaceAll("-","");
 let checkoutClaimed=false;
 // Each financial source is a genuine posted obligation with immutable
 // terms; deliberately out-of-scope documents remain valid owner documents.
 const charge=async(sessionId:string,workplaceId:string,learnerId:string,billingAccountId:string,date:string,amount:number,coach=false)=>{
  await f.save(f.coachTerms(workplaceId,billingAccountId,date,[f.component("per_session",amount)],{
   to:date,sessionId,studentId:coach?null:learnerId,
   ...(coach?{}:{role:"participant_charge",model:"per_lesson",payerMode:"assignment",billingAccountId:null}),
  }));
  const session=await f.run("ccp_sessions_details",{sessionId});
  await f.run("ccp_sessions_complete",{sessionId,expectedUpdatedAt:session.updated_at,
   observations:reviewedPlannedTeaching(session),attendance:[{studentId:learnerId,status:"present",note:"Synthetic teaching",expectedUpdatedAt:null}],...reviewedKey()});
  const quote=await f.occurrence(sessionId,coach?null:learnerId);
  expect(quote).toMatchObject({amountMinor:amount,accountId:billingAccountId});
  const approved=await f.run("ccp_finance_obligation_approve",{...f.source(sessionId,coach?null:learnerId),expectedHash:quote.previewHash,...reviewedKey()});
  return approved.obligation.id as string;
 };
 const seedInvoice=async(day:number,billingAccountId:string,sessions:{id:string;venue:string;learner?:string;coach?:boolean}[],status:"draft"|"sent"|"paid"="sent",amount=1250,approvedLink:string|null=null)=>{
  const date=marker(day);
  const sources=[];
  for(const session of sessions)sources.push(await charge(session.id,session.venue,session.learner??studentId,billingAccountId,date,amount,session.coach));
  const invoiceId=await document(f,billingAccountId,date,sources);
  if(status==="draft")return invoiceId;
  if(status==="paid"){
   const receipt=await f.run("ccp_finance_payment_record",{billingAccountId,currency:"USD",amountMinor:amount*sources.length,receivedAt:new Date().toISOString(),method:"cash",methodLabel:null,reference:null,note:"Synthetic verified receipt",...reviewedKey()});
   for(const obligationId of sources)await f.run("ccp_finance_allocation_record",{paymentId:receipt.payment.id,obligationId,amountMinor:amount,...reviewedKey()});
  }
  const issued=await issueFixture(admin,f,teacherId,invoiceId);
  expect(issued.status).toBe("sent");
  if(approvedLink){
   const claim=await admin.rpc("ccp_coaching_claim_verified_checkout",{p_teacher:teacherId,p_invoice:invoiceId,p_expected_revision:issued.revision,p_expected_amount:amount,p_provider_account:providerAccount,p_checkout_session:checkoutSession,p_checkout_url:approvedLink,p_previous_checkout:null});
   expect(claim.error).toBeNull();
   checkoutClaimed=true;expect(claim.data.checkout.state).toBe("open");
  }
  return invoiceId;
 };
 const guest=await playwright.request.newContext({baseURL:origin});
 try{
  const atSchool=(id:string)=>({id,venue:school});
  await seedInvoice(1,debtor,[atSchool(schoolSession)]);
  await seedInvoice(2,debtor,[atSchool(mixedSchool),{id:mixedPrivate,venue:privateVenue}]);
  await seedInvoice(3,debtor,[{...atSchool(unattributed),coach:true}]);
  await seedInvoice(4,another,[atSchool(alternateDebtorSession)]);
  await seedInvoice(5,debtor,[atSchool(draftSession)],"draft");
  await seedInvoice(6,debtor,[{...atSchool(otherPupilSession),learner:otherStudentId}]);
  await seedInvoice(7,debtor,[atSchool(zeroSettledSession)],"paid");
  const storedLink="https://checkout.stripe.com/c/pay/cs_test_disposable_fixture";
  await seedInvoice(8,debtor,[atSchool(trustedLinkSession)],"sent",600,storedLink);
  const grants=await call("ccp_portal_grants_list",{studentId});
  expect(grants.error).toBeUndefined();
  expect(grants.data).toEqual([]);
  const grant=async(finance:boolean)=>{
   const made=await call("ccp_portal_grants_create",{studentId,contactId,workplaceId:school,
    expiresAt:future(2),permissions:finance?["finance"]:["calendar"],
    billingAccountId:finance?debtor:null,idempotencyKey:id(),confirmed:true});
   expect(made.error).toBeUndefined();
   const grantId=made.data.id as string;
   expect(made.data.issued).toBe(false);
   return grantId;
  };
  const issue=async(grantId:string,expectedRevision:number)=>{
   const issued=await page.request.post("/api/portal-grants/"+grantId+"/issue",{
    headers:{origin},data:{expectedRevision,confirmed:true},
   });
   expect(issued.status()).toBe(200);
   expect(issued.headers()["cache-control"]).toContain("no-store");
   return new URL((await issued.json()).url).pathname;
  };
  const read=async(path:string,allowed:boolean)=>{
   const response=await guest.get(path);
   const html=await response.text();
   expect(response.headers()["cache-control"]).toContain("no-store");
   expect(response.headers()["referrer-policy"]).toBe("no-referrer");
   const fallback=">Contact your coach to arrange payment for this invoice.</p>";
   if(allowed){
    expect(response.status()).toBe(200);
    for(const day of [1,7,8])expect(html.includes(marker(day))).toBe(true);
    expect(html.split(fallback)).toHaveLength(2);
    expect(html.includes('href="'+storedLink+'"')).toBe(true);
   }else{
    for(const day of [1,7,8])expect(html.includes(marker(day))).toBe(false);
    expect(html.includes(fallback)).toBe(false);
    expect(html.includes(storedLink)).toBe(false);
   }
   for(const day of [2,3,4,5,6])expect(html).not.toContain(marker(day));
   expect(html).not.toMatch(/pay\.stripe\.com|Synthetic history item|Another debtor/);
  };
  await read(await issue(await grant(false),1),false);
  const financeId=await grant(true);
  const link=await issue(financeId,1);
  await read(link,true);
  const outside=await browser.newContext();
  try{
   const foreignPage=await outside.newPage(),foreign=await delegatedTool(foreignPage,request);
   expect((await foreign("ccp_portal_grants_get",{grantId:financeId})).error?.code).toBe("NOT_FOUND");
   expect((await foreignPage.request.get("/api/portal-grants/"+financeId)).status()).toBe(404);
  }finally{await outside.close();}
  const metadata=await call("ccp_portal_grants_get",{grantId:financeId});
  expect(metadata.error).toBeUndefined();
  expect(metadata.data).toMatchObject({billingAccountId:debtor,permissions:["finance"],issued:true});
  expect(JSON.stringify(metadata.data)).not.toContain(link.split("/").pop()!);
  const rotated=await issue(financeId,2);
  expect(rotated).not.toBe(link);
  await read(link,false);await read(rotated,true);
  const revoked=await call("ccp_portal_grants_revoke",{grantId:financeId,expectedRevision:3,
   idempotencyKey:id(),confirmed:true});
  expect(revoked.error).toBeUndefined();
  await read(rotated,false);
  const expiredId=await grant(true);
  const expired=await issue(expiredId,1);
  await read(expired,true);
  // Fixture-clock setup only: the approved grant is now a historically
  // issued but expired fixture. No live expiry rule or public route is changed.
  expect((await admin.from("portal_access_grants")
   .update({created_at:future(-4),issued_at:future(-4),expires_at:future(-1)})
   .eq("teacher_id",teacherId).eq("id",expiredId)).error).toBeNull();
  await read(expired,false);
 }finally{
  await guest.dispose();
  // Resolve this exact synthetic unpaid provider attempt before canonical
  // account erasure. No real provider credentials or network calls.
  if(checkoutClaimed)expect((await admin.rpc("ccp_coaching_expire_verified_checkout",{p_teacher:teacherId,p_provider_account:providerAccount,p_checkout_session:checkoutSession})).error).toBeNull();
 }
});

test("PARITY: three guest contacts see only their own calendars, RSVP and prepaid purchase",async({page,request,playwright,isolatedTeacher})=>{
 test.setTimeout(150_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const f=financeClient(page,call);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
  auth:{persistSession:false,autoRefreshToken:false},
 });
 const owner=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
 expect(owner.error).toBeNull();
 const teacherId=owner.data!.id as string;
 expect((await admin.from("teacher_settings").upsert({teacher_id:teacherId,timezone:"UTC",currency:"USD"})).error).toBeNull();
 const run=async(name:string,args:Record<string,unknown>)=>{
  const result=await call(name,args);expect(result.error).toBeUndefined();return result.data;
 };
 const idem=()=>({idempotencyKey:randomUUID()});
 const key=()=>({...idem(),confirmed:true});
 const makeStudent=async()=> (await run("ccp_students_create",{name:"Synthetic purchase student "+randomUUID(),...idem()})).entityId as string;
 const studentId=await makeStudent(),otherStudent=await makeStudent();
 const makeVenue=async()=> (await run("ccp_workplaces_create",{name:"Purchase workplace "+randomUUID(),timezone:"UTC",
  currency:"USD",locale:"en",policy:{},...idem()})).entityId as string;
 const workplaceId=await makeVenue(),otherVenue=await makeVenue();
 for(const [learner,venue] of [[studentId,workplaceId],[otherStudent,workplaceId],[studentId,otherVenue]])
  await run("ccp_workplaces_enroll",{studentId:learner,workplaceId:venue,...idem()});
 const contact=await run("ccp_contacts_create",{displayName:"Synthetic sponsor "+randomUUID(),...key()});
 const contactId=contact.id as string;
 await run("ccp_student_contacts_link",{studentId,contactId,relationshipLabel:"Sponsor",...key()});
 const account=async()=>{
  const recipient=await run("ccp_contacts_create",{displayName:"Synthetic payer recipient",email:randomUUID()+"@example.invalid",...key()});
  for(const learner of [studentId,otherStudent])await run("ccp_student_contacts_link",{studentId:learner,contactId:recipient.id,relationshipLabel:"Approved invoice recipient",mayReceiveMessages:true,...key()});
  return (await run("ccp_billing_accounts_create",{displayName:"Synthetic payer "+randomUUID(),accountKind:"organization",contactId:recipient.id,...key()})).id as string;
 };
 const payer=await account(),otherPayer=await account();
 const assign=async(studentId:string,workplaceId:string,billingAccountId:string,effectiveFrom:string,effectiveTo:string|null=null)=>
  run("ccp_student_billing_assignments_create",{studentId,workplaceId,billingAccountId,effectiveFrom,effectiveTo,...key()});
 await assign(studentId,workplaceId,payer,"2040-01-01","2040-01-05");
 await assign(studentId,workplaceId,otherPayer,"2040-01-06");
 await assign(otherStudent,workplaceId,payer,"2040-01-01");
 await assign(studentId,otherVenue,payer,"2040-01-01");
 const purchase=async(studentId:string,workplaceId:string,billingAccountId:string,priceMinor:number,startsOn:string)=>{
  return f.run("ccp_coaching_create_credit_package",packageInput({studentId,workplaceId,billingAccountId,quantity:17,priceMinor,startsOn,expiresOn:"2042-01-01"}));
 };
 const single=async(studentId:string,venue:string,billingAccountId:string,priceMinor:number,day:string,issue=true)=>{
  const pkg=await purchase(studentId,venue,billingAccountId,priceMinor,day);
  const invoiceId=await document(f,billingAccountId,day,[pkg.purchaseObligation.id]);
  if(issue)await issueFixture(admin,f,teacherId,invoiceId);
  return {invoiceId,packageId:pkg.package.id as string,obligationId:pkg.purchaseObligation.id as string};
 };
 const guest=await playwright.request.newContext({baseURL:origin});
 try{
  const wanted=await single(studentId,workplaceId,payer,3718,"2040-01-02");
  await single(studentId,workplaceId,otherPayer,4829,"2040-01-06");
  await single(otherStudent,workplaceId,payer,5937,"2040-01-02");
  await single(studentId,otherVenue,payer,6043,"2040-01-02");
  await single(studentId,workplaceId,payer,7152,"2040-01-03",false); // Draft stays private.
  const mixed=await purchase(studentId,workplaceId,payer,8261,"2040-01-04");
  const outside=await purchase(studentId,otherVenue,payer,9374,"2040-01-04");
  const mixedId=await document(f,payer,"2040-01-04",[mixed.purchaseObligation.id,outside.purchaseObligation.id]);
  await issueFixture(admin,f,teacherId,mixedId);
  // A malformed line can no longer be introduced even by a fixture
  // administrator; all issued rows have genuine source obligations.
  const rejected=await admin.from("invoice_items").insert({teacher_id:teacherId,invoice_id:mixedId,description:"Unattributed forbidden line"});
  expect(rejected.error?.code).toBe("42501");
  const grant=await run("ccp_portal_grants_create",{studentId,workplaceId,contactId,billingAccountId:payer,
   permissions:["finance"],expiresAt:future(2),...key()});
  const issued=await page.request.post("/api/portal-grants/"+grant.id+"/issue",{
   headers:{origin},data:{expectedRevision:1,confirmed:true},
  });
  expect(issued.status()).toBe(200);
  const path=new URL((await issued.json()).url).pathname;
  const response=await guest.get(path);
  expect(response.status()).toBe(200);
  const html=await response.text();
  expect(html).toContain("Prepaid lesson purchase");
  expect(html).toContain("$37.18");
  for(const amount of ["48.29","59.37","60.43","71.52","82.61","93.74"])expect(html).not.toContain(amount);
  expect(html).not.toMatch(/2042-01-01|Prepaid 17 ×|payment.?notes|pay\.stripe\.com/i);
  const audience=async(role:string,venue:string,permissions:string[])=>{
   const related=await run("ccp_contacts_create",{displayName:role+" "+randomUUID(),...key()});
   const relation=await run("ccp_student_contacts_link",{studentId,contactId:related.id,
    relationshipLabel:role,...key()});
   const scoped=await run("ccp_portal_grants_create",{studentId,contactId:related.id,
    workplaceId:venue,permissions,expiresAt:future(2),...key()});
   const response=await page.request.post("/api/portal-grants/"+scoped.id+"/issue",{
    headers:{origin},data:{expectedRevision:1,confirmed:true},
   });
   expect(response.status()).toBe(200);
   return {path:new URL((await response.json()).url).pathname,contact:related,link:relation,grant:scoped};
  };
  const schoolGuest=await audience("School liaison",workplaceId,["calendar","event_rsvp"]);
  const mother=await audience("Mother",otherVenue,["calendar"]);
  const titles={school:"School calendar "+randomUUID(),private:"Private calendar "+randomUUID(),
   event:"School event "+randomUUID(),uninvited:"Uninvited school event "+randomUUID()};
  const sessions=[];
  for(const [venue,title,days,durationMinutes] of [[workplaceId,titles.school,3,45],[otherVenue,titles.private,4,50]] as const){
   sessions.push(await run("ccp_sessions_create",{studentId,workplaceId:venue,title,groupId:null,adHocStudents:null,location:null,durationResolution:"specified",
    startsAt:future(days),durationMinutes,...key()}));
  }
  const event=await run("ccp_events_create",{title:titles.event,workplaceId,
   startsAt:future(5),studentIds:[studentId],...key()});
  const uninvited=await run("ccp_events_create",{title:titles.uninvited,workplaceId,
   startsAt:future(6),studentIds:[studentId],...key()});
  const invitation=await run("ccp_events_portal_invitations_create",{
   eventId:event.event.id,portalGrantId:schoolGuest.grant.id,...key(),
  });
  const rsvpEffects=async()=>{
   const eventIds=[event.event.id,uninvited.event.id];
   const [invites,notices]=await Promise.all([
    admin.from("portal_event_invitations").select("id,event_id,revision,status,party_size,note,responded_at,updated_at")
     .eq("teacher_id",teacherId).in("event_id",eventIds).order("id"),
    admin.from("notifications").select("id,href,title,body")
     .eq("teacher_id",teacherId).eq("type","event_rsvp").in("href",eventIds.map(id=>"/events/"+id)).order("id"),
   ]);
   expect(invites.error).toBeNull();
   expect(notices.error).toBeNull();
   return {invitations:invites.data,notifications:notices.data};
  };
  const title=(body:string)=>body.match(/<title>([^<]*)<\/title>/i)?.[1];
  const neutralTitle="ChessCoachPal - Student and Contact Portal";
  const read=async(url:string,allowed:string[],forbidden:string[])=>{
   const response=await guest.get(url);
   expect(response.status()).toBe(200);
   const body=await response.text();
   expect(title(body)).toBe(neutralTitle);
   expect(title(body)).not.toContain("Family Portal");
   for(const value of allowed)expect(body.includes(value),"authorized resource renders").toBe(true);
   for(const value of forbidden)expect(body.includes(value),"unapproved resource stays private").toBe(false);
  };
  await read(schoolGuest.path,[schoolGuest.contact.displayName,titles.event],[titles.uninvited,"$37.18"]);
  await read(mother.path,[mother.contact.displayName],[titles.event,"$37.18"]);
  await read(path,["$37.18","Prepaid lesson purchase"],[titles.event,schoolGuest.contact.displayName,mother.contact.displayName]);
  const schoolIcs=await guest.get("/api"+schoolGuest.path+"/calendar");
  expect(schoolIcs.status()).toBe(200);
  expect(schoolIcs.headers()["cache-control"]).toContain("no-store");
  expect(schoolIcs.headers()["referrer-policy"]).toBe("no-referrer");
  const schoolFeed=await schoolIcs.text();
  expect(schoolFeed).toContain(sessions[0].session.id);
  expect(schoolFeed).not.toContain(sessions[1].session.id);
  const motherIcs=await guest.get("/api"+mother.path+"/calendar");
  expect(motherIcs.status()).toBe(200);
  const motherFeed=await motherIcs.text();
  expect(motherFeed).toContain(sessions[1].session.id);
  expect(motherFeed).not.toContain(sessions[0].session.id);
  // Even a valid school calendar and RSVP grant cannot respond for an
  // uninvited event in the same workplace with the same enrolled learner.
  const beforeUninvited=await rsvpEffects();
  expect(beforeUninvited.invitations).toEqual([expect.objectContaining({
   id:invitation.id,event_id:event.event.id,revision:1,status:"pending",responded_at:null,
  })]);
  expect(beforeUninvited.notifications).toEqual([]);
  const denied=await guest.post("/api"+schoolGuest.path+"/events/"+uninvited.event.id+"/rsvp",{
   data:{status:"maybe",partySize:2,note:"Synthetic uninvited RSVP"},
  });
  expect(denied.status()).toBe(404);
  expect(await denied.json()).toEqual({error:"NOT_FOUND"});
  expect(denied.headers()["cache-control"]).toContain("no-store");
  expect(denied.headers()["referrer-policy"]).toBe("no-referrer");
  expect(await rsvpEffects()).toEqual(beforeUninvited);
  const stillAuthorized=await guest.get("/api"+schoolGuest.path+"/calendar");
  expect(stillAuthorized.status()).toBe(200);
  const stillAuthorizedFeed=await stillAuthorized.text();
  expect(stillAuthorizedFeed).toContain(sessions[0].session.id);
  expect(stillAuthorizedFeed).not.toContain(sessions[1].session.id);
  const rsvp=await guest.post("/api"+schoolGuest.path+"/events/"+event.event.id+"/rsvp",{
   data:{status:"yes",partySize:1,note:""},
  });
  expect(rsvp.status()).toBe(200);
  expect(await rsvp.json()).toMatchObject({ok:true,replayed:false});
  expect(rsvp.headers()["cache-control"]).toContain("no-store");
  expect(rsvp.headers()["referrer-policy"]).toBe("no-referrer");
  const invitedEffects=await rsvpEffects();
  expect(invitedEffects.invitations).toEqual([expect.objectContaining({
   id:invitation.id,event_id:event.event.id,revision:2,status:"yes",party_size:1,
  })]);
  expect(invitedEffects.notifications).toEqual([expect.objectContaining({href:"/events/"+event.event.id})]);
  const unlink=await run("ccp_student_contacts_unlink",{studentId,linkId:schoolGuest.link.id,
   expectedRevision:schoolGuest.link.revision,...key()});
  expect(unlink.activeTo).toBeTruthy();
  const unlinkedBody=await (await guest.get(schoolGuest.path)).text();
  expect(unlinkedBody.includes(titles.event)).toBe(false);
  expect(title(unlinkedBody)).toBe(neutralTitle);
  expect((await guest.get("/api"+schoolGuest.path+"/calendar")).status()).toBe(404);
  await run("ccp_contacts_update",{contactId:mother.contact.id,status:"archived",
   expectedRevision:mother.contact.revision,...key()});
  expect((await (await guest.get(mother.path)).text()).includes(mother.contact.displayName)).toBe(false);
  expect((await guest.get("/api"+mother.path+"/calendar")).status()).toBe(404);
  await read(path,["$37.18"],[titles.event,schoolGuest.contact.displayName,mother.contact.displayName]);
  // Keep fixture session history without leaving open future lessons that
  // intentionally block the independent learner-archive assertion.
  for(const lesson of sessions){
   const live=await admin.from("teaching_sessions").select("updated_at")
    .eq("teacher_id",teacherId).eq("id",lesson.session.id).single();
   expect(live.error).toBeNull();
   await run("ccp_sessions_cancel",{sessionId:lesson.session.id,expectedUpdatedAt:live.data!.updated_at,changes:{status:"cancelled",instructorOutcome:"not_performed",instructorOutcomeNote:"Synthetic cancellation"},attendance:[{studentId,status:"teacher_cancelled",note:"Synthetic cancellation",expectedUpdatedAt:null}],...key()});
  }
  const lifecycle=await run("ccp_students_lifecycle_preview",{studentId});
  expect(lifecycle.canArchive).toBe(true);
  await run("ccp_students_lifecycle_commit",{studentId,mode:"archive",
   expectedUpdatedAt:lifecycle.expectedUpdatedAt,selectedWorkplaceIds:[],requestId:randomUUID(),
   reason:"Synthetic archived learner retains private purchase record",confirmed:true});
  expect(await (await guest.get(path)).text()).not.toContain("$37.18");
  const retained=await f.run("ccp_coaching_credit_preview",{packageId:wanted.packageId});
  expect(retained).toMatchObject({purchaseObligationId:wanted.obligationId,studentArchived:true,remainingQuantity:17,allocatedFundingMinor:0});
 }finally{
  await guest.dispose();

 }
});
