import {instructorObservationSchema} from "@/lib/lesson-completion";
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DailyCloseError, dailyCloseScope, teacherDailyClosePreview } from "@/lib/server/daily-lesson-close";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
import { toLocalDateString } from "@/lib/schedule";

const uuid = z.string().uuid();
const originalRevision = z.iso.datetime({ offset: true });
const decisionsSchema = z.array(z.object({
  studentId: uuid,
  status: z.enum(["present", "late", "absent", "excused"]),
  note: z.string().max(5000),
  expectedUpdatedAt: originalRevision.nullable(),
  actualMode:z.enum(["in_person","video","telephone","other","mixed","unknown"]).nullable().optional(),
  attendedMinutes:z.number().int().min(0).max(480).nullable().optional(),
  provider:z.string().max(120).nullable().optional(),
  privateLocationNote:z.string().max(1000).nullable().optional(),
  leftEarly:z.boolean().nullable().optional(),
  deliveryOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
  durationOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
}).strict()).min(1).max(50);
const taughtIds = z.array(uuid).min(1).max(50);

const proposed = {
  sessionId: uuid,
  expectedUpdatedAt: originalRevision,
  dailyWorkplaceId: dailyCloseScope,
  materialId: uuid,
  lessonNote: z.string().max(10000).optional(),
  instructorObservation:instructorObservationSchema.default({}),
  taughtStudentIds: taughtIds,
};
function verifyRoster(x: {
  attendance: { studentId: string; status: "present" | "late" | "absent" | "excused" }[];
  taughtStudentIds: string[];
}, ctx: z.RefinementCtx) {
  const decisions = new Map(x.attendance.map(row => [row.studentId, row.status]));
  if (decisions.size !== x.attendance.length) {
    ctx.addIssue({ code: "custom", path: ["attendance"], message: "One explicit decision per learner is required" });
  }
  if (new Set(x.taughtStudentIds).size !== x.taughtStudentIds.length ||
      x.taughtStudentIds.some(id => !["present", "late"].includes(decisions.get(id) ?? ""))) {
    ctx.addIssue({ code: "custom", path: ["taughtStudentIds"], message: "Select each taught learner once, from proposed present or late decisions" });
  }
}
export const dailyCombinedPreviewInput = z.object({
  ...proposed, attendance: decisionsSchema,
}).strict().superRefine(verifyRoster);
export const dailyCombinedCommitInput = z.object({
  ...proposed,
  workplaceId: uuid,
  // PostgREST accepts a decimal parameter without letting JavaScript round bigint.
  materialRevision: z.string().regex(/^[1-9][0-9]{0,18}$/)
    .refine(revision => revision.length < 19 || revision <= "9223372036854775807"),
  contentRevision:z.string().regex(/^[1-9][0-9]{0,18}$/)
    .refine(revision=>revision.length<19||revision<="9223372036854775807"),
  occurredOn: z.iso.date(),
  attendance: decisionsSchema,
  requestId: uuid,
  confirmed: z.literal(true),
}).strict().superRefine(verifyRoster);
export type DailyCombinedPreviewInput = z.input<typeof dailyCombinedPreviewInput>;
export type DailyCombinedCommitInput = z.input<typeof dailyCombinedCommitInput>;

type Db = SupabaseClient;
const fail = (status: number, code: string, message: string) => new DailyCloseError(status, code, message);

export async function teacherDailyCombinedPreview(db: Db, teacherId: string, input: DailyCombinedPreviewInput) {
  const x = dailyCombinedPreviewInput.parse(input);
  const roster = await teacherDailyClosePreview(db, teacherId, x.sessionId, x.dailyWorkplaceId);
  const proposedById = new Map(x.attendance.map(row => [row.studentId, row]));
  if (roster.participants.length !== x.attendance.length ||
      roster.participants.some(row => !proposedById.has(row.studentId))) {
    throw fail(400, "DAILY_LESSON_ROSTER_MISMATCH", "Review attendance for every exact frozen participant");
  }
  if (roster.updatedAt !== x.expectedUpdatedAt ||
      roster.attendance.some(row => proposedById.get(row.student_id)?.expectedUpdatedAt !== row.updated_at)) {
    throw fail(409, "DAILY_LESSON_REVIEW_CHANGED", "Lesson or attendance changed; reload the exact roster");
  }
  const [session, venue, material] = await Promise.all([
    db.from("teaching_sessions").select("starts_at,local_timezone,updated_at")
      .eq("teacher_id", teacherId).eq("id", roster.sessionId).maybeSingle(),
    db.from("workplaces").select("timezone").eq("teacher_id", teacherId).eq("id", roster.workplaceId).maybeSingle(),
    db.from("learning_materials").select("id,title,kind,revision:revision::text,contentRevision:current_content_revision::text")
      .eq("teacher_id", teacherId).eq("id", x.materialId).is("archived_at", null).maybeSingle()
      .overrideTypes<{id:string;title:string;kind:string;revision:string;contentRevision:string},{merge:false}>(),
  ]);
  if (session.error || venue.error || material.error) {
    throw fail(503, "DATABASE_ERROR", "Unable to verify the exact lesson, workplace or material");
  }
  if (!session.data || !venue.data || !material.data) {
    throw fail(404, "NOT_FOUND", "Lesson or active material is not available");
  }
  if (session.data.updated_at !== roster.updatedAt) {
    throw fail(409, "DAILY_LESSON_NOT_ACTIONABLE", "Lesson changed during review");
  }
  for(const revision of [material.data.revision,material.data.contentRevision]){
    const number=Number(revision);
    if(!Number.isSafeInteger(number)||number<1||String(number)!==revision)
      throw fail(503,"DATABASE_ERROR","Cannot verify the material revision precisely");
  }
  const occurredOn = toLocalDateString(new Date(session.data.starts_at), session.data.local_timezone ?? venue.data.timezone);
  const attendance = roster.attendance.map(row => proposedById.get(row.student_id)!);
  return {
    requiresConfirmation: true as const, inferredMastery: false as const,
    title: roster.title, roster: roster.participants, material: material.data,
    proposed: {
      ...x, attendance, occurredOn, workplaceId: roster.workplaceId,
      expectedUpdatedAt: roster.updatedAt, materialRevision: material.data.revision,contentRevision:material.data.contentRevision,
      taughtStudentIds: [...x.taughtStudentIds].sort(),
    },
  };
}

const confirmedReceipt = z.object({
  sessionId: uuid, workplaceId: uuid, materialId: uuid, materialRevision: z.string(),
  contentRevision:z.string(),instructorOutcome:z.enum(["unknown","worked","available","not_performed"]),instructorOutcomeNote:z.string(),
  status: z.literal("completed"), attendanceCount: z.number().int().min(1).max(50), linkId: uuid,
  evidenceIds: z.array(uuid).min(1).max(50), oneTransaction: z.literal(true),
  inferredMastery: z.literal(false), replayed: z.boolean(),
}).strict();

export async function teacherDailyCombinedCommit(db: Db, input: DailyCombinedCommitInput) {
  const x = dailyCombinedCommitInput.parse(input);
  const revision=Number(x.materialRevision),contentRevision=Number(x.contentRevision);
  if(!Number.isSafeInteger(revision)||String(revision)!==x.materialRevision||!Number.isSafeInteger(contentRevision)||String(contentRevision)!==x.contentRevision)throw fail(400,"VALIDATION_ERROR","Material revision exceeds exact supported range");
  let data:unknown;
  try{data=await coachingSuccessorCall(db,"daily.completeWithMaterial",{
   sessionId:x.sessionId,workplaceId:x.workplaceId,contextWorkplaceId:x.dailyWorkplaceId,expectedUpdatedAt:x.expectedUpdatedAt,
   lessonNote:x.lessonNote??null,attendance:x.attendance,materialId:x.materialId,materialRevision:revision,contentRevision,instructorObservation:x.instructorObservation,
   taughtStudents:x.taughtStudentIds,occurredOn:x.occurredOn,idempotencyKey:x.requestId,confirmed:true,
  });}
  catch(error){if(error instanceof SuccessorCommandError)throw fail(error.status===403?404:error.status,error.status===403?"NOT_FOUND":error.code,error.message);throw error;}
  if(data&&typeof data==="object"&&"materialRevision" in data&&data.materialRevision===revision&&"contentRevision" in data&&data.contentRevision===contentRevision)
   data={...data,materialRevision:String(revision),contentRevision:String(contentRevision)};
  const receipt = confirmedReceipt.safeParse(data);
  if (!receipt.success || receipt.data.sessionId !== x.sessionId || receipt.data.materialId !== x.materialId ||
      receipt.data.materialRevision !== x.materialRevision || receipt.data.contentRevision!==x.contentRevision ||
      (x.instructorObservation.instructorOutcome!==undefined&&(receipt.data.instructorOutcome!==x.instructorObservation.instructorOutcome||receipt.data.instructorOutcomeNote!==x.instructorObservation.instructorOutcomeNote))|| receipt.data.workplaceId !== x.workplaceId ||
      receipt.data.attendanceCount !== x.attendance.length || receipt.data.evidenceIds.length !== x.taughtStudentIds.length) {
    throw fail(503, "DATABASE_ERROR", "Unable to verify the atomic completion receipt; retry the same approved request");
  }
  return receipt.data;
}
