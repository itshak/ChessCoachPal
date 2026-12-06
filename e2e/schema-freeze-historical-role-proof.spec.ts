import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {fixtureMaterial} from "./helpers/native-material";
import {eraseNativeSeriesFixture} from "./helpers/native-series";

const client = (service = false) => createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  (service ? process.env.SUPABASE_SERVICE_ROLE_KEY : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
type DB = ReturnType<typeof client>;

async function insert(db: DB, table: string, values: Record<string, unknown>) {
  const result = await db.from(table).insert(values).select("id").single();
  expect(result.error, table + " fixture insert").toBeNull();
  return result.data!.id as string;
}

async function withTeachers(run: (fx: {
  service: DB; anon: DB; owner: DB; foreign: DB; teacherId: string; otherId: string;
  eraseOwner: () => Promise<void>;
}) => Promise<void>) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
  const service = client(true);
  const ids: string[] = [];
  const credentials=new Map<string,{email:string;password:string}>();
  const erase=async(id:string)=>{const c=credentials.get(id)!;await eraseNativeSeriesFixture(service,url,id,c.email,c.password);};
  try {
    const signed = [];
    for (let i = 0; i < 2; ++i) {
      const email = "historical-role-" + randomUUID() + "@example.invalid";
      const password = "SyntheticHistorical123!";
      const identity = await service.auth.admin.createUser({ email, password, email_confirm: true });
      expect(identity.error).toBeNull();
      const id = identity.data.user!.id;
      ids.push(id);
      credentials.set(id,{email,password});
      await insert(service, "teachers", { id, email, display_name: "Synthetic teacher" });
      const viewer = client();
      expect((await viewer.auth.signInWithPassword({ email, password })).error).toBeNull();
      signed.push(viewer);
    }
    await run({ service, anon: client(), owner: signed[0], foreign: signed[1],
      teacherId: ids[0], otherId: ids[1], eraseOwner: async () => {
        await erase(ids[0]);
        ids.shift();
      } });
  } finally {
    for (const id of ids) {
      await erase(id);
    }
  }
}

async function boundary(
  fx: { service: DB; owner: DB; foreign: DB; anon: DB },
  table: string, id: string, column: string, value: string | number, anonymousGrant = false,
) {
  for (const reader of [fx.owner, fx.service]) {
    const result = await reader.from(table).select(column).eq("id", id);
    expect(result.error, table + " owner/service read").toBeNull();
    expect(result.data, table + " real owner/service row").toEqual([{ [column]: value }]);
  }
  const outside = await fx.foreign.from(table).select(column).eq("id", id);
  expect(outside.error, table + " foreign read").toBeNull();
  expect(outside.data, table + " known foreign row hidden").toEqual([]);
  const anonymous = await fx.anon.from(table).select(column).eq("id", id);
  if (anonymousGrant) {
    expect(anonymous.error, table + " anonymous RLS").toBeNull();
    expect(anonymous.data, table + " no anonymous rows").toEqual([]);
  } else {
    expect(anonymous.error?.code, table + " anonymous grant").toBe("42501");
  }
}

test("historical learner evidence is tenant scoped; signed manual ratings cannot claim provider provenance", async () => {
  await withTeachers(async fx => {
    const { service, anon, owner, foreign, teacherId, otherId } = fx;
    const studentId = await insert(service, "students", { teacher_id: teacherId, name: "Private learner" });
    const otherStudentId = await insert(service, "students", { teacher_id: otherId, name: "Other learner" });
    const categoryId = await insert(service, "chess_skill_categories",
      { teacher_id: teacherId, name: "Synthetic evidence category" });
    const observedAt = "2025-01-20T12:00:00Z";
    const observation = { teacher_id: teacherId, student_id: studentId, category_id: categoryId,
      source: "teacher", observation: "Private observation",
      verified_by: teacherId, verified_at: observedAt, observed_at: observedAt };
    const observationId = await insert(owner, "chess_observations", observation);
    const materialId = await fixtureMaterial(owner,"Synthetic evidence source");
    const material = { teacher_id: teacherId, student_id: studentId, material_id: materialId,
      occurred_on: "2025-01-20", stage: "taught", note: "Private material note" };
    const evidenceId = await insert(owner, "material_teaching_evidence", {
      ...material, request_id: randomUUID(),
    });
    const rating = { teacher_id: teacherId, student_id: studentId, provider: "lichess",
      time_control: "blitz", observed_at: observedAt, rating: 1600 };
    const snapshotId = await insert(owner, "student_rating_snapshots", {
      ...rating, source: "teacher_manual", verification_state: "unverified", request_id: randomUUID(),
    });
    // Use a valid provider evidence row as a service control. An otherwise
    // valid owner request must fail at the RLS source boundary, not row shape.
    const providerRating = { ...rating, source: "provider_api", verification_state: "unverified",
      fetched_at: observedAt, preview_digest: "a".repeat(64), source_username: "SyntheticRank",
      rating: 1700 };
    expect((await owner.from("student_rating_snapshots").insert({
      ...providerRating, request_id: randomUUID(),
    })).error?.code).toBe("42501");
    const importedId = await insert(service, "student_rating_snapshots", {
      ...providerRating, request_id: randomUUID(),
    });
    for (const [table, id, patch] of [
      ["chess_observations", observationId, { observation: "Not the owner" }],
      ["material_teaching_evidence", evidenceId, { note: "Not the owner" }],
    ] as const) {
      const result = await foreign.from(table).update(patch).eq("id", id).select("id");
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }
    expect((await owner.from("chess_observations").insert({
      ...observation, student_id: otherStudentId,
    })).error?.code).toBe("23503");
    for (const id of [snapshotId, importedId]) {
      expect((await owner.from("student_rating_snapshots").update({ rating: 1800 })
        .eq("id", id)).error?.code).toBe("42501");
      expect((await owner.from("student_rating_snapshots").delete().eq("id", id)).error?.code).toBe("42501");
    }
    expect((await anon.from("student_rating_snapshots").insert({
      ...rating, source: "teacher_manual", verification_state: "unverified", request_id: randomUUID(),
    })).error?.code).toBe("42501");
    await boundary(fx, "chess_observations", observationId, "observation", "Private observation", true);
    await boundary(fx, "material_teaching_evidence", evidenceId, "note", "Private material note");
    await boundary(fx, "student_rating_snapshots", snapshotId, "rating", 1600);
    await boundary(fx, "student_rating_snapshots", importedId, "source", "provider_api");
  });
});

test("reviewed posted obligations preserve lesson history and require a closed lesson", async () => {
  await withTeachers(async fx => {
    const { service, owner, foreign, teacherId } = fx;
    const workplace = await service.from("workplaces").update({timezone:"UTC",currency:"USD"})
      .eq("teacher_id",teacherId).eq("kind","personal").select("id").single();
    expect(workplace.error).toBeNull();
    const workplaceId=workplace.data!.id as string;
    const payerId=await insert(service,"billing_accounts",{
      teacher_id:teacherId,display_name:"Synthetic institution",account_kind:"organization",
    });
    const studentId=await insert(service,"students",{teacher_id:teacherId,name:"Synthetic financed learner"});
    expect((await service.from("workplace_enrollments").insert({
      teacher_id:teacherId,workplace_id:workplaceId,student_id:studentId,starts_on:"2025-01-01",source:"manual",
    })).error).toBeNull();
    const terms=await owner.rpc("ccp_coaching_save_agreement_version",{
      p_agreement:null,p_expected_revision:0,p_workplace:workplaceId,p_student:null,p_group:null,p_series:null,p_session:null,
      p_role:"coach_earning",p_payer_mode:"coach_counterparty",p_account:payerId,p_currency:"USD",p_model:"coach_compensation",
      p_from:"2060-01-01",p_to:null,p_period_start:null,p_period_end:null,p_note:"Synthetic reviewed compensation",p_credit_policy:null,
      p_attended:true,p_no_show:false,p_timely_cancel:false,p_late_cancel:false,p_teacher_cancel:false,p_makeup:false,
      p_components:[{kind:"per_session",role:"standalone",eligibility:"all_qualifying",amountMinor:1500,extraAllQualifyingConfirmed:false}],
      p_close_previous:null,p_request:randomUUID(),p_confirmed:true,
    });
    expect(terms.error).toBeNull();
    const startsAt="2060-02-02T14:00:00Z";
    const created=await owner.rpc("ccp_coaching_create_session",{
      p_workplace:workplaceId,p_student:studentId,p_group:null,p_ad_hoc:null,p_start:startsAt,p_title:"Synthetic financed lesson",
      p_location:null,p_duration_resolution:"specified",p_duration:45,p_request:randomUUID(),p_confirmed:true,
    });
    expect(created.error).toBeNull();
    const sessionId=created.data.session.id as string;
    const previewArgs={p_session:sessionId,p_student:null,p_role:"coach_earning",p_selected_extras:[]};
    expect((await owner.rpc("ccp_coaching_preview_occurrence",previewArgs)).error)
      .toMatchObject({code:"23514",message:"FINAL_SESSION_REQUIRED"});
    const initial=await service.from("financial_obligations").select("id").eq("session_id",sessionId);
    expect(initial.error).toBeNull();expect(initial.data).toEqual([]);
    const move=await owner.rpc("ccp_coaching_reschedule_scheduled_session",{
      p_session:sessionId,p_expected_revision:created.data.session.updated_at,p_new_start:startsAt,
      p_reviewed_local_start:startsAt.slice(0,19),p_reviewed_offset_minutes:0,p_location:null,p_duration_resolution:"specified",
      p_duration:50,p_reason:"Synthetic reviewed duration change",p_request:randomUUID(),p_confirmed:true,
    });
    expect(move.error).toBeNull();
    const edited=await owner.from("teaching_sessions").select("*").eq("id",sessionId).single();
    expect(edited.error).toBeNull();expect(edited.data!.duration_minutes).toBe(50);
    const close=await owner.rpc("ccp_coaching_commit_lesson_observations",{
      p_session:sessionId,p_expected_revision:edited.data!.updated_at,p_changes:{
        status:"completed",instructorOutcome:"worked",instructorOutcomeNote:"Synthetic reviewed work",
        actualStart:edited.data!.starts_at,actualStartOrigin:"teacher_confirmed_planned",
        actualDuration:50,actualDurationOrigin:"teacher_confirmed_planned",
      },p_attendance:[{studentId,status:"present",note:"Reviewed attendance",expectedUpdatedAt:null}],
      p_request:randomUUID(),p_confirmed:true,
    });
    expect(close.error).toBeNull();
    const preview=await owner.rpc("ccp_coaching_preview_occurrence",previewArgs);
    expect(preview.error).toBeNull();expect(preview.data.amountMinor).toBe(1500);
    const postArgs={...previewArgs,p_expected_hash:preview.data.previewHash,p_request:randomUUID(),p_confirmed:true};
    const posted=await owner.rpc("ccp_coaching_post_occurrence",postArgs);
    expect(posted.error).toBeNull();expect(posted.data.obligation).toMatchObject({session_id:sessionId,amount_cents:1500});
    const obligationId=posted.data.obligation.id as string;
    expect((await owner.rpc("ccp_coaching_post_occurrence",postArgs)).data).toEqual({...posted.data,replayed:true});
    for(const db of [owner,service]){
      for(const change of [{duration_minutes:55},{status:"cancelled"}])
        expect((await db.from("teaching_sessions").update(change).eq("id",sessionId)).error?.code).toBe("42501");
      expect((await db.from("teaching_sessions").delete().eq("id",sessionId)).error?.code).toBe("42501");
      expect((await db.from("financial_obligations").update({amount_cents:1}).eq("id",obligationId)).error?.code).toBe("42501");
      expect((await db.from("financial_obligations").delete().eq("id",obligationId)).error?.code).toBe("42501");
    }
    const review={p_session:sessionId,p_expected_revision:close.data.session.updated_at,p_changes:{title:"Reviewed title"},
      p_attendance:[],p_request:randomUUID(),p_confirmed:true};
    expect((await foreign.rpc("ccp_coaching_commit_lesson_observations",review)).error?.code).toBe("42501");
    const allowed=await owner.rpc("ccp_coaching_commit_lesson_observations",review);
    expect(allowed.error).toBeNull();
    expect(allowed.data.session).toMatchObject({title:"Reviewed title",duration_minutes:50,status:"completed"});
    const retained=await service.from("financial_obligations").select("*").eq("id",obligationId).single();
    expect(retained.error).toBeNull();expect(retained.data).toEqual(posted.data.obligation);
    await boundary(fx,"teaching_sessions",sessionId,"title","Reviewed title");
    await boundary(fx,"financial_obligations",obligationId,"session_id",sessionId);
  });
});

test("a signed owner can void but cannot hard-delete material history; privileged identity erasure still cascades", async () => {
  await withTeachers(async ({ service, owner, teacherId, eraseOwner }) => {
    const studentId = await insert(service, "students", { teacher_id: teacherId, name: "Verified learner" });
    const materialId = await fixtureMaterial(owner,"Verified synthetic evidence source");
    const base = {
      teacher_id: teacherId, student_id: studentId, material_id: materialId,
      occurred_on: "2025-01-20", stage: "taught", note: "Synthetic historical material",
    };
    const verification = { learning_stage: "demonstrated", stage_verified_by: teacherId,
      stage_verified_at: "2025-01-20T12:00:00Z" };
    const verified = await insert(owner, "material_teaching_evidence",
      { ...base, ...verification, request_id: randomUUID() });
    const voided = await insert(owner, "material_teaching_evidence",
      { ...base, ...verification, request_id: randomUUID() });
    const unassessed = await insert(owner, "material_teaching_evidence",
      { ...base, request_id: randomUUID() });
    const voidUpdate = await owner.from("material_teaching_evidence")
      .update({ voided_at: "2025-01-21T12:00:00Z", void_reason: "Teacher reviewed correction" })
      .eq("id", voided).select("id,learning_stage,void_reason").single();
    expect(voidUpdate.error).toBeNull();
    expect(voidUpdate.data).toEqual({ id: voided, learning_stage: "demonstrated",
      void_reason: "Teacher reviewed correction" });
    for (const id of [verified, voided, unassessed]) {
      const attempted = await owner.from("material_teaching_evidence").delete().eq("id", id).select("id");
      const stored = await service.from("material_teaching_evidence").select("id").eq("id", id);
      expect(stored.error).toBeNull();
      expect({ denial: attempted.error?.code ?? null, deleted: attempted.data, retained: stored.data })
        .toEqual({ denial: "42501", deleted: null, retained: [{ id }] });
    }
    expect((await owner.from("students").delete().eq("id", studentId)).error)
      .toMatchObject({ code: "23503", message: "HISTORY_DEPENDENCIES" });
    const materialDelete = await owner.from("learning_materials").delete().eq("id", materialId);
    // Both a role denial and the restrictive evidence FK protect the catalog parent.
    expect(["42501", "23503"]).toContain(materialDelete.error?.code);
    const survivingParent = await service.from("learning_materials").select("id").eq("id", materialId);
    expect(survivingParent.error).toBeNull();
    expect(survivingParent.data).toEqual([{ id: materialId }]);
    await eraseOwner();
    const afterErase = await service.from("material_teaching_evidence").select("id")
      .in("id", [verified, voided, unassessed]);
    expect(afterErase.error).toBeNull();
    expect(afterErase.data).toEqual([]);
  });
});
