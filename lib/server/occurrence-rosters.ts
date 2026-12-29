import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {occurrenceRosterRequestSchema,groupRosterPreviewResultSchema,type OccurrenceRosterRequest} from "@/lib/occurrence-roster-contract";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
import {zonedTimeToUtc} from "@/lib/schedule";
export class OccurrenceRosterError extends Error{constructor(public status:number,public code:string,message:string){super(message);}}
function fail(status:number,code:string,message:string):never{throw new OccurrenceRosterError(status,code,message);}
export async function teacherOccurrenceRoster(db:SupabaseClient,teacherId:string,raw:OccurrenceRosterRequest){
 if(!workspaceSchemaCandidateEnabled())fail(503,"OCCURRENCE_ROSTER_UNAVAILABLE","Occurrence roster planning is unavailable");
 const p=occurrenceRosterRequestSchema.safeParse(raw);if(!p.success)fail(400,"VALIDATION_ERROR","Invalid reviewed occurrence roster");
 const request=p.data;
 async function rpc(name:string,args:Record<string,unknown>){
  const {data,error}=await db.rpc(name,args);
  if(error){if(error.code==="42501")fail(404,"NOT_FOUND","Group, learner or workplace unavailable");if(error.code==="22023")fail(400,"VALIDATION_ERROR","Invalid reviewed occurrence roster");if(["23505","23514","40001"].includes(error.code??""))fail(409,"STALE_REVISION","Roster, eligibility or schedule changed. Review again.");fail(503,"DATABASE_ERROR","Occurrence roster unavailable");}
  if(data===null)fail(503,"DATABASE_ERROR","Missing occurrence receipt");return data;
 }
 switch(request.action){
 case "preview":{const x=request.input;const response=groupRosterPreviewResultSchema.safeParse(await rpc("ccp_coaching_group_roster_preview",{p_workplace:x.workplaceId,p_group:x.groupId,p_on:x.occurrenceDate}));if(!response.success)fail(503,"DATABASE_ERROR","Invalid group roster response");return response.data;}
 case "create":{const x=request.input;
  let query=db.from("workplaces").select("id,timezone").eq("teacher_id",teacherId).is("archived_at",null);
  query=x.workplaceId?query.eq("id",x.workplaceId):query.eq("kind","personal");
  const wp=await query.maybeSingle();if(wp.error)fail(503,"DATABASE_ERROR","Unable to verify workplace");if(!wp.data)fail(404,"NOT_FOUND","Workplace unavailable");
  let startsAt:string;try{startsAt=zonedTimeToUtc(x.date,x.time,wp.data.timezone,"reject").toISOString();}catch{fail(400,"VALIDATION_ERROR","Invalid local lesson time");}
  if(x.groupId)return rpc("ccp_coaching_create_group_mixed",{p_workplace:x.workplaceId,p_group:x.groupId,p_start:startsAt,p_title:x.title,p_location:x.location,p_duration_resolution:x.durationResolution,p_duration:x.durationMinutes,p_student_ids:x.studentIds,p_guest_ids:x.guestIds,p_roster_digest:x.rosterDigest,p_request:x.idempotencyKey,p_confirmed:x.confirmed});
  try{return await coachingSuccessorCall(db,"session.create",{workplaceId:x.workplaceId,studentId:x.studentIds.length===1?x.studentIds[0]:null,groupId:null,adHocStudents:x.studentIds.length>1?x.studentIds:null,startsAt,title:x.title,location:x.location,durationResolution:x.durationResolution,durationMinutes:x.durationMinutes,idempotencyKey:x.idempotencyKey,confirmed:x.confirmed});}
  catch(e){if(e instanceof SuccessorCommandError)fail(e.status,e.code,e.message);throw e;}
 }
 case "materialize":{const x=request.input;return rpc("ccp_coaching_materialize_group_mixed",{p_series:x.seriesId,p_on:x.occurrenceDate,p_slot_revision:x.expectedSlotRevision,p_student_ids:x.studentIds,p_guest_ids:x.guestIds,p_roster_digest:x.rosterDigest,p_request:x.idempotencyKey,p_confirmed:x.confirmed});}
 case "correct":{const x=request.input;return rpc("ccp_coaching_correct_roster_mixed",{p_session:x.sessionId,p_student_ids:x.studentIds,p_expected_revision:x.expectedUpdatedAt,p_request:x.idempotencyKey,p_reason:x.reason,p_approved:x.confirmed,p_added_guest_ids:x.addedGuestIds});}
 }
}
