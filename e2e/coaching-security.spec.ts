import { expect } from "@playwright/test";
import { isolatedTeacherTest as test } from "./helpers/isolated-teacher";
import { fixturePriorMembership } from "./helpers/native-daily-fixture";
import { reviewedKey } from "./helpers/native-invoice";
import { eraseNativeSeriesFixture } from "./helpers/native-series";
import { createClient } from "@supabase/supabase-js";

test("teacher isolation, scoped IDs, roster snapshots and idempotent session retries", async ({ request, isolatedTeacher }) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!url || !anon || !service) throw new Error("Local Supabase env is required for real RLS acceptance");
  expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const loginA = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { session: aSession }, error: signInError } = await loginA.auth.signInWithPassword(isolatedTeacher);
  if (signInError || !aSession) throw signInError ?? new Error("No teacher A session");

  const suffix = Date.now().toString(36);
  const email = `e2e-teacher-b-${suffix}@example.com`;
  const password = "SyntheticPassword-123!";
  const { data: userData, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
  });
  if (createError || !userData.user) throw createError ?? new Error("Teacher B user missing");
  const teacherBId = userData.user.id;
  const { error: teacherError } = await admin.from("teachers").insert({
    id: teacherBId, email, display_name: "Synthetic Teacher B",
  });
  if (teacherError) throw teacherError;
  const loginB = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { session: bSession }, error: bError } = await loginB.auth.signInWithPassword({ email, password });
  if (bError || !bSession) throw bError ?? new Error("No teacher B session");

  const post = async (token: string, payload: Record<string, unknown>) => {
    const response = await request.post("/api/agent/v1", {
      data: payload, headers: { Authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    return { status: response.status(), body };
  };
  const a = aSession.access_token, b = bSession.access_token;
  async function asA(payload: Record<string, unknown>) {
    const result = await post(a, payload);
    expect(result.status, JSON.stringify(result.body)).toBeLessThan(300);
    return result.body.data;
  }

  try {
  const wA = await asA({ action: "workplaces.create", name: `Secret workplace ${suffix}`, timezone: "UTC", currency: "USD" });
  const wOther = await asA({ action: "workplaces.create", name: `Other workplace ${suffix}`, timezone: "UTC", currency: "USD" });
  const stu1 = await asA({ action: "students.create", name: `Synthetic Alpha ${suffix}` });
  const stu2 = await asA({ action: "students.create", name: `Synthetic Beta ${suffix}` });
  const stu3 = await asA({ action: "students.create", name: `Synthetic Gamma ${suffix}` });
  const stu4 = await asA({ action: "students.create", name: `Synthetic Delta ${suffix}` });
  const grp = await asA({ action: "groups.create", name: `Synthetic group ${suffix}`, workplaceId: wA.id });
  const day=(n:number)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
  async function join(studentId:string,history=false) {
    const startsOn=history?day(-10):day(0);
    if(history)await fixturePriorMembership(admin,url,wA.id,studentId,startsOn);
    else await asA({action:"workplaces.enroll",workplaceId:wA.id,studentId,idempotencyKey:crypto.randomUUID()});
    return asA({action:"groups.enroll",groupId:grp.id,studentId,startsOn,endsOn:null,...reviewedKey()});
  }
  await join(stu1.id,true);
  await join(stu3.id,true);
  await join(stu4.id,true);

  const payload = {
    action: "sessions.create", workplaceId: wA.id, groupId: grp.id,
    title: `Confidential note ${suffix}`, startsAt: day(-3)+"T14:00:00.000Z",
    studentId:null,adHocStudents:null,location:null,durationResolution:"specified",durationMinutes: 60, lessonNote: `Private teaching detail ${suffix}`,
    ...reviewedKey(),
  };
  expect((await post(a, { ...payload, startsAt: "2047-09-11T14:00:00", idempotencyKey: crypto.randomUUID() })).status).toBe(400);
  expect((await post(a, { ...payload, durationMinutes: 481, idempotencyKey: crypto.randomUUID() })).status).toBe(400);
  const initial = await asA(payload);
  const first=initial.session;
  const replay = await asA(payload);
  expect(replay).toEqual({...initial,replayed:true});
  expect((await post(a, { ...payload, title: "Different lesson" })).status).toBe(409);
  expect((await post(a, { ...payload, idempotencyKey: crypto.randomUUID(), workplaceId: wOther.id })).status).toBe(403);
  const initialRoster = await asA({ action: "sessions.participants", sessionId: first.id });
  expect(initialRoster.map((row: { student_id: string }) => row.student_id).sort())
    .toEqual([stu1.id, stu3.id, stu4.id].sort());
  const initialAttendance = await asA({ action: "attendance.list", sessionId: first.id });
  expect(initialAttendance).toHaveLength(3);
  expect(initialAttendance.every((a: { status: string }) => a.status === "unmarked")).toBe(true);
  await join(stu2.id);
  const historicalRoster = await asA({ action: "sessions.participants", sessionId: first.id });
  expect(historicalRoster).toHaveLength(3);
  const current=await asA({action:"groups.members",groupId:grp.id,includeHistory:true});
  const member=current.find((m:{student_id:string;effectiveOnDate:boolean})=>m.student_id===stu3.id&&m.effectiveOnDate);
  expect(member).toBeTruthy();
  await asA({action:"groups.unenroll",membershipId:member.id,expectedRevision:member.revision,mode:"end",endsOn:day(-1),reason:"Reviewed closure after historical booking",...reviewedKey()});
  expect(await asA({ action: "groups.members", groupId: grp.id })).toHaveLength(3);
  expect(await asA({ action: "sessions.participants", sessionId: first.id })).toHaveLength(3);
  const mark={action:"attendance.record",sessionId:first.id,status:"present",note:"",noticeAt:null,cancelReason:"",expectedSessionUpdatedAt:first.updated_at,expectedUpdatedAt:null,...reviewedKey()};
  expect((await post(a,{...mark,studentId:stu2.id})).status).toBe(404);
  await asA({...mark,studentId:stu1.id,status:"absent",note:"One absence",...reviewedKey()});
  const register = await asA({ action: "attendance.list", sessionId: first.id });
  expect(register).toHaveLength(3);
  expect(register.find((entry: { student_id: string }) => entry.student_id === stu1.id).status).toBe("absent");
  expect((await asA({ action: "sessions.list" })).find((s: { id: string }) => s.id === first.id).duration_minutes).toBe(60);

  const forbidden = await post(b, { action: "sessions.participants", sessionId: first.id });
  expect(forbidden.status).toBe(404);
  expect(JSON.stringify(forbidden.body)).not.toContain(suffix);
  expect((await post(b, { action: "sessions.update", sessionId:first.id,expectedUpdatedAt:first.updated_at,changes:{lessonNote:"Tampered"},attendance:[],...reviewedKey() })).status).toBe(403);
  expect((await post(b, { action: "groups.enroll", groupId:grp.id,studentId:stu1.id,startsOn:member.asOf,endsOn:null,...reviewedKey()})).status).toBe(404);
  const dbB = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${b}` } },
  });
  const { data: foreignWorkplaces } = await dbB.from("workplaces").select("id").eq("id", wA.id);
  const { data: foreignSessions } = await dbB.from("teaching_sessions").select("id,lesson_note").eq("id", first.id);
  expect(foreignWorkplaces).toEqual([]);
  expect(foreignSessions).toEqual([]);
  const { error: foreignWrite } = await dbB.from("session_attendance").insert({
    teacher_id: teacherBId, session_id: first.id, student_id: stu1.id, status: "present",
  });
  expect(foreignWrite).toBeTruthy();
  const dbAnon = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: anonymous, error: anonymousError } = await dbAnon
    .from("teaching_sessions").select("id").eq("id", first.id);
  // The anon role has zero table privileges: PostgREST may return a denial
  // rather than an empty RLS-filtered result. Both are secure outcomes.
  expect(anonymousError || (anonymous?.length === 0)).toBeTruthy();
  } finally {await eraseNativeSeriesFixture(admin,url,teacherBId,email,password);}
});
