import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";

/** Shared root-object contracts for website review and delegated MCP. */
export const backupImportPreviewSchema=z.object({payload:z.unknown()}).strict();
export const backupImportApplySchema=backupImportPreviewSchema.extend({
 expectedSha256:z.string().regex(/^[a-f0-9]{64}$/),confirmed:z.literal(true),
}).strict();
export const backupImportReviewSchema=z.object({
 sha256:z.string().regex(/^[a-f0-9]{64}$/),
 counts:z.record(z.string(),z.number().int().nonnegative()),
 bytes:z.number().int().nonnegative(),warnings:z.array(z.string()),operatorRestoreRequired:z.literal(true),
}).strict();
export type BackupImportReview=z.infer<typeof backupImportReviewSchema>;

export const BACKUP_CONTRACT="chesscoachpal-clean-successor-2026-12-03" as const;
export const BACKUP_TABLES=[
 "teacher_settings",
 "contacts",
 "students",
 "student_contacts",
 "billing_accounts",
 "workplaces",
 "ccp_historical_attendance_evidence",
 "class_groups",
 "workplace_enrollments",
 "group_enrollments",
 "group_membership_events",
 "student_billing_assignments",
 "teacher_study_preferences",
 "chess_skill_categories",
 "skill_dimensions",
 "chess_observations",
 "skill_assessments",
 "student_federation_memberships",
 "events",
 "event_students",
 "portal_access_grants",
 "portal_event_invitations",
 "learning_materials",
 "material_content_revisions",
 "chess_games",
 "chess_puzzles",
 "chess_drills",
 "chess_study_chapters",
 "learning_material_relations",
 "material_library_collections",
 "material_library_memberships",
 "material_links",
 "material_teaching_evidence",
 "training_assignments",
 "assignment_attempts",
 "assignment_reviews",
 "student_training_plans",
 "student_training_plan_revisions",
 "lesson_slots",
 "teaching_sessions",
 "session_participants",
 "session_attendance",
 "session_notes",
 "compensation_agreements",
 "compensation_agreement_versions",
 "compensation_version_closures",
 "compensation_agreement_components",
 "session_financial_terms_snapshots",
 "invoices",
 "credit_packages",
 "period_liability_assessments",
 "financial_obligations",
 "received_payments",
 "payment_allocations",
 "financial_reversals",
 "compensation_revenue_evidence",
 "invoice_items",
 "participant_financial_decisions",
 "participant_financial_decision_reversals",
 "credit_redemptions",
 "credit_redemption_returns",
 "credit_adjustment_events",
 "credit_entitlement_lots",
 "credit_entitlement_lot_debits",
 "invoice_delivery_claims",
 "invoice_draft_sources",
 "invoice_document_revisions",
 "invoice_checkout_attempts",
 "event_email_deliveries",
 "ccp_session_attendance_audit",
 "ccp_session_note_audit",
 "chess_material_defaults",
 "chess_material_default_history",
 "material_library_state",
 "report_publications",
 "report_publication_audiences",
 "report_publication_snapshots",
 "session_amendment_events",
 "session_roster_corrections",
 "slot_occurrence_exceptions",
 "student_chess_profile_history",
 "student_rating_snapshots",
 "rating_snapshot_request_claims",
 "teacher_study_chapter_index"
] as const;
export const CANDIDATE_BACKUP_TABLES=[...BACKUP_TABLES,"lichess_chapter_snapshots","lichess_study_collections","lesson_handover_revisions","lesson_handover_acknowledgments","lesson_recording_drafts","student_journal_revisions","student_custom_rating_sources","student_custom_rating_observations"] as const;
export type StudioDataExport={
 contract:typeof BACKUP_CONTRACT;
 exported_at:string;
 owner_id:string;
 teacher_profile:Record<string,unknown>;
 tables:Record<string,Record<string,unknown>[]>;
};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
// PostgreSQL UUIDs need not have an RFC version/variant. Preserve the
// exact database identifier; owner equality and RLS still authorize access.
const id=z.guid();
const profileKeys=["created_at","default_national_federation_code","display_name","onboarding_tour_completed_at","preferred_locale","selected_workplace_id"];
const secretFields=new Set(["stripe_secret_key","stripe_publishable_key","stripe_webhook_secret","ai_api_key"]);
export function parseExportPayload(raw:unknown):StudioDataExport|null{
 if(!record(raw)||Object.keys(raw).sort().join(",")!=="contract,exported_at,owner_id,tables,teacher_profile"||
 raw.contract!==BACKUP_CONTRACT||!id.safeParse(raw.owner_id).success||
 typeof raw.exported_at!=="string"||!Number.isFinite(Date.parse(raw.exported_at))||
 !record(raw.tables)||!record(raw.teacher_profile)||Object.keys(raw.teacher_profile).sort().join(",")!==profileKeys.join(","))return null;
 const tableNames=workspaceSchemaCandidateEnabled()?CANDIDATE_BACKUP_TABLES:BACKUP_TABLES;
 if(Object.keys(raw.tables).sort().join(",")!==[...tableNames].sort().join(","))return null;
 for(const name of tableNames){
  const rows=raw.tables[name];
  if(!Array.isArray(rows)||!rows.every(record))return null;
  for(const row of rows){
   if(name!=="event_students"&&name!=="skill_assessments"&&row.teacher_id!==raw.owner_id)return null;
   if(name==="teacher_settings"&&Object.keys(row).some(k=>secretFields.has(k)))return null;
   if(name==="portal_access_grants"&&("token_digest" in row||"issued_at" in row))return null;
  }
 }
 // The two retained relations without teacher_id must resolve BOTH parents
 // within the uploaded owner snapshot. Never consult destination rows or
 // infer ownership from a single parent.
 const ownedIds=(name:string)=>new Set((raw.tables as Record<string,Record<string,unknown>[]>)[name]
  .map(row=>row.id).filter(value=>typeof value==="string"&&id.safeParse(value).success));
 const students=ownedIds("students"),events=ownedIds("events"),dimensions=ownedIds("skill_dimensions");
 for(const row of raw.tables.event_students as Record<string,unknown>[])
  if(!students.has(row.student_id)||!events.has(row.event_id))return null;
 for(const row of raw.tables.skill_assessments as Record<string,unknown>[])
  if(!students.has(row.student_id)||!dimensions.has(row.dimension_id))return null;
 return raw as StudioDataExport;
}
export async function buildStudioExport(db:SupabaseClient,teacherId:string):Promise<StudioDataExport>{
 const {data,error}=await db.rpc("ccp_successor_teacher_backup_export",{p_owner:teacherId});
 if(error)throw new Error("Native account backup unavailable");
 const backup=parseExportPayload(data);
 if(!backup||backup.owner_id!==teacherId)throw new Error("Native account backup failed contract validation");
 return backup;
}
