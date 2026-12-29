import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

test.skip(process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE!=="true","Inactive schema candidate");

test("PARITY: candidate private lesson handover uses exact source and target revisions",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const names=new Set((await call.listTools()).map(x=>x.name));
 for(const name of ["ccp_lesson_handover_read","ccp_lesson_handover_save","ccp_lesson_handover_acknowledge"])expect(names.has(name),name).toBe(true);
 const student=await call("ccp_students_create",{name:"Synthetic handover learner",idempotencyKey:randomUUID()});
 expect(student.error).toBeUndefined();
 const studentId=student.data.entityId;
 async function lesson(title:string,startsAt:string){
  const made=await call("ccp_sessions_create",{workplaceId:null,studentId,groupId:null,adHocStudents:null,location:null,
   durationResolution:"specified",confirmed:true,title,startsAt,durationMinutes:30,idempotencyKey:randomUUID()});
  expect(made.error).toBeUndefined();return made.data.session;
 }
 const source=await lesson("Synthetic previous lesson","2024-01-10T10:00:00Z");
 const future=new Date(Date.now()+48*3600000).toISOString();
 const next=await lesson("Synthetic next lesson",future);
 const later=await lesson("Synthetic later lesson",new Date(Date.now()+72*3600000).toISOString());
 const read=(sessionId:string,direction:"source"|"target")=>call("ccp_lesson_handover_read",{sessionId,direction,confirmedPrivate:true});
 async function post(action:string,input:object){
  const response=await page.request.post("/api/coaching/lesson-handover",{data:{action,input}});
  expect(response.status(),await response.text()).toBe(200);return response.json();
 }
 await page.goto("/coaching/lessons/"+source.id);
 const panel=page.getByRole("region",{name:"Lesson handover",exact:true});
 await panel.getByRole("button",{name:"Show private handover",exact:true}).click();
 await panel.getByRole("button",{name:"Add handover",exact:true}).click();
 await panel.getByRole("textbox",{name:"Private next-lesson note",exact:true}).fill("Synthetic private rook ending");
 const saveResponse=page.waitForResponse(r=>r.url().endsWith("/api/coaching/lesson-handover")&&r.request().postDataJSON()?.action==="save");
 await panel.getByRole("button",{name:"Save",exact:true}).click();
 const saved=await saveResponse;expect(saved.status(),await saved.text()).toBe(200);
 expect(await saved.json()).toMatchObject({sourceSessionId:source.id,scopeKey:"lesson",revision:1,cleared:false,replayed:false});
 await expect(panel.getByText("Synthetic private rook ending",{exact:true})).toBeVisible();
 const first=await read(source.id,"source");
 expect(first.error).toBeUndefined();expect(first.data).toHaveLength(1);
 expect(first.data[0]).toMatchObject({privateBody:"Synthetic private rook ending",targetSessionId:null,acknowledged:false});
 expect((await read(next.id,"target")).data).toEqual([]);
 expect((await call("ccp_lesson_handover_read",{sessionId:source.id,direction:"source",confirmedPrivate:false})).error?.code).toBe("VALIDATION_ERROR");
 const closed=await call("ccp_sessions_complete",{sessionId:source.id,expectedUpdatedAt:source.updated_at,confirmed:true,
  attendance:[{studentId,status:"present",note:"",expectedUpdatedAt:null}],idempotencyKey:randomUUID()});
 expect(closed.error).toBeUndefined();
 const target=await read(next.id,"target");expect(target.error).toBeUndefined();
 expect(target.data[0]).toMatchObject({sourceSessionId:source.id,revision:1,targetSessionId:next.id,acknowledged:false});
 expect(await post("read",{sessionId:next.id,direction:"target",confirmedPrivate:true})).toEqual(target.data);
 expect((await read(later.id,"target")).data).toEqual([]);
 const prep=await call("ccp_lesson_preparation_get",{sessionId:next.id});
 expect(prep.error).toBeUndefined();
 expect(prep.data.handover).toEqual({status:"ready",pending:1,acknowledged:0});
 expect(JSON.stringify(prep.data)).not.toContain("Synthetic private rook ending");
 const prepApi=await page.request.get("/api/coaching/lesson-preparation?sessionId="+next.id);
 expect(prepApi.status()).toBe(200);
 expect(await prepApi.json()).toEqual(prep.data);
 const home="/dashboard?prepareSession="+next.id;
 await page.goto(home);
 const handover=page.getByRole("region",{name:"Handover from previous lessons",exact:true});
 await expect(handover.getByText("1 pending · 0 acknowledged",{exact:true})).toBeVisible();
 await expect(page.getByText("Synthetic private rook ending",{exact:true})).toHaveCount(0);
 await handover.getByRole("button",{name:"Show private handover",exact:true}).click();
 await expect(handover.getByText("Synthetic private rook ending",{exact:true})).toBeVisible();
 await page.goto("/schedule?session="+next.id);
 await page.locator('[data-calendar-session="'+next.id+'"] button').first().click();
 await expect(handover.getByText("1 pending · 0 acknowledged",{exact:true})).toBeVisible();
 await handover.getByRole("button",{name:"Show private handover",exact:true}).click();
 await expect(handover.getByText("Synthetic private rook ending",{exact:true})).toBeVisible();
 await handover.getByRole("button",{name:"Acknowledge",exact:true}).click();
 await expect(handover.getByText("0 pending · 1 acknowledged",{exact:true})).toBeVisible();
 await page.goto(home);
 await expect(handover.getByText("0 pending · 1 acknowledged",{exact:true})).toBeVisible();
 await page.goto("/coaching/lessons/"+next.id);
 await panel.getByRole("button",{name:"Show private handover",exact:true}).click();
 await expect(panel.getByText("Synthetic private rook ending",{exact:true})).toBeVisible();
 const ackInput={sourceSessionId:source.id,scopeKey:"lesson",revision:1,targetSessionId:next.id,expectedTargetUpdatedAt:next.updated_at,requestId:randomUUID(),confirmed:true};
 const ack=await call("ccp_lesson_handover_acknowledge",ackInput);expect(ack.error).toBeUndefined();
 expect(ack.data).toMatchObject({revision:1,acknowledged:true,replayed:false});
 expect(await post("acknowledge",ackInput)).toEqual({...ack.data,replayed:true});
 // An independent browser read after reload sees the same acknowledged note.
 await page.reload();await panel.getByRole("button",{name:"Show private handover",exact:true}).click();
 await expect(panel.getByText("Acknowledged",{exact:true})).toBeVisible();
 const current=await call("ccp_sessions_roster_preview",{sessionId:source.id});
 expect(current.error).toBeUndefined();
 const update={sourceSessionId:source.id,studentId:null,expectedRevision:1,expectedSourceUpdatedAt:current.data.updatedAt,
  privateBody:"Synthetic revised Lucena instruction",requestId:randomUUID(),confirmed:true};
 const changed=await call("ccp_lesson_handover_save",update);expect(changed.error).toBeUndefined();
 expect(changed.data).toMatchObject({revision:2,cleared:false,replayed:false});
 expect(await post("save",update)).toEqual({...changed.data,replayed:true});
 const outdated=await call("ccp_lesson_handover_acknowledge",{...ackInput,requestId:randomUUID()});
 expect(outdated.error?.code).toBe("STALE_REVISION");
 expect((await read(next.id,"target")).data[0]).toMatchObject({revision:2,acknowledged:false,privateBody:update.privateBody});
 await page.goto(home);
 await expect(handover.getByText("1 pending · 0 acknowledged",{exact:true})).toBeVisible();
 await handover.getByRole("button",{name:"Show private handover",exact:true}).click();
 await expect(handover.getByText(update.privateBody,{exact:true})).toBeVisible();
 await page.goto("/coaching/lessons/"+next.id);
 await page.reload();await panel.getByRole("button",{name:"Show private handover",exact:true}).click();
 await panel.getByRole("button",{name:"Acknowledge",exact:true}).click();
 await expect(panel.locator("[data-handover-target]").getByText("Acknowledged",{exact:true})).toBeVisible();
 const latest=await read(next.id,"target");expect(latest.data[0].acknowledged).toBe(true);
 const unchanged=await call("ccp_sessions_roster_preview",{sessionId:next.id});
 expect(unchanged.error).toBeUndefined();
 expect(unchanged.data.updatedAt).toBe(next.updated_at);
 expect(unchanged.data.status).toBe("scheduled");
 // Acknowledgment belongs to this target, never to its replacement.
 const cancellation={changes:{status:"cancelled"},attendance:[{studentId,status:"teacher_cancelled",
  expectedUpdatedAt:null,note:"Reviewed cancellation",cancelReason:"Teacher unavailable",noticeAt:null}],
  expectedUpdatedAt:next.updated_at,idempotencyKey:randomUUID(),confirmed:true};
 const cancelled=await call("ccp_sessions_cancel",{sessionId:next.id,...cancellation});
 expect(cancelled.error).toBeUndefined();
 const replay=await page.request.patch("/api/coaching/sessions/"+next.id+"/lifecycle",{
  headers:{origin:new URL(page.url()).origin},data:{operation:"lesson.observe",...cancellation}});
 expect(replay.status(),await replay.text()).toBe(200);
 expect(await replay.json()).toEqual({...cancelled.data,replayed:true});
 expect((await read(next.id,"target")).data).toEqual([]);
 const reopened=await post("read",{sessionId:later.id,direction:"target",confirmedPrivate:true});
 expect(reopened).toMatchObject([{targetSessionId:later.id,revision:2,acknowledged:false,privateBody:update.privateBody}]);
 expect((await read(later.id,"target")).data).toEqual(reopened);
 const alternate=await lesson("Synthetic alternate lesson",new Date(Date.now()+96*3600000).toISOString());
 const movedStart=new Date(Date.now()+120*3600000).toISOString().slice(0,16)+":00.000Z";
 const fmt=new Intl.DateTimeFormat("sv-SE",{timeZone:later.local_timezone,dateStyle:"short",timeStyle:"medium",hourCycle:"h23"});
 const local=fmt.format(new Date(movedStart)).replace(" ","T");
 const move={newStart:movedStart,reviewedLocalStart:local,reviewedOffsetMinutes:(Date.parse(local+"Z")-Date.parse(movedStart))/60000,
  durationMinutes:30,durationResolution:"specified",location:null,reason:"Synthetic reviewed reschedule",
  expectedUpdatedAt:later.updated_at,idempotencyKey:randomUUID(),confirmed:true};
 const moved=await page.request.patch("/api/coaching/sessions/"+later.id+"/lifecycle",{
  headers:{origin:new URL(page.url()).origin},data:{operation:"session.reschedule",...move}});
 expect(moved.status(),await moved.text()).toBe(200);
 expect((await call("ccp_sessions_reschedule",{sessionId:later.id,...move})).data).toEqual({...await moved.json(),replayed:true});
 expect((await read(later.id,"target")).data).toEqual([]);
 expect((await read(alternate.id,"target")).data).toMatchObject([{revision:2,acknowledged:false,privateBody:update.privateBody}]);
 const backup=await page.request.get("/api/settings/export");
 expect(backup.status(),await backup.text()).toBe(200);
 const exact=await backup.json();
 expect(exact.tables.lesson_handover_revisions).toHaveLength(2);
 expect(exact.tables.lesson_handover_acknowledgments).toHaveLength(2);
 expect(exact.tables.lesson_handover_revisions.some((x:{private_body:string})=>x.private_body===update.privateBody)).toBe(true);
 const safe=await call("ccp_settings_export",{confirmed:true});expect(safe.error).toBeUndefined();
 expect(safe.data.export.tables.lesson_handover_revisions.every((x:Record<string,unknown>)=>!("private_body" in x))).toBe(true);
});
