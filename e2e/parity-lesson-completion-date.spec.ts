import {selectBacking} from "./helpers/ark-select";
import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";

isolatedTeacherTest.use({timezoneId:"Pacific/Honolulu"});

isolatedTeacherTest("PARITY: lesson completion dates use the frozen or owned workplace timezone",async({
 page,request,isolatedTeacher,
})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 expect((await call("ccp_teacher_profile_update",{preferredLocale:"ru",confirmed:true})).error).toBeUndefined();
 const workspace=await call("ccp_workplaces_create",{
  name:"Synthetic date "+randomUUID(),timezone:"Asia/Jerusalem",currency:"ILS",locale:"he",
  policy:{},idempotencyKey:randomUUID(),
 });
 expect(workspace.error).toBeUndefined();
 const workplaceId=workspace.data.entityId as string;
 const learner=await call("ccp_students_create",{name:"תלמיד "+randomUUID(),idempotencyKey:randomUUID()});
 expect(learner.error).toBeUndefined();
 const studentId=learner.data.entityId as string;
 expect((await call("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()})).error).toBeUndefined();

 const ordinary={title:"Дата в рабочем часовом поясе",startsAt:"2049-01-10T22:10:00.000Z",
  timeZone:"Asia/Jerusalem",date:"11.01.2049"};
 const historical={title:"Дата в исходном часовом поясе",startsAt:"2049-01-12T16:10:00.000Z",
  timeZone:"Asia/Tokyo",date:"13.01.2049"};
 const make=async(title:string,startsAt:string)=>{
  const created=await call("ccp_sessions_create",{groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
   workplaceId,studentId,title,startsAt,durationMinutes:45,idempotencyKey:randomUUID()});
  expect(created.error).toBeUndefined();return created.data.session.id as string;
 };
 const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const owner=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
 expect(owner.error).toBeNull();
 // Synthetic venue timezone update uses the same owner-authenticated
 // metadata operation used by the website. The frozen session stays intact.
 const changeZone=async(timezone:string)=>{
  const current=await admin.from("workplaces").select("updated_at").eq("teacher_id",owner.data!.id).eq("id",workplaceId).single();
  expect(current.error).toBeNull();
  const changed=await call("ccp_workplaces_update",{workplaceId,timezone,expectedUpdatedAt:current.data!.updated_at,idempotencyKey:randomUUID()});
  expect(changed.error).toBeUndefined();
 };
 await changeZone(historical.timeZone);
 const frozen={...historical,id:await make(historical.title,historical.startsAt)};
 await changeZone(ordinary.timeZone);
 const ordinaryId=await make(ordinary.title,ordinary.startsAt);

 const read=await page.request.post("/api/agent/v1",{data:{action:"sessions.list",workplaceId}});
 expect(read.status(),await read.text()).toBe(200);
 const site=(await read.json()).data;
 const mcp=await call("ccp_sessions_list",{workplaceId});
 expect(mcp.error).toBeUndefined();
 expect(mcp.data).toHaveLength(2);
 const {data:source,error:sourceError}=await admin.from("teaching_sessions").select("id,local_timezone").in("id",[ordinaryId,frozen.id]);
 expect(sourceError).toBeNull();
 expect(source).toEqual(expect.arrayContaining([
  {id:ordinaryId,local_timezone:ordinary.timeZone},{id:frozen.id,local_timezone:frozen.timeZone},
 ]));
 await page.goto("/coaching#lesson-completion");
 await expect(page.locator("html")).toHaveAttribute("lang","ru");
 expect(await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe("Pacific/Honolulu");
 const chooser=page.getByRole("combobox",{name:"Занятие для завершения",exact:true});
 for(const wanted of [{id:ordinaryId,...ordinary},frozen]){
  const row=site.find((x:{id:string})=>x.id===wanted.id);
  const delegated=mcp.data.find((x:{id:string})=>x.id===wanted.id);
  expect(delegated.revision).toBeTruthy();
  expect(delegated).toEqual(row);
  expect(row.sessionTimeZone).toBe(wanted.timeZone);
  expect(new Date(row.starts_at).toISOString()).toBe(wanted.startsAt);
  await expect(selectBacking(chooser).locator('option[value="'+wanted.id+'"]'))
   .toHaveText(wanted.title+" · "+wanted.date+" · Запланировано");
 }
});
