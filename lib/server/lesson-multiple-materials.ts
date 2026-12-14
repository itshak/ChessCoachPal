import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {DailyCloseError} from "@/lib/server/daily-lesson-close";
import {teacherDailyCombinedPreview} from "@/lib/server/daily-lesson-combined";
import {multiMaterialPreviewInput,multiMaterialCommitInput} from "@/lib/server/lesson-multiple-materials-contract";
const fail=(status:number,code:string,message:string)=>new DailyCloseError(status,code,message);
function available(){if(!workspaceSchemaCandidateEnabled())throw fail(503,"MULTI_MATERIAL_UNAVAILABLE","Multiple-material recording unavailable")}
export async function teacherMultiMaterialPreview(db:SupabaseClient,owner:string,raw:z.input<typeof multiMaterialPreviewInput>){
 available();const x=multiMaterialPreviewInput.parse(raw),{materials,...common}=x;
 const results=await Promise.all(materials.map(m=>teacherDailyCombinedPreview(db,owner,{...common,materialId:m.materialId,taughtStudentIds:m.learners.map(l=>l.studentId)})));
 const first=results[0];
 if(results.some(r=>r.proposed.expectedUpdatedAt!==first.proposed.expectedUpdatedAt||r.proposed.workplaceId!==first.proposed.workplaceId||r.proposed.occurredOn!==first.proposed.occurredOn||
  JSON.stringify(r.proposed.attendance)!==JSON.stringify(first.proposed.attendance)))throw fail(409,"STALE_REVISION","Lesson changed during material review");
 return {requiresConfirmation:true as const,inferredMastery:false as const,title:first.title,roster:first.roster,
  materials:results.map(r=>r.material),proposed:{...common,attendance:first.proposed.attendance,workplaceId:first.proposed.workplaceId,occurredOn:first.proposed.occurredOn,
   materials:results.map((r,i)=>({materialId:r.material.id,materialRevision:r.material.revision,contentRevision:r.material.contentRevision,learners:[...materials[i].learners].sort((a,b)=>a.studentId.localeCompare(b.studentId))}))}};
}
const uuid=z.string().uuid();
const receipt=z.object({sessionId:uuid,workplaceId:uuid,status:z.literal("completed"),attendanceCount:z.number().int().min(1).max(50),
 materials:z.array(z.object({materialId:uuid,materialRevision:z.string(),contentRevision:z.string(),linkId:uuid,evidenceIds:z.array(uuid).min(1).max(50)}).strict()).min(1).max(10),
 instructorOutcome:z.enum(["unknown","worked","available","not_performed"]),instructorOutcomeNote:z.string(),
 oneTransaction:z.literal(true),inferredMastery:z.literal(false),replayed:z.boolean()}).strict();
export async function teacherMultiMaterialCommit(db:SupabaseClient,raw:z.input<typeof multiMaterialCommitInput>){
 available();const x=multiMaterialCommitInput.parse(raw);
 const {data,error}=await db.rpc("ccp_coaching_daily_complete_with_materials",{p_session:x.sessionId,p_workplace:x.workplaceId,p_context_workplace:x.dailyWorkplaceId,
  p_expected_revision:x.expectedUpdatedAt,p_lesson_note:x.lessonNote??null,p_attendance:x.attendance,p_materials:x.materials,p_occurred_on:x.occurredOn,
  p_request:x.requestId,p_confirmed:x.confirmed,p_instructor_observation:x.instructorObservation});
 if(error){
  if(error.code==="42501")throw fail(404,"NOT_FOUND","Lesson or material not found");
  if(["40001","23505","23514","55P03"].includes(error.code))throw fail(409,"STALE_REVISION","Lesson or material changed; review again");
  if(["22023","22P02","22003"].includes(error.code))throw fail(400,"VALIDATION_ERROR","Invalid material recording");
  throw fail(503,"DATABASE_ERROR","Unable to verify completion; retry the same reviewed request");
 }
 const r=receipt.safeParse(data);
 if(!r.success||r.data.sessionId!==x.sessionId||r.data.workplaceId!==x.workplaceId||r.data.attendanceCount!==x.attendance.length||
  r.data.materials.length!==x.materials.length||new Set(r.data.materials.map(m=>m.materialId)).size!==x.materials.length||
  r.data.materials.some(m=>!x.materials.some(v=>v.materialId===m.materialId&&v.materialRevision===m.materialRevision&&v.contentRevision===m.contentRevision&&v.learners.length===m.evidenceIds.length))||
  (x.instructorObservation.instructorOutcome!==undefined&&(r.data.instructorOutcome!==x.instructorObservation.instructorOutcome||r.data.instructorOutcomeNote!==x.instructorObservation.instructorOutcomeNote)))
  throw fail(503,"DATABASE_ERROR","Unable to verify completion; retry the same reviewed request");
 return r.data;
}
