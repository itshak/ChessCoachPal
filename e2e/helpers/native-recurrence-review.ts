import {randomUUID} from "node:crypto";
import {expect,type Page} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import type {delegatedTool} from "./delegated-mcp";
import {financeClient} from "./native-finance";
import {reviewedKey} from "./native-invoice";
import {createNativeSeries} from "./native-series";

export const scopedPath="/api/coaching/calendar/slots/scoped";
export const previewTool="ccp_recurring_series_edit_preview",commitTool="ccp_recurring_series_edit_commit";
type Call=Awaited<ReturnType<typeof delegatedTool>>;
export async function recurrenceReviewFixture(page:Page,call:Call,email:string,timezone="UTC"){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const owner=await admin.from("teachers").select("id").eq("email",email).single();
 expect(owner.error).toBeNull();const teacherId=owner.data!.id;
 expect((await admin.from("teacher_settings").upsert({teacher_id:teacherId,timezone})).error).toBeNull();
 const f=financeClient(page,call);
 const workplaceId=(await f.run("ccp_workplaces_create",{name:"Synthetic review venue "+randomUUID(),timezone,currency:"USD",idempotencyKey:randomUUID()})).entityId;
 const studentId=await f.learner(workplaceId);
 const rows=async(table:string)=>{
  const query=admin.from(table).select("*").eq("teacher_id",teacherId);
  const result=await (table==="session_participants"?query.order("session_id").order("student_id"):
   query.order(table==="agent_tool_receipts"?"idempotency_key":"id"));
  expect(result.error,table).toBeNull();return result.data!;
 };
 const state=()=>Promise.all(["lesson_slots","teaching_sessions","slot_occurrence_exceptions","agent_tool_receipts"].map(rows));
 const create=(from:string,to:string|null,localTime="09:00",durationMinutes=45)=>createNativeSeries(call,{workplaceId,studentId,weekday:new Date(from+"T00:00:00Z").getUTCDay(),localTime,from,to,durationMinutes});
 const preview=async(input:Record<string,unknown>)=>{
  const response=await page.request.post(scopedPath,{headers:f.headers,data:input});
  expect(response.status(),await response.text()).toBe(200);const value=await response.json();
  expect(await f.run(previewTool,input)).toEqual(value);return value;
 };
 const commit=async(input:Record<string,unknown>)=>{
  const response=await page.request.put(scopedPath,{headers:f.headers,data:input});
  expect(response.status(),await response.text()).toBe(200);const value=await response.json();
  expect(await f.run(commitTool,input)).toEqual({...value,replayed:true});return value;
 };
 const deny=async(input:Record<string,unknown>,code:string,status:number,write=false)=>{
  const response=await page.request[write?"put":"post"](scopedPath,{headers:f.headers,data:input});
  expect(response.status(),await response.text()).toBe(status);expect((await response.json()).code).toBe(code);
  expect((await call(write?commitTool:previewTool,input)).error?.code).toBe(code);
 };
 const approve=(input:Record<string,unknown>,review:{reviewDigest:string})=>({...input,reviewDigest:review.reviewDigest,...reviewedKey()});
 return {admin,teacherId,f,workplaceId,studentId,rows,state,create,preview,commit,deny,approve};
}
export const dateOffset=(day:string,n:number)=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
