import {randomUUID} from "node:crypto";
import {createClient,type SupabaseClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import type {delegatedTool} from "./delegated-mcp";

type Caller=Awaited<ReturnType<typeof delegatedTool>>;
export async function createNativeSeries(call:Caller,input:{workplaceId:string;studentId:string;weekday:number;localTime:string;from:string;to:string|null;durationMinutes?:number}){
 const result=await call("ccp_coaching_create_series",{...input,groupId:null,location:null,
  durationResolution:"specified",durationMinutes:input.durationMinutes??45,idempotencyKey:randomUUID(),confirmed:true});
 expect(result.error).toBeUndefined();return result.data.series;
}
export async function splitNativeSeries(call:Caller,rule:{id:string;updated_at:string;duration_minutes:number},cutoff:string,localTime:string){
 const result=await call("ccp_coaching_split_series",{slotId:rule.id,cutoff,expectedUpdatedAt:rule.updated_at,localTime,
  location:null,durationResolution:"specified",durationMinutes:rule.duration_minutes,retire:false,idempotencyKey:randomUUID(),confirmed:true});
 expect(result.error).toBeUndefined();return result.data.tail;
}
export async function readNativeRule(admin:SupabaseClient,teacherId:string,id:string){
 const result=await admin.from("lesson_slots").select("*").eq("teacher_id",teacherId).eq("id",id).single();
 expect(result.error).toBeNull();return result.data!;
}
export async function materializeNativeSeries(call:Caller,rule:{series_id:string;updated_at:string},on:string){
 const result=await call("ccp_coaching_materialize_occurrence",{seriesId:rule.series_id,on,expectedSlotRevision:rule.updated_at,idempotencyKey:randomUUID()});
 expect(result.error).toBeUndefined();return result.data.session;
}
// Disposable fixture cleanup exercises the trusted, owner-confirmed erasure
// boundary rather than directly deleting protected teaching/financial rows.
export async function eraseNativeSeriesFixture(admin:SupabaseClient,url:string,teacherId:string,email:string,password:string){
 if(!["localhost","127.0.0.1","[::1]"].includes(new URL(url).hostname))throw new Error("Fixture erasure requires disposable loopback Supabase");
 const teacher=await admin.from("teachers").select("id").eq("id",teacherId).maybeSingle();
 expect(teacher.error).toBeNull();
 if(teacher.data){
  const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  expect((await db.auth.signInWithPassword({email,password})).error).toBeNull();
  const requestId=randomUUID();
  expect((await db.rpc("ccp_teacher_account_erasure_request",{p_request_id:requestId,p_confirmed:true,p_confirmation:"DELETE MY ACCOUNT"})).error).toBeNull();
  expect((await admin.rpc("ccp_teacher_account_erase",{p_owner:teacherId,p_request_id:requestId})).error).toBeNull();
 }
 expect((await admin.auth.admin.deleteUser(teacherId,true)).error).toBeNull();
}
