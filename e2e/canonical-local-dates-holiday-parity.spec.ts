import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";
import {materializeNativeSeries} from "./helpers/native-series";

test("PARITY:PARITY-canonical-local-time-dst-holiday-manual-exception honors local recurrence, protected cancellation and workplace isolation on web and MCP",async({page,request,isolatedTeacher})=>{
 const tool=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,tool);
 const workplaceId=(await f.run("ccp_workplaces_create",{name:"New York classroom "+randomUUID(),timezone:"America/New_York",currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID()})).entityId;
 const studentId=await f.learner(workplaceId);
 // Choose the next future March independently of the runner's civil date.
 const year=new Date().getUTCFullYear()+1;
 const march=new Date(Date.UTC(year,2,1)),firstSunday=1+(7-march.getUTCDay())%7;
 const dates=[0,7,14].map(n=>new Date(Date.UTC(year,2,firstSunday+n)).toISOString().slice(0,10));
 const input={studentId,workplaceId,groupId:null,weekday:0,localTime:"09:00",from:dates[0],to:dates[2],
  durationMinutes:60,durationResolution:"specified",location:null,...reviewedKey()};
 const created=await page.request.post("/api/coaching/calendar/slots",{headers:f.headers,data:input});
 expect(created.status(),await created.text()).toBe(200);
 const receipt=await created.json(),rule=receipt.series;
 expect(await f.run("ccp_recurring_slots_create",input)).toEqual({...receipt,replayed:true});
 const forecast=()=>f.paired("calendar.preview","ccp_coaching_preview_calendar",{workplaceId,studentId,from:dates[0],to:dates[2]});
 const planned=await forecast();
 expect(planned.occurrences.map((x:{on:string})=>x.on)).toEqual(dates);
 const instants=dates.map((day,i)=>day+(i===0?"T14:00:00.000Z":"T13:00:00.000Z"));
 expect(planned.occurrences.map((x:{startsAt:string})=>new Date(x.startsAt).toISOString())).toEqual(instants);
 const sessions=[];
 for(const date of dates)sessions.push(await materializeNativeSeries(tool,rule,date));
 const middle=sessions[1];
 // A holiday is an explicit coach decision, not an inferred public calendar.
 const cancellation={changes:{status:"cancelled"},attendance:[{studentId,status:"teacher_cancelled",
  expectedUpdatedAt:null,note:"Reviewed regional holiday",cancelReason:"Regional holiday",noticeAt:null}],expectedUpdatedAt:middle.updated_at,...reviewedKey()};
 const cancelled=await page.request.patch("/api/coaching/sessions/"+middle.id+"/lifecycle",{headers:f.headers,data:{operation:"lesson.observe",...cancellation}});
 expect(cancelled.status(),await cancelled.text()).toBe(200);
 const saved=await cancelled.json();expect(saved.session).toMatchObject({id:middle.id,status:"cancelled"});
 expect(await f.run("ccp_sessions_cancel",{sessionId:middle.id,...cancellation})).toEqual({...saved,replayed:true});
 const after=[];
 for(const date of dates)after.push(await materializeNativeSeries(tool,rule,date));
 expect(after.map(s=>s.status)).toEqual(["scheduled","cancelled","scheduled"]);
 expect(after.map(s=>s.id)).toEqual(sessions.map(s=>s.id));
 expect(after.map(s=>s.slot_occurrence_date)).toEqual(dates);
 expect(after.map(s=>new Date(s.starts_at).toISOString())).toEqual(instants);
 expect((await forecast()).occurrences).toEqual([]);
 const website=await page.request.get("/api/coaching/calendar/slots?studentId="+studentId);
 expect(website.status(),await website.text()).toBe(200);
 expect(await f.run("ccp_recurring_slots_list",{studentId})).toEqual(await website.json());
 const otherWork=await f.venue();
 const denied={...input,workplaceId:otherWork,...reviewedKey()};
 const webDenied=await page.request.post("/api/coaching/calendar/slots",{headers:f.headers,data:denied});
 // Both venues belong to this coach, but the learner has no enrollment
 // covering the proposed rule in the second venue: a business conflict.
 expect(webDenied.status()).toBe(409);
 expect((await webDenied.json()).code).toBe("23514");
 expect((await tool("ccp_recurring_slots_create",denied)).error?.code).toBe("23514");
 expect(await f.run("ccp_recurring_slots_list",{studentId})).toEqual(await website.json());
});
