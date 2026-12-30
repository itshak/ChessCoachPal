import {randomUUID} from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { signInAsTeacher } from "./helpers/auth";

const MOBILE_WIDTHS = [320, 360, 375, 412];

function overflowOf(page: Page) {
  return page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    return el.scrollWidth - el.clientWidth;
  });
}

/** Private canonical sessions require current workplace enrollment.
 * Seed that owned relationship through the same teacher website gateway
 * before testing the mobile lesson/attendance presentation. */
async function enrollForCalendar(page: Page, studentId: string) {
  const listed = await page.request.post("/api/agent/v1", {
    data: { action: "workplaces.list" },
  });
  expect(listed.status(), await listed.text()).toBe(200);
  const workplaces = (await listed.json()).data as Array<{ id: string }>;
  expect(workplaces.length).toBeGreaterThan(0);
  const enrolled = await page.request.post("/api/agent/v1", {
    data: { action: "workplaces.enroll", idempotencyKey:randomUUID(),workplaceId: workplaces[0].id, studentId },
  });
  expect(enrolled.status(), await enrolled.text()).toBe(200);
}

test.describe("mobile layout", () => {
  test("schedule has no horizontal overflow across mobile widths", async ({
    page,
  }) => {
    await signInAsTeacher(page);

    for (const width of MOBILE_WIDTHS) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto("/schedule");
      await expect(
        page.getByRole("heading", { name: "Schedule" })
      ).toBeVisible();

      const overflow = await overflowOf(page);
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(
        1
      );
    }
  });

  test("one-off lesson date input is labelled on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await signInAsTeacher(page);
    await page.goto("/schedule");

    await page.getByRole("button", { name: "+ Lesson" }).click();
    await expect(page.getByLabel("Date",{exact:true})).toBeVisible();
  });

  test("long student names wrap without overflow", async ({ page }) => {
    const longName = `AlexandertheGreatLongnameExtraordinaire${Date.now()}`;
    let studentId: string | null = null;
    await page.setViewportSize({ width: 360, height: 812 });
    await signInAsTeacher(page);

    try {
      await page.goto("/students");
    await page.getByTestId("add-student-open").click();
      await page.getByPlaceholder("Student name").fill(longName);
      await page.getByTestId("inline-student-create").getByRole("button",{name:"Add Student",exact:true}).click();
      await expect(page.getByRole("heading",{name:longName,exact:true})).toBeVisible();
      await page.goto("/students");
      const studentLink = page.getByRole("link", {
        name: new RegExp(`^${longName}\\b`),
      });
      await expect(studentLink).toBeVisible();
      studentId = (await studentLink.getAttribute("href"))
        ?.split("/")
        .filter(Boolean)
        .pop() ?? null;
      expect(studentId).toBeTruthy();
      await enrollForCalendar(page, studentId!);

      // Use the canonical private-session form and frozen-roster calendar card.
      await page.goto("/schedule");
      await page.getByRole("button",{name:"+ Lesson"}).click();
      await page.locator(".cal-compose").getByLabel("Search learners").fill(longName);
      await page.locator(".cal-compose").getByRole("button",{name:longName,exact:true}).click();
      await page.getByLabel("Local time",{exact:true}).fill("09:07");
       await page.getByRole("button",{name:"Create session"}).click();
       await expect(page.getByText("Lesson scheduled")).toBeVisible();
      const card=page.locator("[data-calendar-session]")
        .filter({hasText:longName}).first();
      await expect(card).toBeVisible();
      const overflow=await overflowOf(page);
      expect(overflow,"canonical private-session card overflow").toBeLessThanOrEqual(1);
      const text=card.getByText(longName,{exact:true});
      const box=await text.boundingBox();
      if(!box)throw new Error("student roster label has no layout box");
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.x+box.width).toBeLessThanOrEqual(361);

    } finally {
      if (studentId) {
        await page.request
          .delete(`/api/students/${studentId}`)
          .catch(() => undefined);
      }
    }
  });

  test("notifications panel stays inside the viewport on mobile", async ({
    page,
  }) => {
    await signInAsTeacher(page);

    for (const width of MOBILE_WIDTHS) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto("/schedule");
      await page.getByRole("button", { name: /^Notifications/ }).click();

      const panel = page.getByRole("dialog", { name: "Notifications" });
      await expect(panel).toBeVisible();

      const box = await panel.boundingBox();
      if (!box) throw new Error("notification panel has no layout box");
      expect(box.x, `panel left edge at ${width}px`).toBeGreaterThanOrEqual(-1);
      expect(
        box.x + box.width,
        `panel right edge at ${width}px`
      ).toBeLessThanOrEqual(width + 1);
      expect(
        await overflowOf(page),
        `overflow at ${width}px`
      ).toBeLessThanOrEqual(1);
    }
  });

  test("account menu has no blank band above Sign out", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await signInAsTeacher(page);
    await page.goto("/dashboard");

    await page.getByRole("button", { name: "Account menu" }).click();
    const help = page.getByRole("menuitem", { name: "Help" });
    const signOut = page.getByRole("menuitem", { name: "Sign out" });
    await expect(help).toBeVisible();
    await expect(signOut).toBeVisible();

    // Read both rows in one frame so the opening animation cannot move
    // the menu between the two measurements.
    const gap=await help.evaluate(row=>{
      const menu=row.closest('[role="menu"]');
      const logout=Array.from(menu?.querySelectorAll('[role="menuitem"]')??[])
        .find(item=>item.textContent?.trim()==="Sign out");
      if(!logout)throw new Error("Sign out is missing from the account menu");
      return logout.getBoundingClientRect().top-row.getBoundingClientRect().bottom;
    });

    // The iOS install hint is hidden on every other browser, but its wrapper kept
    // its border and padding anyway, so an empty band sat between Help and Sign
    // out with a divider on each side of it. One divider plus its margin is a few
    // pixels; the blank band measured roughly thirty.
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(12);
  });

  test("chess learning page has no horizontal overflow on mobile", async ({
    page,
  }) => {
    await signInAsTeacher(page);

    for (const width of MOBILE_WIDTHS) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto("/learning#learning-records");
      await expect(
        page.getByRole("heading", { name: "Chess learning" })
      ).toBeVisible();

      const overflow = await overflowOf(page);
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(
        1
      );
    }
  });

  test("canonical attendance decisions remain usable on mobile", async ({page})=>{
    const name="MobileAttendance"+Date.now();
    await page.setViewportSize({width:360,height:812});
    await signInAsTeacher(page);
    await page.goto("/students");
    await page.getByTestId("add-student-open").click();
    await page.getByPlaceholder("Student name").fill(name);
    await page.getByTestId("inline-student-create").getByRole("button",{name:"Add Student",exact:true}).click();
    await expect(page.getByRole("heading",{name,exact:true})).toBeVisible();
    await page.goto("/students");
    const studentLink=page.getByRole("link",{name:new RegExp("^"+name)});
    await expect(studentLink).toBeVisible();
    const studentId=(await studentLink.getAttribute("href"))?.split("/").filter(Boolean).pop();
    expect(studentId).toBeTruthy();
    await enrollForCalendar(page,studentId!);
    await page.goto("/schedule");
    await page.getByRole("button",{name:"+ Lesson"}).click();
    await page.locator(".cal-compose").getByLabel("Search learners").fill(name);
    await page.locator(".cal-compose").getByRole("button",{name,exact:true}).click();
    await page.getByLabel("Local time",{exact:true}).fill("11:13");
     await page.getByRole("button",{name:"Create session"}).click();
     await expect(page.getByText("Lesson scheduled")).toBeVisible();
    const card=page.locator("[data-calendar-session]")
      .filter({hasText:name}).first();
    await expect(card).toBeVisible();
    await card.getByRole("button",{name:"Attendance",exact:true}).click();
    const dialog=page.getByRole("dialog",{name:"Teaching session details"});
    await expect(dialog.getByLabel("Decision")).toBeVisible();
    for(const decision of ["Present","Arrived late","Absent / no-show",
       "Student cancelled","Teacher cancelled"]){
      await dialog.getByLabel("Decision").selectOption({label:decision});
      expect(await overflowOf(page),decision+" mobile overflow").toBeLessThanOrEqual(1);
    }
    await expect(dialog.getByRole("button",{name:"Save attendance"})).toBeVisible();
  });
});
