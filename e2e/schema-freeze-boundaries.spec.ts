import {createHash,randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {zonedTimeToUtc} from "../lib/schedule";
import {fixtureOwner} from "./helpers/native-daily-fixture";
import {eraseNativeSeriesFixture,fixtureNativeSeries,fixtureOccurrenceInput,fixtureCancelInput} from "./helpers/native-series";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";

function syntheticAdmin(){
 return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
}
async function syntheticTeacher(admin:ReturnType<typeof syntheticAdmin>){
 const email="freeze-"+randomUUID()+"@example.com";
 const password="FreezeSchemaSynthetic123!";
 const identity=await admin.auth.admin.createUser({
  email,password,email_confirm:true,
 });
 expect(identity.error).toBeNull();
 const id=identity.data.user!.id;
 const teacher=await admin.from("teachers").insert({
  id,email,display_name:"Synthetic schema-freeze account",
 });
 expect(teacher.error).toBeNull();
 return {id,email,password};
}
async function grantSyntheticReportPro(admin:ReturnType<typeof syntheticAdmin>,teacherId:string){
 const pro=await admin.from("plan_versions").select("id")
  .eq("code","pro").eq("version",1).eq("lifecycle","published").single();
 expect(pro.error).toBeNull();
 const grant=await admin.from("teacher_entitlement_grants").insert({
  teacher_id:teacherId,kind:"plan_access",plan_version_id:pro.data!.id,
  reason:"Synthetic Pro report fixture",request_id:randomUUID(),
 }).select("id").single();
 expect(grant.error).toBeNull();
 return grant.data!.id as string;
}
function studio(name:string,teacherId:string){
 return {teacher_id:teacherId,name,
  timezone:"UTC",currency:"USD",locale:"en",
  kind:"professional",policy:{}};
}

/** ENT-11: The Personal workplace cannot occupy or evade professional slots. */
test("professional workplace quota serializes, archives and restores without bypass",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 try{
  await configureSyntheticStudentCapacity(admin,teacher.id,2,1);
  const personal=await admin.from("workplaces")
   .select("id,kind,archived_at").eq("teacher_id",teacher.id)
   .eq("kind","personal").single();
  expect(personal.error).toBeNull();
  expect(personal.data?.archived_at).toBeNull();
  const attempts=await Promise.all([0,1,2,3].map(i=>
   admin.from("workplaces").insert(studio(
    "Concurrent professional "+i+" "+randomUUID(),teacher.id))
     .select("id").single()
  ));
  const winners=attempts.filter(x=>!x.error);
  const blocked=attempts.filter(x=>x.error);
  expect(winners).toHaveLength(1);
  expect(blocked).toHaveLength(3);
  for(const denied of blocked){
   expect(denied.error?.code).toBe("23514");
   expect(denied.error?.message).toContain("CAPACITY_EXCEEDED");
  }
  const original=winners[0].data!.id as string;
  const personalArchive=await admin.from("workplaces")
   .update({archived_at:new Date().toISOString()})
   .eq("id",personal.data!.id);
  expect(personalArchive.error?.message).toContain("PERSONAL_WORKPLACE_REQUIRED");
  const archived=await admin.from("workplaces")
   .update({archived_at:new Date().toISOString()}).eq("id",original);
  expect(archived.error).toBeNull();
  const replacement=await admin.from("workplaces")
   .insert(studio("Replacement "+randomUUID(),teacher.id))
   .select("id").single();
  expect(replacement.error).toBeNull();
  const reactivation=await admin.from("workplaces")
   .update({archived_at:null}).eq("id",original);
  expect(reactivation.error?.message).toContain("CAPACITY_EXCEEDED");
  const state=await admin.from("teacher_entitlement_state")
   .select("active_professional_workplace_count")
   .eq("teacher_id",teacher.id).single();
  expect(state.error).toBeNull();
  expect(state.data?.active_professional_workplace_count).toBe(1);
 }finally{
  expect((await admin.auth.admin.deleteUser(teacher.id)).error).toBeNull();
 }
});

/** RAT-01: a newly approved federation/category needs only registry rows, no DDL. */
test("rating registry accepts a new national provider but rejects unregistered categories",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 const code="x"+randomUUID().replaceAll("-","");
 try{
  const provider=await admin.from("rating_providers").insert({
   code,provider_kind:"federation",display_name:"Synthetic national federation",
  });
  expect(provider.error).toBeNull();
  const category=await admin.from("rating_categories").insert({
   provider_code:code,code:"standard",display_name:"National Standard",
  });
  expect(category.error).toBeNull();
  const student=await admin.from("students").insert({
   teacher_id:teacher.id,name:"Synthetic national player "+randomUUID(),
  }).select("id").single();
  expect(student.error).toBeNull();
  const newRating=await admin.from("student_rating_snapshots").insert({
   teacher_id:teacher.id,student_id:student.data!.id,
   provider:code,time_control:"standard",rating:1624,
   source:"teacher_manual",observed_at:new Date().toISOString(),
   request_id:randomUUID(),verification_state:"unverified",
  }).select("id").single();
  expect(newRating.error).toBeNull();
  const invalid=await admin.from("student_rating_snapshots").insert({
   teacher_id:teacher.id,student_id:student.data!.id,
   provider:code,time_control:"unregistered",rating:1700,
   source:"teacher_manual",observed_at:new Date().toISOString(),
   request_id:randomUUID(),verification_state:"unverified",
  });
  expect(invalid.error?.code).toBe("23503");
 }finally{
  expect((await admin.auth.admin.deleteUser(teacher.id)).error).toBeNull();
 }
});

/** TCH-03/04: a report is shareable only to the exact student and workplace of
 * an active explicitly-scoped guest grant; no relative or payer is inferred. */
test("report audience scope rejects other children and revoked guest grants",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 try{
  await grantSyntheticReportPro(admin,teacher.id);
  const workplace=await admin.from("workplaces")
   .select("id").eq("teacher_id",teacher.id).eq("kind","personal").single();
  expect(workplace.error).toBeNull();
  const studentA=await admin.from("students").insert({
   teacher_id:teacher.id,name:"Student A "+randomUUID(),
  }).select("id").single();
  const studentB=await admin.from("students").insert({
   teacher_id:teacher.id,name:"Student B "+randomUUID(),
  }).select("id").single();
  expect(studentA.error).toBeNull();
  expect(studentB.error).toBeNull();
  const contactA=await admin.from("contacts").insert({
   teacher_id:teacher.id,display_name:"Reviewer A "+randomUUID(),
  }).select("id").single();
  const contactB=await admin.from("contacts").insert({
   teacher_id:teacher.id,display_name:"Reviewer B "+randomUUID(),
  }).select("id").single();
  expect(contactA.error).toBeNull();
  expect(contactB.error).toBeNull();
  const future=new Date(Date.now()+86400000*30).toISOString();
  const grant=async(contactId:string,studentId:string)=>{
   const row=await admin.from("portal_access_grants").insert({
    teacher_id:teacher.id,contact_id:contactId,student_id:studentId,
    workplace_id:workplace.data!.id,permissions:["shared_notes"],
    issued_at:new Date().toISOString(),
    token_digest:createHash("sha256").update(randomUUID()).digest("hex"),
    expires_at:future,
   }).select("id").single();
   expect(row.error).toBeNull();
   return row.data!.id as string;
  };
  const grantA=await grant(contactA.data!.id,studentA.data!.id);
  const grantB=await grant(contactB.data!.id,studentB.data!.id);
  const publish=async()=>{
   const row=await admin.from("report_publications").insert({
    teacher_id:teacher.id,student_id:studentA.data!.id,
    workplace_id:workplace.data!.id,
    snapshot_digest:createHash("sha256").update(randomUUID()).digest("hex"),
    snapshot_storage_ref:"synthetic-reports/"+randomUUID(),
    output_locale:"en",approved_by:teacher.id,
    approved_at:new Date().toISOString(),request_id:randomUUID(),
   }).select("id").single();
   expect(row.error).toBeNull();
   return row.data!.id as string;
  };
  const publication=await publish();
  const pendingGrant=await admin.from("portal_access_grants").insert({
   teacher_id:teacher.id,contact_id:contactA.data!.id,
   student_id:studentA.data!.id,workplace_id:workplace.data!.id,
   permissions:["shared_notes"],expires_at:future,
  }).select("id").single();
  expect(pendingGrant.error).toBeNull();
  const unissuedDenied=await admin.from("report_publication_audiences").insert({
   publication_id:publication,portal_grant_id:pendingGrant.data!.id,
   teacher_id:teacher.id,approved_by:teacher.id,request_id:randomUUID(),
  });
  expect(unissuedDenied.error?.message).toContain("REPORT_AUDIENCE_NOT_AUTHORIZED");
  const selfSupersession=await admin.from("report_publications")
   .update({superseded_by:publication}).eq("id",publication);
  expect(selfSupersession.error?.code).toBe("23514");
  const otherStudentReport=await admin.from("report_publications").insert({
   teacher_id:teacher.id,student_id:studentB.data!.id,
   workplace_id:workplace.data!.id,
   snapshot_digest:createHash("sha256").update(randomUUID()).digest("hex"),
   snapshot_storage_ref:"synthetic-reports/"+randomUUID(),
   output_locale:"en",approved_by:teacher.id,
   approved_at:new Date().toISOString(),request_id:randomUUID(),
  }).select("id").single();
  expect(otherStudentReport.error).toBeNull();
  const crossStudentSupersession=await admin.from("report_publications")
   .update({superseded_by:otherStudentReport.data!.id}).eq("id",publication);
  expect(crossStudentSupersession.error?.message)
   .toContain("REPORT_SUPERSESSION_SCOPE_MISMATCH");
  const denied=await admin.from("report_publication_audiences").insert({
   publication_id:publication,portal_grant_id:grantB,
   teacher_id:teacher.id,approved_by:teacher.id,request_id:randomUUID(),
  });
  expect(denied.error?.message).toContain("REPORT_AUDIENCE_NOT_AUTHORIZED");
  const allowed=await admin.from("report_publication_audiences").insert({
   publication_id:publication,portal_grant_id:grantA,
   teacher_id:teacher.id,approved_by:teacher.id,request_id:randomUUID(),
  });
  expect(allowed.error).toBeNull();
  const sameScopeSuccessor=await publish();
  const superseded=await admin.from("report_publications")
   .update({superseded_by:sameScopeSuccessor}).eq("id",publication);
  expect(superseded.error).toBeNull();
  const secondSupersession=await admin.from("report_publications")
   .update({superseded_by:otherStudentReport.data!.id}).eq("id",publication);
  expect(secondSupersession.error?.message).toContain("IMMUTABLE_PUBLICATION");
  const revoke=await admin.from("portal_access_grants")
   .update({revoked_at:new Date().toISOString()}).eq("id",grantA);
  expect(revoke.error).toBeNull();
  const nextPublication=await publish();
  const revokedDenied=await admin.from("report_publication_audiences").insert({
   publication_id:nextPublication,portal_grant_id:grantA,
   teacher_id:teacher.id,approved_by:teacher.id,request_id:randomUUID(),
  });
  expect(revokedDenied.error?.message).toContain("REPORT_AUDIENCE_NOT_AUTHORIZED");
 }finally{
  expect((await admin.auth.admin.deleteUser(teacher.id)).error).toBeNull();
 }
});

/** ENT-14: the trusted server cannot bypass effective report publishing
 * access; a downgrade leaves previous approvals readable and revocable. */
test("report publishing and new audiences need effective SQL entitlement",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 try{
  const workplace=await admin.from("workplaces").select("id")
   .eq("teacher_id",teacher.id).eq("kind","personal").single();
  expect(workplace.error).toBeNull();
  const student=await admin.from("students").insert({
   teacher_id:teacher.id,name:"Premium boundary learner "+randomUUID(),
  }).select("id").single();
  expect(student.error).toBeNull();
  const createPortalGrant=async()=>{
   const contact=await admin.from("contacts").insert({
    teacher_id:teacher.id,display_name:"Synthetic reviewer "+randomUUID(),
   }).select("id").single();
   expect(contact.error).toBeNull();
   const grant=await admin.from("portal_access_grants").insert({
    teacher_id:teacher.id,contact_id:contact.data!.id,student_id:student.data!.id,
    workplace_id:workplace.data!.id,permissions:["shared_notes"],
    issued_at:new Date().toISOString(),
    token_digest:createHash("sha256").update(randomUUID()).digest("hex"),
    expires_at:new Date(Date.now()+86400000*30).toISOString(),
   }).select("id").single();
   expect(grant.error).toBeNull();
   return grant.data!.id as string;
  };
  const [firstAudience,nextAudience]=await Promise.all([
   createPortalGrant(),createPortalGrant(),
  ]);
  const publication=()=>({
   teacher_id:teacher.id,student_id:student.data!.id,workplace_id:workplace.data!.id,
   snapshot_digest:createHash("sha256").update(randomUUID()).digest("hex"),
   snapshot_storage_ref:"synthetic-reports/"+randomUUID(),
   output_locale:"en",approved_by:teacher.id,
   approved_at:new Date().toISOString(),request_id:randomUUID(),
  });
  const publish=(row:ReturnType<typeof publication>)=>admin.from("report_publications")
   .insert(row).select("id,request_id,revoked_at").single();
  const newAudience=(reportId:string,grantId:string)=>({
   teacher_id:teacher.id,publication_id:reportId,portal_grant_id:grantId,
   approved_by:teacher.id,request_id:randomUUID(),
  });
  const addAudience=(row:ReturnType<typeof newAudience>)=>admin
   .from("report_publication_audiences").insert(row);
  const denied={code:"23514",message:"UPGRADE_REQUIRED",details:"reports.publish"};

  const approvedRequest=publication();
  expect((await publish(approvedRequest)).error).toMatchObject(denied);
  const proGrant=await grantSyntheticReportPro(admin,teacher.id);
  const approved=await publish(approvedRequest);
  expect(approved.error).toBeNull();
  const reportId=approved.data!.id;
  const originalAudience=newAudience(reportId,firstAudience);
  expect((await addAudience(originalAudience)).error).toBeNull();

  const downgraded=await admin.from("teacher_entitlement_grants")
   .update({revoked_at:new Date().toISOString()}).eq("id",proGrant)
   .select("revoked_at").single();
  expect(downgraded.error).toBeNull();
  expect(downgraded.data?.revoked_at).not.toBeNull();
  expect((await publish(publication())).error).toMatchObject(denied);
  expect((await addAudience(newAudience(reportId,nextAudience))).error).toMatchObject(denied);
  const owner=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
   });
  expect((await owner.auth.signInWithPassword({
   email:teacher.email,password:teacher.password,
  })).error).toBeNull();
  const after=await owner.from("report_publications").select("id,request_id,revoked_at")
   .eq("teacher_id",teacher.id);
  expect(after.error).toBeNull();
  expect(after.data).toEqual([approved.data]);
  const audienceAfter=await owner.from("report_publication_audiences")
   .select("portal_grant_id,revoked_at").eq("publication_id",reportId);
  expect(audienceAfter.error).toBeNull();
  expect(audienceAfter.data).toEqual([{portal_grant_id:firstAudience,revoked_at:null}]);

  const revokedAt=new Date().toISOString();
  const audienceRevoked=await admin.from("report_publication_audiences")
   .update({revoked_at:revokedAt}).eq("publication_id",reportId)
   .eq("portal_grant_id",firstAudience).select("revoked_at").single();
  expect(audienceRevoked.error).toBeNull();
  expect(audienceRevoked.data?.revoked_at).not.toBeNull();
  const publicationRevoked=await admin.from("report_publications")
   .update({revoked_at:revokedAt}).eq("id",reportId)
   .select("id,revoked_at,revision").single();
  expect(publicationRevoked.error).toBeNull();
  expect(publicationRevoked.data).toMatchObject({id:reportId,revision:2});
  expect(publicationRevoked.data?.revoked_at).not.toBeNull();
 }finally{
  expect((await admin.auth.admin.deleteUser(teacher.id)).error).toBeNull();
 }
});

/** TCH-03: session correction provenance is immutable while its session exists. */
test("session amendment history rejects direct updates and deletes",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 try{
  const workplace=await admin.from("workplaces").select("id")
   .eq("teacher_id",teacher.id).eq("kind","personal").single();
  expect(workplace.error).toBeNull();
  const student=await admin.from("students").insert({
   teacher_id:teacher.id,name:"Audit learner "+randomUUID(),
  }).select("id").single();
  expect(student.error).toBeNull();
  const enrollment=await admin.from("workplace_enrollments").insert({
   teacher_id:teacher.id,student_id:student.data!.id,
   workplace_id:workplace.data!.id,source:"manual",starts_on:"2025-01-01",
  });
  expect(enrollment.error).toBeNull();
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const owner=await fixtureOwner(url,teacher);
  const created=await owner.rpc("ccp_coaching_create_session",{
   p_workplace:workplace.data!.id,p_student:student.data!.id,p_group:null,p_ad_hoc:null,
   p_start:"2060-03-07T11:00:00Z",p_title:"Schema audit lesson",p_location:null,
   p_duration_resolution:"specified",p_duration:45,p_lesson_note:"",p_request:randomUUID(),p_confirmed:true,
  });
  expect(created.error).toBeNull();
  const session=created.data.session;
  const venue=await owner.from("workplaces").select("timezone").eq("id",workplace.data!.id).single();
  expect(venue.error).toBeNull();
  expect(venue.data!.timezone).toBe("UTC");
  const corrected=await owner.rpc("ccp_coaching_reschedule_scheduled_session",{
   p_session:session.id,p_expected_revision:session.updated_at,p_new_start:"2060-03-07T11:00:00Z",
   p_reviewed_local_start:"2060-03-07T11:00:00",p_reviewed_offset_minutes:0,p_location:null,
   p_duration_resolution:"specified",p_duration:60,p_reason:"Synthetic reviewed duration correction",
   p_request:randomUUID(),p_confirmed:true,
  });
  expect(corrected.error).toBeNull();
  const events=await admin.from("session_amendment_events")
   .select("id,previous_state,next_state")
   .eq("session_id",session.id);
  expect(events.error).toBeNull();
  expect(events.data).toHaveLength(1);
  expect(events.data?.[0].previous_state.duration_minutes).toBe(45);
  expect(events.data?.[0].next_state.duration_minutes).toBe(60);
  const tamper=await admin.from("session_amendment_events")
   .update({source:"service"}).eq("id",events.data![0].id);
  expect(tamper.error?.message).toContain("IMMUTABLE_SESSION_AMENDMENT");
  const erase=await admin.from("session_amendment_events")
   .delete().eq("id",events.data![0].id);
  expect(erase.error?.message).toContain("IMMUTABLE_SESSION_AMENDMENT");
 }finally{
  await eraseNativeSeriesFixture(admin,process.env.NEXT_PUBLIC_SUPABASE_URL!,teacher.id,teacher.email,teacher.password);
 }
});

/** ENT-08/12: plan and individual-grant changes cannot evade the audit ledger. */
test("baseline and grant transitions produce immutable scoped entitlement audit events",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 try{
  await configureSyntheticStudentCapacity(admin,teacher.id,1);
  const issued=await admin.from("teacher_entitlement_grants").insert({
   teacher_id:teacher.id,kind:"capability_boost",
   capability_key:"students.active",capability_kind:"integer_limit",
   integer_value:2,unlimited:false,issued_by:teacher.id,
   reason:"Synthetic independently approved extra student capacity",
   request_id:randomUUID(),
  }).select("id").single();
  expect(issued.error).toBeNull();
  const revoke=await admin.from("teacher_entitlement_grants")
   .update({revoked_at:new Date().toISOString()}).eq("id",issued.data!.id);
  expect(revoke.error).toBeNull();
  const audited=await admin.from("entitlement_audit_events")
   .select("id,source,action,revision_before,revision_after")
   .eq("teacher_id",teacher.id).order("occurred_at",{ascending:true});
  expect(audited.error).toBeNull();
  const entries=audited.data??[];
  for(const action of ["baseline_plan_changed","grant_issued","grant_revoked"]){
   expect(entries.map(x=>x.action)).toContain(action);
  }
  for(const entry of entries){
   if(entry.revision_before!==null&&entry.revision_after!==null)
    expect(entry.revision_after).toBeGreaterThanOrEqual(entry.revision_before);
  }
  const tamper=await admin.from("entitlement_audit_events")
   .update({reason:"Tampered audit"}).eq("id",entries[0].id);
  expect(tamper.error?.message).toContain("IMMUTABLE_EVENT");
 }finally{
  expect((await admin.auth.admin.deleteUser(teacher.id)).error).toBeNull();
 }
});

/** TCH-01/02: a cancelled unmaterialized recurring occurrence is durable,
 * exactly dated, versioned and replaceable without creating a phantom lesson. */
test("cancel and revoke create no phantom lesson; a reviewed replacement creates exactly one",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 try{
  const workplace=await admin.from("workplaces")
   .select("id").eq("teacher_id",teacher.id).eq("kind","personal").single();
  expect(workplace.error).toBeNull();
  const student=await admin.from("students").insert({
   teacher_id:teacher.id,name:"Weekly learner "+randomUUID(),
  }).select("id").single();
  expect(student.error).toBeNull();
  const enrollment=await admin.from("workplace_enrollments").insert({
   teacher_id:teacher.id,workplace_id:workplace.data!.id,
   student_id:student.data!.id,source:"manual",starts_on:"2025-01-01",
  });
  expect(enrollment.error).toBeNull();
  const owner=await fixtureOwner(process.env.NEXT_PUBLIC_SUPABASE_URL!,teacher);
  const slot=await fixtureNativeSeries(owner,{workplaceId:workplace.data!.id,studentId:student.data!.id,
   from:"2060-04-01",to:"2060-04-15",time:"14:00:00"});
  const original="2060-04-08",cancel=fixtureCancelInput(slot,original);
  const canceled=await owner.rpc("ccp_coaching_change_occurrence",cancel);
  expect(canceled.error).toBeNull();
  expect(canceled.data).toMatchObject({session:null,exception:{original_occurrence_on:original,action:"cancel",revision:1}});
  const duplicate=await owner.rpc("ccp_coaching_change_occurrence",{...cancel,p_request:randomUUID()});
  expect(duplicate.error?.message).toBe("OCCURRENCE_ALREADY_HAS_RECORD");
  const count=()=>admin.from("teaching_sessions").select("id",{count:"exact",head:true}).eq("teacher_id",teacher.id);
  expect((await count()).count).toBe(0);
  const revoke={p_exception:canceled.data.exception.id,p_expected_revision:1,p_request:randomUUID(),p_confirmed:true};
  const revoked=await owner.rpc("ccp_coaching_revoke_cancelled_occurrence",revoke);
  expect(revoked.error).toBeNull();
  expect(revoked.data.exception).toMatchObject({revision:2,revoked_by:teacher.id,revocation_request_id:revoke.p_request});
  expect((await count()).count).toBe(0);
  const amended=await owner.rpc("ccp_coaching_change_occurrence",{...cancel,p_action:"reschedule",
   p_new_start:"2060-04-09T14:00:00Z",p_reason:"Approved replacement after cancellation",p_request:randomUUID()});
  expect(amended.error).toBeNull();
  expect(amended.data).toMatchObject({exception:{action:"reschedule",original_occurrence_on:original},
   session:{source_series_id:slot.series_id,slot_occurrence_date:original}});
  expect((await count()).count).toBe(1);
  expect((await admin.from("slot_occurrence_exceptions").update({action:"override"}).eq("id",canceled.data.exception.id)).error?.code).toBe("42501");
  const stored=await admin.from("slot_occurrence_exceptions").select("id,action,revision,revoked_at").eq("id",canceled.data.exception.id).single();
  expect(stored.error).toBeNull();
  expect(stored.data).toMatchObject({action:"cancel",revision:2,revoked_at:revoked.data.exception.revoked_at});
 }finally{
  await eraseNativeSeriesFixture(admin,process.env.NEXT_PUBLIC_SUPABASE_URL!,teacher.id,teacher.email,teacher.password);
 }
});


/** TCH-01: test the actual shared calendar and series-edit SQL writers on a
 * persisted cancellation, not just the exception table's shape. */
test("persisted cancellation suppresses its original local date across regeneration",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 try{
  const owner=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
   });
  expect((await owner.auth.signInWithPassword({
   email:teacher.email,password:teacher.password,
  })).error).toBeNull();
  const timezone="Asia/Jerusalem";
  const workplace=await admin.from("workplaces").update({timezone})
   .eq("teacher_id",teacher.id).eq("kind","personal").select("id").single();
  expect(workplace.error).toBeNull();
  const student=await admin.from("students").insert({
   teacher_id:teacher.id,name:"Cancellation replay "+randomUUID(),
  }).select("id").single();
  expect(student.error).toBeNull();
  expect((await admin.from("workplace_enrollments").insert({
   teacher_id:teacher.id,workplace_id:workplace.data!.id,
   student_id:student.data!.id,source:"manual",starts_on:"2025-01-01",
  })).error).toBeNull();
  const original="2060-01-08",neighbor="2060-01-15";
  const scope={workplaceId:workplace.data!.id,studentId:student.data!.id,from:original,to:neighbor};
  const slot=await fixtureNativeSeries(owner,{...scope,time:"00:30:00"});
  const other=await fixtureNativeSeries(owner,{...scope,time:"14:00:00"});
  const cancel=fixtureCancelInput(slot,original);
  const exception=await owner.rpc("ccp_coaching_change_occurrence",cancel);
  expect(exception.error).toBeNull();
  expect(zonedTimeToUtc(original,"00:30",timezone).toISOString().slice(0,10)).toBe("2060-01-07");
  const blocked=fixtureOccurrenceInput(slot,original);
  expect((await owner.rpc("ccp_coaching_materialize_occurrence",blocked)).error?.message).toBe("OCCURRENCE_HAS_APPROVED_EXCEPTION");
  const materialize=async(rule:typeof slot,date:string)=>{
   const input=fixtureOccurrenceInput(rule,date);
   const r=await owner.rpc("ccp_coaching_materialize_occurrence",input);
   expect(r.error).toBeNull();
   const replay=await owner.rpc("ccp_coaching_materialize_occurrence",input);
   expect(replay.error).toBeNull();
   expect(replay.data).toEqual({...r.data,replayed:true});
   return r.data.session;
  };
  const neighborSession=await materialize(slot,neighbor);
  const separateSession=await materialize(other,original);
  const persisted=()=>admin.from("teaching_sessions").select("id,slot_id,slot_occurrence_date,starts_at")
   .eq("teacher_id",teacher.id).order("starts_at");
  const firstRead=await persisted();
  expect(firstRead.error).toBeNull();
  expect(firstRead.data?.map(row=>[row.slot_id,row.slot_occurrence_date])).toEqual([[other.id,original],[slot.id,neighbor]]);
  expect(firstRead.data?.map(row=>row.id)).toEqual([separateSession.id,neighborSession.id]);
  // A stale/current rule change cannot replace a booked occurrence or
  // silently consume its cancellation evidence.
  const split={p_slot:slot.id,p_cutoff:neighbor,p_expected_revision:slot.updated_at,p_time:"01:00:00",
   p_location:null,p_duration_resolution:"specified",p_duration:45,p_retire:false,p_request:randomUUID(),p_confirmed:true};
  expect((await owner.rpc("ccp_coaching_split_series",split)).error?.message).toBe("SERIES_SPLIT_REQUIRES_OCCURRENCE_REVIEW");
  expect((await owner.rpc("ccp_coaching_materialize_occurrence",{...blocked,p_request:randomUUID()})).error?.message).toBe("OCCURRENCE_HAS_APPROVED_EXCEPTION");
  expect(await persisted()).toEqual(firstRead);
  const revoked=await owner.rpc("ccp_coaching_revoke_cancelled_occurrence",{
   p_exception:exception.data.exception.id,p_expected_revision:1,p_request:randomUUID(),p_confirmed:true,
  });
  expect(revoked.error).toBeNull();
  expect(revoked.data.exception).toMatchObject({action:"cancel",revision:2});
  const restored=await materialize(slot,original);
  expect(restored.slot_occurrence_date).toBe(original);
  expect(new Date(restored.starts_at).toISOString()).toBe(zonedTimeToUtc(original,"00:30",timezone).toISOString());
  const finalRead=await persisted();
  expect(finalRead.error).toBeNull();
  expect(finalRead.data?.map(row=>[row.slot_id,row.slot_occurrence_date])).toEqual([[slot.id,original],[other.id,original],[slot.id,neighbor]]);
  expect(finalRead.data?.filter(row=>row.id!==restored.id)).toEqual(firstRead.data);
 }finally{
  await eraseNativeSeriesFixture(admin,process.env.NEXT_PUBLIC_SUPABASE_URL!,teacher.id,teacher.email,teacher.password);
 }
});

/** ENT-16 / SCH-04: usage is counted once per durable workflow request,
 * never multiplied by retries or by a foreign tenant's period. */
test("meaningful usage receipts are idempotent, bounded and tenant scoped",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 const outsider=await syntheticTeacher(admin);
 try{
  const period=await admin.from("account_usage_periods").insert({
   teacher_id:teacher.id,capability_key:"students.active",
   period_start:"2026-01-01T00:00:00Z",
   period_end:"2027-01-01T00:00:00Z",
  }).select("id").single();
  expect(period.error).toBeNull();
  const receipt=({
   teacherId=teacher.id,
   requestId=randomUUID(),
   periodId=period.data!.id,
   amount=1,
  }:{teacherId?:string;requestId?:string;periodId?:string;amount?:number}={})=>({
   teacher_id:teacherId,capability_key:"students.active",
   period_id:periodId,request_id:requestId,
   unit:"lesson",amount,source:"synthetic_workflow",
  });
  const requestId=randomUUID();
  const first=await admin.from("account_usage_events")
   .insert(receipt({requestId}));
  expect(first.error).toBeNull();
  const repeated=await admin.from("account_usage_events")
   .insert(receipt({requestId}));
  expect(repeated.error?.code).toBe("23505");
  const oversized=await admin.from("account_usage_events")
   .insert(receipt({amount:1000001}));
  expect(oversized.error?.code).toBe("23514");
  const injected=await admin.from("account_usage_events")
   .insert(receipt({teacherId:outsider.id}));
  expect(injected.error?.code).toBe("23503");
  const concurrent=await Promise.all([
   admin.from("account_usage_events").insert(receipt()),
   admin.from("account_usage_events").insert(receipt()),
  ]);
  for(const r of concurrent)expect(r.error).toBeNull();
  const after=await admin.from("account_usage_periods")
   .select("used_count,reserved_count").eq("id",period.data!.id).single();
  expect(after.error).toBeNull();
  expect(after.data?.used_count).toBe(3);
  expect(after.data?.reserved_count).toBe(0);
 }finally{
  expect((await admin.auth.admin.deleteUser(teacher.id)).error).toBeNull();
  expect((await admin.auth.admin.deleteUser(outsider.id)).error).toBeNull();
 }
});

/** SCH-04/06: tenant identity is enforced by both composite foreign keys
 * and authenticated row security, not by UI filters or caller claims. */
test("cross-tenant report references are rejected and private reports are invisible",async()=>{
 const admin=syntheticAdmin();
 const a=await syntheticTeacher(admin);
 const b=await syntheticTeacher(admin);
 try{
  await grantSyntheticReportPro(admin,a.id);
  const aWorkplace=await admin.from("workplaces")
   .select("id").eq("teacher_id",a.id).eq("kind","personal").single();
  const bWorkplace=await admin.from("workplaces")
   .select("id").eq("teacher_id",b.id).eq("kind","personal").single();
  expect(aWorkplace.error).toBeNull();
  expect(bWorkplace.error).toBeNull();
  const aStudent=await admin.from("students").insert({
   teacher_id:a.id,name:"Tenant A learner "+randomUUID(),
  }).select("id").single();
  const bStudent=await admin.from("students").insert({
   teacher_id:b.id,name:"Tenant B learner "+randomUUID(),
  }).select("id").single();
  expect(aStudent.error).toBeNull();
  expect(bStudent.error).toBeNull();
  const report=(teacherId:string,studentId:string,workplaceId:string)=>({
   teacher_id:teacherId,student_id:studentId,workplace_id:workplaceId,
   snapshot_digest:createHash("sha256").update(randomUUID()).digest("hex"),
   snapshot_storage_ref:"synthetic-reports/"+randomUUID(),
   output_locale:"en",approved_by:teacherId,
   approved_at:new Date().toISOString(),request_id:randomUUID(),
  });
  const own=await admin.from("report_publications").insert(
   report(a.id,aStudent.data!.id,aWorkplace.data!.id)
  ).select("id").single();
  expect(own.error).toBeNull();
  const foreignStudent=await admin.from("report_publications").insert(
   report(a.id,bStudent.data!.id,aWorkplace.data!.id)
  );
  expect(foreignStudent.error?.code).toBe("23503");
  const foreignWorkplace=await admin.from("report_publications").insert(
   report(a.id,aStudent.data!.id,bWorkplace.data!.id)
  );
  expect(foreignWorkplace.error?.code).toBe("23503");
  const outsider=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
   });
  const login=await outsider.auth.signInWithPassword({
   email:b.email,password:b.password,
  });
  expect(login.error).toBeNull();
  const hidden=await outsider.from("report_publications")
   .select("id").eq("id",own.data!.id);
  expect(hidden.error).toBeNull();
  expect(hidden.data).toEqual([]);
  const forged=await outsider.from("report_publications").insert(
   report(a.id,aStudent.data!.id,aWorkplace.data!.id)
  );
  expect(forged.error).not.toBeNull();
  await outsider.auth.signOut();
 }finally{
  expect((await admin.auth.admin.deleteUser(a.id)).error).toBeNull();
  expect((await admin.auth.admin.deleteUser(b.id)).error).toBeNull();
 }
});

/** SCH-05/06: A signed-in teacher can inspect only their own entitlement
 * state, while direct writes to authority, subscription and audit tables
 * fail at the database privilege boundary. Anonymous users get no rows. */
test("authenticated and anonymous roles cannot mutate commercial authority",async()=>{
 const admin=syntheticAdmin();
 const a=await syntheticTeacher(admin);
 const b=await syntheticTeacher(admin);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
 const anon=createClient(url,key,{auth:{
  persistSession:false,autoRefreshToken:false,
 }});
 const member=createClient(url,key,{auth:{
  persistSession:false,autoRefreshToken:false,
 }});
 try{
  const signed=await member.auth.signInWithPassword({
   email:a.email,password:a.password,
  });
  expect(signed.error).toBeNull();
  const own=await member.from("teacher_entitlement_state")
   .select("teacher_id,revision").eq("teacher_id",a.id).single();
  expect(own.error).toBeNull();
  expect(own.data?.teacher_id).toBe(a.id);
  const other=await member.from("teacher_entitlement_state")
   .select("teacher_id").eq("teacher_id",b.id);
  expect(other.error).toBeNull();
  expect(other.data).toEqual([]);
  const anonymous=await anon.from("teacher_entitlement_state")
   .select("teacher_id").eq("teacher_id",a.id);
  expect(anonymous.data ?? []).toEqual([]);
  const changes=[
   member.from("teacher_entitlement_state")
    .update({revision:99999}).eq("teacher_id",a.id),
   member.from("teacher_entitlement_grants").insert({
    teacher_id:a.id,kind:"plan_access",request_id:randomUUID(),
    reason:"synthetic forged grant",
   }),
   member.from("entitlement_audit_events").insert({
    teacher_id:a.id,source:"operator",action:"fake",
    request_id:randomUUID(),reason:"synthetic forged audit",
   }),
   member.from("platform_billing_events").insert({
    provider:"synthetic",merchant_scope:"tenant-test",
    external_event_id:randomUUID(),event_type:"paid",
    payload_sha256:"a".repeat(64),
    signature_verified_at:new Date().toISOString(),
   }),
   member.from("platform_subscriptions").delete().eq("teacher_id",a.id),
  ];
  for(const mutation of changes){
   const result=await mutation;
   expect(result.error,"direct commercial mutation must be denied").not.toBeNull();
  }
  const unchanged=await admin.from("teacher_entitlement_state")
   .select("revision").eq("teacher_id",a.id).single();
  expect(unchanged.error).toBeNull();
  expect(unchanged.data?.revision).toBe(own.data?.revision);
 }finally{
  await member.auth.signOut();
  expect((await admin.auth.admin.deleteUser(a.id)).error).toBeNull();
  expect((await admin.auth.admin.deleteUser(b.id)).error).toBeNull();
 }
});


/** ENT-13: a referenced capability cannot be silently retired, reclassified
 * or changed retroactively. Published plan values also remain immutable. */
test("referenced capability definitions and published plan values are immutable",async()=>{
 const admin=syntheticAdmin();
 const key="students.active";
 const before=await admin.from("capability_definitions")
  .select("key,kind,security_class,active,definition_version")
  .eq("key",key).single();
 expect(before.error).toBeNull();
 for(const change of [
  {security_class:"operator"},
  {active:false},
  {definition_version:(before.data!.definition_version as number)+1},
 ]){
  const result=await admin.from("capability_definitions")
   .update(change).eq("key",key);
  expect(result.error?.code).toBe("23514");
  expect(result.error?.message).toContain("CAPABILITY_CONTRACT_IMMUTABLE");
 }
 const free=await admin.from("plan_versions")
  .select("id").eq("code","free").eq("version",1).single();
 expect(free.error).toBeNull();
 const rewritten=await admin.from("plan_capabilities")
  .update({unlimited:false,integer_value:1})
  .eq("plan_version_id",free.data!.id).eq("capability_key",key);
 expect(rewritten.error?.code).toBe("23514");
 expect(rewritten.error?.message).toContain("PUBLISHED_CAPABILITY_IMMUTABLE");
 const after=await admin.from("capability_definitions")
  .select("key,kind,security_class,active,definition_version")
  .eq("key",key).single();
 expect(after.error).toBeNull();
 expect(after.data).toEqual(before.data);
});

/** ENT-13: a disabled capability cannot enter any new draft plan; once a
 * plan references the definition it also becomes immutable. */
test("draft plan rejects inactive capability, then pins its approved definition",async()=>{
 const admin=syntheticAdmin();
 const key="synthetic."+randomUUID().replaceAll("-","");
 const code="z"+randomUUID().replaceAll("-","").slice(0,14);
 let planId:string|undefined;
 try{
  const definition=await admin.from("capability_definitions").insert({
   key,kind:"integer_limit",unit:"units",security_class:"teacher",
   active:false,
  });
  expect(definition.error).toBeNull();
  const plan=await admin.from("plan_versions").insert({
   code,version:1,lifecycle:"draft",
  }).select("id").single();
  expect(plan.error).toBeNull();
  planId=plan.data!.id;
  const cap={plan_version_id:planId,capability_key:key,
   capability_kind:"integer_limit",integer_value:1,unlimited:false};
  const blocked=await admin.from("plan_capabilities").insert(cap);
  expect(blocked.error?.code).toBe("23514");
  expect(blocked.error?.message).toContain("CAPABILITY_UNAVAILABLE");
  const activation=await admin.from("capability_definitions")
   .update({active:true}).eq("key",key);
  expect(activation.error).toBeNull();
  const enabled=await admin.from("plan_capabilities").insert(cap);
  expect(enabled.error).toBeNull();
  const disable=await admin.from("capability_definitions")
   .update({active:false}).eq("key",key);
  expect(disable.error?.message).toContain("CAPABILITY_CONTRACT_IMMUTABLE");
 }finally{
  if(planId){
   await admin.from("plan_capabilities").delete().eq("plan_version_id",planId);
   await admin.from("plan_versions").delete().eq("id",planId);
  }
  await admin.from("capability_definitions").delete().eq("key",key);
 }
});

/** SCH-06/ENT-15: a visible plan must not disclose operator-only keys. */
test("published plan catalog excludes operator capabilities for authenticated teacher",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 const member=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 const privateKey="operator."+randomUUID().replaceAll("-","");
 const code="z"+randomUUID().replaceAll("-","").slice(0,15);
 try{
  const def=await admin.from("capability_definitions").insert({
   key:privateKey,kind:"boolean",security_class:"operator",active:true,
  });
  expect(def.error).toBeNull();
  const plan=await admin.from("plan_versions").insert({
   code,version:1,lifecycle:"draft",
  }).select("id").single();
  expect(plan.error).toBeNull();
  const id=plan.data!.id;
  const caps=await admin.from("plan_capabilities").insert([
   {plan_version_id:id,capability_key:privateKey,capability_kind:"boolean",
    boolean_value:true,unlimited:false},
   {plan_version_id:id,capability_key:"students.active",
    capability_kind:"integer_limit",integer_value:0,unlimited:false},
  ]);
  expect(caps.error).toBeNull();
  const publish=await admin.from("plan_versions").update({
   lifecycle:"published",effective_at:"2026-01-01T00:00:00Z",
  }).eq("id",id);
  expect(publish.error).toBeNull();
  const login=await member.auth.signInWithPassword({
   email:teacher.email,password:teacher.password,
  });
  expect(login.error).toBeNull();
  const visible=await member.from("plan_capabilities")
   .select("capability_key").eq("plan_version_id",id);
  expect(visible.error).toBeNull();
  expect(visible.data).toEqual([{capability_key:"students.active"}]);
  const hidden=await member.from("capability_definitions")
   .select("key").eq("key",privateKey);
  expect(hidden.error).toBeNull();
  expect(hidden.data).toEqual([]);
 }finally{
  await member.auth.signOut();
  // Published plan versions are intentionally immutable, so this synthetic
  // catalog exists solely in the disposable test database.
  expect((await admin.auth.admin.deleteUser(teacher.id)).error).toBeNull();
 }
});

/** Native split preserves the original series key and existing evidence.
 * An existing cancellation must be resolved before splitting across it. */
test("linked tail cannot recreate predecessor original dates or evade cancellation",async()=>{
 const admin=syntheticAdmin();
 const teacher=await syntheticTeacher(admin);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 try{
  const owner=await fixtureOwner(url,teacher);
  const timezone="Asia/Jerusalem";
  const workplace=await admin.from("workplaces").update({timezone})
   .eq("teacher_id",teacher.id).eq("kind","personal").select("id").single();
  expect(workplace.error).toBeNull();
  const student=await admin.from("students").insert({teacher_id:teacher.id,name:"Linked recurrence "+randomUUID()}).select("id").single();
  expect(student.error).toBeNull();
  expect((await admin.from("workplace_enrollments").insert({teacher_id:teacher.id,
   workplace_id:workplace.data!.id,student_id:student.data!.id,source:"manual",starts_on:"2025-01-01"})).error).toBeNull();
  const first="2060-01-08",cancelled="2060-01-15",draft="2060-01-22",open="2060-01-29";
  const scope={workplaceId:workplace.data!.id,studentId:student.data!.id,from:first,to:open};
  const root=await fixtureNativeSeries(owner,{...scope,time:"00:30"});
  expect(root.series_id).toBe(root.id);
  const firstInput=fixtureOccurrenceInput(root,first);
  const booked=await owner.rpc("ccp_coaching_materialize_occurrence",firstInput);
  expect(booked.error).toBeNull();
  const session=booked.data.session;
  const note="Protected teaching history "+randomUUID();
  const observed=await owner.rpc("ccp_coaching_commit_lesson_observations",{
   p_session:session.id,p_expected_revision:session.updated_at,p_changes:{lessonNote:note,status:"completed",
    instructorOutcome:"worked",instructorOutcomeNote:"Synthetic reviewed instructor work",
    actualStart:session.starts_at,actualStartOrigin:"teacher_confirmed_planned",actualDuration:45,actualDurationOrigin:"teacher_confirmed_planned"},
   p_attendance:[{studentId:student.data!.id,status:"present",note:"Reviewed attendance",expectedUpdatedAt:null}],
   p_request:randomUUID(),p_confirmed:true,
  });
  expect(observed.error).toBeNull();
  const persisted=()=>admin.from("teaching_sessions").select("id,slot_id,source_series_id,slot_occurrence_date,starts_at,status,lesson_note,updated_at")
   .eq("teacher_id",teacher.id).order("starts_at");
  const protectedRead=await persisted();
  expect(protectedRead.error).toBeNull();
  expect(protectedRead.data).toHaveLength(1);
  expect(protectedRead.data?.[0]).toMatchObject({slot_id:root.id,status:"completed",lesson_note:note});
  const initialCancel=await owner.rpc("ccp_coaching_change_occurrence",fixtureCancelInput(root,cancelled));
  expect(initialCancel.error).toBeNull();
  const split={p_slot:root.id,p_cutoff:cancelled,p_expected_revision:root.updated_at,p_time:"02:00",
   p_location:null,p_duration_resolution:"specified",p_duration:45,p_retire:false,p_request:randomUUID(),p_confirmed:true};
  expect((await owner.rpc("ccp_coaching_split_series",split)).error?.message).toBe("SERIES_SPLIT_REQUIRES_OCCURRENCE_REVIEW");
  expect(await persisted()).toEqual(protectedRead);
  const undo=async(id:string,revision:number)=>{
   const r=await owner.rpc("ccp_coaching_revoke_cancelled_occurrence",{p_exception:id,p_expected_revision:revision,p_request:randomUUID(),p_confirmed:true});
   expect(r.error).toBeNull();return r.data;
  };
  await undo(initialCancel.data.exception.id,1);
  const splitResult=await owner.rpc("ccp_coaching_split_series",split);
  expect(splitResult.error).toBeNull();
  const tail=splitResult.data.tail;
  expect(tail).toMatchObject({series_id:root.id,start_date:cancelled});
  expect(tail.id).not.toBe(root.id);
  const tailCancel=await owner.rpc("ccp_coaching_change_occurrence",fixtureCancelInput(tail,cancelled));
  expect(tailCancel.error).toBeNull();
  const stale=await owner.rpc("ccp_coaching_materialize_occurrence",fixtureOccurrenceInput(root,draft));
  expect(stale.error?.message).toBe("STALE_SERIES_REVISION");
  const blocked=await owner.rpc("ccp_coaching_materialize_occurrence",fixtureOccurrenceInput(tail,cancelled));
  expect(blocked.error?.message).toBe("OCCURRENCE_HAS_APPROVED_EXCEPTION");
  const make=async(rule:typeof root,on:string)=>{
   const input=fixtureOccurrenceInput(rule,on);
   const r=await owner.rpc("ccp_coaching_materialize_occurrence",input);
   expect(r.error).toBeNull();
   expect((await owner.rpc("ccp_coaching_materialize_occurrence",input)).data).toEqual({...r.data,replayed:true});
   return r.data.session;
  };
  const historical=await make(tail,first);
  expect(historical.id).toBe(session.id);
  const tailDraft=await make(tail,draft),tailOpen=await make(tail,open);
  const other=await fixtureNativeSeries(owner,{...scope,time:"14:00"});
  const independent=await make(other,cancelled);
  expect(independent.source_series_id).toBe(other.id);
  const beforeRestore=await persisted();
  expect(beforeRestore.error).toBeNull();expect(beforeRestore.data).toHaveLength(4);
  expect(beforeRestore.data?.filter(row=>row.slot_id===root.id)).toEqual(protectedRead.data);
  expect(tailDraft.slot_id).toBe(tail.id);expect(tailOpen.slot_id).toBe(tail.id);
  await undo(tailCancel.data.exception.id,1);
  const restored=await make(tail,cancelled);
  expect(restored).toMatchObject({source_series_id:root.id,slot_id:tail.id,slot_occurrence_date:cancelled});
  const final=await persisted();
  expect(final.error).toBeNull();expect(final.data).toHaveLength(5);
  expect(final.data?.filter(row=>row.id!==restored.id)).toEqual(beforeRestore.data);
 }finally{
  await eraseNativeSeriesFixture(admin,url,teacher.id,teacher.email,teacher.password);
 }
});
