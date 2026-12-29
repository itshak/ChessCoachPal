import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
test.skip(process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE!=="true","Inactive schema candidate");

test("PARITY: 1–10 skill scale records exact grades across website and MCP",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const created=await call("ccp_students_create",{name:"Synthetic scale learner",idempotencyKey:randomUUID()});
 expect(created.error).toBeUndefined();const studentId=created.data.entityId as string;
 const dimension=await call("ccp_skill_dimensions_create",{name:"Synthetic endgames",confirmed:true});
 expect(dimension.error).toBeUndefined();const dimensionId=dimension.data.id as string;
 const path="/api/students/"+studentId+"/skills";
 const ratings=[{dimensionId,rating:10,note:"Synthetic grade ten"}],key=randomUUID();
 const first=await call("ccp_student_skill_assessments_record",{studentId,ratings,idempotencyKey:key,confirmed:true});
 expect(first.error).toBeUndefined();
 expect(first.data[0]).toMatchObject({rating:10,recorded_scale:10,original_rating:null});
 const replay=await page.request.post(path,{data:{ratings,idempotencyKey:key}});
 expect(replay.status(),await replay.text()).toBe(200);expect(await replay.json()).toEqual(first.data);
 const second=await page.request.post(path,{data:{ratings:[{dimensionId,rating:6}],idempotencyKey:randomUUID()}});
 expect(second.status(),await second.text()).toBe(200);
 const all=await page.request.get(path);expect(all.status()).toBe(200);
 const viaMcp=await call("ccp_student_skill_assessments_list",{studentId});
 expect(viaMcp.error).toBeUndefined();expect(viaMcp.data).toEqual(await all.json());
 expect(viaMcp.data.map((r:{rating:number})=>r.rating).sort((a:number,b:number)=>a-b)).toEqual([6,10]);
 expect((await page.request.post(path,{data:{ratings:[{dimensionId,rating:11}]}})).status()).toBe(400);
 expect((await call("ccp_student_skill_assessments_record",{studentId,ratings:[{dimensionId,rating:11}],confirmed:true})).error?.code).toBe("VALIDATION_ERROR");
 await page.goto("/students/"+studentId+"#student-progress");
 const dial=page.getByRole("slider",{name:"Synthetic endgames",exact:true});
 await expect(dial).toHaveAttribute("aria-valuemax","10");
 await expect(dial).toHaveAttribute("aria-valuenow","6");
 await dial.focus();await dial.press("Enter");await dial.press("Home");await dial.press("Enter");
 await expect(dial).toHaveAttribute("aria-valuenow","1");
 await expect.poll(async()=>{
  const read=await call("ccp_student_skill_assessments_list",{studentId});
  return read.data?.map((r:{rating:number})=>r.rating).sort((a:number,b:number)=>a-b);
 }).toEqual([1,6,10]);
});
