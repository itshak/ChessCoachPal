import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {occurrenceRosterRequestSchema,groupRosterPreviewResultSchema,occurrenceInspectResultSchema,combinationPreviewResultSchema,type OccurrenceRosterRequest} from "@/lib/occurrence-roster-contract";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
import {zonedTimeToUtc,toLocalDateString} from "@/lib/schedule";
export class OccurrenceRosterError extends Error{constructor(public status:number,public code:string,message:string){super(message);}}
function fail(status:number,code:string,message:string):never{throw new OccurrenceRosterError(status,code,message);}
export async function teacherOccurrenceRoster(db:SupabaseClient,teacherId:string,raw:OccurrenceRosterRequest){
 if(!workspaceSchemaCandidateEnabled())fail(503,"OCCURRENCE_ROSTER_UNAVAILABLE","Occurrence roster planning is unavailable");
 const p=occurrenceRosterRequestSchema.safeParse(raw);if(!p.success)fail(400,"VALIDATION_ERROR","Invalid reviewed occurrence roster");
 const request=p.data;
 async function rpc(name:string,args:Record<string,unknown>){
  const {data,error}=await db.rpc(name,args);
  if(error){if(error.code==="42501")fail(404,"NOT_FOUND","Group, learner or workplace unavailable");if(error.code==="22023")fail(400,"VALIDATION_ERROR","Invalid reviewed occurrence roster");if(error.message?.includes("COMBINATION_EXISTING_EVIDENCE_OR_TERMS_REQUIRES_RECONCILIATION"))fail(409,"COMBINATION_RECONCILIATION_REQUIRED","An appointment has existing notes, evidence or financial terms. Reconcile those explicitly before combining.");if(error.message?.includes("COMBINATION_INCOMPATIBLE_BOOKINGS"))fail(409,"COMBINATION_INCOMPATIBLE","Choose compatible same-workplace, same-day, equal-duration and equal-location bookings; a named group must be the anchor.");if(["23505","23514","40001"].includes(error.code??""))fail(409,"STALE_REVISION","Roster, eligibility or schedule changed. Review again.");fail(503,"DATABASE_ERROR","Occurrence roster unavailable");}
  if(data===null)fail(503,"DATABASE_ERROR","Missing occurrence receipt");return data;
 }
 switch(request.action){
 case "combinePreview":{const x=request.input;const result=combinationPreviewResultSchema.safeParse(await rpc("ccp_coaching_preview_combination",{p_sessions:x.bookings,p_anchor:x.anchorSessionId,p_title:x.title}));if(!result.success)fail(503,"DATABASE_ERROR","Invalid combination preview response");return result.data;}
 case "combineCommit":{const x=request.input;return rpc("ccp_coaching_commit_combination",{p_sessions:x.bookings,p_anchor:x.anchorSessionId,p_title:x.title,p_expected_hash:x.expectedHash,p_reason:x.reason,p_request:x.idempotencyKey,p_confirmed:x.confirmed});}
 case "inspect":{const x=request.input;
  if(x.source==="series"){
   const rule=await db.from("lesson_slots").select("group_id,student_id,workplace_id,updated_at").eq("teacher_id",teacherId).eq("series_id",x.seriesId!).eq("active",true).lte("start_date",x.occurrenceDate!).or("end_date.is.null,end_date.gte."+x.occurrenceDate).maybeSingle();
   if(rule.error||!rule.data||rule.data.updated_at!==x.expectedSlotRevision )fail(409,"STALE_REVISION","Projected group lesson unavailable or changed");
   if(!rule.data.group_id)return occurrenceInspectResultSchema.parse({workplaceId:rule.data.workplace_id,groupId:null,occurrenceDate:x.occurrenceDate,studentIds:rule.data.student_id?[rule.data.student_id]:[],guestIds:[],memberIds:[],rosterDigest:null,expectedUpdatedAt:rule.data.updated_at,guestCoachPolicy:null,canEdit:false});
   const roster=groupRosterPreviewResultSchema.parse(await rpc("ccp_coaching_group_roster_preview",{p_workplace:rule.data.workplace_id,p_group:rule.data.group_id,p_on:x.occurrenceDate}));
   const memberIds=roster.members.map(m=>m.studentId);
   return occurrenceInspectResultSchema.parse({workplaceId:roster.workplaceId,groupId:roster.groupId,occurrenceDate:roster.occurrenceDate,studentIds:memberIds,guestIds:[],memberIds,rosterDigest:roster.rosterDigest,expectedUpdatedAt:rule.data.updated_at,guestCoachPolicy:null,canEdit:true});
  }
  const session=await db.from("teaching_sessions").select("id,group_id,student_id,roster_mode,workplace_id,starts_at,local_timezone,slot_occurrence_date,updated_at,status,guest_coach_per_student_policy").eq("teacher_id",teacherId).eq("id",x.sessionId!).maybeSingle();
  if(session.error)fail(503,"DATABASE_ERROR","Unable to read occurrence");if(!session.data)fail(404,"NOT_FOUND","Lesson unavailable");
  const s=session.data;
  const participants=await db.from("session_participants").select("student_id,is_group_guest",{count:"exact"}).eq("teacher_id",teacherId).eq("session_id",s.id).order("student_id").limit(100);
  if(participants.error||!participants.data||participants.count!==participants.data.length)fail(503,"DATABASE_ERROR","Unable to read complete frozen roster");
  const on=s.slot_occurrence_date??toLocalDateString(new Date(s.starts_at),s.local_timezone);
  const group=s.group_id?groupRosterPreviewResultSchema.parse(await rpc("ccp_coaching_group_roster_preview",{p_workplace:s.workplace_id,p_group:s.group_id,p_on:on})):null;
  const after=await db.from("teaching_sessions").select("updated_at").eq("teacher_id",teacherId).eq("id",s.id).maybeSingle();
  if(after.error||after.data?.updated_at!==s.updated_at)fail(409,"STALE_REVISION","Lesson changed while reviewing roster");
  return occurrenceInspectResultSchema.parse({workplaceId:s.workplace_id,groupId:s.group_id,occurrenceDate:on,studentIds:participants.data.map(p=>p.student_id),guestIds:participants.data.filter(p=>p.is_group_guest).map(p=>p.student_id),memberIds:group?.members.map(m=>m.studentId)??[],rosterDigest:group?.rosterDigest??null,expectedUpdatedAt:s.updated_at,guestCoachPolicy:s.guest_coach_per_student_policy,canEdit:s.status!=="superseded"&&(!!s.group_id||s.roster_mode==="ad_hoc")});
 }
 case "reviewCompensation":{const x=request.input;return rpc("ccp_coaching_review_guest_compensation",{p_session:x.sessionId,p_expected_revision:x.expectedUpdatedAt,p_policy:x.policy,p_reason:x.reason,p_request:x.idempotencyKey,p_confirmed:x.confirmed});}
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
