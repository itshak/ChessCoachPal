import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

test.skip(process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE!=="true","Inactive schema candidate");
test("PARITY: one regular group lesson with a guest uses Calendar and identical delegated tools",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const names=new Set((await call.listTools()).map(x=>x.name));
 for(const name of ["ccp_group_roster_preview","ccp_occurrence_inspect","ccp_occurrence_guest_compensation_review","ccp_occurrence_create","ccp_occurrence_materialize","ccp_occurrence_roster_correct"])expect(names.has(name),name).toBe(true);
 async function create(name:string,args:Record<string,unknown>){const r=await call(name,args);expect(r.error,JSON.stringify(r)).toBeUndefined();return r.data.entityId as string;}
 const workplaceId=await create("ccp_workplaces_create",{name:"Synthetic occurrence workplace",timezone:"UTC",locale:"en",currency:"USD",policy:{},idempotencyKey:randomUUID()});
 const groupId=await create("ccp_groups_create",{workplaceId,name:"Synthetic regular class",idempotencyKey:randomUUID()});
 const students:string[]=[];
 for(let i=1;i<=4;i++){
  const studentId=await create("ccp_students_create",{name:"Synthetic roster learner "+i,idempotencyKey:randomUUID()});students.push(studentId);
  const joined=await call("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()});expect(joined.error).toBeUndefined();
  if(i<=3){const member=await call("ccp_groups_enroll",{groupId,studentId,startsOn:new Date().toISOString().slice(0,10),endsOn:null,idempotencyKey:randomUUID(),confirmed:true});expect(member.error).toBeUndefined();}
 }
 const date="2040-06-21";
 const preview=await call("ccp_group_roster_preview",{workplaceId,groupId,occurrenceDate:date});expect(preview.error).toBeUndefined();expect(preview.data.members.map((x:{studentId:string})=>x.studentId).sort()).toEqual(students.slice(0,3).sort());
 await page.goto("/schedule?week="+date);
 await page.getByRole("button",{name:"+ Lesson",exact:true}).click();
 const composer=page.locator(".cal-compose");
 await composer.getByRole("combobox",{name:"Workplace",exact:true}).selectOption(workplaceId);
 await composer.getByRole("textbox",{name:"Date",exact:true}).fill(date);
 await composer.getByRole("combobox",{name:"Group (optional)",exact:true}).selectOption(groupId);
 const previewResponse=page.waitForResponse(r=>r.url().endsWith("/api/coaching/occurrence-rosters")&&r.request().postDataJSON()?.action==="preview");
 await composer.getByRole("button",{name:"Review group roster"}).click();
 const checked=await previewResponse;expect(checked.status(),await checked.text()).toBe(200);expect(await checked.json()).toEqual(preview.data);
 await expect(composer.getByRole("status").filter({hasText:"Selected learners: 3"})).toBeVisible();
 await composer.getByLabel("Search learners").fill("learner 4");
 await composer.getByRole("button",{name:"Synthetic roster learner 4",exact:true}).click();
 await expect(composer.getByRole("status").filter({hasText:"Selected learners: 4"})).toBeVisible();
 await composer.getByLabel("Title",{exact:true}).fill("Synthetic reviewed group plus guest");
 const saveResponse=page.waitForResponse(r=>r.url().endsWith("/api/coaching/occurrence-rosters")&&r.request().postDataJSON()?.action==="create");
 await composer.getByRole("button",{name:"Create session",exact:true}).click();
 const saved=await saveResponse;expect(saved.status(),await saved.text()).toBe(200);
 const result=await saved.json();expect(result.session.group_id).toBe(groupId);expect(result.guestIds).toEqual([students[3]]);
 const input=saved.request().postDataJSON().input;
 const replay=await call("ccp_occurrence_create",input);expect(replay.error).toBeUndefined();expect(replay.data.session.id).toBe(result.session.id);
 const frozen=await call("ccp_sessions_roster_preview",{sessionId:result.session.id});expect(frozen.error).toBeUndefined();
 const unchanged=await call("ccp_group_roster_preview",{workplaceId,groupId,occurrenceDate:date});expect(unchanged.data).toEqual(preview.data);
 const stale=await call("ccp_occurrence_create",{...input,idempotencyKey:randomUUID(),rosterDigest:"0".repeat(64)});expect(stale.error?.code).toBe("STALE_REVISION");
 const inspected=await call("ccp_occurrence_inspect",{source:"session",sessionId:result.session.id});expect(inspected.error).toBeUndefined();expect(inspected.data.guestIds).toEqual([students[3]]);
 await page.goto("/schedule?session="+result.session.id);
 await page.locator('[data-calendar-session="'+result.session.id+'"]').getByRole("button").first().click();
 const details=page.getByRole("dialog",{name:"Teaching session details"});
 await details.getByRole("button",{name:"Edit lesson roster"}).click();
 const rosterEditor=details.getByRole("region",{name:"Edit lesson roster"});
 await expect(rosterEditor.getByRole("status").filter({hasText:"Selected learners: 4"})).toBeVisible();
 await rosterEditor.getByRole("combobox",{name:"Guest treatment for variable coach pay",exact:true}).selectOption("exclude");
 await rosterEditor.getByLabel("Review reason",{exact:true}).last().fill("Guest fee arranged independently");
 const policyResponse=page.waitForResponse(r=>r.url().endsWith("/api/coaching/occurrence-rosters")&&r.request().postDataJSON()?.action==="reviewCompensation");
 await rosterEditor.getByRole("button",{name:"Confirm guest compensation policy"}).click();
 const policySaved=await policyResponse;expect(policySaved.status(),await policySaved.text()).toBe(200);
 const policyReplay=await call("ccp_occurrence_guest_compensation_review",policySaved.request().postDataJSON().input);expect(policyReplay.error).toBeUndefined();expect(policyReplay.data.replayed).toBe(true);
 const next=await call("ccp_occurrence_inspect",{source:"session",sessionId:result.session.id});expect(next.error).toBeUndefined();expect(next.data.guestCoachPolicy).toBe("exclude");
 const correction=await call("ccp_occurrence_roster_correct",{sessionId:result.session.id,studentIds:students.slice(0,3),addedGuestIds:[],expectedUpdatedAt:next.data.expectedUpdatedAt,reason:"Guest cannot attend this occurrence",idempotencyKey:randomUUID(),confirmed:true});expect(correction.error).toBeUndefined();
 const independent=await call("ccp_occurrence_create",{...input,groupId:null,rosterDigest:null,studentIds:[students[0],students[3]],guestIds:[],date:"2040-06-22",title:"Synthetic independent shared lesson",idempotencyKey:randomUUID()});expect(independent.error).toBeUndefined();expect(independent.data.session.roster_mode).toBe("ad_hoc");
 const independentRoster=await call("ccp_occurrence_inspect",{source:"session",sessionId:independent.data.session.id});expect(independentRoster.data.studentIds.sort()).toEqual([students[0],students[3]].sort());
 const rosterAgain=await call("ccp_group_roster_preview",{workplaceId,groupId,occurrenceDate:date});expect(rosterAgain.data).toEqual(preview.data);
});

test("PARITY: Calendar combines existing appointments into one effective immutable-linked lesson",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const create=async(name:string,args:Record<string,unknown>)=>{const r=await call(name,args);expect(r.error,JSON.stringify(r)).toBeUndefined();return r.data.entityId as string;};
 const workplaceId=await create("ccp_workplaces_create",{name:"Synthetic combination workplace",timezone:"UTC",locale:"en",currency:"USD",policy:{},idempotencyKey:randomUUID()});
 const students:string[]=[];
 for(let i=0;i<3;i++){const studentId=await create("ccp_students_create",{name:"Synthetic combination learner "+i,idempotencyKey:randomUUID()});students.push(studentId);expect((await call("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()})).error).toBeUndefined();}
 const date="2040-07-10";
 async function lesson(studentIds:string[],title:string,time:string){const r=await call("ccp_sessions_create",{workplaceId,studentId:studentIds.length===1?studentIds[0]:null,groupId:null,adHocStudents:studentIds.length>1?studentIds:null,startsAt:date+"T"+time+":00Z",title,location:null,durationResolution:"specified",durationMinutes:60,idempotencyKey:randomUUID(),confirmed:true});expect(r.error).toBeUndefined();return r.data.session;}
 const a=await lesson(students.slice(0,2),"Synthetic first booking","10:00"),b=await lesson([students[2]],"Synthetic second booking","12:00");
 expect(a.roster_mode).toBe("ad_hoc");
 const inspectInput={source:"session",sessionId:a.id};
 const before=await call("ccp_occurrence_inspect",inspectInput);expect(before.error).toBeUndefined();expect(before.data.canEdit).toBe(true);
 const title="Synthetic combined booking";
 const args={bookings:[a,b].map(s=>({sessionId:s.id,expectedUpdatedAt:s.updated_at})).sort((x,y)=>x.sessionId.localeCompare(y.sessionId)),anchorSessionId:a.id,title};
 const modelPreview=await call("ccp_occurrence_combination_preview",args);expect(modelPreview.error).toBeUndefined();expect(modelPreview.data.studentIds.sort()).toEqual([...students].sort());
 await page.goto("/schedule?session="+a.id);
 await page.locator('[data-calendar-session="'+a.id+'"]').getByRole("button").first().click();
 const details=page.getByRole("dialog",{name:"Teaching session details"});
 const editor=details.getByRole("region",{name:"Combine appointments"});
 await editor.getByRole("button",{name:"Combine appointments"}).click();
 await editor.getByRole("checkbox",{name:/Synthetic second booking/}).check();
 await editor.getByRole("textbox",{name:"Title",exact:true}).fill(title);
 const previewResponse=page.waitForResponse(r=>r.url().endsWith("/api/coaching/occurrence-rosters")&&r.request().postDataJSON()?.action==="combinePreview");
 await editor.getByRole("button",{name:"Review combined lesson"}).click();
 const preview=await previewResponse;expect(preview.status(),await preview.text()).toBe(200);expect(await preview.json()).toEqual(modelPreview.data);
 await editor.getByRole("textbox",{name:"Review reason",exact:true}).fill("Reviewed matching future appointments");
 const commitResponse=page.waitForResponse(r=>r.url().endsWith("/api/coaching/occurrence-rosters")&&r.request().postDataJSON()?.action==="combineCommit");
 await editor.getByRole("button",{name:"Confirm combined lesson"}).click();
 const committed=await commitResponse;expect(committed.status(),await committed.text()).toBe(200);const receipt=await committed.json();expect(receipt.studentIds.sort()).toEqual([...students].sort());expect(receipt.supersededSourceIds.sort()).toEqual([a.id,b.id].sort());
 const replay=await call("ccp_occurrence_combination_commit",committed.request().postDataJSON().input);expect(replay.error).toBeUndefined();expect(replay.data.session.id).toBe(receipt.session.id);
 for(const source of [a,b]){const read=await call("ccp_sessions_details",{sessionId:source.id});expect(read.error).toBeUndefined();expect(read.data).toMatchObject({status:"superseded",superseded_by_session_id:receipt.session.id});}
 await page.goto("/schedule?session="+receipt.session.id);
 await expect(page.locator('[data-calendar-session="'+receipt.session.id+'"]').getByRole("button").first()).toBeVisible();
 await expect(page.locator('[data-calendar-session="'+a.id+'"]')).toHaveCount(0);
 await expect(page.locator('[data-calendar-session="'+b.id+'"]')).toHaveCount(0);
 const after=await call("ccp_occurrence_inspect",inspectInput);expect(after.error).toBeUndefined();expect(after.data.canEdit).toBe(false);expect(after.data.studentIds.sort()).toEqual(students.slice(0,2).sort());
 const origin=new URL(page.url()).origin;
 const web=await page.request.post("/api/coaching/occurrence-rosters",{headers:{origin},data:{action:"inspect",input:inspectInput}});expect(web.status(),await web.text()).toBe(200);expect(await web.json()).toEqual(after.data);
 const rejected=await call("ccp_occurrence_roster_correct",{sessionId:a.id,studentIds:[students[0],students[2]],addedGuestIds:[],expectedUpdatedAt:after.data.expectedUpdatedAt,reason:"Attempt to modify an immutable original",idempotencyKey:randomUUID(),confirmed:true});expect(rejected.error?.code).toBe("STALE_REVISION");
 const remaining=await call("ccp_occurrence_inspect",inspectInput);expect(remaining.error).toBeUndefined();expect(remaining.data).toEqual(after.data);
 await page.goto("/coaching/lessons/"+a.id);
 await expect(page.getByText("Combined booking",{exact:true}).first()).toBeVisible();
 await expect(page.getByRole("button",{name:"Edit lesson roster"})).toHaveCount(0);
 await expect(page.getByRole("link",{name:"Open effective lesson"})).toHaveAttribute("href","/coaching/lessons/"+receipt.session.id);
 const history=await call("ccp_lessons_history_unified",{from:date,to:date,workplaceId,limit:50,offset:0});expect(history.error).toBeUndefined();expect(history.data.summary.bookedInstructorMinutes).toBe(60);expect(history.data.summary.canonicalSessionCount).toBe(1);expect(history.data.summary.supersededBookingCount).toBe(2);
});
