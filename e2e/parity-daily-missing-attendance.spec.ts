import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {fixtureOwner,fixtureGroupJoin,fixtureLesson,fixtureAttendanceReview} from "./helpers/native-daily-fixture";
import {reviewedGroupEnd} from "./helpers/native-membership";
import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";

test("PARITY:PARITY-daily-missing-attendance",async({page,request})=>{
  test.setTimeout(120_000);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
  const auth={persistSession:false,autoRefreshToken:false};
  const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth});
  const identities:{id:string;email:string}[]=[];
  const password="SyntheticDailyAttendance456!";
  async function tenant(){
    const email="daily-attendance-"+randomUUID()+"@example.invalid";
    const result=await admin.auth.admin.createUser({email,password,email_confirm:true});
    expect(result.error).toBeNull();
    const id=result.data.user!.id;
    identities.push({id,email});
    expect((await admin.from("teachers").insert({id,email,display_name:"Attendance fixture",
      preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
    return {id,email};
  }
  async function insert(table:string,value:Record<string,unknown>){
    const result=await admin.from(table).insert(value).select("id").single();
    expect(result.error,table).toBeNull();
    return result.data!.id as string;
  }
  try{
    const owner=await tenant(), foreign=await tenant(), teacher_id=owner.id;
    const ownerDb=await fixtureOwner(url,{email:owner.email,password});
    const foreignDb=await fixtureOwner(url,{email:foreign.email,password});
    await configureSyntheticStudentCapacity(admin,teacher_id,8,4);
    const place=(teacher_id:string,name:string)=>insert("workplaces",{
      teacher_id,name,timezone:"UTC",currency:"USD",locale:"en",kind:"professional",policy:{},
    });
    const first=await place(teacher_id,"Attendance School"), second=await place(teacher_id,"Attendance Other");
    const external=await place(foreign.id,"Attendance Foreign");
    expect((await admin.from("teacher_settings").upsert({teacher_id,timezone:"UTC"})).error).toBeNull();
    const names=["Frozen attendance first","Frozen attendance second"];
    const students=await Promise.all(names.map(name=>insert("students",{teacher_id,name})));
    const yesterday=new Date(Date.now()-86400_000).toISOString().slice(0,10);
    const old=new Date(Date.now()-7*86400_000).toISOString();
    const group=await insert("class_groups",{teacher_id,workplace_id:first,name:"Mixed evidence group"});
    const emptyGroup=await insert("class_groups",{teacher_id,workplace_id:first,name:"No frozen roster group"});
    const foreignGroup=await insert("class_groups",{teacher_id:foreign.id,workplace_id:external,name:"Foreign group"});
    const secondGroup=await insert("class_groups",{teacher_id,workplace_id:second,name:"Other group"});
    for(const student_id of students){
      expect((await admin.from("workplace_enrollments").insert({
        teacher_id,workplace_id:first,student_id,starts_on:old.slice(0,10),source:"manual",
      })).error).toBeNull();
      await fixtureGroupJoin(ownerDb,group,student_id,old.slice(0,10));
    }
    const lesson=(title:string,starts_at:string,options:{teacher_id?:string;workplace_id?:string;group_id?:string;status?:"cancelled"}={})=>
      fixtureLesson(options.teacher_id===foreign.id?foreignDb:ownerDb,{
       workplaceId:options.workplace_id??first,groupId:options.group_id??group,
       title,startsAt:starts_at,...(options.status==="cancelled"?{cancelledStudentIds:students}:{}),
      });
    const ended=await lesson("Mixed evidence attendance",yesterday+"T08:00:00Z");
    const marked=await lesson("All decisions recorded",yesterday+"T09:00:00Z");
    const missingRoster=await lesson("No recorded roster",yesterday+"T10:00:00Z",{group_id:emptyGroup});
    await lesson("Cancelled not actionable",yesterday+"T11:00:00Z",{status:"cancelled"});
    const other=await lesson("Other school roster unknown",yesterday+"T12:00:00Z",{workplace_id:second,group_id:secondGroup});
    const outside=await lesson("Foreign not visible",yesterday+"T08:00:00Z",
      {teacher_id:foreign.id,workplace_id:external,group_id:foreignGroup});
    const playingAt=new Date(Date.now()-60_000).toISOString();
    const playing=await lesson("Still in progress",playingAt,{group_id:emptyGroup});
    const tool=await delegatedTool(page,request,"coach:read coach:write",{email:owner.email,password});
    expect((await tool("ccp_workplace_context_set",{
      selectedWorkplaceId:first,expectedSelectedWorkplaceId:null,confirmed:true,
    })).error).toBeUndefined();
    const rosters=await admin.from("session_participants").select("session_id,student_id")
      .in("session_id",[ended,marked,missingRoster]).order("session_id").order("student_id");
    expect(rosters.error).toBeNull();
    expect(rosters.data?.filter(x=>x.session_id===ended).map(x=>x.student_id)).toEqual([...students].sort());
    expect(rosters.data?.filter(x=>x.session_id===missingRoster)).toEqual([]);
    const recorded=await tool("ccp_attendance_record",await fixtureAttendanceReview(tool,ended,students[0],"present","Private fixture evidence never returned"));
    expect(recorded.error).toBeUndefined();
    const revision=await admin.from("teaching_sessions").select("updated_at").eq("id",marked).single();
    expect(revision.error).toBeNull();
    const done=await tool("ccp_sessions_complete",{
      sessionId:marked,expectedUpdatedAt:revision.data!.updated_at,idempotencyKey:randomUUID(),confirmed:true,
      attendance:students.map(studentId=>({studentId,status:"present",expectedUpdatedAt:null,note:""})),
      observations:{instructorOutcome:"worked",instructorOutcomeNote:"Synthetic reviewed service"},
    });
    expect(done.error).toBeUndefined();
    const removedMembership=await tool("ccp_groups_unenroll",await reviewedGroupEnd(tool,group,students[1],yesterday));
    expect(removedMembership.error).toBeUndefined();
    const lifecycle=await tool("ccp_students_lifecycle_preview",{studentId:students[1]});
    expect(lifecycle.error).toBeUndefined();
    expect(lifecycle.data.canArchive).toBe(true);
    const archived=await tool("ccp_students_lifecycle_commit",{
      studentId:students[1],mode:"archive",expectedUpdatedAt:lifecycle.data.expectedUpdatedAt,
      selectedWorkplaceIds:[],requestId:randomUUID(),reason:"Review frozen past attendance after archive",
      confirmed:true,
    });
    expect(archived.error).toBeUndefined();
    expect(archived.data.archived).toBe(true);
    const archivedRoster=await admin.from("session_participants").select("student_id")
      .eq("session_id",ended).order("student_id");
    expect(archivedRoster.error).toBeNull();
    expect(archivedRoster.data?.map(row=>row.student_id)).toEqual([...students].sort());

    const decisions=async()=>admin.from("session_attendance").select("session_id,student_id,status,updated_at")
      .in("session_id",[ended,marked,missingRoster]).order("session_id").order("student_id");
    const sessions=()=>admin.from("teaching_sessions").select("id,updated_at,status")
      .eq("teacher_id",teacher_id).order("id");
    const originalSessions=await sessions();
    expect(originalSessions.error).toBeNull();
    const before=await decisions();
    expect(before.error).toBeNull();
    expect(before.data?.filter(row=>row.session_id===ended)).toEqual([
      {session_id:ended,student_id:students[0],status:"present",updated_at:expect.any(String)},
    ]);
    const read=async(date:string,workplaceId?:string|null)=>{
      const route="/api/dashboard/summary?date="+date+
        (workplaceId===undefined?"":"&workplaceId="+(workplaceId??"all"));
      const response=await page.request.get(route);
      expect(response.status(),await response.text()).toBe(200);
      const web=await response.json();
      const mcp=await tool("ccp_dashboard_summary",{date,...(workplaceId===undefined?{}:{workplaceId})});
      expect(mcp.error).toBeUndefined();
      expect(mcp.data).toEqual(web);
      expect(web.daily.missingAttendance.status).toBe("ready");
      return web.daily.missingAttendance.sessions;
    };
    const historyQuery={from:yesterday,to:playingAt.slice(0,10),workplaceId:first};
    const historyResponse=await page.request.get("/api/coaching/unified-lessons?"+new URLSearchParams(historyQuery));
    expect(historyResponse.status()).toBe(200);
    const history=await historyResponse.json();
    const mcpHistory=await tool("ccp_lessons_history_unified",historyQuery);
    expect(mcpHistory.error).toBeUndefined();expect(mcpHistory.data).toEqual(history);
    const byId=new Map(history.entries.map((row:{id:string})=>[row.id,row]));
    expect(byId.get(ended)).toMatchObject({status:"scheduled",recordingStatus:"awaiting_recording"});
    expect(byId.get(marked)).toMatchObject({status:"completed",recordingStatus:"completed"});
    expect(byId.get(missingRoster)).toMatchObject({status:"scheduled",recordingStatus:"awaiting_recording"});
    expect(byId.get(playing)).toMatchObject({status:"scheduled",recordingStatus:"scheduled"});
    expect(byId.has(outside)).toBe(false);
    await page.goto("/coaching");
    const historyRow=page.locator('[data-history-session-id="'+ended+'"]');
    await expect(historyRow).toHaveAttribute("data-recording-status","awaiting_recording");
    await expect(historyRow.getByText("Awaiting recording",{exact:true})).toBeVisible();
    await historyRow.getByRole("link").click();
    await expect(page).toHaveURL(u=>u.pathname==='/coaching/lessons/'+ended);
    await expect(page.locator('article header [data-recording-status="awaiting_recording"]')).toBeVisible();
    await expect(page.locator('a[href^="/coaching?recordSession='+ended+'&"]')).toBeVisible();
    await page.locator('a[href^="/coaching?recordSession='+ended+'&"]').click();
    const guided=page.getByRole("region",{name:"Complete coaching lesson"});
    await expect(guided.locator("[data-roster-student-id]")).toHaveCount(1);
    const jumps=guided.locator(".lr-list button");
    await expect(jumps).toHaveCount(students.length);
    await jumps.first().focus();
    await page.keyboard.press("End");
    await expect(jumps.last()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(jumps.last()).toHaveAttribute("aria-current","true");
    await expect(guided.getByRole("heading",{level:3})).toBeFocused();
    await jumps.first().click();
    await expect(jumps.first()).toHaveAttribute("aria-current","true");
    expect((await decisions()).data).toEqual(before.data);
    const seenLearners=new Set<string>();
    for(let i=0;i<students.length;i++){
      const learner=guided.locator("[data-roster-student-id]");
      const learnerId=await learner.getAttribute("data-roster-student-id");
      expect(students).toContain(learnerId);
      expect(seenLearners.has(learnerId!)).toBe(false);seenLearners.add(learnerId!);
      const next=guided.getByRole("button",{name:i===students.length-1?"Review recording":"Next learner",exact:true});
      if(learnerId===students[0]){
        await expect(learner.getByRole("button",{name:"Present",exact:true})).toHaveAttribute("aria-pressed","true");
      }else{
        await expect(next).toBeDisabled();
        await learner.getByRole("button",{name:"Late",exact:true}).click();
        await learner.getByRole("textbox").fill("Unsaved guided evidence");
      }
      await next.click();
      if(i<students.length-1){
        await expect(learner).not.toHaveAttribute("data-roster-student-id",learnerId!);
        await expect(learner.getByRole("heading")).toBeFocused();
      }
    }
    expect([...seenLearners].sort()).toEqual([...students].sort());
    await expect(guided.locator("[data-roster-student-id]")).toHaveCount(2);
    await expect(guided.getByRole("button",{name:"Complete lesson",exact:true})).toBeDisabled();
    await expect(guided.getByRole("combobox",{name:"Attendance for "+names[1]})).toHaveValue("late");
    expect((await decisions()).data).toEqual(before.data);
    expect((await sessions()).data).toEqual(originalSessions.data);

    const rows=await read(yesterday);
    const href="/schedule?session="+ended+"#lesson-attendance-"+ended;
    expect(rows.map(({id,reason,missingCount,scheduleHref}:{
      id:string;reason:string;missingCount:number|null;scheduleHref:string|null;
    })=>({id,reason,missingCount,scheduleHref}))).toEqual([
      {id:ended,reason:"ATTENDANCE_MISSING",missingCount:1,scheduleHref:href},
      {id:missingRoster,reason:"ROSTER_NOT_RECORDED",missingCount:null,scheduleHref:null},
    ]);
    expect(JSON.stringify(rows)).not.toContain(students[1]);
    expect(JSON.stringify(rows)).not.toContain("Private fixture evidence");
    expect((await read(yesterday,null)).map((row:{id:string})=>row.id)).toEqual([ended,missingRoster,other]);
    expect((await read(playingAt.slice(0,10))).some((row:{id:string})=>row.id===playing)).toBe(false);
    expect((await page.request.get("/api/dashboard/summary?date="+yesterday+"&workplaceId="+external)).status()).toBe(404);
    expect((await tool("ccp_dashboard_summary",{date:yesterday,workplaceId:external})).error?.code)
      .toBe("WORKPLACE_NOT_FOUND");
    expect(JSON.stringify(rows)).not.toContain(outside);
    await page.goto("/dashboard?date="+yesterday);
    const queue=page.getByRole("region",{name:"Attendance to review"});
    const navigation=queue.getByRole("link",{name:"Find attendance for Mixed evidence attendance"});
    await expect(navigation).toHaveAttribute("href",href);
    await expect(queue.getByText("1 attendance decision missing")).toBeVisible();
    await expect(queue.getByText("No frozen roster was recorded.")).toBeVisible();
    await expect(queue.getByRole("link",{name:"Record and complete Mixed evidence attendance"})).toBeVisible();
    await expect(queue.getByRole("listitem").filter({hasText:"No recorded roster"}).getByRole("link")).toHaveCount(0);
    await navigation.click();
    await expect(page.locator("#lesson-attendance-"+ended)).toBeVisible();
    const after=await decisions();
    expect(after.error).toBeNull();
    expect(after.data).toEqual(before.data);
    expect((await sessions()).data).toEqual(originalSessions.data);
  }finally{
    for(const identity of identities)await eraseNativeSeriesFixture(admin,url,identity.id,identity.email,password);
  }

});
