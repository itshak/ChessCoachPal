import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

isolatedTeacherTest("PARITY: teacher language preference persists identically via website and MCP", async ({page,request,isolatedTeacher}) => {
  test.setTimeout(180_000);
  const call = await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  expect((await call("ccp_students_create",{name:"Locale synthetic learner",idempotencyKey:randomUUID()})).error).toBeUndefined();
  const original = await call("ccp_teacher_profile_get",{});
  expect(original.error).toBeUndefined();
  const initial = original.data.preferredLocale as "en"|"he"|"ru";
  const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,{
      auth:{persistSession:false,autoRefreshToken:false},
    });
  const teacher=await page.request.get("/api/teacher/context");
  expect(teacher.status()).toBe(200);
  const teacherId=(await teacher.json()).teacherId as string;
  const checkAuthEmailLanguage=async(locale:"en"|"he"|"ru")=>{
    const {data,error}=await admin.auth.admin.getUserById(teacherId);
    expect(error).toBeNull();
    expect(data.user?.user_metadata?.preferred_locale).toBe(locale);
  };
  const readWorkplaceContracts=async()=>{
    const result=await call("ccp_workplaces_list",{});
    expect(result.error).toBeUndefined();
    return (result.data as Array<{
      id:string;timezone:string;currency:string;locale:string;
    }>).map(({id,timezone,currency,locale})=>({id,timezone,currency,locale}));
  };
  // A teacher's display language must not silently modify any workplace's
  // business locale, billing currency or timezone (including the default
  // workplace). Compare through the live authenticated MCP data service.
  const originalWorkplaces=await readWorkplaceContracts();
  expect(originalWorkplaces.length).toBeGreaterThan(0);
  try {
    const web = await page.request.put("/api/auth/update-profile", {
      data:{preferredLocale:"he"}
    });
    expect(web.status(),await web.text()).toBe(200);
    const read = await call("ccp_teacher_profile_get",{});
    expect(read.error).toBeUndefined();
    expect(read.data.preferredLocale).toBe("he");
    await checkAuthEmailLanguage("he");
    expect(read.data.email).toBeUndefined();
    const context = await call("ccp_teacher_context_get",{});
    expect(context.error).toBeUndefined();
    expect(context.data.preferredLocale).toBe("he");
    await page.goto("/account");
    await expect(page).toHaveTitle(/הגדרות חשבון/);
    await expect(page.locator("html")).toHaveAttribute("lang","he");
    await expect(page.locator("html")).toHaveAttribute("dir","rtl");
    await expect(page.getByLabel("שפת הממשק").first()).toHaveValue("he");
    await page.goto("/schedule");
    await expect(page).toHaveTitle(/לוח שיעורים/);
    await expect(page.getByRole("heading",{name:"לוח שיעורים"})).toBeVisible();
    await page.goto("/schedule#recurring-slots");
    await expect(page.getByRole("heading",{name:"שיעורים קבועים"})).toBeVisible();
    await page.goto("/schedule#makeup");
    await expect(page.getByRole("heading",{name:"זיכויי שיעורי השלמה"})).toBeVisible();
    await page.goto("/schedule#calendar");
    await page.getByRole("button",{name:"+ שיעור",exact:true}).click();
    await expect(page.locator(".cal-compose").getByRole("heading",{name:"שיעור",exact:true})).toBeAttached();
    await expect(page.locator(".cal-compose").getByRole("combobox",{name:"מקום עבודה",exact:true})).toBeVisible();
    await page.goto("/events");
    await expect(page.getByRole("heading",{name:"אירועי שחמט"})).toBeVisible();
    await page.goto("/contacts");
    await expect(page.locator("h1").first()).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    const familyOverflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    expect(familyOverflow,"Hebrew contacts list horizontal overflow").toBeLessThanOrEqual(2);
    await page.setViewportSize({width:1280,height:720});
    await page.goto("/students");
    const studentLink=page.locator('a[href^="/students/"]').first();
    await expect(studentLink).toBeVisible();
    await studentLink.click();
    await page.locator('a[data-view-id="student-ratings"]').click();
    const hebrewOnlineRatings=page.getByRole("region",{name:"היסטוריית דירוגי שחמט מקוונים",exact:true});
    await expect(hebrewOnlineRatings.getByRole("heading",{name:"דירוגים מקוונים לפי מקור וקצב משחק",exact:true})).toBeVisible();
    await page.locator('a[href="#student-progress"]').click();
    await expect(page.locator(".ccp-skill-panel").getByRole("heading",{name:"מיומנויות שחמט",exact:true})).toBeVisible();
    await expect(page.getByRole("heading",{name:"למידת שחמט"})).toBeVisible();
    await page.locator('a[href="#student-materials"]').click();
    await expect(page.getByRole("region",{name:"היסטוריית ראיות ללמידת חומרים",exact:true})).toBeVisible();
    await page.locator('a[href="#student-overview"]').click();
    await page.getByRole("button",{name:"עריכת פרופיל",exact:true}).click();
    await expect(page.getByText("מתאמן מאז",{exact:true})).toBeVisible();
    await page.keyboard.press("Escape");
    const mcp = await call("ccp_teacher_profile_update",{
      preferredLocale:"ru", confirmed:true
    });
    expect(mcp.error).toBeUndefined();
    expect(mcp.data.ok).toBe(true);
    await checkAuthEmailLanguage("ru");
    await page.goto("/account");
    await expect(page).toHaveTitle(/Настройки аккаунта/);
    await expect(page.locator("html")).toHaveAttribute("lang","ru");
    await expect(page.locator("html")).toHaveAttribute("dir","ltr");
    await expect(page.getByLabel("Язык интерфейса").first()).toHaveValue("ru");
    await page.goto("/schedule");
    await expect(page).toHaveTitle(/Расписание занятий/);
    await expect(page.getByRole("heading",{name:"Расписание занятий"})).toBeVisible();
    await page.goto("/schedule#recurring-slots");
    await expect(page.getByRole("heading",{name:"Повторяющиеся уроки"})).toBeVisible();
    await page.goto("/schedule#makeup");
    await expect(page.getByRole("heading",{name:"Кредиты на отработки"})).toBeVisible();
    await page.goto("/schedule#calendar");
    await page.goto("/events");
    await expect(page.getByRole("heading",{name:"Шахматные мероприятия"})).toBeVisible();
    await page.goto("/contacts");
    await expect(page.locator("h1").first()).toBeVisible();
    await page.goto("/students");
    const russianStudentLink=page.locator('a[href^="/students/"]').first();
    await expect(russianStudentLink).toBeVisible();
    await russianStudentLink.click();
    await page.locator('a[data-view-id="student-ratings"]').click();
    const russianOnlineRatings=page.getByRole("region",{name:"История шахматных онлайн-рейтингов",exact:true});
    await expect(russianOnlineRatings.getByRole("heading",{name:"Онлайн-рейтинги по источникам и контролю времени",exact:true})).toBeVisible();
    await page.locator('a[href="#student-progress"]').click();
    await expect(page.locator(".ccp-skill-panel").getByRole("heading",{name:"Шахматные навыки",exact:true})).toBeVisible();
    await expect(page.getByRole("heading",{name:"Изучение шахмат"})).toBeVisible();
    await page.locator('a[href="#student-materials"]').click();
    await expect(page.getByRole("region",{name:"История доказательств освоения материалов",exact:true})).toBeVisible();
    await page.locator('a[href="#student-overview"]').click();
    await page.getByRole("button",{name:"Редактировать профиль",exact:true}).click();
    await expect(page.getByText("Занимается с",{exact:true})).toBeVisible();
    await page.keyboard.press("Escape");
    const invalidWeb = await page.request.put("/api/auth/update-profile", {
      data:{preferredLocale:"unsupported"}
    });
    expect(invalidWeb.status()).toBe(400);
    const invalidMcp = await call("ccp_teacher_profile_update",{
      preferredLocale:"unsupported", confirmed:true
    });
    expect(invalidMcp.error?.code).toBe("VALIDATION_ERROR");
    const after = await call("ccp_teacher_profile_get",{});
    expect(after.data.preferredLocale).toBe("ru");
    expect(await readWorkplaceContracts()).toEqual(originalWorkplaces);
  } finally {
    const restore = await page.request.put("/api/auth/update-profile",{
      data:{preferredLocale:initial}
    });
    expect(restore.status(),await restore.text()).toBe(200);
    await checkAuthEmailLanguage(initial);
  }
});

test("anonymous locale cookie drives SSR document language and direction",async({browser})=>{
  const context = await browser.newContext({baseURL:"http://localhost:3000"});
  try {
    const reply = await context.request.post("/api/preferences/locale",{
      data:{locale:"he"}
    });
    expect(reply.status(),await reply.text()).toBe(200);
    const page = await context.newPage();
    await page.goto("/");
    await page.goto("/login");
    await expect(page).toHaveTitle(/כניסה/);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang","he");
    await expect(page.locator("html")).toHaveAttribute("dir","rtl");
    await expect(page.getByRole("heading",{name:"יותר זמן לאימון. פחות זמן לניהול."})).toBeVisible();
    const next = await context.request.post("/api/preferences/locale",{
      data:{locale:"ru"}
    });
    expect(next.status()).toBe(200);
    await page.reload();
    await page.goto("/login");
    await expect(page).toHaveTitle(/Вход/);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang","ru");
    await expect(page.locator("html")).toHaveAttribute("dir","ltr");
    await expect(page.getByRole("heading",{name:"Больше времени на шахматы. Меньше — на администрирование."})).toBeVisible();
    const invalid=await context.request.post("/api/preferences/locale",{
      data:{locale:"fr"}
    });
    expect(invalid.status()).toBe(400);
  } finally {await context.close();}
});

test("RTL mobile login and landing have no horizontal overflow",async({browser})=>{
  const context=await browser.newContext({baseURL:"http://localhost:3000",viewport:{width:390,height:844}});
  try{
    const response=await context.request.post("/api/preferences/locale",{data:{locale:"he"}});
    expect(response.status()).toBe(200);
    const page=await context.newPage();
    for(const path of ["/","/login"]){
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("dir","rtl");
      await expect(page.locator("html")).toHaveAttribute("lang","he");
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
      expect(overflow, "horizontal overflow at "+path).toBeLessThanOrEqual(2);
    }
    await expect(page.getByRole("button",{name:"כניסה"})).toBeVisible();
    await page.getByLabel("שפת הממשק").focus();
    await expect(page.getByLabel("שפת הממשק")).toBeFocused();
  }finally{await context.close();}
});

test("anonymous explicitly scoped portal renders English, Hebrew RTL, Russian without leaking other learners",async({page,request,browser})=>{
  const call=await delegatedTool(page,request);
  const student=await call("ccp_students_create",{
    name:"Portal language learner "+randomUUID(),idempotencyKey:randomUUID(),
  });
  expect(student.error).toBeUndefined();
  const studentId=student.data.entityId as string;
  const workplace=await call("ccp_workplaces_create",{
    name:"Localized portal classroom "+randomUUID(),timezone:"UTC",
    currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
  });
  expect(workplace.error).toBeUndefined();
  const workplaceId=workplace.data.entityId as string;
  const enrolled=await call("ccp_workplaces_enroll",{
    workplaceId,studentId,idempotencyKey:randomUUID(),
  });
  expect(enrolled.error).toBeUndefined();
  const scopedContactName="Portal locale parent "+randomUUID();
  const contact=await call("ccp_contacts_create",{
    displayName:scopedContactName,
    idempotencyKey:randomUUID(),confirmed:true,
  });
  expect(contact.error).toBeUndefined();
  const linked=await call("ccp_student_contacts_link",{
    studentId,contactId:contact.data.id,relationshipLabel:"Parent",
    idempotencyKey:randomUUID(),confirmed:true,
  });
  expect(linked.error).toBeUndefined();
  const grant=await call("ccp_portal_grants_create",{
    studentId,contactId:contact.data.id,workplaceId,
    permissions:["calendar"],expiresAt:new Date(Date.now()+20*86400000).toISOString(),
    idempotencyKey:randomUUID(),confirmed:true,
  });
  expect(grant.error).toBeUndefined();
  const issued=await page.request.post("/api/portal-grants/"+grant.data.id+"/issue",{
    headers:{origin:"http://localhost:3000"},
    data:{expectedRevision:1,confirmed:true},
  });
  expect(issued.status(),await issued.text()).toBe(200);
  const pathname=new URL((await issued.json()).url).pathname;
  const context=await browser.newContext({
    baseURL:"http://localhost:3000",viewport:{width:390,height:844},
  });
  try{
    const guest=await context.newPage();
    for(const [locale,dir,heading] of [
      ["en","ltr","Upcoming Lessons"],
      ["he","rtl","שיעורים קרובים"],
      ["ru","ltr","Предстоящие уроки"]
    ] as const){
      const setting=await context.request.post("/api/preferences/locale",{data:{locale}});
      expect(setting.status(),await setting.text()).toBe(200);
      const response=await guest.goto(pathname);
      expect(response?.status()).toBe(200);
      await expect(guest.locator("html")).toHaveAttribute("lang",locale);
      await expect(guest.locator("html")).toHaveAttribute("dir",dir);
      await expect(guest.getByRole("heading",{name:heading})).toBeVisible();
      const over=await guest.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
      expect(over,locale+" portal horizontal overflow").toBeLessThanOrEqual(2);
      expect(await guest.locator("body").innerText()).toContain("Portal locale parent");
    }
    await expect(guest.getByLabel("Язык интерфейса")).toHaveValue("ru");
    // Streaming Next.js notFound may carry HTTP 200, but must not expose the
    // actual grant subject. The non-streamed guest API must reject the token.
    const invalid=await context.request.get("/portal/dev-portal-jordan");
    expect(await invalid.text()).not.toContain(scopedContactName);
    expect((await context.request.get("/api/portal/dev-portal-jordan/calendar")).status()).toBe(404);
  }finally{await context.close();}
});

test("anonymous public try, hosting, password recovery and missing-page texts follow en/he/ru",async({browser})=>{
  const context=await browser.newContext({baseURL:"http://localhost:3000",viewport:{width:390,height:844}});
  try{
    const page=await context.newPage();
    const cases=[
      {locale:"en",dir:"ltr",tryTitle:"Try ChessCoachPal",
        hostingTitle:"ChessCoachPal service and access",resetIntro:"Choose a new password",
        missingTitle:"Page not found"},
      {locale:"he",dir:"rtl",tryTitle:"התנסות ב-ChessCoachPal",
        hostingTitle:"השירות והגישה ל-ChessCoachPal",resetIntro:"בחרו סיסמה חדשה",
        missingTitle:"הדף לא נמצא"},
      {locale:"ru",dir:"ltr",tryTitle:"Попробовать ChessCoachPal",
        hostingTitle:"Сервис ChessCoachPal и доступ к нему",resetIntro:"Выберите новый пароль",
        missingTitle:"Страница не найдена"}
    ] as const;
    for(const row of cases){
      const response=await context.request.post("/api/preferences/locale",{data:{locale:row.locale}});
      expect(response.status(),await response.text()).toBe(200);
      const pages=[
        ["/try",row.tryTitle],
        ["/hosting",row.hostingTitle],
        ["/reset-password",row.resetIntro],
        ["/missing-coach-page-unknown",row.missingTitle]
      ] as const;
      for(const [route,heading] of pages){
        await page.goto(route);
        await expect(page.locator("html")).toHaveAttribute("lang",row.locale);
        await expect(page.locator("html")).toHaveAttribute("dir",row.dir);
        await expect(page.getByText(heading,{exact:true}).first()).toBeVisible();
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
        expect(overflow,row.locale+" "+route+" 390px horizontal overflow").toBeLessThanOrEqual(2);
      }
    }
  }finally{await context.close();}
});

test("PARITY: contact communication locale round-trips website/MCP independently of teacher UI",async({page,request})=>{
  const call=await delegatedTool(page,request);
  const initialTeacher=await call("ccp_teacher_profile_get",{});
  expect(initialTeacher.error).toBeUndefined();
  const initialLocale=initialTeacher.data.preferredLocale;
  const created=await call("ccp_contacts_create",{
    displayName:"Localized contact "+randomUUID(),preferredLocale:"he",
    idempotencyKey:randomUUID(),confirmed:true,
  });
  expect(created.error).toBeUndefined();
  const contactId=created.data.id as string;
  const readWebsite=async()=>{
    const res=await page.request.get("/api/contacts/"+contactId);
    expect(res.status(),await res.text()).toBe(200);
    return await res.json() as {preferredLocale:string|null;revision:number};
  };
  expect((await readWebsite()).preferredLocale).toBe("he");
  const safe=await call("ccp_contacts_detail",{contactId});
  expect(safe.error).toBeUndefined();
  expect(safe.data.preferredLocale).toBeUndefined();
  expect(safe.data.email).toBeUndefined();
  const fromWebsite=await page.request.patch("/api/contacts/"+contactId,{
    data:{preferredLocale:"ru",expectedRevision:1,idempotencyKey:randomUUID()},
  });
  expect(fromWebsite.status(),await fromWebsite.text()).toBe(200);
  const fromMcp=await call("ccp_contacts_detail",{
    contactId,includeDetails:true,confirmed:true,
  });
  expect(fromMcp.data.preferredLocale).toBe("ru");
  const invalid=await page.request.patch("/api/contacts/"+contactId,{
    data:{preferredLocale:"de",expectedRevision:2,idempotencyKey:randomUUID()},
  });
  expect(invalid.status()).toBe(400);
  const modelInvalid=await call("ccp_contacts_update",{
    contactId,preferredLocale:"de",expectedRevision:2,
    idempotencyKey:randomUUID(),confirmed:true,
  });
  expect(modelInvalid.error?.code).toBe("VALIDATION_ERROR");
  expect((await readWebsite()).preferredLocale).toBe("ru");
  const cleared=await call("ccp_contacts_update",{
    contactId,preferredLocale:null,expectedRevision:2,
    idempotencyKey:randomUUID(),confirmed:true,
  });
  expect(cleared.error).toBeUndefined();
  expect((await readWebsite()).preferredLocale).toBeNull();
  const afterTeacher=await call("ccp_teacher_profile_get",{});
  expect(afterTeacher.data.preferredLocale).toBe(initialLocale);
});

test("LANGUAGE: changing interface language in one authenticated tab reloads another tab with the same SSR direction",async({page})=>{
  const {signInAsTeacher}=await import("./helpers/auth");
  await signInAsTeacher(page);
  const profile=await page.request.get("/api/teacher/context");
  expect(profile.status()).toBe(200);
  const original=(await profile.json()).preferredLocale as "en"|"he"|"ru";
  const alternate=original==="he"?"ru":"he";
  const direction=alternate==="he"?"rtl":"ltr";
  const second=await page.context().newPage();
  try{
    await page.goto("/account");
    await second.goto("/account");
    await page.locator("#account-language").selectOption(alternate);
    await expect(page.locator("html")).toHaveAttribute("lang",alternate);
    await expect(second.locator("html")).toHaveAttribute("lang",alternate);
    await expect(second.locator("html")).toHaveAttribute("dir",direction);
    await expect(second.locator("#account-language")).toHaveValue(alternate);
  }finally{
    const restored=await page.request.put("/api/auth/update-profile",{
      data:{preferredLocale:original},
    });
    expect(restored.status(),await restored.text()).toBe(200);
    // The test's Playwright context owns both pages and closes them at teardown.
    // Avoid a separate page-close wait after the assertions and restore complete.
  }
});

test("RTL: account theme switch thumb stays within its track in both states",async({page})=>{
  const {signInAsTeacher}=await import("./helpers/auth");
  await signInAsTeacher(page);
  const original=(await (await page.request.get("/api/teacher/context")).json())
    .preferredLocale as "en"|"he"|"ru";
  try{
    const response=await page.request.put("/api/auth/update-profile",{
      data:{preferredLocale:"he"},
    });
    expect(response.status()).toBe(200);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/dashboard");
    await page.getByRole("button",{name:"תפריט חשבון"}).click();
    const toggle=page.getByRole("switch");
    await expect(toggle).toBeVisible();
    const assertInside=async()=>{
      const control=page.locator('.ccp-theme-control [data-part="control"]');
      const track=await control.boundingBox();
      const thumb=await control.locator('[data-part="thumb"]').boundingBox();
      expect(track).not.toBeNull();expect(thumb).not.toBeNull();
      expect(thumb!.x, "thumb must not leave the track on the left")
        .toBeGreaterThanOrEqual(track!.x-1);
      expect(thumb!.x+thumb!.width, "thumb must not leave the track on the right")
        .toBeLessThanOrEqual(track!.x+track!.width+1);
    };
    const before=await toggle.getAttribute("aria-checked");
    await assertInside();
    await page.locator(".ccp-theme-control").click();
    await expect(toggle).toHaveAttribute("aria-checked",before==="true"?"false":"true");
    await page.waitForTimeout(230); // CSS transition must complete before geometry assertion.
    await assertInside();
    await page.locator(".ccp-theme-control").click();
    await expect(toggle).toHaveAttribute("aria-checked",before!);
  }finally{
    const restored=await page.request.put("/api/auth/update-profile",{
      data:{preferredLocale:original},
    });
    expect(restored.status(),await restored.text()).toBe(200);
  }
});
