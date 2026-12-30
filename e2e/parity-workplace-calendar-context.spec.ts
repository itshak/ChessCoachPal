import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";
import {createNativeLesson} from "./helpers/native-lesson";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {reviewedKey} from "./helpers/native-invoice";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";
import {addDays,formatLessonDate,startOfWeek,toLocalDateString,zonedTimeToUtc} from "../lib/schedule";

test("PARITY: calendar venue context sets local defaults, preserves snapshot dates and shares confirmed creation with MCP",async({page,request})=>{
 test.setTimeout(90000);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
  auth:{persistSession:false,autoRefreshToken:false},
 });
 const email="calendar-context-"+randomUUID()+"@example.com",password="SyntheticCalendarContext-123!";
 const identity=await admin.auth.admin.createUser({email,password,email_confirm:true});
 expect(identity.error).toBeNull();
 const teacherId=identity.data.user!.id,teacherTimezone="Etc/GMT+12",venueTimezone="Pacific/Kiritimati";
 try{
  expect((await admin.from("teachers").insert({id:teacherId,email,display_name:"Synthetic local calendar coach",
   onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
  expect((await admin.from("teacher_settings").upsert({teacher_id:teacherId,timezone:teacherTimezone,
   teacher_cancel_earns_makeup:true})).error).toBeNull();
  await configureSyntheticStudentCapacity(admin,teacherId,5,2);
  const call=await delegatedTool(page,request,"coach:read coach:write",{email,password});
  const venue=await call("ccp_workplaces_create",{name:"Synthetic Date Line School "+randomUUID(),timezone:"UTC",
   currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID()});
  expect(venue.error).toBeUndefined();
  const workplaceId=venue.data.entityId as string;
  const learnerName="Synthetic venue learner "+randomUUID();
  const learner=await call("ccp_students_create",{name:learnerName,idempotencyKey:randomUUID()});
  expect(learner.error).toBeUndefined();
  const studentId=learner.data.entityId as string;
  expect((await admin.from("workplace_enrollments").insert({
   teacher_id:teacherId,workplace_id:workplaceId,student_id:studentId,starts_on:"2020-01-01",source:"manual",
  })).error).toBeNull();
  const now=new Date(),venueToday=toLocalDateString(now,venueTimezone),personalToday=toLocalDateString(now,teacherTimezone);
  expect(venueToday).not.toBe(personalToday);

  const legacyInstant="2063-01-10T21:15:00Z",missedInstant="2022-02-03T23:30:00Z";
  // Create lessons while the workplace uses UTC, then change its current
  // calendar. Historical session dates remain frozen without direct DML.
  const frozen=await createNativeLesson(call,{workplaceId,studentId,startsAt:legacyInstant,title:"Synthetic frozen lesson",durationMinutes:45});
  const missed=await createNativeLesson(call,{workplaceId,studentId,startsAt:missedInstant,title:"Synthetic cancelled lesson",durationMinutes:45});
  const snapshotId=frozen.id,missedId=missed.id;
  const revision=await admin.from("workplaces").select("updated_at").eq("teacher_id",teacherId).eq("id",workplaceId).single();
  expect(revision.error).toBeNull();
  expect((await call("ccp_workplaces_update",{workplaceId,timezone:venueTimezone,expectedUpdatedAt:revision.data!.updated_at,idempotencyKey:randomUUID()})).error).toBeUndefined();
  const eventName="Synthetic selected event "+randomUUID();
  expect((await admin.from("events").insert({teacher_id:teacherId,workplace_id:workplaceId,
   starts_at:legacyInstant,title:eventName})).error).toBeNull();
  const attendance=await call("ccp_sessions_cancel",{sessionId:missedId,expectedUpdatedAt:missed.updated_at,
   changes:{status:"cancelled",instructorOutcome:"not_performed",instructorOutcomeNote:"Synthetic cancellation"},
   attendance:[{studentId,status:"teacher_cancelled",noticeAt:null,note:"Synthetic cancellation",
    cancelReason:"Synthetic teacher cancellation",expectedUpdatedAt:null}],...reviewedKey()});
  expect(attendance.error).toBeUndefined();
  const credits=await call("ccp_canonical_makeup_credits_list",{});
  expect(credits.error).toBeUndefined();
  expect(credits.data.credits).toEqual([expect.objectContaining({sourceSessionId:missedId,sourceTimezone:"UTC"})]);
  const creditHTTP=await page.request.get("/api/coaching/calendar/makeup-credits");
  expect(creditHTTP.status(),await creditHTTP.text()).toBe(200);
  expect(await creditHTTP.json()).toEqual(credits.data);

  await page.goto("/schedule");
  const expectDateMarkers=async(today:string,selected:string)=>{
   const current=page.locator('.coach-day[aria-current="date"]');
   const marker=page.locator('.coach-day time[data-today="true"]');
   await expect(current.locator("time")).toHaveAttribute("datetime",selected);
   await expect(marker).toHaveAttribute("datetime",today);
   await expect(marker.locator("strong")).toBeVisible();
   expect(await marker.locator("strong").evaluate(el=>{
    const dot=getComputedStyle(el,"::after");
    return dot.content!=="none"&&parseFloat(dot.width)>0&&parseFloat(dot.height)>0;
   })).toBe(true);
   if(today!==selected){
    const todayLink=page.locator('.coach-day:has(time[data-today="true"])');
    await expect(todayLink).not.toHaveAttribute("aria-current","date");
    const fill=await current.evaluate(el=>getComputedStyle(el).backgroundColor);
    await expect(todayLink).not.toHaveCSS("background-color",fill);
   }
  };
  await expectDateMarkers(personalToday,personalToday);
  await page.getByRole("button",{name:"+ Lesson",exact:true}).click();
  const heading=page.getByRole("heading",{name:"Lesson",exact:true});
  await expect(heading).toBeVisible();
  const draft=page.locator(".cal-compose");
  const fields={
   venue:draft.getByRole("combobox",{name:"Workplace",exact:true}),
   date:draft.locator('input[type="date"]'),
   time:draft.locator('input[type="time"]'),
   student:draft.getByRole("button",{name:learnerName,exact:true}),
  };
  await expect(fields.venue).toHaveValue("");
  await expect(fields.date).toHaveValue(personalToday);
  await fields.venue.selectOption(workplaceId);
  await expect(fields.date).toHaveValue(venueToday);
  const custom=addDays(venueToday,7);
  await fields.date.fill(custom);
  await fields.venue.selectOption("");
  await expect(fields.date).toHaveValue(custom);
  await page.getByRole("button",{name:"+ Lesson",exact:true}).click();

  expect((await call("ccp_workplace_context_set",{selectedWorkplaceId:workplaceId,expectedSelectedWorkplaceId:null,confirmed:true})).error)
   .toBeUndefined();
  await page.goto("/schedule?week=2063-01-10");
  await expect(page.locator('[data-calendar-date="2063-01-11"]').getByRole("link",{name:new RegExp(eventName)})).toBeVisible();
  await expect(page.locator('[data-calendar-date="2063-01-10"]').getByText(learnerName,{exact:true})).toBeVisible();
  await page.locator(".ccp-calendar-controls").getByRole("link",{name:"Today",exact:true}).click();
  await expectDateMarkers(venueToday,venueToday);
  const start=startOfWeek(venueToday),end=addDays(start,6);
  // The compact visual range must retain the complete civil dates in its
  // accessible name/title, including both years for a cross-year week.
  const localizedWeek=await page.evaluate(({start,end})=>{
   const a=new Date(start+"T12:00Z"),b=new Date(end+"T12:00Z"),locale=document.documentElement.lang;
   const short=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",timeZone:"UTC"});
   const full=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
   return {compact:a.getUTCFullYear()===b.getUTCFullYear()?short.formatRange(a,b):short.format(a)+" – "+short.format(b),full:full.formatRange(a,b)};
  },{start,end});
  const dateControl=page.locator(".ccp-calendar-controls .coach-pick");
  await expect(dateControl.getByText(localizedWeek.compact,{exact:true})).toBeVisible();
  const normalize=(value:string)=>value.replace(/\s+/g," ").trim();
  expect(normalize(await dateControl.getAttribute("title")??"")).toBe(normalize(localizedWeek.full));
  await expect(dateControl).toHaveAccessibleName(new RegExp(": "+normalize(localizedWeek.full).replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"$"));
  await expect(page.locator('[data-calendar-date="'+start+'"]')).toHaveCount(1);
  await expect(page.locator('[data-calendar-date="'+end+'"]')).toHaveCount(1);
  await expect(page.getByRole("link",{name:"Teacher settings"})).toBeVisible();

  const otherDay=venueToday===start?end:start;
  await page.goto("/schedule?week="+otherDay+"&view=week");
  await expectDateMarkers(venueToday,otherDay);
  await page.goto("/schedule#recurring-slots");
  await page.getByRole("button",{name:"Add weekly slot"}).click();
  await expect(page.getByLabel("Starts on",{exact:true})).toHaveValue(venueToday);
  await expect(page.locator("label").filter({hasText:"Weekday"}).locator("select")).toHaveValue(String(new Date(venueToday+"T12:00:00Z").getUTCDay()));
  // Close the recurring draft before opening a private draft; neither is saved.
  await page.goto("/schedule#makeup");
  await expect(page.getByText(formatLessonDate(missedInstant,"UTC","short"),{exact:false})).toBeVisible();
  await page.getByRole("button",{name:"Book make-up"}).click();
  const makeup=page.getByRole("heading",{name:/Make-up lesson for/}).locator("..");
  await expect(makeup.getByText(/Teaching workplace:/)).toContainText(venueTimezone);
  await expect(makeup.getByText(/Teaching workplace:/)).toContainText("Synthetic Date Line School");
  await expect(makeup.locator('input[type="date"]')).toHaveValue(venueToday);
  await makeup.getByRole("button",{name:"Cancel",exact:true}).click();
  await page.goto("/schedule#calendar");
  await page.getByRole("button",{name:"+ Lesson",exact:true}).click();
  await expect(fields.venue).toHaveValue(workplaceId);
  await expect(fields.date).toHaveValue(venueToday);
  const before=await admin.from("teaching_sessions").select("id",{count:"exact",head:true}).eq("teacher_id",teacherId);
  expect(before.error).toBeNull();expect(before.count).toBe(2);

  const date=addDays(venueToday,1),time="10:15";
  await draft.getByLabel("Search learners").fill(learnerName);
  await fields.student.click();
  await fields.date.fill(date);await fields.time.fill(time);
  const awaited=page.waitForResponse(r=>r.url().endsWith("/api/coaching/occurrence-rosters")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Create session",exact:true}).click();
  const result=await awaited;
  expect(result.ok(),await result.text()).toBe(true);
  const requestBody=result.request().postDataJSON().input;
  expect(requestBody).toMatchObject({studentIds:[studentId],workplaceId,date,time});
  const website=await result.json();
  const replay=await call("ccp_occurrence_create",{...requestBody,confirmed:true});
  expect(replay.error).toBeUndefined();
  expect(replay.data).toEqual({...website,replayed:true});
  expect(replay.data.session).toMatchObject({id:website.session.id,workplace_id:workplaceId});
  expect(new Date(replay.data.session.starts_at).toISOString()).toBe(zonedTimeToUtc(date,time,venueTimezone).toISOString());
  const after=await admin.from("teaching_sessions").select("id,local_timezone").eq("teacher_id",teacherId);
  expect(after.error).toBeNull();expect(after.data).toHaveLength(3);
  expect(after.data?.find(row=>row.id===snapshotId)?.local_timezone).toBe("UTC");
  // Booking a replacement uses the current venue clock, not the missed
  // lesson's immutable UTC snapshot. Retry the exact browser command via MCP.
  // Use the in-app tab after the post-create refresh. The first visit above
  // already covers loading a direct fragment from outside this workspace.
  await page.locator('a[data-view-id="makeup"]').click();
  await expect(page).toHaveURL(/#makeup$/);
  await page.locator("#makeup").getByRole("button",{name:"Book make-up"}).click();
  const replacement=page.getByRole("heading",{name:/Make-up lesson for/}).locator("..");
  const replacementDate=addDays(venueToday,2),replacementTime="10:45";
  await replacement.locator('input[type="date"]').fill(replacementDate);
  await replacement.locator('input[type="time"]').fill(replacementTime);
  await replacement.getByLabel("Duration policy",{exact:true}).selectOption("inherit");
  await expect(replacement.getByLabel("Minutes",{exact:true})).toHaveCount(0);
  await replacement.getByLabel("Duration policy",{exact:true}).selectOption("unspecified");
  await expect(replacement.getByLabel("Minutes",{exact:true})).toHaveCount(0);
  await replacement.getByLabel("Duration policy",{exact:true}).selectOption("specified");
  await replacement.getByLabel("Minutes",{exact:true}).fill("10");
  await expect(replacement.getByRole("button",{name:"Confirm make-up",exact:true})).toBeDisabled();
  await replacement.getByLabel("Minutes",{exact:true}).fill("75");
  await replacement.getByLabel("Location type",{exact:true}).selectOption("online");
  await replacement.getByLabel("Location label",{exact:true}).fill("Synthetic online make-up");
  await replacement.getByLabel("Online platform",{exact:true}).fill("Synthetic video");
  const booked=page.waitForResponse(r=>r.url().endsWith("/api/coaching/makeup.create")&&r.request().method()==="POST");
  await replacement.getByRole("button",{name:"Confirm make-up",exact:true}).click();
  const booking=await booked;
  expect(booking.ok(),await booking.text()).toBe(true);
  const bookingInput=booking.request().postDataJSON(),bookingReceipt=await booking.json();
  expect(bookingInput.startsAt).toBe(zonedTimeToUtc(replacementDate,replacementTime,venueTimezone).toISOString());
  expect(bookingInput).toMatchObject({durationResolution:"specified",durationMinutes:75,
   location:{kind:"online",delivery_mode:"video",label:"Synthetic online make-up",address:null,remote_platform:"Synthetic video",meeting_url:null}});
  expect(bookingReceipt.session).toMatchObject({workplace_id:workplaceId,local_timezone:venueTimezone,makeup_for_session_id:missedId,
   duration_minutes:75,planned_location:bookingInput.location});
  const replacementRead=await admin.from("teaching_sessions").select("duration_minutes,planned_location,makeup_for_session_id")
   .eq("teacher_id",teacherId).eq("id",bookingReceipt.session.id).single();
  expect(replacementRead.error).toBeNull();
  expect(replacementRead.data).toEqual({duration_minutes:75,planned_location:bookingInput.location,makeup_for_session_id:missedId});
  const bookingReplay=await call("ccp_coaching_create_makeup",bookingInput);
  expect(bookingReplay.error,JSON.stringify(bookingReplay.error)).toBeUndefined();
  expect(bookingReplay.data).toEqual({...bookingReceipt,replayed:true});
  expect((await call("ccp_canonical_makeup_credits_list",{})).data.credits).toEqual([]);
 }finally{
  await eraseNativeSeriesFixture(admin,url,teacherId,email,password);
 }
});
