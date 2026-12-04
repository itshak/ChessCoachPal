import {fixtureOwner} from "./helpers/native-daily-fixture";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";

test("PARITY:PARITY-daily-homework due-through review uses current evidence in All only",async({page,request})=>{
  test.setTimeout(150_000);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
  const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
  });
  const identities:{id:string;email:string}[]=[];
  const password="SyntheticHomeworkReview456!";
  async function tenant(){
    const email="daily-homework-"+randomUUID()+"@example.invalid";
    const auth=await admin.auth.admin.createUser({email,password,email_confirm:true});
    expect(auth.error).toBeNull();
    const id=auth.data.user!.id;
    identities.push({id,email});
    expect((await admin.from("teachers").insert({id,email,display_name:"Daily homework fixture",
      preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
    await configureSyntheticStudentCapacity(admin,id,8,4);
    return {id,email};
  }
  async function row(table:string,value:Record<string,unknown>){
    const result=await admin.from(table).insert(value).select("id").single();
    expect(result.error,table).toBeNull();
    return result.data!.id as string;
  }
  try{
    const owner=await tenant(),foreign=await tenant(),teacher_id=owner.id;
    const venue=(teacher_id:string,name:string)=>row("workplaces",{
      teacher_id,name,timezone:"UTC",locale:"en",currency:"USD",kind:"professional",policy:{},
    });
    const school=await venue(teacher_id,"Homework School"), club=await venue(teacher_id,"Homework Club");
    const outside=await venue(foreign.id,"Foreign homework venue");
    const student=await row("students",{teacher_id,name:"Private fixture learner"});
    const foreignStudent=await row("students",{teacher_id:foreign.id,name:"Outside private fixture learner"});
    for(const workplace_id of [school,club])
      expect((await admin.from("workplace_enrollments").insert({
        teacher_id,workplace_id,student_id:student,source:"manual",
      })).error).toBeNull();
    const tool=await delegatedTool(page,request,"coach:read coach:write",{email:owner.email,password});
    const material=await tool("ccp_learning_materials_create",{
      kind:"external_link",title:"Review fixture chess resource",sourceUrl:"https://example.invalid/study",
      description:"Private material description",details:{},requestId:randomUUID(),
    });
    expect(material.error).toBeUndefined();
    const materialId=material.data.material.id as string;
    const date="2026-08-01";
    const assign=async(dueOn:string|null)=>{
      const result=await tool("ccp_training_assignments_create",{
        studentIds:[student],materialId,instructions:"Private fixture instructions",dueOn,
        requestId:randomUUID(),confirmed:true,
      });
      expect(result.error).toBeUndefined();
      return result.data.assignmentIds[0] as string;
    };
    const due=await assign("2026-07-27"), waiting=await assign("2026-07-28");
    const needs=await assign("2026-07-29"), reviewed=await assign("2026-07-30");
    const again=await assign("2026-07-31");
    await assign("2026-08-02");
    await assign(null);
    const attempt=async(assignmentId:string,outcome:"submitted"|"completed"|"in_progress")=>{
      const result=await tool("ccp_training_attempt_record",{
        assignmentId,outcome,note:"Private fixture attempt",requestId:randomUUID(),confirmed:true,
      });
      expect(result.error).toBeUndefined();
      return result.data.attemptId as string;
    };
    const review=async(assignmentId:string,attemptId:string|null,verdict:"reviewed"|"needs_work")=>{
      const result=await tool("ccp_training_review_record",{
        assignmentId,attemptId,verdict,feedback:"Private fixture review",requestId:randomUUID(),confirmed:true,
      });
      expect(result.error).toBeUndefined();
    };
    await attempt(due,"in_progress");
    await attempt(waiting,"submitted");
    await review(needs,await attempt(needs,"completed"),"needs_work");
    await attempt(reviewed,"submitted");
    await review(reviewed,null,"reviewed");
    await review(again,await attempt(again,"submitted"),"reviewed");
    await attempt(again,"submitted");
    const foreignDb=await fixtureOwner(url,{email:foreign.email,password});
    const foreignCatalog=await foreignDb.rpc("ccp_material_catalog_create",{
      p_kind:"external_link",p_title:"Foreign homework must never appear",p_description:"",
      p_source_url:"https://example.invalid/foreign",p_details:{},p_request_id:randomUUID(),
    });
    expect(foreignCatalog.error).toBeNull();
    const foreignMaterial=foreignCatalog.data.id as string;
    const foreignAssignment=await foreignDb.rpc("ccp_assign_material",{
      p_student_ids:[foreignStudent],p_material_id:foreignMaterial,p_instructions:"",
      p_due_on:"2026-07-01",p_request_id:randomUUID(),
    });
    expect(foreignAssignment.error).toBeNull();
    const foreignId=foreignAssignment.data.assignmentIds[0] as string;
    const archivedStudent=await row("students",{teacher_id,name:"Archived fixture learner"});
    const archivedResult=await tool("ccp_training_assignments_create",{
      studentIds:[archivedStudent],materialId,instructions:"",dueOn:"2026-07-01",requestId:randomUUID(),confirmed:true,
    });
    expect(archivedResult.error).toBeUndefined();
    const archivedAssignment=archivedResult.data.assignmentIds[0] as string;
    const archivePreview=await tool("ccp_students_lifecycle_preview",{studentId:archivedStudent});
    expect(archivePreview.error).toBeUndefined();
    const archive=await tool("ccp_students_lifecycle_commit",{
      studentId:archivedStudent,mode:"archive",expectedUpdatedAt:archivePreview.data.expectedUpdatedAt,
      selectedWorkplaceIds:[],requestId:randomUUID(),reason:"Keep inactive homework out of current action queue",confirmed:true,
    });
    expect(archive.error).toBeUndefined();
    const tieIds:string[]=[];
    for(let i=0;i<25;i++)tieIds.push(await assign(date));
    tieIds.sort();
    const snapshot=async()=>{
      const results=await Promise.all([
        admin.from("training_assignments").select("id,updated_at").eq("teacher_id",teacher_id).order("id"),
        admin.from("assignment_attempts").select("id,recorded_at").eq("teacher_id",teacher_id).order("id"),
        admin.from("assignment_reviews").select("id,reviewed_at").eq("teacher_id",teacher_id).order("id"),
      ]);
      expect(results.map(result=>result.error)).toEqual([null,null,null]);
      return results.map(result=>result.data);
    };
    const before=await snapshot();
    const api="/api/dashboard/summary";
    const read=async(workplaceId:string|null|undefined,homeworkAfter?:string)=>{
      const params=new URLSearchParams({date});
      if(workplaceId!==undefined)params.set("workplaceId",workplaceId??"all");
      if(homeworkAfter)params.set("homeworkAfter",homeworkAfter);
      const response=await page.request.get(api+"?"+params);
      expect(response.status(),await response.text()).toBe(200);
      const web=await response.json();
      const mcp=await tool("ccp_dashboard_summary",{date,
        ...(workplaceId!==undefined?{workplaceId}:{}),...(homeworkAfter?{homeworkAfter}:{}),
      });
      expect(mcp.error).toBeUndefined();
      expect(mcp.data).toEqual(web);
      return web.daily.homework;
    };
    expect(await tool("ccp_workplace_context_set",{
      selectedWorkplaceId:school,expectedSelectedWorkplaceId:null,confirmed:true,
    })).toMatchObject({data:{selectedWorkplaceId:school}});
    expect(await read(undefined)).toEqual({status:"workplace_scope_unavailable"});
    expect(await read(club)).toEqual({status:"workplace_scope_unavailable"});
    expect((await page.request.get(api+"?date="+date+"&workplaceId="+outside)).status()).toBe(404);
    expect((await tool("ccp_dashboard_summary",{date,workplaceId:outside})).error?.code).toBe("WORKPLACE_NOT_FOUND");
    await page.goto("/dashboard?date="+date);
    const region=page.getByRole("region",{name:"Homework to review"});
    await expect(region.getByText("Select All workplaces",{exact:false})).toBeVisible();
    await expect(region.getByRole("listitem")).toHaveCount(0);
    const first=await read(null);
    expect(first).toMatchObject({status:"ready",evidence:"current",dueThrough:date,limit:24});
    expect(first.assignments.slice(0,4).map((x:{assignmentId:string;reason:string})=>[x.assignmentId,x.reason]))
      .toEqual([[due,"DUE_AWAITING_SUBMISSION"],[waiting,"SUBMISSION_AWAITING_REVIEW"],
        [needs,"REVIEW_NEEDS_WORK"],[again,"SUBMISSION_AWAITING_REVIEW"]]);
    expect(first.assignments.slice(4).map((x:{assignmentId:string})=>x.assignmentId)).toEqual(tieIds.slice(0,19));
    expect(first.nextAfter).toBe(date+"~"+date+"~"+tieIds[18]);
    const next=await read(null,first.nextAfter);
    expect(next.assignments.map((x:{assignmentId:string})=>x.assignmentId)).toEqual(tieIds.slice(19));
    expect(next.nextAfter).toBeNull();
    expect((await page.request.get(api+"?date=2026-08-02&homeworkAfter="+encodeURIComponent(first.nextAfter))).status()).toBe(400);
    const bytes=JSON.stringify([first,next]);
    for(const excluded of [student,foreignId,reviewed,archivedAssignment,"Private fixture","Foreign homework","source_url","mastery"])
      expect(bytes).not.toContain(excluded);
    expect(await tool("ccp_workplace_context_set",{
      selectedWorkplaceId:null,expectedSelectedWorkplaceId:school,confirmed:true,
    })).toMatchObject({data:{selectedWorkplaceId:null}});
    await page.goto("/dashboard?date="+date);
    await expect(region.getByText("Due through "+date,{exact:false})).toBeVisible();
    await expect(region.getByText("Latest review says work is needed")).toBeVisible();
    const focusUrl=(id:string,through=date)=>"/learning?"+new URLSearchParams({dailyHomework:id,dueThrough:through})+"#daily-homework-focus";
    const readFocus=async(assignmentId:string,dueThrough=date)=>{
      const args={assignmentId,dueThrough};
      const response=await page.request.get("/api/dashboard/homework-focus?"+new URLSearchParams(args));
      expect(response.status(),await response.text()).toBe(200);
      expect(response.headers()["cache-control"]).toBe("no-store");
      const web=await response.json();
      const mcp=await tool("ccp_daily_homework_focus_get",args);
      expect(mcp.error).toBeUndefined();
      expect(mcp.data).toEqual(web);
      return web;
    };
    const expectedFocus={status:"ready",assignmentId:again,dueOn:"2026-07-31",
      materialTitle:"Review fixture chess resource",reason:"SUBMISSION_AWAITING_REVIEW",
      learnerName:"Private fixture learner"};
    expect(await readFocus(again)).toEqual(expectedFocus);
    expect((await request.get("/api/dashboard/homework-focus?assignmentId="+again+"&dueThrough="+date)).status()).toBe(401);
    expect((await page.request.get("/api/dashboard/homework-focus?assignmentId=bad-id&dueThrough="+date)).status()).toBe(400);
    expect((await page.request.get("/api/dashboard/homework-focus?assignmentId="+again+"&assignmentId="+due+"&dueThrough="+date)).status()).toBe(400);
    expect((await tool("ccp_daily_homework_focus_get",{assignmentId:"bad-id",dueThrough:date})).error?.code).toBe("VALIDATION_ERROR");
    const selected=region.getByRole("link",{name:"Open Review fixture chess resource, due 2026-07-31"});
    await expect(selected).toHaveAttribute("href",focusUrl(again));
    await selected.click();
    const detail=page.getByRole("region",{name:"Homework details"});
    await expect(detail.getByText(expectedFocus.learnerName,{exact:false})).toBeVisible();
    await expect(detail.getByText(expectedFocus.materialTitle,{exact:true})).toBeVisible();
    await expect(detail.locator("time")).toHaveAttribute("datetime",expectedFocus.dueOn);
    await expect(detail.getByText("Submission awaiting review")).toBeVisible();
    await expect(detail.getByText("Latest review says work is needed")).toHaveCount(0);
    await expect(detail.getByText("Private fixture attempt",{exact:false})).toHaveCount(0);
    await expect(detail.getByText("Private fixture review",{exact:false})).toHaveCount(0);
    await expect(detail.getByRole("button")).toHaveCount(0);
    expect(await tool("ccp_workplace_context_set",{
      selectedWorkplaceId:school,expectedSelectedWorkplaceId:null,confirmed:true,
    })).toMatchObject({data:{selectedWorkplaceId:school}});
    expect(await readFocus(again)).toEqual({status:"workplace_scope_unavailable"});
    await page.reload();
    await expect(detail.getByRole("status")).toContainText("Select All workplaces");
    await expect(detail.getByText("Private fixture learner",{exact:false})).toHaveCount(0);
    expect(await tool("ccp_workplace_context_set",{
      selectedWorkplaceId:null,expectedSelectedWorkplaceId:school,confirmed:true,
    })).toMatchObject({data:{selectedWorkplaceId:null}});
    for(const id of [reviewed,foreignId,archivedAssignment])
      expect(await readFocus(id)).toEqual({status:"not_actionable"});
    expect(await readFocus(again,"2026-07-30")).toEqual({status:"not_actionable"});
    for(const url of [focusUrl(reviewed),focusUrl(foreignId),focusUrl(archivedAssignment),focusUrl(again,"2026-07-30"),focusUrl("bad-id")]){
      await page.goto(url);
      await expect(detail.getByRole("status")).toHaveText("This assignment is not available in the current homework review.");
      await expect(detail.getByText("fixture",{exact:false})).toHaveCount(0);
      await expect(detail.getByRole("button")).toHaveCount(0);
    }
    await page.goto(focusUrl(tieIds[24]));
    await expect(detail.getByText("Due with no recorded submission")).toBeVisible();
    await detail.getByRole("link",{name:"Back to homework review"}).click();
    await region.getByRole("link",{name:"Check the next homework window"}).click();
    await expect(region.getByRole("listitem")).toHaveCount(6);
    expect(await snapshot()).toEqual(before);
  }finally{
    for(const {id,email} of identities)await eraseNativeSeriesFixture(admin,url,id,email,password);
  }
});
