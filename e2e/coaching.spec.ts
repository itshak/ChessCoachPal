import {chooseOption,selectBacking} from "./helpers/ark-select";
import { test, expect } from "@playwright/test";
import { signInAsTeacher } from "./helpers/auth";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";

isolatedTeacherTest("fresh website workflow: two workplaces, canonical student, group/private lessons, notes and reload", async ({ page,isolatedTeacher }) => {
  await page.goto("/login");
  await page.locator('form input[type="email"]').fill(isolatedTeacher.email);
  await page.locator('form input[type="password"]').fill(isolatedTeacher.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL("**/dashboard");
  await page.goto("/coaching#coaching-admin");
  await expect(page.getByRole("heading", { name: "Chess coaching" })).toBeVisible();
  const workspace = page.getByRole("heading", { name: "Chess coaching", exact: true }).locator("../..");
  await page.goto("/coaching#admin-sessions");
  await expect(page.getByRole("heading", { name: "Session timeline" })).toBeVisible();
  await page.goto("/coaching#admin-workplaces");
  const suffix = Date.now().toString(36);
  const workplaceA = `E2E Chess North ${suffix}`;
  const workplaceB = `E2E Chess South ${suffix}`;
  const student = `E2E Learner ${suffix}`;
  const group = `E2E Rooks ${suffix}`;
  const topic = `E2E Pawn Endgames ${suffix}`;

  await page.getByTestId("admin-create-workplace").click();
  await page.getByRole("dialog",{name:"Create workplace"}).getByLabel("New workplace name").fill(workplaceA);
  await page.getByRole("dialog",{name:"Create workplace"}).getByLabel("IANA timezone").fill("UTC");
  await page.getByRole("dialog",{name:"Create workplace"}).getByRole("button",{name:"Create workplace"}).click();
  await expect(workspace.getByRole("status")).toContainText("Workplace created.");
  await page.getByTestId("admin-create-workplace").click();
  await page.getByRole("dialog",{name:"Create workplace"}).getByLabel("New workplace name").fill(workplaceB);
  await page.getByRole("dialog",{name:"Create workplace"}).getByRole("button",{name:"Create workplace"}).click();
  await expect(page.getByTestId("coaching-workplace-select")).toContainText(workplaceB);
  await chooseOption(page.getByTestId("coaching-workplace-select"), { label: workplaceA });
  await page.getByLabel("Workplace policy (JSON)").fill('{"cancellationHours":24}');
  await page.getByRole("button", { name: "Save workplace" }).click();
  await expect(workspace.getByRole("status")).toContainText("Workplace saved.");

  await page.goto("/coaching#admin-students");
  await page.getByTestId("admin-create-student").click();
  await page.getByRole("dialog",{name:"Create student"}).getByLabel("New student name").fill(student);
  await page.getByLabel("New student skill level").fill("Pawn endings");
  await page.getByRole("dialog",{name:"Create student"}).getByRole("button",{name:"Create student"}).click();
  await expect(workspace.getByRole("status")).toContainText("Student created.");
  await chooseOption(page.getByLabel("Student to edit"), { label: student });
  await page.getByLabel("Edit student skill level").fill("Rook endings");
  await page.getByRole("button", { name: "Save student" }).click();
  await expect(workspace.getByRole("status")).toContainText("Student saved.");
  await page.getByLabel("Find student by name").fill(student);
  await page.getByRole("button", { name: "Search students" }).click();
  await expect(page.getByLabel("Student to edit")).toContainText(student);

  await chooseOption(page.getByLabel("Student for workplace"), { label: student });
  await page.getByRole("button", { name: "Enroll in workplace" }).click();
  await expect(workspace.getByRole("status")).toContainText("Student enrolled in workplace.");

  await page.goto("/coaching#admin-groups");
  await page.getByTestId("admin-create-group").click();
  await page.getByRole("dialog",{name:"Create class group"}).getByLabel("New group name").fill(group);
  await page.getByRole("dialog",{name:"Create class group"}).getByRole("button",{name:"Create class group"}).click();
  await expect(workspace.getByRole("status")).toContainText("Class group created.");
  await chooseOption(page.getByLabel("Group to enroll"), { label: group });
  await chooseOption(page.getByLabel("Student to enroll"), { label: student });
  await page.getByLabel("First day (inclusive)").fill(new Date().toISOString().slice(0,10));
  await page.getByRole("button", { name: "Enroll student", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(workspace.getByRole("status")).toContainText("Student enrolled.");
  await expect(page.getByRole("heading",{name:"Membership history"}).locator("..")).toContainText(student);

  await page.goto("/coaching#admin-schedule");
  await chooseOption(page.getByLabel("Session group"), { label: group });
  await page.getByLabel("Topic or title").fill(topic);
  await page.getByLabel("Local date and time (selected workplace timezone)").fill("2047-10-13T17:00");
  await page.getByLabel("Teaching note").fill("Opposition.");
  await page.getByRole("button", { name: "Create lesson" }).click();
  await expect(workspace.getByRole("status")).toContainText("Lesson session created");
  await page.goto("/coaching#admin-sessions");
  await expect(page.getByRole("button", { name: "Record attendance" })).toBeVisible();
  await chooseOption(page.getByRole("combobox", { name: "Attendance", exact: true }), "absent");
  await page.getByLabel("Student note").fill("Absent with notice");
  await page.getByRole("button", { name: "Record attendance" }).click();
  await expect(workspace.getByRole("status")).toContainText("Attendance saved.");
  await page.getByLabel("Shared session note").fill("Improved opposition and calculation");
  await page.getByRole("button", { name: "Save session changes" }).click();
  await expect(workspace.getByRole("status")).toContainText("Session changes saved.");
  const completedSessionId=await page.getByRole("combobox",{name:"Lesson",exact:true}).inputValue();
  await page.goto("/coaching#lesson-completion");
  const completion=page.locator('section[aria-label="Complete coaching lesson"]');
  await completion.getByRole("button",{name:"Refresh lessons"}).click();
  await chooseOption(completion.getByLabel("Lesson to complete"), completedSessionId);
  await chooseOption(completion.getByLabel("Attendance for "+student), "absent");
  await chooseOption(completion.getByLabel("Instructor service",{exact:true}), "worked");
  await completion.getByLabel("Instructor service evidence").fill("Instructor independently confirmed that work was performed.");
  await completion.getByRole("checkbox",{name:/I confirm these attendance statuses/}).check();
  await completion.getByRole("button",{name:"Complete lesson"}).click();
  await expect(completion.getByRole("status")).toContainText("committed atomically");
  await page.goto("/coaching#admin-schedule");
  await chooseOption(page.getByTestId("coaching-workplace-select"), { label: workplaceA });

  await chooseOption(page.getByLabel("Lesson type"), "private");
  await chooseOption(page.getByRole("combobox", { name: "Private student", exact: true }), { label: student });
  await page.getByLabel("Topic or title").fill(`E2E Private ${suffix}`);
  await page.getByLabel("Local date and time (selected workplace timezone)").fill("2047-10-14T15:00");
  await page.getByRole("button", { name: "Create lesson" }).click();
  await expect(workspace.getByRole("status")).toContainText("Lesson session created");
  await expect(page.getByText(/Booked duration in this workplace/)).toContainText("120 minutes");
  await page.goto("/coaching#admin-sessions");
  const privateId=await page.getByRole("combobox",{name:"Lesson",exact:true}).inputValue();
  expect(privateId).not.toBe(completedSessionId);
  await page.goto("/schedule?session="+privateId);
  await page.locator('[data-calendar-session="'+privateId+'"] > button').first().click();
  await page.getByRole("button",{name:"Reschedule",exact:true}).click();
  await page.getByRole("button",{name:"Cancel teaching session",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(page.locator('[data-calendar-session="'+privateId+'"]')).toContainText("Cancelled");
  await page.goto("/coaching#admin-sessions");
  await chooseOption(page.getByTestId("coaching-workplace-select"), {label:workplaceA});
  await expect(page.getByText(/Booked duration in this workplace/)).toContainText("60 minutes");

  await page.goto("/coaching#admin-students");
  // The same student identity may enroll elsewhere; no duplicate student is created.
  await chooseOption(page.getByTestId("coaching-workplace-select"), { label: workplaceB });
  await chooseOption(page.getByLabel("Student for workplace"), { label: student });
  await page.getByRole("button", { name: "Enroll in workplace" }).click();
  await expect(workspace.getByRole("status")).toContainText("Student enrolled in workplace.");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Chess coaching" })).toBeVisible();
  await chooseOption(page.getByTestId("coaching-workplace-select"), { label: workplaceA });
  await page.goto("/coaching#admin-workplaces");
  await expect(selectBacking(page.getByLabel("Workplace policy (JSON)"))).toHaveValue(/cancellationHours/);
  await page.goto("/coaching#admin-sessions");
  const lesson = page.getByRole("combobox", { name: "Lesson", exact: true });
  // Native <option> text filters can be unreliable in headless Chromium.
  // Read the labels and choose by index so persistence is still asserted.
  await expect.poll(async () =>
    (await selectBacking(lesson).locator("option").allTextContents()).some(text => text.includes(topic))
  ).toBe(true);
  const labels = await selectBacking(lesson).locator("option").allTextContents();
  const matchingIndex = labels.findIndex(text => text.includes(topic));
  expect(matchingIndex).toBeGreaterThan(0);
  await chooseOption(lesson, { index: matchingIndex });
  await expect(selectBacking(page.getByLabel("Shared session note"))).toHaveValue("Improved opposition and calculation");
  await expect(selectBacking(page.getByRole("combobox", { name: "Attendance", exact: true }))).toHaveValue("absent");
  await expect(selectBacking(page.getByLabel("Student note"))).toHaveValue("Absent with notice");
  await expect(selectBacking(lesson).locator("option:checked")).toContainText("(completed)");
  await expect(page.getByText(/Booked duration in this workplace/)).toContainText("60 minutes");
});


test("teacher navigation centers lessons and training; contacts and billing stay optional",async({page})=>{
  await signInAsTeacher(page);
  await page.goto("/dashboard");
  await page.setViewportSize({width:1440,height:900});
  const nav=page.locator(".ccp-shell-sidebar nav");
  for(const label of ["Home","Students","Lessons","Training & Materials","Calendar","Reports"])
    await expect(nav.getByRole("link",{name:label,exact:true})).toBeVisible();
  await expect(nav.getByRole("link",{name:"Families",exact:true})).toHaveCount(0);
  await nav.getByRole("button",{name:"More coaching options"}).click();
  const more=page.getByRole("dialog");
  await expect(more.getByRole("link",{name:"Contacts & Guardians"})).toBeVisible();
  await expect(more.getByRole("link",{name:"Business & billing"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(more).toBeHidden();
  await nav.getByRole("link",{name:"Reports",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Teaching reports"})).toBeVisible();
  await page.goto("/learning#assignments");
  await expect(page.getByRole("heading",{name:"Homework and training follow-up"})).toBeVisible();
});
