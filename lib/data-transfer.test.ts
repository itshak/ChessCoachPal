import {describe,it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import type {SupabaseClient} from "@supabase/supabase-js";
import {backupImportPreviewSchema,backupImportApplySchema,backupImportReviewSchema,BACKUP_CONTRACT,BACKUP_TABLES,buildStudioExport,parseExportPayload,type StudioDataExport} from "./data-transfer";
import {teacherImportApply,teacherImportPreview,teacherSafeExport} from "@/lib/server/teacher-transfer-service";
const owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
function backup():StudioDataExport{
 const tables:StudioDataExport["tables"]=Object.fromEntries(BACKUP_TABLES.map(t=>[t,[]]));
 tables.session_notes=[{teacher_id:owner,private_body:"synthetic private note"}];
 tables.ccp_session_note_audit=[{teacher_id:owner,before_value:{privateBody:"synthetic historical private note"},after_value:{privateBody:"synthetic updated private note"}}];
 tables.contacts=[{teacher_id:owner,id:other,email:"synthetic@example.invalid",phone:"synthetic"}];
 tables.invoice_checkout_attempts=[{teacher_id:owner,id:other,checkout_url:"https://checkout.stripe.com/c/pay/cs_test_synthetic"}];
 tables.invoice_delivery_claims=[{teacher_id:owner,id:other,recipient_snapshot:{email:"synthetic@example.invalid"},pdf_base64:"synthetic-original-pdf"}];
 return {contract:BACKUP_CONTRACT,owner_id:owner,exported_at:"2026-12-03T10:00:00Z",
 teacher_profile:{display_name:"Coach",preferred_locale:"en",created_at:"2026-12-03T10:00:00Z",selected_workplace_id:null,onboarding_tour_completed_at:null,default_national_federation_code:null},tables};
}
describe("exact native account backup",()=>{
 it("uses the complete SQL-owned table inventory with no predecessor payments or omitted native financial facts",()=>{
  const source=readFileSync("supabase/migrations/20261107000000_chesscoachpal_baseline.sql","utf8");
  const finalDefinition=source.slice(source.lastIndexOf("CREATE OR REPLACE FUNCTION public.ccp_successor_backup_tables()"));
  const list=finalDefinition.match(/SELECT ARRAY\[([^]*?)\]::text\[\]/);
  expect(list).not.toBeNull();
  const sqlNames=[...list![1].matchAll(/'([a-z_][a-z0-9_]*)'/g)].map(x=>x[1]);
  expect([...BACKUP_TABLES].sort()).toEqual(sqlNames.sort());
  expect(BACKUP_TABLES).not.toContain("payments");
  expect(BACKUP_TABLES).toContain("credit_entitlement_lots");
  expect(BACKUP_TABLES).toContain("compensation_agreement_versions");
 });
 it("rejects missing or unknown tables, wrong owners, old shape and capability/secret fields",()=>{
  const b=backup();expect(parseExportPayload(b)).toEqual(b);
  const {students:_students,...remaining}=b.tables;
  for(const wrong of [{...b,tables:remaining},{...b,tables:{...b.tables,payments:[]}},{...b,tables:{...b.tables,students:[{teacher_id:other}]}},{...b,tables:{...b.tables,portal_access_grants:[{teacher_id:owner,token_digest:"private"}]}},{...b,tables:{...b.tables,teacher_settings:[{teacher_id:owner,ai_api_key:"private"}]}},{exportedAt:b.exported_at,teacherId:owner,tables:b.tables}]){
   expect(parseExportPayload(wrong)).toBeNull();
  }
 });
 it("requires both parent-owned references in the same snapshot and denies foreign-owner previews",()=>{
  const b=backup();
  b.tables.students=[{teacher_id:owner,id:other}];
  b.tables.events=[{teacher_id:owner,id:owner}];
  b.tables.skill_dimensions=[{teacher_id:owner,id:owner}];
  b.tables.event_students=[{student_id:other,event_id:owner}];
  b.tables.skill_assessments=[{student_id:other,dimension_id:owner}];
  expect(parseExportPayload(b)).toEqual(b);
  expect(teacherImportPreview(b,owner).counts).toMatchObject({event_students:1,skill_assessments:1});
  expect(()=>teacherImportPreview(b,other)).toThrow("Cross-owner restore");
  for(const table of ["students","events","skill_dimensions"]){
   expect(parseExportPayload({...b,tables:{...b.tables,[table]:[]}})).toBeNull();
  }
  expect(parseExportPayload({...b,tables:{...b.tables,event_students:[{student_id:other,event_id:other}]}})).toBeNull();
  expect(parseExportPayload({...b,tables:{...b.tables,skill_assessments:[{student_id:owner,dimension_id:owner}]}})).toBeNull();
 });
 it("preserves a valid PostgreSQL UUID even without RFC version bits",async()=>{
  const b=backup(),databaseOwner="00000000-0000-0000-0000-000000000001";
  b.owner_id=databaseOwner;
  for(const rows of Object.values(b.tables))for(const row of rows)row.teacher_id=databaseOwner;
  expect(parseExportPayload(b)).toEqual(b);
  const db={rpc:vi.fn().mockResolvedValue({data:b,error:null})} as unknown as SupabaseClient;
  expect(await buildStudioExport(db,databaseOwner)).toEqual(b);
  await expect(buildStudioExport(db,owner)).rejects.toThrow();
  expect(parseExportPayload({...b,owner_id:"not-a-uuid"})).toBeNull();
 });
 it("exports one native snapshot, not individual table reads, and fails closed on missing or foreign data",async()=>{
  const b=backup(),rpc=vi.fn().mockResolvedValue({data:b,error:null}),db={rpc} as unknown as SupabaseClient;
  expect(await buildStudioExport(db,owner)).toEqual(b);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_successor_teacher_backup_export",{p_owner:owner});
  await expect(buildStudioExport(db,other)).rejects.toThrow();
  rpc.mockResolvedValueOnce({data:null,error:{code:"42501"}});
  await expect(buildStudioExport(db,owner)).rejects.toThrow();
 });
 it("redacts nested private and bearer fields for the non-restorable model projection",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:backup(),error:null}),db={rpc} as unknown as SupabaseClient;
  const result=await teacherSafeExport(db,owner);
  expect(result.restorable).toBe(false);
  const json=JSON.stringify(result);
  expect(json).not.toContain("synthetic@example.invalid");expect(json).not.toContain("cs_test_synthetic");expect(json).not.toContain("synthetic-original-pdf");
  expect(json).not.toContain("synthetic private note");expect(json).not.toContain("synthetic historical private note");expect(json).not.toContain("synthetic updated private note");
 });
 it("uses strict identical root-object review and confirmation inputs and a typed non-mutating receipt",()=>{
  const payload=backup(),review=teacherImportPreview(payload,owner);
  const approval={payload,expectedSha256:review.sha256,confirmed:true};
  expect(backupImportPreviewSchema.parse({payload})).toEqual({payload});
  expect(backupImportApplySchema.parse(approval)).toEqual(approval);
  expect(backupImportPreviewSchema.safeParse({payload,confirmed:true}).success).toBe(false);
  for(const invalid of [{payload},{...approval,confirmed:false},{...approval,expectedSha256:"bad"},{...approval,ownerId:other}]){
   expect(backupImportApplySchema.safeParse(invalid).success).toBe(false);
  }
  const receipt=review;
  expect(receipt).not.toHaveProperty("payload");
  expect(backupImportReviewSchema.parse(receipt)).toEqual(receipt);
  expect(backupImportReviewSchema.safeParse({...receipt,operatorRestoreRequired:false}).success).toBe(false);
  expect(backupImportReviewSchema.safeParse({...receipt,counts:{students:-1}}).success).toBe(false);
 });
 it("never grants operator authority by uploading or approving arbitrary financial data",async()=>{
  const b=backup(),preview=teacherImportPreview(b,owner);
  const rpc=vi.fn(),db={rpc} as unknown as SupabaseClient;
  expect(preview.operatorRestoreRequired).toBe(true);
  expect(preview.counts.contacts).toBe(1);
  await expect(teacherImportApply(db,owner,b,"a".repeat(64))).rejects.toMatchObject({code:"PREVIEW_CHANGED"});
  await expect(teacherImportApply(db,other,b,preview.sha256)).rejects.toMatchObject({code:"BACKUP_OWNER_MISMATCH"});
  await expect(teacherImportApply(db,owner,b,preview.sha256)).rejects.toMatchObject({code:"OPERATOR_RESTORE_REQUIRED"});
  expect(rpc).not.toHaveBeenCalled();
 });
});
