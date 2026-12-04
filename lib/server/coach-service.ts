import {groupMembershipJoinSchema,groupMembershipCloseSchema,groupMembershipReadSchema,groupMembershipResultSchema,type GroupMemberRow,workplaceMembershipEndSchema,workplaceMembershipEndPreviewSchema,type WorkplaceMembershipEndInput} from "@/lib/group-membership";
import type {z} from "zod";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
import {canonicalAttendanceList,CanonicalAttendanceError} from "@/lib/server/canonical-session-attendance";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {Database} from "@/lib/supabase/successor-database.generated";
import {workplaceRosterDate} from "@/lib/server/workplace-student-scope";

/**
 * One domain surface for browser requests and AI tool adapters.
 * Always use a user-scoped Supabase client; never use the service role here.
 * Database RLS AND composite owner FKs enforce isolation.
 */
export class CoachError extends Error {
  constructor(
    public code: "NOT_FOUND" | "CONFLICT" | "VALIDATION_ERROR" | "DATABASE_ERROR" | "TOO_MANY_WORKPLACES" |
      "ARCHIVED_STUDENT_CONFIRMATION_REQUIRED" | "CAPACITY_EXCEEDED" | "PREVIEW_UNAVAILABLE",
    public status: number,
    message: string
  ) {
    super(message);
  }
}

type Db = SupabaseClient;
const problem = (message = "Database operation failed") =>
  new CoachError("DATABASE_ERROR", 500, message);
const notFound = () => new CoachError("NOT_FOUND", 404, "Record not found");
const conflict = () => new CoachError("CONFLICT", 409, "Request conflicts with an existing record");

export async function workplacesList(db: Db, teacherId: string) {
  // This shared website/MCP list must include a coach's current selection.
  // A 100-row cap silently hid recently created workplaces (and broke all
  // reporting/lesson selectors) after a realistic long-lived teacher history.
  const { data, error } = await db.from("workplaces")
    .select("id,name,timezone,currency,locale,policy,updated_at,cancellation_window_hours,operational_type,coaching_contact_id,coaching_notes")
    .eq("teacher_id", teacherId).order("name").order("id").limit(1000);
  if (error) throw problem();
  if ((data?.length ?? 0) >= 1000)
    throw new CoachError("VALIDATION_ERROR",413,"Workplace inventory exceeds the supported list limit");
  return data;
}

export async function workplacesCreate(
  db: Db, teacherId: string, name: string, timezone: string, currency: string,
  locale = 'en', policy: Record<string, unknown> = {}, cancellationWindowHours:number|null=null
) {
  const { data, error } = await db.from("workplaces")
    .insert({ teacher_id: teacherId, name, timezone, currency, locale, policy, cancellation_window_hours:cancellationWindowHours })
    .select("id,name,timezone,currency,locale,policy,cancellation_window_hours").single();
  if (error?.code === "23505") throw conflict();
  if (error) throw problem();
  return data;
}

export async function studentsSearch(db: Db, teacherId: string, search = "") {
  let query = db.from("students")
    .select("id,name,level,updated_at").eq("teacher_id", teacherId)
    .is("archived_at", null).order("name").limit(100);
  if (search) {
    // Literal prefix search; escape PostgREST LIKE metacharacters.
    const escaped = search.replace(/[\\%_]/g, "\\$&");
    query = query.ilike("name", `%${escaped}%`);
  }
  const { data, error } = await query;
  if (error) throw problem();
  return data;
}

export async function groupsList(db: Db, teacherId: string) {
  const { data, error } = await db.from("class_groups")
    .select("id,name,workplace_id,updated_at").eq("teacher_id", teacherId).order("name").limit(100);
  if (error) throw problem();
  return data;
}

export async function groupsCreate(db: Db, teacherId: string, workplaceId: string, name: string) {
  const { data: workplace } = await db.from("workplaces")
    .select("id").eq("teacher_id", teacherId).eq("id", workplaceId).maybeSingle();
  if (!workplace) throw notFound();
  const { data, error } = await db.from("class_groups")
    .insert({ teacher_id: teacherId, workplace_id: workplaceId, name })
    .select("id,name,workplace_id").single();
  if (error?.code === "23505") throw conflict();
  if (error) throw problem();
  return data;
}

/** The dated membership writer owns both the interval and its audit event.
 * A group join must not silently create or backdate a workplace enrollment. */
async function groupMembershipMutation(db:Db,operation:"groups.enroll"|"groups.unenroll",input:unknown,clientId:string){
 const schema=operation==="groups.enroll"?groupMembershipJoinSchema:groupMembershipCloseSchema;
 const parsed=schema.safeParse(input);
 if(!parsed.success)throw new CoachError("VALIDATION_ERROR",400,"Review exact membership dates and confirmation");
 const payload=parsed.data;
 const {data,error}=await db.rpc("agent_coaching_mutate",{p_operation:operation,p_payload:payload,
  p_expected_updated_at:null,p_idempotency_key:payload.idempotencyKey,p_client_id:clientId});
 if(error){
  if(error.code==="42501")throw notFound();
  if(error.code==="23505"||error.code==="23514"||error.code==="23P01"||error.message==="CONFLICT")
   throw new CoachError("CONFLICT",409,"Review membership dates, enrollment and affected lesson commitments");
  if(error.code?.startsWith("22")||error.message==="VALIDATION_ERROR")
   throw new CoachError("VALIDATION_ERROR",400,"Invalid membership review");
  throw problem();
 }
 return data;
}
export async function groupsEnroll(db:Db,input:z.infer<typeof groupMembershipJoinSchema>,clientId="teacher-website"){
 return groupMembershipMutation(db,"groups.enroll",input,clientId);
}
export async function groupsUnenroll(db:Db,input:z.infer<typeof groupMembershipCloseSchema>,clientId="teacher-website"){
 return groupMembershipMutation(db,"groups.unenroll",input,clientId);
}
export async function groupsMembers(db:Db,input:z.input<typeof groupMembershipReadSchema>):Promise<GroupMemberRow[]>{
 const parsed=groupMembershipReadSchema.safeParse(input);
 if(!parsed.success)throw new CoachError("VALIDATION_ERROR",400,"Invalid group membership query");
 let raw:unknown;
 try{raw=await coachingSuccessorCall(db,"group.memberships",parsed.data);}
 catch(error){if(error instanceof SuccessorCommandError&&error.status===403)throw notFound();throw error;}
 const result=groupMembershipResultSchema.safeParse(raw);
 if(!result.success||result.data.groupId!==parsed.data.groupId)throw problem("Group membership evidence unavailable");
 return result.data.memberships.map(({studentName,...member})=>({...member,students:{name:studentName},asOf:result.data.on}));
}

// The composite session-to-venue foreign key returns one related object.
type SessionDiscoveryRow=Pick<Database["public"]["Tables"]["teaching_sessions"]["Row"],
  "id"|"title"|"starts_at"|"duration_minutes"|"lesson_note"|"status"|
  "workplace_id"|"group_id"|"student_id"|"local_timezone"|"updated_at"|
  "actual_starts_at"|"actual_duration_minutes"|"planned_location"|"actual_location"|
  "actual_start_origin"|"actual_duration_origin"|"actual_location_origin"|
  "planned_location_source"|"planned_location_source_id"|"planned_location_source_revision"|
  "planned_duration_source"|"planned_duration_source_id"|"planned_duration_source_revision"|
  "source_series_id"|"slot_id"|"slot_occurrence_date"|"roster_mode"|"makeup_for_session_id"|"makeup_for_student_id"> & {venue:{timezone:string}|null};

const sessionDiscoveryColumns="id,title,starts_at,duration_minutes,lesson_note,status,workplace_id,group_id,student_id,updated_at,"+
 "local_timezone,actual_starts_at,actual_duration_minutes,planned_location,actual_location,"+
 "actual_start_origin,actual_duration_origin,actual_location_origin,"+
 "planned_location_source,planned_location_source_id,planned_location_source_revision,"+
 "planned_duration_source,planned_duration_source_id,planned_duration_source_revision,"+
 "source_series_id,slot_id,slot_occurrence_date,roster_mode,makeup_for_session_id,makeup_for_student_id,"+
 "venue:workplaces!teaching_sessions_workplace_id_teacher_id_fkey(timezone)";

/** Exact owned lesson record, shared by the browser inspector and MCP. */
export async function sessionsDetails(db:Db,teacherId:string,sessionId:string){
 const {data,error}=await db.from("teaching_sessions")
  .select(sessionDiscoveryColumns)
  .eq("teacher_id",teacherId).eq("id",sessionId).maybeSingle()
  .overrideTypes<(SessionDiscoveryRow & {updated_at:string})|null,{merge:false}>();
 if(error)throw new CoachError("DATABASE_ERROR",500,"Lesson lookup failed");
 if(!data)return null;
 const {local_timezone,venue,...session}=data;
 return {...session,revision:session.updated_at,sessionTimeZone:local_timezone||venue?.timezone||"UTC",
  participants:await sessionsParticipants(db,teacherId,sessionId)};
}

export async function sessionsList(db: Db, teacherId: string, workplaceId?:string|null) {
  if(workplaceId){
    const owned=await db.from("workplaces").select("id").eq("teacher_id",teacherId).eq("id",workplaceId).maybeSingle();
    if(owned.error)throw problem();
    if(!owned.data)throw notFound();
  }
  let query=db.from("teaching_sessions")
    .select(sessionDiscoveryColumns)
    .eq("teacher_id", teacherId)
    .order("starts_at", { ascending: false })
    .order("id", { ascending: true }).limit(100);
  if(workplaceId)query=query.eq("workplace_id",workplaceId);
  const {data,error}=await query.overrideTypes<SessionDiscoveryRow[],{merge:false}>();
  if (error) throw problem();
  const sessions=(data??[]).map(({local_timezone,venue,...session})=>({
    ...session,revision:session.updated_at,sessionTimeZone:local_timezone||venue?.timezone||"UTC",
  }));
  const studentIds=[...new Set(sessions.flatMap(session=>session.student_id?[session.student_id]:[]))];
  if(!studentIds.length)return sessions.map(session=>({...session,studentArchived:null}));
  // One minimal owner-scoped read for the currently listed direct students.
  // Absence from the active roster is not reliable archival evidence.
  const {data:students,error:studentError}=await db.from("students").select("id,archived_at")
    .eq("teacher_id",teacherId).in("id",studentIds);
  if(studentError)throw problem();
  const archived=new Map((students??[]).map(student=>[student.id,student.archived_at!==null]));
  return sessions.map(session=>({...session,
    studentArchived:session.student_id?archived.get(session.student_id)??null:null,
  }));
}

/** Reject malformed instants and invalid durations before database writes. */
export function assertSessionSchedule(startsAt: string, durationMinutes: number) {
  if (typeof startsAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(startsAt) ||
      !Number.isFinite(Date.parse(startsAt))) {
    throw new CoachError("VALIDATION_ERROR", 400, "Start time must be a valid ISO 8601 instant with an explicit UTC offset");
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 480) {
    throw new CoachError("VALIDATION_ERROR", 400, "Duration must be an integer between 15 and 480 minutes");
  }
}

async function nativeCommand(db:Db,operation:string,input:unknown){
 try{return await coachingSuccessorCall(db,operation,input);}
 catch(error){
  if(error instanceof SuccessorCommandError){
   if(error.code==="ARCHIVED_STUDENT_CONFIRMATION_REQUIRED")throw new CoachError(error.code,409,error.message);
   if(error.status===403)throw notFound();
   if(error.status===409)throw new CoachError("CONFLICT",409,error.message);
   if(error.status===400)throw new CoachError("VALIDATION_ERROR",400,error.message);
   throw problem(error.message);
  }
  throw error;
 }
}
type SessionCreate={workplaceId:string;groupId?:string;studentId?:string;title:string;startsAt:string;durationMinutes:number;lessonNote?:string;requestId:string;confirmed?:boolean};
export async function sessionsCreate(db:Db,_teacherId:string,payload:SessionCreate){
 assertSessionSchedule(payload.startsAt,payload.durationMinutes);
 if(Boolean(payload.groupId)===Boolean(payload.studentId)||payload.confirmed!==true)
  throw new CoachError("VALIDATION_ERROR",400,"Confirm exactly one group or student lesson");
 const result=await nativeCommand(db,"session.create",{workplaceId:payload.workplaceId,studentId:payload.studentId??null,
  groupId:payload.groupId??null,adHocStudents:null,title:payload.title,startsAt:payload.startsAt,lessonNote:payload.lessonNote??"",
  location:null,durationResolution:"specified",durationMinutes:payload.durationMinutes,idempotencyKey:payload.requestId,confirmed:true}) as {session:Record<string,unknown>};
 return result.session;
}
export async function sessionsAdHocCreate(db:Db,_teacherId:string,payload:Omit<SessionCreate,"groupId"|"studentId">&{studentIds:string[]}){
 assertSessionSchedule(payload.startsAt,payload.durationMinutes);
 if(payload.confirmed!==true||payload.studentIds.length<2||payload.studentIds.length>50||new Set(payload.studentIds).size!==payload.studentIds.length)
  throw new CoachError("VALIDATION_ERROR",400,"Confirm 2–50 distinct students");
 const result=await nativeCommand(db,"session.create",{workplaceId:payload.workplaceId,studentId:null,groupId:null,
  adHocStudents:payload.studentIds,title:payload.title,startsAt:payload.startsAt,lessonNote:payload.lessonNote??"",
  location:null,durationResolution:"specified",durationMinutes:payload.durationMinutes,idempotencyKey:payload.requestId,confirmed:true}) as {session:Record<string,unknown>};
 return result.session;
}

export async function sessionsParticipants(db: Db, teacherId: string, sessionId: string) {
  const { data: session } = await db.from("teaching_sessions")
    .select("id").eq("teacher_id", teacherId).eq("id", sessionId).maybeSingle();
  if (!session) throw notFound();
  const { data, error } = await db.from("session_participants")
    .select("student_id,students!inner(name)")
    .eq("teacher_id", teacherId).eq("session_id", sessionId).limit(100);
  if (error) throw problem();
  return data;
}

export async function attendanceList(db:Db,teacherId:string,sessionId:string){
 const register=await canonicalAttendanceList(db,teacherId,sessionId).catch(error=>{
  if(error instanceof CanonicalAttendanceError)throw new CoachError(error.status===404?"NOT_FOUND":error.status===409?"CONFLICT":error.status===400?"VALIDATION_ERROR":"DATABASE_ERROR",error.status,error.message);
  throw error;
 });
 return register.map(row=>({student_id:row.studentId,status:row.status,note:row.note,notice_at:row.noticeAt,
  cancelled_by:row.cancelledBy,cancel_reason:row.cancelReason,marked_at:row.markedAt,marked_by:row.markedBy,updated_at:row.updatedAt,
  session_updated_at:row.sessionUpdatedAt,status_origin:row.statusOrigin,actual_delivery_mode:row.actualMode,
  actual_attended_minutes:row.attendedMinutes,delivery_origin:row.deliveryOrigin,duration_origin:row.durationOrigin,left_early:row.leftEarly}));
}
export async function attendanceRecord(db:Db,_teacherId:string,payload:{
 sessionId:string;studentId:string;status:string;note?:string;noticeAt?:string;cancelReason?:string;
 expectedUpdatedAt?:string|null;expectedSessionUpdatedAt?:string;requestId?:string;confirmed?:boolean;
}){
 return nativeCommand(db,"lesson.observe",{sessionId:payload.sessionId,expectedUpdatedAt:payload.expectedSessionUpdatedAt,
  changes:{},attendance:[{studentId:payload.studentId,status:payload.status,note:payload.note??"",expectedUpdatedAt:payload.expectedUpdatedAt,
   ...(payload.noticeAt!==undefined?{noticeAt:payload.noticeAt}:{}),...(payload.cancelReason!==undefined?{cancelReason:payload.cancelReason}:{})}],
  idempotencyKey:payload.requestId,confirmed:payload.confirmed});
}
export async function attendanceBulkRecord(db:Db,_teacherId:string,input:import("@/lib/lesson-completion").AttendanceBulkRecordInput){
 return nativeCommand(db,"lesson.observe",{sessionId:input.sessionId,expectedUpdatedAt:input.expectedUpdatedAt,changes:{},
  attendance:input.attendance,idempotencyKey:input.idempotencyKey,confirmed:input.confirmed});
}
export async function sessionsComplete(db:Db,_teacherId:string,input:import("@/lib/lesson-completion").LessonCompletionInput){
 return nativeCommand(db,"lesson.observe",{sessionId:input.sessionId,expectedUpdatedAt:input.expectedUpdatedAt,
  changes:{status:"completed",...(input.lessonNote!==undefined?{lessonNote:input.lessonNote}:{}),...input.observations},
  attendance:input.attendance,idempotencyKey:input.idempotencyKey,confirmed:input.confirmed});
}

/** Strict IANA validation. The database retains the requested zone, not the server's zone. */
export function assertTimezone(value: string) {
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); }
  catch { throw new CoachError("VALIDATION_ERROR", 400, "Invalid IANA timezone"); }
}

/** One session is one block of teacher time, regardless of roster size. */
export function instructorMinutes(
  sessions: Array<{ duration_minutes: number; status?: string }>
): number {
  return sessions.reduce((total, item) =>
    total + (item.status === "cancelled" ? 0 : item.duration_minutes), 0);
}

export async function studentsCreate(db: Db, teacherId: string, name: string, level?: string | null) {
  const { data, error } = await db.from("students")
    .insert({ teacher_id: teacherId, name, level: level ?? null })
    .select("id,name,level").single();
  if (error) throw problem();
  return data;
}

export async function workplacesEnroll(
  db: Db, teacherId: string, workplaceId: string, studentId: string
) {
  const [{ data: workplace }, { data: student }] = await Promise.all([
    db.from("workplaces").select("id").eq("id", workplaceId)
      .eq("teacher_id", teacherId).maybeSingle(),
    db.from("students").select("id").eq("id", studentId)
      .eq("teacher_id", teacherId).is("archived_at", null).maybeSingle(),
  ]);
  if (!workplace || !student) throw notFound();
  // Memberships are dated intervals, not a unique (teacher, workplace,
  // student) row. An upsert targeting that retired unique constraint fails
  // with PostgreSQL 42P10 and breaks both website and MCP parity.
  const today = await teacherToday(db,teacherId);
  const current = () => db.from("workplace_enrollments")
    .select("id,workplace_id,student_id")
    .eq("teacher_id", teacherId).eq("workplace_id", workplaceId)
    .eq("student_id", studentId).is("cancelled_at", null)
    .or(`starts_on.is.null,starts_on.lte.${today}`)
    .or(`ends_on.is.null,ends_on.gte.${today}`)
    .maybeSingle();
  const { data: already, error: readError } = await current();
  if (readError) throw problem();
  if (already) return { workplace_id: workplaceId, student_id: studentId };

  // The SQL BEFORE INSERT trigger sets the exact teacher-local start date.
  // A GiST exclusion constraint protects concurrent overlapping writes.
  const { data, error } = await db.from("workplace_enrollments")
    .insert({ teacher_id: teacherId, workplace_id: workplaceId,
      student_id: studentId, source: "manual" })
    .select("workplace_id,student_id").single();
  if (error?.code === "23P01") {
    const { data: raced, error: raceError } = await current();
    if (raceError) throw problem();
    if (raced) return { workplace_id: workplaceId, student_id: studentId };
    throw new CoachError("CONFLICT", 409,
      "Membership dates overlap an existing or future enrollment period");
  }
  if (error) throw problem();
  return data;
}


/** Teacher calendar dates are never derived from the UTC server date. */
async function teacherToday(db: Db, teacherId: string) {
  const { data: settings, error } = await db.from("teacher_settings")
    .select("timezone").eq("teacher_id", teacherId).maybeSingle();
  if (error) throw problem();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: settings?.timezone ?? "UTC",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (key: string) => parts.find(item => item.type === key)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export async function workplacesUnenrollPreview(
  db: Db, teacherId: string, workplaceId: string, studentId: string
) {
  void teacherId; // SQL uses auth.uid(), not a client-supplied tenant identity.
  const { data, error } = await db.rpc("ccp_workplace_enrollment_end_preview", {
    p_workplace_id: workplaceId, p_student_id: studentId,
  });
  if (error?.code === "42501") throw notFound();
  if (error) throw problem();
  const parsed=workplaceMembershipEndPreviewSchema.safeParse(data);
  if(!parsed.success||parsed.data.studentId!==studentId||parsed.data.workplaceId!==workplaceId)
    throw problem("Incomplete membership closure review");
  return parsed.data;
}

/** End the current interval without deleting the membership or lesson history.
 * A transactional SQL commit rechecks all future obligations under row locks.
 * Finance is deliberately untouched: unused credits stay held.
 */
export async function workplacesUnenroll(db:Db,input:WorkplaceMembershipEndInput) {
  const parsed=workplaceMembershipEndSchema.safeParse(input);
  if(!parsed.success)throw new CoachError("VALIDATION_ERROR",400,"Review the exact workplace and dependent group membership changes");
  const review=parsed.data;
  const {data,error}=await db.rpc("ccp_workplace_enrollment_end_commit", {
    p_workplace_id:review.workplaceId,p_student_id:review.studentId,
    p_expected_revision:review.expectedRevision,p_request_id:review.idempotencyKey,
    p_reason:review.reason,p_confirmed:true,p_group_reviews:review.groupReviews,
  });
  if(error?.code==="23503"||error?.code==="23505"||error?.code==="23514")
    throw new CoachError("CONFLICT",409,"Review changed memberships and resolve affected lessons or recurring slots");
  if(error?.code==="42501")throw notFound();
  if(error?.code==="22023")throw new CoachError("VALIDATION_ERROR",400,"Confirmed workplace end request is invalid");
  if(error)throw problem();
  return {workplace_id:review.workplaceId,student_id:review.studentId,removed:true,...data};
}

export async function workplacesEnrollments(db: Db, teacherId: string, workplaceId: string) {
  const today=await workplaceRosterDate(db,teacherId,workplaceId).catch(()=>{throw problem("Workplace roster unavailable");});
  if(!today)throw notFound();
  const pageSize=500,maxRows=20000;
  type Period={id:string;student_id:string;starts_on:string|null;ends_on:string|null;student:{name:string}};
  const rows:Period[]=[];
  for(let offset=0;offset<=maxRows;offset+=pageSize){
    const {data,error}=await db.from("workplace_enrollments")
      .select("id,student_id,starts_on,ends_on,student:students!workplace_enrollments_student_id_teacher_id_fkey!inner(name)")
      .eq("teacher_id",teacherId).eq("student.teacher_id",teacherId).is("student.archived_at",null)
      .eq("workplace_id",workplaceId).is("cancelled_at",null)
      .or(`starts_on.is.null,starts_on.lte.${today}`)
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .order("id").range(offset,offset+pageSize-1);
    if(error)throw problem("Workplace roster unavailable");
    const page=(data??[]) as unknown as Period[];
    if(rows.length+page.length>maxRows)throw problem("Workplace roster exceeds safe list size; use the paged Students roster");
    rows.push(...page);
    if(page.length<pageSize)break;
  }
  return rows.map(({id,student_id,starts_on,ends_on,student})=>({
    membership_id:id,student_id,student_name:student.name,starts_on,ends_on,
  })).sort((a,b)=>a.student_name.localeCompare(b.student_name,"en",{sensitivity:"base"})||
      a.student_id.localeCompare(b.student_id)||a.membership_id.localeCompare(b.membership_id));
}

export async function sessionsUpdate(db:Db,_teacherId:string,sessionId:string,updates:{
 title?:string;startsAt?:string;durationMinutes?:number;isHomeVisit?:boolean;lessonNote?:string;status?:"scheduled"|"completed"|"cancelled";
 expectedUpdatedAt?:string;requestId?:string;confirmed?:boolean;
}){
 if(updates.startsAt!==undefined||updates.durationMinutes!==undefined||updates.isHomeVisit!==undefined||updates.status!==undefined)
  throw new CoachError("VALIDATION_ERROR",400,"Review schedule changes with the reschedule command and close or cancel with an explicit frozen roster");
 const changes={...(updates.title!==undefined?{title:updates.title}:{}),...(updates.lessonNote!==undefined?{lessonNote:updates.lessonNote}:{})};
 const result=await nativeCommand(db,"lesson.observe",{sessionId,expectedUpdatedAt:updates.expectedUpdatedAt,changes,attendance:[],
  idempotencyKey:updates.requestId,confirmed:updates.confirmed}) as {session:{updated_at:string}};
 return result.session;
}
