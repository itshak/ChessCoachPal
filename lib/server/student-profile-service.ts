import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {teacherStudentJournalRevisionCount} from "@/lib/server/student-journal";
import type { SupabaseClient } from "@supabase/supabase-js";
import {z} from "zod";
import {studentUpdateSchema} from "@/lib/server/api-schemas";
import type {Database} from "@/lib/supabase/successor-database.generated";
import {resolveTeacherWorkplaceFilter,WorkplaceContextError} from "@/lib/server/teacher-workplace-context";
import {workplaceRosterDate} from "@/lib/server/workplace-student-scope";

type Db = SupabaseClient;
// Stored student, dimension and assessment IDs include PostgreSQL UUID values from the frozen
// synthetic seed without RFC version bits. Public input schemas stay strict.
const strengthSummarySchema=z.object({studentId:z.guid(),mode:z.enum(["manual","auto"]),manualStrength:z.number().int().nullable(),effectiveStrength:z.number().nullable(),assessed:z.number().int().nonnegative(),required:z.number().int().nonnegative(),sum:z.number().int().nonnegative(),basis:z.array(z.object({dimensionId:z.guid(),assessmentId:z.guid().nullable(),rating:z.number().int().nullable()}))});
export type StudentStrengthSummary=z.infer<typeof strengthSummarySchema>;
export async function teacherStudentStrengthSummaries(db:Db,ids:string[]){
 if(!workspaceSchemaCandidateEnabled()||!ids.length)return new Map<string,StudentStrengthSummary>();
 const {data,error}=await db.rpc("ccp_student_strength_summary",{p_student_ids:ids});
 const parsed=z.array(strengthSummarySchema).safeParse(data);
 const requested=new Set(ids);
 if(error||!parsed.success||parsed.data.length!==requested.size||new Set(parsed.data.map(row=>row.studentId)).size!==requested.size||parsed.data.some(row=>!requested.has(row.studentId)))
  throw new StudentProfileError(500,"DATABASE_ERROR","Student strength summary unavailable");
 return new Map(parsed.data.map(row=>[row.studentId,row]));
}
async function withStrength<T extends {id:string}>(db:Db,row:T):Promise<T&{strengthSummary?:StudentStrengthSummary}>{
 const summary=(await teacherStudentStrengthSummaries(db,[row.id])).get(row.id);
 return summary?{...row,strengthSummary:summary}:row;
}
export class StudentProfileError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
/** Confirm an owner-scoped row vanished before converting a failed derived read
 * into NOT_FOUND; failed rechecks or existing rows preserve the original error. */
async function rejectVanishedProfile(db:Db,teacherId:string,studentId:string){
  const current=await db.from("students").select("id").eq("teacher_id",teacherId).eq("id",studentId).maybeSingle();
  if(!current.error&&!current.data)throw new StudentProfileError(404,"NOT_FOUND","Student not found");
}
export type StudentProfilePatch = z.infer<typeof studentUpdateSchema>;
export const studentRosterWorkplaceFilter=z.union([z.string().uuid(),z.literal("context"),z.null()]).optional();
/** Bounded, navigable roster. Archived students remain accessible via explicit filter. */
export async function teacherStudentsRoster(db: Db, teacherId: string,
  opts: { query?: string; includeArchived?: boolean; archivedOnly?: boolean;
    workplaceId?:z.infer<typeof studentRosterWorkplaceFilter>; offset?: number; limit?: number } = {}) {
  const limit = Math.min(1000, Math.max(1, opts.limit ?? 1000));
  const offset = Math.min(100000, Math.max(0, opts.offset ?? 0));
  let workplaceId:string|null, today:string|null=null;
  try{
    // Omitted preserves the historical global identity chooser. Roster views
    // opt into the saved context, or explicitly pick All or an owned UUID.
    workplaceId=await resolveTeacherWorkplaceFilter(db,teacherId,
      opts.workplaceId==="context"?undefined:opts.workplaceId??null);
    if(workplaceId)today=await workplaceRosterDate(db,teacherId,workplaceId);
  }catch(error){
    if(error instanceof WorkplaceContextError)throw new StudentProfileError(error.status,error.code,error.message);
    throw new StudentProfileError(500,"DATABASE_ERROR","Workplace roster unavailable");
  }
  if(workplaceId&&!today)throw new StudentProfileError(404,"NOT_FOUND","Workplace not found");
  const mixed=Boolean(workplaceId&&opts.includeArchived&&!opts.archivedOnly);
  const relation="workplace_enrollments!workplace_enrollments_student_id_teacher_id_fkey";
  const projection=workplaceId?(mixed?`*,current_membership:${relation}(),past_membership:${relation}()`:
    `*,membership:${relation}!inner()`):"*";
  let query = db.from("students")
    .select(projection, {count:"exact"})
    .eq("teacher_id", teacherId).order("name").order("id")
    .range(offset, offset + limit - 1);
  if (opts.archivedOnly) query = query.not("archived_at", "is", null);
  else if (!opts.includeArchived) query = query.is("archived_at", null);
  if(workplaceId){
    for(const alias of mixed?["current_membership","past_membership"]:["membership"]){
      query=query.eq(alias+".teacher_id",teacherId).eq(alias+".workplace_id",workplaceId)
        .is(alias+".cancelled_at",null).or(`starts_on.is.null,starts_on.lte.${today}`,{referencedTable:alias});
      const current=mixed?alias==="current_membership":!opts.archivedOnly;
      if(current)query=query.or(`ends_on.is.null,ends_on.gte.${today}`,{referencedTable:alias});
    }
    // PostgREST applies embedded existence to each canonical top-level row;
    // ended intervals are evidence for archived learners only, not active.
    if(mixed)query=query.or("and(archived_at.is.null,current_membership.not.is.null),and(archived_at.not.is.null,past_membership.not.is.null)");
  }
  if (opts.query?.trim()) {
    const literal = opts.query.trim().replace(/[\\%_]/g, "\\$&");
    query = query.ilike("name_search", `%${literal}%`);
  }
  const { data, error, count } = await query;
  if (error || typeof count !== "number")
    throw new StudentProfileError(500,"DATABASE_ERROR","Student roster or pagination count unavailable");
  const rows=(data??[]) as unknown as Database["public"]["Tables"]["students"]["Row"][];
  const summaries=await teacherStudentStrengthSummaries(db,rows.map(row=>row.id));
  return {
    students:rows.map(row=>({...row,strengthSummary:summaries.get(row.id)})),
    nextOffset:count > offset+(data?.length??0) ? offset+(data?.length??0) : null,
  };
}
export async function teacherStudentProfile(db: Db, teacherId: string, studentId: string) {
  const {data,error} = await db.from("students").select("*")
    .eq("teacher_id",teacherId).eq("id",studentId).maybeSingle();
  if (error) throw new StudentProfileError(500,"DATABASE_ERROR","Student lookup failed");
  if (!data) throw new StudentProfileError(404,"NOT_FOUND","Student not found");
  try{return await withStrength(db,data);}
  catch(error){
    // Concurrent approved lifecycle removal can occur between the owned row
    // read and its derived strength read. Distinguish the vanished row from
    // a genuine strength failure; never return stale or fabricated data.
    if(error instanceof StudentProfileError&&error.code==="DATABASE_ERROR"){
      await rejectVanishedProfile(db,teacherId,studentId);
    }
    throw error;
  }
}
/** Append-only, owner-scoped manual chess ratings/strength/goals audit history. */
export async function teacherStudentChessHistory(db:Db,teacherId:string,studentId:string,
  opts:{offset?:number;limit?:number}={}){
 // Query-string values from the website must have the same bounded pagination
 // semantics as MCP's integer schema; never pass NaN or silently clamp.
 const offset=opts.offset??0,limit=opts.limit??50;
 if(!Number.isSafeInteger(offset)||offset<0||offset>100000||
    !Number.isSafeInteger(limit)||limit<1||limit>100)
   throw new StudentProfileError(400,"VALIDATION_ERROR","Invalid chess history pagination");
 await teacherStudentProfile(db,teacherId,studentId);
 const {data,error}=await db.from("student_chess_profile_history")
  .select("id,field_name,previous_value,next_value,created_at")
  .eq("teacher_id",teacherId).eq("student_id",studentId)
  .order("created_at",{ascending:false}).order("id",{ascending:false})
  .range(offset,offset+limit);
 if(error)throw new StudentProfileError(500,"DATABASE_ERROR",
   "Chess profile history unavailable");
 return {studentId,entries:(data??[]).slice(0,limit),
   nextOffset:(data?.length??0)>limit?offset+limit:null};
}

/** Advisory preflight shared by website and delegated MCP. Fail closed on query errors. */
export async function teacherStudentArchivePreview(db: Db, teacherId: string, studentId: string) {
  const student = await teacherStudentProfile(db, teacherId, studentId);
  const now = new Date().toISOString();
  // The authoritative lifecycle preview classifies each dated membership
  // and slot in its own workplace civil timezone. The legacy report keeps
  // its stricter current-workplace blocker for explicit bulk termination.
  const canonical=await db.rpc("ccp_student_lifecycle_preview",{p_student_id:studentId});
  const lifecycle=z.object({activeRecurringSlots:z.number().int().nonnegative(),
    activeGroupMemberships:z.number().int().nonnegative(),currentMemberships:z.array(z.unknown())}).safeParse(canonical.data);
  if(canonical.error||!lifecycle.success)
    throw new StudentProfileError(503,"PREVIEW_UNAVAILABLE","Cannot verify dated membership commitments");
  const checks = await Promise.all([
    // The slot is scheduling intent, not another physical lesson.
    db.from("teaching_sessions").select("id",{count:"exact",head:true})
      .eq("teacher_id",teacherId).eq("student_id",studentId)
      .eq("status","scheduled").gte("starts_at",now)
      .not("slot_id","is",null),
    db.from("teaching_sessions").select("id",{count:"exact",head:true})
      .eq("teacher_id",teacherId).eq("student_id",studentId)
      .eq("status","scheduled").gte("starts_at",now)
      .is("slot_id",null),
    db.from("session_participants")
      .select("session_id,teaching_sessions!session_participants_session_id_teacher_id_fkey!inner(id)",
       {count:"exact",head:true})
      .eq("teacher_id",teacherId).eq("student_id",studentId)
      .eq("teaching_sessions.status","scheduled")
      .gte("teaching_sessions.starts_at",now)
      .is("teaching_sessions.student_id",null),
  ]);
  if (checks.some(({error})=>error))
    throw new StudentProfileError(503,"PREVIEW_UNAVAILABLE","Cannot verify future commitments; archive was not performed");
  const [futurePrivateLessons,futureDirectSessions,futureGroupSessions]=checks.map(({count})=>count??0);
  const blockers={recurringSlots:lifecycle.data.activeRecurringSlots,futurePrivateLessons,futureDirectSessions,
    futureGroupSessions,activeGroupMemberships:lifecycle.data.activeGroupMemberships,currentWorkplaceEnrollments:lifecycle.data.currentMemberships.length};
  return {studentId,archived:Boolean(student.archived_at),updatedAt:student.updated_at,
    blockers,canArchive:Object.values(blockers).every(count=>count===0),
    creditPolicy:"hold_without_refund_transfer_or_expiry_change",
    membershipPolicy:"historical_periods_retained_no_automatic_reenrollment"};
}

/** Website and MCP execute this exact code with the same RLS-bound teacher database client. */
export async function teacherStudentPatch(db: Db, teacherId: string, studentId: string,
  patch: StudentProfilePatch, expectedUpdatedAt?: string) {
  const validated=studentUpdateSchema.safeParse(patch);
  if(!validated.success)throw new StudentProfileError(400,"VALIDATION_ERROR","Invalid student profile changes");
  patch=validated.data;
  if(patch.strengthMode!==undefined){
   if(!workspaceSchemaCandidateEnabled())throw new StudentProfileError(400,"VALIDATION_ERROR","Automatic strength is unavailable");
   if(!expectedUpdatedAt)throw new StudentProfileError(400,"VALIDATION_ERROR","Strength mode requires a reviewed student revision");
  }
  const existing = await teacherStudentProfile(db, teacherId, studentId);
  if (expectedUpdatedAt && existing.updated_at !== expectedUpdatedAt)
    throw new StudentProfileError(409,"CONFLICT","Student was modified; reload before editing");
  const update: Record<string,unknown> = {};
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.nameAliases !== undefined) update.name_aliases = [...new Set(patch.nameAliases.map(x=>x.trim()).filter(Boolean))];
  if (patch.strength !== undefined) update.strength = patch.strength;
  if(patch.strengthMode!==undefined)update.strength_mode=patch.strengthMode;
  if (patch.lichessUsername !== undefined) update.lichess_username = patch.lichessUsername;
  if (patch.chesscomUsername !== undefined) update.chesscom_username = patch.chesscomUsername;
  if (patch.lichessRating !== undefined) update.lichess_rating = patch.lichessRating;
  if (patch.chesscomRating !== undefined) update.chesscom_rating = patch.chesscomRating;
  if(patch.fideId!==undefined)update.fide_id=patch.fideId;
  if(patch.fideFederationCode!==undefined)update.fide_federation_code=patch.fideFederationCode;
  if(patch.nationalFederationPreference!==undefined)
    update.national_federation_preference=patch.nationalFederationPreference;
  if (patch.chessGoals !== undefined) update.chess_goals = patch.chessGoals ?? "";
  if (patch.chessRatings !== undefined) {
    const existingRatings=(existing.chess_ratings??{}) as Record<string,Record<string,number|null>>;
    const merged:Record<string,Record<string,number|null>>={...existingRatings};
    for(const [provider,values] of Object.entries(patch.chessRatings)){
      merged[provider]={...(existingRatings[provider]??{}),...values};
    }
    update.chess_ratings=merged;
  }
  // teacher_notes is NOT NULL in the canonical schema. Treat nullable API
  // clearing as an empty note instead of writing SQL NULL and returning 500.
  if (patch.teacherNotes !== undefined) update.teacher_notes = patch.teacherNotes ?? "";
  if (patch.level !== undefined) update.level = patch.level?.trim() || null;
  if (patch.birthdate !== undefined) update.birthdate = patch.birthdate || null;
  if (patch.practiceStartDate !== undefined) update.practice_start_date = patch.practiceStartDate || null;
  if (!Object.keys(update).length) throw new StudentProfileError(400,"VALIDATION_ERROR","No profile changes specified");
  let request = db.from("students").update(update).eq("teacher_id",teacherId).eq("id",studentId);
  if (expectedUpdatedAt) request = request.eq("updated_at",expectedUpdatedAt);
  const {data,error} = await request.select("*").maybeSingle();
  if (/CAPACITY_EXCEEDED|HOSTED_LIMIT_REACHED/.test(error?.message??""))
    throw new StudentProfileError(409,"CAPACITY_EXCEEDED","Active-student capacity reached");
  if (error?.message?.includes("FUTURE_COMMITMENTS"))
    throw new StudentProfileError(409,"FUTURE_COMMITMENTS","Resolve future commitments before archiving");
  if (error) throw new StudentProfileError(500,"DATABASE_ERROR","Student update failed");
  if (!data) throw new StudentProfileError(409,"CONFLICT","Student changed or was deleted; reload before editing");
  return withStrength(db,data);
}

/** Deletion is distinct from archiving. Never silently cascade linked teaching history. */
export async function teacherStudentDeleteImpact(db: Db, teacherId: string, studentId: string) {
  const student=await teacherStudentProfile(db,teacherId,studentId);
  const references=[
    ["recurringSlots","lesson_slots",true],
    ["directSessions","teaching_sessions",true],["sessionParticipants","session_participants",true],
    ["groupMemberships","group_enrollments",true],["workplaceMemberships","workplace_enrollments",true],
    ["skills","skill_assessments",false],["materialLinks","material_links",true],
    ["observations","chess_observations",true],
    ["materialTeachingEvidence","material_teaching_evidence",true],
    ["events","event_students",false],["credits","credit_packages",false],
    ["chessProfileHistory","student_chess_profile_history",true],
    ["typedHomework","training_assignments",true],
    ["trainingPlans","student_training_plans",true],
    ["historicalAttendance","ccp_historical_attendance_evidence",true],
    ["studentContactLinks","student_contacts",true],
    ["agreements","compensation_agreements",true],
    ["financialObligations","financial_obligations",true],
    ["financialDecisions","participant_financial_decisions",true],
    ["studentBillingAssignments","student_billing_assignments",true],
    ["portalGrants","portal_access_grants",true],
  ] as const;
  const counts=await Promise.all(references.map(([,table,scope])=>{
    let query=db.from(table).select("student_id",{count:"exact",head:true}).eq("student_id",studentId);
    if(scope)query=query.eq("teacher_id",teacherId);
    return query;
  }));
  if(counts.some(row=>row.error)){
    await rejectVanishedProfile(db,teacherId,studentId);
    throw new StudentProfileError(503,"PREVIEW_UNAVAILABLE","Unable to verify linked teaching history; deletion not performed");
  }
  const blockers=Object.fromEntries(references.map(([name],i)=>[name,counts[i].count??0])) as Record<string,number>;
  if(workspaceSchemaCandidateEnabled()){
    try{blockers.journalRevisions=await teacherStudentJournalRevisionCount(db,studentId);
      const sources=await db.from("student_custom_rating_sources").select("id",{head:true,count:"exact"}).eq("student_id",studentId).eq("teacher_id",teacherId);
      if(sources.error)throw sources.error;blockers.customRatingSources=sources.count??0;}
    catch{
      await rejectVanishedProfile(db,teacherId,studentId);
      throw new StudentProfileError(503,"PREVIEW_UNAVAILABLE","Unable to verify journal history; deletion not performed");
    }
  }
  return {studentId,name:student.name,archived:Boolean(student.archived_at),
    updatedAt:student.updated_at,blockers,canDelete:Object.values(blockers).every(count=>count===0)};
}

/** Only empty profiles can be removed through ordinary website/MCP workflows.
 * Historical erasure with regulatory retention requirements needs a dedicated flow.
 */
export async function teacherStudentDelete(db:Db,teacherId:string,studentId:string,expectedUpdatedAt:string){
  const preview=await teacherStudentDeleteImpact(db,teacherId,studentId);
  if(preview.updatedAt!==expectedUpdatedAt)
    throw new StudentProfileError(409,"CONFLICT","Student changed; review deletion impact again");
  if(!preview.canDelete)
    throw new StudentProfileError(409,"HISTORY_DEPENDENCIES",
      "Linked teaching, group, chess progress or financial history exists. Archive the student instead.");
  const {data,error}=await db.from("students").delete().eq("teacher_id",teacherId)
    .eq("id",studentId).eq("updated_at",expectedUpdatedAt)
    .select("id").maybeSingle();
  if(error?.code==="23503" && error.message?.includes("HISTORY_DEPENDENCIES"))
    throw new StudentProfileError(409,"HISTORY_DEPENDENCIES",
      "Linked teaching, group, chess progress or financial history exists. Archive the student instead.");
  if(error)throw new StudentProfileError(409,"DELETE_BLOCKED","Deletion failed; linked history or concurrent edits may exist");
  if(!data)throw new StudentProfileError(409,"CONFLICT","Student changed or was removed; re-read before deleting");
  // Deletion of a student never implies permission to remove an independent
  // contact identity or revoke a separately authorized scoped portal grant.
  return {deleted:true,studentId:data.id};
}
