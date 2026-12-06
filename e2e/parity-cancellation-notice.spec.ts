import {mailpitMessagesTo} from "./helpers/mailpit";
import {createHash,randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {createNativeLesson} from "./helpers/native-lesson";

test("PARITY: reviewed teacher cancellation queues one private-safe notice and replays across website and MCP",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const f=financeClient(page,call);
 const workplaceId=await f.venue(),studentId=await f.learner(workplaceId);
 const lesson=await createNativeLesson(call,{workplaceId,studentId,title:"Synthetic cancellation",startsAt:"2063-05-12T09:00:00Z",durationMinutes:45});
 const path="/api/coaching/sessions/"+lesson.id+"/attendance";
 const before=await f.run("ccp_session_attendance_list",{sessionId:lesson.id});
 expect(before).toHaveLength(1);
 expect(before[0].status).toBe("unmarked");
 const input={studentId,status:"teacher_cancelled",note:"Private note "+randomUUID(),cancelReason:"Private reason "+randomUUID(),noticeAt:null,expectedUpdatedAt:null,expectedSessionUpdatedAt:before[0].sessionUpdatedAt,idempotencyKey:randomUUID(),confirmed:true,notifyFamily:true};
 const put=(data:Record<string,unknown>)=>page.request.put(path,{headers:f.headers,data});
 expect((await put({...input,status:"present"})).status()).toBe(400);
 expect((await put(input)).status()).toBe(409);
 expect((await call("ccp_session_attendance_set",{sessionId:lesson.id,...input})).error?.code).toBe("CONFLICT");
 expect(await f.run("ccp_session_attendance_list",{sessionId:lesson.id})).toEqual(before);
 const email="synthetic-"+randomUUID()+"@example.invalid";
 const contact=await f.run("ccp_contacts_create",{displayName:"Synthetic guardian",email,idempotencyKey:randomUUID(),confirmed:true});
 await f.run("ccp_student_contacts_link",{studentId,contactId:contact.id,relationshipLabel:"Guardian",isLegalGuardian:true,mayReceiveMessages:true,idempotencyKey:randomUUID(),confirmed:true});
 const response=await put(input);
 expect(response.status(),await response.text()).toBe(200);
 const receipt=await response.json();
 expect(receipt.notificationsQueued).toBe(1);
 expect(await f.run("ccp_session_attendance_set",{sessionId:lesson.id,...input})).toEqual({...receipt,replayed:true});
 const rows=await admin.from("ccp_delivery_outbox").select("kind,payload,event_key").eq("session_id",lesson.id);
 expect(rows.error).toBeNull();
 expect(rows.data).toHaveLength(1);
 const queued=rows.data![0];
 expect(queued.kind).toBe("session_cancel_contacts");
 expect(queued.event_key).toBe("session-cancel:"+input.idempotencyKey+":"+studentId);
 expect(queued.payload).toMatchObject({sessionId:lesson.id,studentId,contactId:contact.id,requestId:input.idempotencyKey,emailDigest:createHash("sha256").update(email).digest("hex"),timezone:"UTC"});
 expect(queued.payload.linkId).toBeTruthy();
 expect(queued.payload.linkRevision).toBeGreaterThan(0);
 expect(queued.payload.attendanceUpdatedAt).toBeTruthy();
 expect(JSON.stringify(queued.payload)).not.toContain(email);
 expect(JSON.stringify(queued.payload)).not.toContain(input.note);
 expect(JSON.stringify(queued.payload)).not.toContain(input.cancelReason);
 const after=await page.request.get(path);
 expect(after.ok()).toBeTruthy();
 expect(await after.json()).toEqual(await f.run("ccp_session_attendance_list",{sessionId:lesson.id}));

 // Exercise the real scheduler and captured SMTP on the disposable stack,
 // not only the SQL queue or mocked email adapter.
 expect(process.env.CRON_SECRET,"Set an ephemeral CI scheduler secret").toBeTruthy();
 const cron="/api/cron/canonical-outbox";
 expect((await page.request.post(cron)).status()).toBe(401);
 const authorization={Authorization:"Bearer "+process.env.CRON_SECRET};
 const state=async(sessionId:string)=>{
  const result=await admin.from("ccp_delivery_outbox").select("state,attempts,failure_code").eq("session_id",sessionId).single();
  expect(result.error).toBeNull();return result.data!;
 };
 const drain=async(sessionId:string,expected:string)=>{
  // Other synthetic queued intents may precede this one. Bound the work.
  for(let i=0;i<10;i++){
   const r=await request.post(cron,{headers:authorization});
   expect(r.status(),await r.text()).toBe(200);
   if((await state(sessionId)).state===expected)return;
  }
  expect((await state(sessionId)).state).toBe(expected);
 };
 await drain(lesson.id,"sent");
 expect(await state(lesson.id)).toMatchObject({attempts:1,failure_code:null});
 await expect.poll(async()=> (await mailpitMessagesTo(request,email)).length,{timeout:10000}).toBe(1);
 const messages=await mailpitMessagesTo(request,email);
 const mailOrigin=process.env.CCP_MAIL_TEST_ORIGIN??"http://127.0.0.1:54324";
 const message=await request.get(mailOrigin+"/api/v1/message/"+encodeURIComponent(messages[0].ID));
 expect(message.status()).toBe(200);
 const content=JSON.stringify(await message.json());
 expect(content).not.toContain(input.note);
 expect(content).not.toContain(input.cancelReason);
 expect((await request.post(cron,{headers:authorization})).status()).toBe(200);
 expect(await mailpitMessagesTo(request,email)).toHaveLength(1);

 // Change the exact reviewed recipient before a second queued notification
 // is delivered. The worker must cancel, never substitute the new address.
 const another=await createNativeLesson(call,{workplaceId,studentId,title:"Second reviewed cancellation",startsAt:"2063-05-12T11:00:00Z",durationMinutes:45});
 const marks=await f.run("ccp_session_attendance_list",{sessionId:another.id});
 const second={...input,sessionId:another.id,expectedSessionUpdatedAt:marks[0].sessionUpdatedAt,idempotencyKey:randomUUID()};
 expect(await f.run("ccp_session_attendance_set",second)).toMatchObject({notificationsQueued:1});
 const replacement="changed-"+randomUUID()+"@example.invalid";
 expect((await admin.from("contacts").update({email:replacement}).eq("id",contact.id)).error).toBeNull();
 await drain(another.id,"cancelled");
 expect(await state(another.id)).toMatchObject({attempts:1,failure_code:"no_approved_contact_email"});
 expect(await mailpitMessagesTo(request,email)).toHaveLength(1);
 expect(await mailpitMessagesTo(request,replacement)).toHaveLength(0);
});
