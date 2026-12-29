import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

test.skip(process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE!=="true","Inactive schema candidate");
test("PARITY: one regular group lesson with a guest uses Calendar and identical delegated tools",async({page,request,isolatedTeacher})=>{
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
