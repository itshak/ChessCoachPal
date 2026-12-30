import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";

test("PARITY:PARITY-daily-canonical-upcoming",async({page,request,baseURL},testInfo)=>{
  const origin=new URL(baseURL!).origin;
  test.setTimeout(240_000);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const options={auth:{persistSession:false,autoRefreshToken:false}};
  const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
  const identities:{id:string;email:string}[]=[];
  const password="SyntheticDailyQueue456!";
  async function teacher(){
    const email="daily-coaching-"+randomUUID()+"@example.invalid";
    const user=await admin.auth.admin.createUser({email,password,email_confirm:true});
    expect(user.error).toBeNull();
    const id=user.data.user!.id;
    identities.push({id,email});
    expect((await admin.from("teachers").insert({id,email,display_name:"Coaching today fixture",
      preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
    return {id,email};
  }
  async function row(table:string,values:Record<string,unknown>){
    const result=await admin.from(table).insert(values).select("id").single();
    expect(result.error,table+" fixture: "+String(values.title??values.name??"")).toBeNull();
    return result.data!.id as string;
  }
  try{
    const owner=await teacher(),foreign=await teacher(),teacher_id=owner.id;
    const zone="America/New_York";
    const place=(teacher_id:string,name:string,timezone:string)=>row("workplaces",{
      teacher_id,name,kind:"professional",timezone,currency:"USD",locale:"en",policy:{},
    });
    const a=await place(owner.id,"School",zone), b=await place(owner.id,"Other school","UTC");
    const x=await place(foreign.id,"Foreign school","UTC");
    expect((await admin.from("teacher_settings").upsert({teacher_id,timezone:"UTC"})).error).toBeNull();
    const classGroup=(teacher_id:string,workplace_id:string,name:string)=>row("class_groups",{teacher_id,workplace_id,name});
    const group=await classGroup(owner.id,a,"Daily group"), otherGroup=await classGroup(owner.id,b,"Other group");
    const foreignGroup=await classGroup(foreign.id,x,"Foreign group");
    // A future 23-hour New York date ensures there is no UTC/24-hour assumption.
    const year=new Date().getUTCFullYear()+1;
    const sunday=8+(7-new Date(Date.UTC(year,2,1)).getUTCDay())%7;
    const date=year+"-03-"+String(sunday).padStart(2,"0");
    const tomorrow=year+"-03-"+String(sunday+1).padStart(2,"0");
    const prefix="Daily queue ";
    // Protected session tables are written only through signed owner commands.
    const signedOwners=new Map<string,typeof admin>();
    for(const identity of [owner,foreign]){
      const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
      expect((await db.auth.signInWithPassword({email:identity.email,password})).error).toBeNull();
      signedOwners.set(identity.id,db);
    }
    const cancellationStudent=await row("students",{teacher_id,name:"Synthetic cancellation participant"});
    expect((await admin.from("workplace_enrollments").insert({teacher_id,workplace_id:a,student_id:cancellationStudent,starts_on:new Date(Date.now()-2*86400000).toISOString().slice(0,10),source:"manual"})).error).toBeNull();
    const membershipKey=randomUUID();
    expect((await signedOwners.get(teacher_id)!.rpc("agent_coaching_mutate",{p_operation:"groups.enroll",
      p_payload:{groupId:group,studentId:cancellationStudent,startsOn:new Date(Date.now()-2*86400000).toISOString().slice(0,10),endsOn:null,confirmed:true,idempotencyKey:membershipKey},
      p_expected_updated_at:null,p_idempotency_key:membershipKey,p_client_id:"synthetic-daily-coaching"})).error).toBeNull();
    type FixtureScope={teacher_id?:string;workplace_id?:string;group_id?:string|null;student_id?:string;duration_minutes?:number;status?:"scheduled"|"cancelled"};
    const lesson=async(title:string,starts_at:string,opts:FixtureScope={})=>{
      const db=signedOwners.get(opts.teacher_id??teacher_id)!;
      const created=await db.rpc("ccp_coaching_create_session",{
        p_workplace:opts.workplace_id??a,p_student:opts.student_id??null,
        p_group:opts.group_id===undefined?group:opts.group_id,p_ad_hoc:null,p_start:starts_at,
        p_title:prefix+title,p_location:null,p_duration_resolution:"specified",
        p_duration:opts.duration_minutes??45,p_request:randomUUID(),p_confirmed:true,
      });
      expect(created.error,title).toBeNull();
      const session=created.data.session;
      if(opts.status==="cancelled"){
        const cancelled=await db.rpc("ccp_coaching_commit_lesson_observations",{
          p_session:session.id,p_expected_revision:session.updated_at,p_changes:{status:"cancelled"},
          p_attendance:[{studentId:cancellationStudent,expectedUpdatedAt:null,status:"teacher_cancelled",note:"Synthetic cancellation",cancelReason:"Synthetic fixture cancellation"}],
          p_request:randomUUID(),p_confirmed:true,
        });
        expect(cancelled.error,title).toBeNull();
      }
      return session.id as string;
    };
    const earliest=await lesson("before midnight",date+"T04:00:00Z");
    const first=await lesson("first local instant",date+"T05:00:00Z");
    const middle1=await lesson("first morning",date+"T09:00:00Z");
    const middle2=await lesson("second morning",date+"T10:00:00Z");
    const last=await lesson("last local hour",tomorrow+"T03:00:00Z");
    await lesson("next midnight",tomorrow+"T04:00:00Z");
    await lesson("canceled",date+"T11:00:00Z",{status:"cancelled"});
    const oldInstant=new Date(Date.now()-86400000).toISOString();
    const old=await lesson("old start",oldInstant);
    const other=await lesson("other school",date+"T12:00:00Z",{workplace_id:b,group_id:otherGroup});
    const foreignId=await lesson("foreign",date+"T12:30:00Z",{teacher_id:foreign.id,workplace_id:x,group_id:foreignGroup});
    const tool=await delegatedTool(page,request,"coach:read coach:write",{email:owner.email,password});
    const properties=(await tool.listTools()).find(t=>t.name==="ccp_dashboard_summary")?.inputSchema?.properties;
    expect(properties).toHaveProperty("date");
    expect(properties).toHaveProperty("upcomingAfter");
    expect((await tool("ccp_workplace_context_set",{
      selectedWorkplaceId:a,expectedSelectedWorkplaceId:null,confirmed:true,
    })).error).toBeUndefined();
    // Prove the exact next read does not depend on the descending 100-row
    // discovery cap or the first six future records of arbitrary status.
    for(let i=0;i<7;i++)await lesson("earlier cancelled "+i,new Date(Date.parse(date+"T04:00:00Z")-(i+1)*86400000).toISOString(),{duration_minutes:20,status:"cancelled"});
    for(let i=0;i<101;i++)await lesson("later "+i,new Date(Date.parse(date+"T04:00:00Z")+(i+50)*86400000).toISOString(),{duration_minutes:20});
    const api="/api/dashboard/summary";
    const read=async(query:string,args:Record<string,unknown>)=>{
      const response=await page.request.get(api+query);
      expect(response.status(),await response.text()).toBe(200);
      const web=await response.json();
      expect(await tool("ccp_dashboard_summary",args)).toMatchObject({data:web});
      return web;
    };
    const ids=(v:{daily:{sessions:{id:string}[]}})=>v.daily.sessions.map(r=>r.id);
    const legacy=await read("",{});
    expect(Object.keys(legacy).sort()).toEqual([
      "groupCount","scopedWorkplaceCount","sessionsThisWeek","studentCount","workplaceCount","workplaceId",
    ]);
    const web=await read("?date="+date,{date});
    expect(web.daily).toMatchObject({date,timeZone:zone,limit:24,truncated:false});
    expect(web.nextScheduled).toMatchObject({status:"ready",lesson:{id:earliest,workplace_id:a}});
    expect(ids(web)).toEqual([first,middle1,middle2,last]);
    for(const result of web.daily.sessions){
      expect(Object.keys(result).sort()).toEqual(["duration_minutes","id","starts_at","title","workplace_id"]);
      expect(result.duration_minutes).toBe(45);
    }
    const all=await read("?workplaceId=all&date="+date,{workplaceId:null,date});
    expect(all.daily.timeZone).toBe("UTC");
    expect(ids(all)).toContain(other);
    expect(ids(all)).not.toContain(last);
    expect(ids(all)).not.toContain(foreignId);
    const otherScope=await read("?workplaceId="+b+"&date="+date,{workplaceId:b,date});
    expect(ids(otherScope)).toEqual([other]);
    expect(otherScope.nextScheduled).toMatchObject({status:"ready",lesson:{id:other}});
    const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
    const oldDate=fmt.format(new Date(oldInstant));
    expect(ids(await read("?date="+oldDate,{date:oldDate}))).not.toContain(old);
    expect((await page.request.get(api+"?workplaceId="+x+"&date="+date)).status()).toBe(404);
    expect((await tool("ccp_dashboard_summary",{workplaceId:x,date})).error?.code).toBe("WORKPLACE_NOT_FOUND");
    const invalid=year+"-02-30";
    expect((await page.request.get(api+"?date="+invalid)).status()).toBe(400);
    expect((await tool("ccp_dashboard_summary",{date:invalid})).error?.code).toBe("VALIDATION_ERROR");
    expect((await page.request.get(api+"?date="+date+"&date="+tomorrow)).status()).toBe(400);
    await page.goto("/dashboard");
    const queue=page.getByRole("region",{name:"Coaching today"});
    await expect(queue.getByLabel("Coaching date")).toHaveValue(fmt.format(new Date()));
    const agenda=page.locator("[data-home-agenda]");
    await expect(agenda.locator('[data-next-lesson="true"]')).toContainText(prefix+"before midnight");
    await expect(agenda.getByText("Next lesson",{exact:true})).toBeVisible();
    await expect(agenda.locator("[data-agenda-date]")).toHaveCount(0);
    await expect(agenda.getByText(prefix+"canceled",{exact:true})).toHaveCount(0);
    await expect(agenda.getByText(prefix+"other school",{exact:true})).toHaveCount(0);
    await page.screenshot({path:testInfo.outputPath("adaptive-home-desktop.png"),fullPage:true});
    const homeViewport=page.viewportSize();
    await page.setViewportSize({width:390,height:844});
    await agenda.getByRole("link",{name:"Prepare "+prefix+"before midnight"}).click();
    const preparation=page.getByRole("region",{name:"Lesson preparation",exact:true});
    await expect(preparation).toBeVisible();
    await expect(preparation.getByRole("heading",{name:prefix+"before midnight",exact:true})).toBeVisible();
    await expect(preparation.getByRole("region",{name:"Students",exact:true})).toBeVisible();
    await expect(preparation.getByRole("region",{name:"Lesson plan",exact:true})).toBeVisible();
    await expect(queue).toBeHidden();
    await page.screenshot({path:testInfo.outputPath("adaptive-home-mobile-detail.png"),fullPage:true});
    await preparation.getByRole("link",{name:"Back",exact:true}).click();
    await expect(queue).toBeVisible();
    if(homeViewport)await page.setViewportSize(homeViewport);
    await queue.getByRole("button",{name:"Coaching date",exact:true}).click();
    await queue.getByLabel("Coaching date").fill(date);
    await queue.getByRole("button",{name:"Show lessons"}).click();
    await expect(page).toHaveURL(new RegExp("date="+date));
    const firstRow=queue.getByRole("listitem").filter({hasText:prefix+"first local instant"});
    await expect(firstRow.locator("time")).toHaveAttribute("datetime",web.daily.sessions[0].starts_at);
    await expect(queue.getByRole("listitem")).toHaveCount(4);
    await expect(queue.getByText(prefix+"canceled")).toHaveCount(0);
    await expect(queue.getByText(prefix+"other school")).toHaveCount(0);
    expect((await tool("ccp_workplace_context_get",{})).data.selectedWorkplaceId).toBe(a);

    await configureSyntheticStudentCapacity(admin,teacher_id,6,4);
    const pupil=await row("students",{teacher_id,name:"Daily schedule pupil"});
    expect((await tool("ccp_workplaces_enroll",{workplaceId:a,studentId:pupil,idempotencyKey:randomUUID()})).error)
      .toBeUndefined();
    const rule={workplaceId:a,studentId:pupil,groupId:null,from:date,to:date,weekday:0,localTime:"13:00",
      durationMinutes:30,durationResolution:"specified",location:null,idempotencyKey:randomUUID(),confirmed:true};
    const slotResult=await page.request.post("/api/coaching/calendar/slots",{headers:{origin},data:rule});
    expect(slotResult.status(),await slotResult.text()).toBe(200);
    const createdRule=await slotResult.json(),slotId=createdRule.series.id as string;
    expect((await tool("ccp_recurring_slots_create",rule)).data).toEqual({...createdRule,replayed:true});
    expect(ids(await read("?date="+date,{date}))).toEqual(ids(web));
    const before=await admin.from("teaching_sessions").select("id").eq("source_series_id",slotId);
    expect(before.error).toBeNull();
    expect(before.data).toEqual([]);
    const signed=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
    expect((await signed.auth.signInWithPassword({email:owner.email,password})).error).toBeNull();
    const previewInput={workplaceId:a,studentId:pupil,from:date,to:date};
    const projected=await page.request.post("/api/coaching/calendar.preview",{headers:{origin},data:previewInput});
    expect(projected.status(),await projected.text()).toBe(200);
    const forecast=await projected.json();
    expect(forecast.occurrences).toMatchObject([{seriesId:slotId,on:date,durationMinutes:30,projected:true}]);
    expect((await tool("ccp_coaching_preview_calendar",previewInput)).data).toEqual(forecast);
    const materialize={seriesId:slotId,on:date,expectedSlotRevision:createdRule.series.updated_at,idempotencyKey:randomUUID()};
    const materialized=await tool("ccp_coaching_materialize_occurrence",materialize);
    expect(materialized.error).toBeUndefined();
    const materializeReplay=await page.request.post("/api/coaching/series.materialize",{headers:{origin},data:materialize});
    expect(materializeReplay.status(),await materializeReplay.text()).toBe(200);
    expect(await materializeReplay.json()).toEqual({...materialized.data,replayed:true});
    const occurrence=await signed.from("teaching_sessions").select("id").eq("slot_id",slotId).single();
    expect(occurrence.error).toBeNull();
    expect(ids(await read("?date="+date,{date}))).toEqual([first,middle1,middle2,occurrence.data!.id,last]);
    expect((await signed.from("teaching_sessions").select("id").eq("slot_id",slotId)).data)
      .toEqual([{id:occurrence.data!.id}]);

    const originalViewport=page.viewportSize();
    await page.setViewportSize({width:1440,height:900});
    await page.goto("/schedule?week="+date+"&view=week");
    const attendanceButton=page.locator("#lesson-attendance-"+occurrence.data!.id);
    await expect(attendanceButton).toBeVisible();
    const weekUrl=page.url();
    const record=page.locator('[data-calendar-session="'+occurrence.data!.id+'"] > button').first();
    await record.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Recorded participants",{exact:false})).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("link",{name:"Daily schedule pupil",exact:true})).toBeVisible();
    expect(page.url()).toBe(weekUrl);
    await expect(page.locator(".ccp-calendar-list")).toHaveCSS("overflow-x","visible");
    await expect(record).toBeVisible();
    expect(await page.locator(".ccp-calendar-list").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({path:testInfo.outputPath("calendar-desktop.png"),fullPage:true});
    await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();
    await page.setViewportSize({width:820,height:1100});
    await record.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(record).toBeVisible();
    expect(await page.locator(".ccp-calendar-list").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({path:testInfo.outputPath("calendar-tablet.png"),fullPage:true});
    await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();
    await page.setViewportSize({width:390,height:844});
    await page.goto("/schedule?week="+date);
    const list=page.locator('.ccp-calendar-list[data-view="auto"]');
    await expect(list).toBeVisible();
    const mobileUrl=page.url();
    await record.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(list).toBeHidden();
    await expect(page).toHaveURL(new RegExp("#calendar-detail-"+occurrence.data!.id+"$"));
    await page.screenshot({path:testInfo.outputPath("calendar-mobile-detail.png"),fullPage:true});
    await page.goBack();
    await expect(list).toBeVisible();
    await expect(page).toHaveURL(mobileUrl);
    await expect(record).toBeFocused();
    await page.goForward();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(list).toBeHidden();
    await page.reload();
    await expect(page.getByRole("dialog").getByText("Recorded participants",{exact:false})).toBeVisible();
    await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();
    await expect(list).toBeVisible();
    await expect(page).toHaveURL(mobileUrl);
    await page.getByRole("navigation",{name:"Calendar view"}).getByRole("link",{name:"Month",exact:true}).click();
    await expect(page).toHaveURL(/view=month/);
    await page.locator('[data-calendar-date="'+date+'"] > a').first().click();
    await expect(page).toHaveURL(/view=day/);
    await expect(attendanceButton).toBeVisible();
    for(const [locale,heading,month] of [["he","בית","חודש"],["ru","Главная","Месяц"]]){
      expect((await tool("ccp_teacher_profile_update",{preferredLocale:locale,confirmed:true})).error).toBeUndefined();
      await page.goto("/dashboard");
      await expect(page.locator("html")).toHaveAttribute("lang",locale);
      if(locale==="he")await expect(page.locator("html")).toHaveAttribute("dir","rtl");
      await expect(page.getByRole("heading",{name:heading,exact:true})).toBeVisible();
      await expect(page.locator("[data-home-agenda]")).toBeVisible();
      await expect(page.locator(".ccp-home-page")).toBeVisible();
      await page.screenshot({path:testInfo.outputPath("adaptive-home-"+locale+"-mobile.png"),fullPage:true,animations:"disabled"});
      await page.goto("/schedule?week="+date);
      await expect(page.getByRole("link",{name:month,exact:true})).toBeVisible();
      await record.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.screenshot({path:testInfo.outputPath("calendar-"+locale+"-mobile.png"),fullPage:true});
    }
    expect((await tool("ccp_teacher_profile_update",{preferredLocale:"en",confirmed:true})).error).toBeUndefined();
    if(originalViewport)await page.setViewportSize(originalViewport);

    const movedId=await lesson("moved actual",tomorrow+"T12:00:00Z",{group_id:null,student_id:pupil});
    const revision=await signed.from("teaching_sessions").select("updated_at").eq("id",movedId).single();
    expect(revision.error).toBeNull();
    const move={sessionId:movedId,newStart:date+"T19:00:00.000Z",
      reviewedLocalStart:date+"T15:00:00",reviewedOffsetMinutes:-240,location:null,
      durationResolution:"specified",durationMinutes:45,reason:"Synthetic reviewed DST reschedule",
      expectedUpdatedAt:revision.data!.updated_at,idempotencyKey:randomUUID(),confirmed:true};
    const moved=await tool("ccp_sessions_reschedule",move);
    expect(moved.error).toBeUndefined();
    const moveReplay=await page.request.post("/api/coaching/session.reschedule",{headers:{origin},data:move});
    expect(moveReplay.status(),await moveReplay.text()).toBe(200);
    expect(await moveReplay.json()).toEqual({...moved.data,replayed:true});
    expect(ids(await read("?date="+date,{date}))).toEqual([first,middle1,middle2,occurrence.data!.id,movedId,last]);
    expect(ids(await read("?date="+tomorrow,{date:tomorrow}))).not.toContain(movedId);

    const capDate=year+"-04-15";
    const capIds:string[]=[];
    for(let i=0;i<25;i++){
      const start=new Date(Date.parse(capDate+"T08:00:00Z")+i*30*60_000).toISOString().replace(".000Z",i===23?".123456Z":".000Z");
      capIds.push(await lesson("limit "+i,start,{duration_minutes:20}));
    }
    const cap=await signed.from("teaching_sessions").select("id,starts_at").in("id",capIds);
    expect(cap.error).toBeNull();
    const capped=await read("?date="+capDate,{date:capDate});
    expect(capped.daily).toMatchObject({date:capDate,limit:24,truncated:true});
    const ordered=cap.data!.sort((l,r)=>l.starts_at.localeCompare(r.starts_at)||l.id.localeCompare(r.id)).map(r=>r.id);
    expect(ids(capped)).toEqual(ordered.slice(0,24));
    const upcomingAfter=capped.daily.nextUpcomingAfter as string;
    expect(upcomingAfter).toContain(".123456");
    const after=encodeURIComponent(upcomingAfter);
    const next=await read("?date="+capDate+"&upcomingAfter="+after,{date:capDate,upcomingAfter});
    expect(next.daily).toMatchObject({date:capDate,limit:24,truncated:false,nextUpcomingAfter:null});
    expect([...ids(capped),...ids(next)]).toEqual(ordered);
    expect(Date.parse(next.daily.sessions[0].starts_at)).toBeGreaterThan(Date.parse(capped.daily.sessions[23].starts_at));

    const invalidNext=async(query:string,args:Record<string,unknown>)=>{
      const response=await page.request.get(api+query);
      expect(response.status()).toBe(400);
      expect(await response.json()).toMatchObject({code:"VALIDATION_ERROR"});
      expect((await tool("ccp_dashboard_summary",args)).error?.code).toBe("VALIDATION_ERROR");
    };
    await invalidNext("?date="+capDate+"&workplaceId=all&upcomingAfter="+after,
      {date:capDate,workplaceId:null,upcomingAfter});
    await invalidNext("?date="+tomorrow+"&upcomingAfter="+after,{date:tomorrow,upcomingAfter});
    await invalidNext("?upcomingAfter="+after,{upcomingAfter});
    const wrongZone=upcomingAfter.replace("America/New_York","UTC");
    await invalidNext("?date="+capDate+"&upcomingAfter="+encodeURIComponent(wrongZone),
      {date:capDate,upcomingAfter:wrongZone});
    expect((await page.request.get(api+"?date="+capDate+"&upcomingAfter="+after+"&upcomingAfter="+after)).status()).toBe(400);

    await page.goto("/dashboard?date="+capDate);
    await expect(queue.getByText("Showing the first 24 lessons.",{exact:false})).toBeVisible();
    await queue.getByRole("link",{name:"Next lessons for this date"}).click();
    await expect(queue.getByRole("listitem")).toHaveCount(1);
    await expect(queue.getByRole("listitem").first()).toContainText(next.daily.sessions[0].title);
    await expect(queue.getByRole("link",{name:"Next lessons for this date"})).toHaveCount(0);
    await queue.getByRole("link",{name:"Back to the first lessons"}).click();
    await expect(queue.getByRole("listitem")).toHaveCount(24);
    const afterRead=await admin.from("teaching_sessions").select("id").in("id",ordered);
    expect(afterRead.error).toBeNull();
    expect(afterRead.data?.map(r=>r.id).sort()).toEqual([...ordered].sort());
  }finally{
    // This is an isolated synthetic fixture, but its cleanup uses the same
    // explicit owner-confirmed erasure boundary as a real account deletion.
    for(const {id,email} of identities){
      const ownerDb=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
      expect((await ownerDb.auth.signInWithPassword({email,password})).error).toBeNull();
      const requestId=randomUUID();
      expect((await ownerDb.rpc("ccp_teacher_account_erasure_request",{p_request_id:requestId,p_confirmed:true,p_confirmation:"DELETE MY ACCOUNT"})).error).toBeNull();
      expect((await admin.rpc("ccp_teacher_account_erase",{p_owner:id,p_request_id:requestId})).error).toBeNull();
      expect((await admin.auth.admin.deleteUser(id)).error).toBeNull();
    }
  }
});

isolatedTeacherTest("PARITY: complete empty Home opens the actual lesson composer without creating data",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 await page.setViewportSize({width:390,height:844});
 await page.goto("/dashboard");
 const agenda=page.locator("[data-home-agenda]");
 await expect(agenda.getByText("No lessons this week",{exact:true})).toBeVisible();
 await expect(agenda.getByRole("status")).toHaveText("No lessons this week");
 const before=await call("ccp_dashboard_summary",{});expect(before.error).toBeUndefined();
 await agenda.getByRole("link",{name:"Add lesson",exact:true}).click();
 await expect(page).toHaveURL(/\/schedule\?create=1#calendar$/);
 await expect(page.locator(".cal-compose").getByRole("combobox",{name:"Workplace",exact:true})).toBeVisible();
 const after=await call("ccp_dashboard_summary",{});expect(after.error).toBeUndefined();expect(after.data).toEqual(before.data);
});
