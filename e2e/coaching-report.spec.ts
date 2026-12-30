import { expect } from "@playwright/test";
import { isolatedTeacherTest as test } from "./helpers/isolated-teacher";
import { delegatedTool } from "./helpers/delegated-mcp";
import { invoiceTestOrigin } from "./helpers/native-invoice";
import {reviewedPlannedTeaching} from "./helpers/native-lesson";

test("workplace report is teacher-scoped, counts group minutes once, and exports", async ({ page,request,isolatedTeacher }) => {
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  await page.goto("/reports");
  const suffix = Date.now().toString(36);
  const action = async (name: string, payload: Record<string, unknown> = {}) => {
    const response = await page.request.post("/api/agent/v1", {
      headers:{origin:invoiceTestOrigin},data: { action: name, ...payload },
    });
    expect(response.ok(),await response.text()).toBeTruthy();
    const body = await response.json();
    expect(body.ok).toBe(true);
    return body.data;
  };
  const workplace = await action("workplaces.create", { name: "Report " + suffix,
    timezone: "Asia/Jerusalem", currency: "ILS", locale: "he" });
  const student1 = await action("students.create", { name: "Report A " + suffix });
  const student2 = await action("students.create", { name: "Report B " + suffix });
  const group = await action("groups.create", { workplaceId: workplace.id, name: "Report group " + suffix });
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jerusalem",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const today=["year","month","day"].map(part=>parts.find(p=>p.type===part)?.value).join("-");
  for(const student of [student1,student2]){
    await action("workplaces.enroll",{workplaceId:workplace.id,studentId:student.id,idempotencyKey:crypto.randomUUID()});
    await action("groups.enroll",{groupId:group.id,studentId:student.id,startsOn:today,endsOn:null,
      confirmed:true,idempotencyKey:crypto.randomUUID()});
  }
  const day=new Date(Date.now()+86400000*30).toISOString().slice(0,10);
  const nextDay=new Date(Date.parse(day+"T00:00:00Z")+86400000).toISOString().slice(0,10);
  const session = (await action("sessions.create", { workplaceId: workplace.id, groupId: group.id,
    studentId:null,adHocStudents:null,location:null,durationResolution:"specified",
    title: "Report group lesson", startsAt: day+"T16:00:00Z", durationMinutes: 60,
    lessonNote:"",confirmed:true,idempotencyKey:crypto.randomUUID() })).session;
  await action("sessions.complete",{sessionId:session.id,expectedUpdatedAt:session.updated_at,
    observations:reviewedPlannedTeaching(session),confirmed:true,idempotencyKey:crypto.randomUUID(),
    attendance:[{studentId:student1.id,status:"present",note:"",expectedUpdatedAt:null},
      {studentId:student2.id,status:"absent",note:"",expectedUpdatedAt:null}]});
  // The report selector loaded before the API-created workplace existed.
  // Reload after seeding rather than racing the initial client-side fetch.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Teaching activity report" })).toBeVisible();
  await expect(page.getByLabel("Report workplace").locator(`option[value="${workplace.id}"]`))
    .toHaveCount(1);
  await page.getByLabel("Report workplace").selectOption(workplace.id);
  await page.getByLabel("From date").fill(day);
  await page.getByLabel("To date").fill(nextDay);
  await page.getByRole("button", { name: "Generate report" }).click();
  const panel = page.getByRole("region", { name: "Teaching activity report" });
  // Chrome follows teacher UI (English); report body follows workplace locale (Hebrew).
  await expect(panel).toHaveAttribute("dir","ltr");
  await expect(panel.locator('[aria-live="polite"]')).toHaveAttribute("dir","rtl");
  await expect(panel).toContainText("דקות הוראה מתועדות: 60");
  await expect(panel).toContainText("משתתפים: 2");
  await expect(panel).toContainText("נוכחים: 1");
  await expect(panel).toContainText("נעדרים: 1");
  await expect(panel.getByRole("button", { name: "Export CSV" })).toBeVisible();
  const report=await page.request.get("/api/coaching/report?"+new URLSearchParams({workplaceId:workplace.id,from:day,to:nextDay}));
  expect(report.status(),await report.text()).toBe(200);
  const mcp=await call("ccp_reports_workplace_summary",{workplaceId:workplace.id,from:day,to:nextDay});
  expect(mcp.error).toBeUndefined();
  expect(mcp.data).toEqual(await report.json());
  await page.getByLabel("To date").fill(day);
  await expect(panel.getByRole("button",{name:"Export CSV"})).toHaveCount(0);
  await expect(panel.locator('[aria-live="polite"]')).toHaveCount(0);

  await page.reload();
  await page.getByLabel("Report workplace").selectOption(workplace.id);
  await page.getByLabel("From date").fill(day);
  await page.getByLabel("To date").fill(nextDay);
  await page.getByRole("button", { name: "Generate report" }).click();
  await expect(panel).toContainText("דקות הוראה מתועדות: 60");
  const outsider = await page.request.get("/api/coaching/report?" + new URLSearchParams({
    workplaceId: "00000000-0000-0000-0000-000000000001", from: day, to: nextDay,
  }));
  expect(outsider.status()).toBe(404);
  const badRange = await page.request.get("/api/coaching/report?" + new URLSearchParams({
    workplaceId: workplace.id, from: nextDay, to: day,
  }));
  expect(badRange.status()).toBe(400);
});
