import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {fixtureOwner} from "./helpers/native-daily-fixture";
import {eraseNativeSeriesFixture} from "./helpers/native-series";

test("temporal memberships allow separate periods, reject overlap and preserve unknown legacy starts", async () => {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
  const admin = createClient(url,
    process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  const makeTeacher = async () => {
    const email = "temporal-synthetic-" + randomUUID() + "@example.test";
    const { data: auth, error: authError } = await admin.auth.admin.createUser({
      email, password: "SyntheticPassword-123!", email_confirm: true,
    });
    expect(authError).toBeNull();
    const id = auth.user!.id;
    const { error: teacherError } = await admin.from("teachers").insert({
      id, email, display_name: "Synthetic temporal teacher",
    });
    expect(teacherError).toBeNull();
    const { data: workplace, error: workplaceError } = await admin.from("workplaces")
      .select("id").eq("teacher_id", id).limit(1).single();
    expect(workplaceError).toBeNull();
    return { id, email, password:"SyntheticPassword-123!", workplaceId: workplace!.id as string };
  };
  const first = await makeTeacher();
  const second = await makeTeacher();
  try {
    const { data: student, error: studentError } = await admin.from("students").insert({
      teacher_id: first.id, name: "Synthetic student " + randomUUID(),
    }).select("id").single();
    expect(studentError).toBeNull();
    const { data: foreign, error: foreignError } = await admin.from("students").insert({
      teacher_id: second.id, name: "Foreign synthetic student " + randomUUID(),
    }).select("id").single();
    expect(foreignError).toBeNull();
    const studentId = student!.id as string;
    const pair = { teacher_id: first.id, student_id: studentId,
      workplace_id: first.workplaceId };
    const { data: jan, error: janError } = await admin.from("workplace_enrollments")
      .insert({ ...pair, starts_on: "2026-01-01", ends_on: "2026-01-31" })
      .select("id,starts_on,ends_on,revision").single();
    expect(janError).toBeNull();
    expect(jan).toMatchObject({
      starts_on: "2026-01-01", ends_on: "2026-01-31", revision: 1,
    });
    const { data: feb, error: febError } = await admin.from("workplace_enrollments")
      .insert({ ...pair, starts_on: "2026-02-01" })
      .select("id,starts_on,ends_on").single();
    expect(febError).toBeNull();
    expect(feb).toMatchObject({ starts_on: "2026-02-01", ends_on: null });
    expect(feb!.id).not.toBe(jan!.id);
    const { error: overlapError } = await admin.from("workplace_enrollments")
      .insert({ ...pair, starts_on: "2026-01-15", ends_on: "2026-03-01" });
    expect(overlapError?.code).toBe("23P01");
    const { error: foreignLinkError } = await admin.from("workplace_enrollments")
      .insert({ teacher_id: first.id, workplace_id: first.workplaceId,
        student_id: foreign!.id, starts_on: "2027-01-01" });
    expect(foreignLinkError?.code).toBe("23503");
    const { data: other, error: otherError } = await admin.from("students").insert({
      teacher_id: first.id, name: "Unknown-start synthetic student " + randomUUID(),
    }).select("id").single();
    expect(otherError).toBeNull();
    const { data: unknown, error: unknownError } = await admin.from("workplace_enrollments")
      .insert({ teacher_id: first.id, student_id: other!.id,
        workplace_id: first.workplaceId, source: "legacy_operator",
        start_date_unknown: true, starts_on: null, ends_on: "2025-12-31" })
      .select("starts_on,start_date_unknown,source").single();
    expect(unknownError).toBeNull();
    expect(unknown).toMatchObject({
      starts_on: null, start_date_unknown: true, source: "legacy_operator",
    });
    // A payer must fit inside a single verified period, even when a student
    // has attended the same workplace in two adjacent historical periods.
    const { data: billing, error: billingError } = await admin.from("billing_accounts")
      .insert({ teacher_id: first.id, display_name: "Synthetic school payer" })
      .select("id").single();
    expect(billingError).toBeNull();
    const payer = { teacher_id: first.id, student_id: studentId,
      workplace_id: first.workplaceId, billing_account_id: billing!.id as string };
    const { data: validPayer, error: validPayerError } =
      await admin.from("student_billing_assignments")
        .insert({ ...payer, effective_from: "2026-01-10", effective_to: "2026-01-20" })
        .select("id").single();
    expect(validPayerError).toBeNull();
    expect(validPayer?.id).toBeTruthy();
    // The production path uses the teacher's RLS-authenticated session,
    // not service-role privileges. Exercise the same trigger under that role.
    const owner = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
        auth: {persistSession:false,autoRefreshToken:false},
      });
    const {error:loginError} = await owner.auth.signInWithPassword({
      email:first.email,password:"SyntheticPassword-123!",
    });
    expect(loginError).toBeNull();
    const {error:authenticatedPayerError} = await owner
      .from("student_billing_assignments").insert({
        ...payer,effective_from:"2026-02-10",effective_to:"2026-02-15",
      }).select("id").single();
    expect(authenticatedPayerError).toBeNull();
    const { error: acrossPeriodError } = await admin.from("student_billing_assignments")
      .insert({ ...payer, effective_from: "2026-01-22", effective_to: "2026-02-15" });
    expect(acrossPeriodError?.code).toBe("23503");
    // An open February enrollment legitimately covers future dates.
    const { error: beforePeriodError } = await admin.from("student_billing_assignments")
      .insert({ ...payer, effective_from: "2025-12-01", effective_to: "2025-12-31" });
    expect(beforePeriodError?.code).toBe("23503");
    const { error: changePayerError } = await admin.from("student_billing_assignments")
      .update({ billing_account_id: billing!.id, effective_from: "2026-01-09" })
      .eq("id", validPayer!.id);
    expect(changePayerError?.code).toBe("23514");
    const { error: legacyUnknownPayerError } =
      await admin.from("student_billing_assignments").insert({
        teacher_id: first.id, student_id: other!.id,
        workplace_id: first.workplaceId, billing_account_id: billing!.id,
        effective_from: "2025-12-01", effective_to: "2025-12-10",
      });
    expect(legacyUnknownPayerError?.code).toBe("23503");

    const agreementOwner=await fixtureOwner(url,first);
    const venue=await agreementOwner.from("workplaces").select("currency").eq("id",first.workplaceId).single();
    expect(venue.error).toBeNull();
    const agreement={p_agreement:null,p_expected_revision:0,p_workplace:first.workplaceId,p_student:studentId,
      p_group:null,p_series:null,p_session:null,p_role:"participant_charge",p_payer_mode:"assignment",p_account:null,
      p_currency:venue.data!.currency,p_model:"per_lesson",p_from:"2026-01-10",p_to:"2026-01-20",
      p_period_start:null,p_period_end:null,p_note:"Synthetic dated tuition",p_credit_policy:null,
      p_attended:true,p_no_show:false,p_timely_cancel:false,p_late_cancel:false,p_teacher_cancel:false,p_makeup:false,
      p_components:[{kind:"per_session",role:"standalone",eligibility:"all_qualifying",amountMinor:1500,extraAllQualifyingConfirmed:false}],
      p_close_previous:null,p_request:randomUUID(),p_confirmed:true};
    const valid=await agreementOwner.rpc("ccp_coaching_save_agreement_version",agreement);
    expect(valid.error).toBeNull();
    expect(valid.data.version).toMatchObject({effective_from:agreement.p_from,effective_to:agreement.p_to});
    const invalid=await agreementOwner.rpc("ccp_coaching_save_agreement_version",{
      ...agreement,p_from:"2026-01-22",p_to:"2026-02-15",p_request:randomUUID(),
    });
    expect(invalid.error).toMatchObject({code:"23503",message:"STUDENT_COMPENSATION_OUTSIDE_ENROLLMENT"});
    const terms=await agreementOwner.from("compensation_agreements").select("id").eq("student_id",studentId);
    expect(terms.error).toBeNull();
    expect(terms.data).toEqual([{id:valid.data.agreement.id}]);

    const { data: adjusted, error: adjustError } = await admin.from("workplace_enrollments")
      .update({ ends_on: "2026-12-31" }).eq("id", feb!.id)
      .select("revision,ends_on").single();
    expect(adjustError).toBeNull();
    expect(adjusted).toMatchObject({ ends_on: "2026-12-31", revision: 2 });
  } finally {
    await eraseNativeSeriesFixture(admin,url,first.id,first.email,first.password);
    await eraseNativeSeriesFixture(admin,url,second.id,second.email,second.password);
  }
});
