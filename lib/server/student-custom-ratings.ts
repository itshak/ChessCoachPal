import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {customRatingReadSchema,customRatingSourceSchema,customRatingRecordSchema,customRatingPageSchema} from "@/lib/custom-rating-contract";
import {getPolicy} from "@/lib/server/scheduling";
import {toLocalDateString} from "@/lib/schedule";
export class CustomRatingError extends Error{constructor(public status:number,public code:string,message:string){super(message)}}
function available(){if(!workspaceSchemaCandidateEnabled())throw new CustomRatingError(503,"RATINGS_UNAVAILABLE","Custom ratings unavailable")}
function fail(error:{code?:string}|null):never{
 if(error?.code==="42501")throw new CustomRatingError(404,"NOT_FOUND","Student or custom source not found");
 if(error?.code==="23505"||error?.code==="40001")throw new CustomRatingError(409,"CONFLICT","Custom source name or request already used; review again");
 if(error?.code==="22023")throw new CustomRatingError(400,"VALIDATION_ERROR","Invalid custom rating request");
 throw new CustomRatingError(503,"RATINGS_UNAVAILABLE","Custom ratings unavailable");
}
export async function teacherCustomRatingRead(db:SupabaseClient,teacherId:string,raw:z.input<typeof customRatingReadSchema>){
 available();const x=customRatingReadSchema.parse(raw);
 const student=await db.from("students").select("id").eq("teacher_id",teacherId).eq("id",x.studentId).maybeSingle();
 if(student.error)fail(student.error);if(!student.data)fail({code:"42501"});
 const sources=await db.from("student_custom_rating_sources").select("id,name,unit").eq("teacher_id",teacherId).eq("student_id",x.studentId).order("name").order("id").limit(50);
 if(sources.error)fail(sources.error);
 const selected=x.sourceId??sources.data?.[0]?.id??null;
 if(selected&&!sources.data?.some(row=>row.id===selected))fail({code:"42501"});
 const history=selected?await db.from("student_custom_rating_observations").select("id,rating,observed_on,created_at").eq("teacher_id",teacherId).eq("student_id",x.studentId).eq("source_id",selected).order("observed_on",{ascending:false}).order("created_at",{ascending:false}).order("id",{ascending:false}).range(x.offset,x.offset+x.limit):{data:[],error:null};
 if(history.error)fail(history.error);
 return customRatingPageSchema.parse({studentId:x.studentId,sources:sources.data??[],sourceId:selected,observations:(history.data??[]).slice(0,x.limit),nextOffset:(history.data?.length??0)>x.limit?x.offset+x.limit:null});
}
export async function teacherCustomRatingCreate(db:SupabaseClient,raw:z.input<typeof customRatingSourceSchema>){
 available();const x=customRatingSourceSchema.parse(raw);
 const {data,error}=await db.rpc("ccp_custom_rating_source_create",{p_student:x.studentId,p_source:x.sourceId,p_name:x.name,p_request:x.requestId,p_confirmed:x.confirmed});
 if(error)fail(error);return data;
}
export async function teacherCustomRatingRecord(db:SupabaseClient,teacherId:string,raw:z.input<typeof customRatingRecordSchema>){
 available();const x=customRatingRecordSchema.parse(raw);
 const policy=await getPolicy(db,teacherId);
 if(x.observedOn>toLocalDateString(new Date(),policy.timezone))fail({code:"22023"});
 const {data,error}=await db.rpc("ccp_custom_rating_record",{p_student:x.studentId,p_source:x.sourceId,p_observation:x.observationId,p_rating:x.rating,p_observed_on:x.observedOn,p_request:x.requestId,p_confirmed:x.confirmed});
 if(error)fail(error);return data;
}
