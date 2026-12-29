import {describe,it,expect,vi} from "vitest";
import {workspaceSchemaCandidateEnabled} from "./workspace-schema-candidate";
import {BACKUP_TABLES,CANDIDATE_BACKUP_TABLES,parseExportPayload} from "./data-transfer";
import {safeExportValue} from "@/lib/server/teacher-transfer-service";
import {csvTables,tableCsv} from "@/lib/server/teacher-csv-export";
const owner="00000000-0000-4000-8000-000000000001";
describe("inactive workspace schema contract",()=>{
 it("requires explicit CI loopback activation, with no alternate inventory fallback",()=>{
  const baseline={contract:"chesscoachpal-clean-successor-2026-12-03",owner_id:owner,exported_at:"2026-12-14T00:00:00Z",
   teacher_profile:{display_name:"Synthetic coach",preferred_locale:"en",created_at:"2026-12-03T00:00:00Z",selected_workplace_id:null,onboarding_tour_completed_at:null,default_national_federation_code:null},
   tables:Object.fromEntries(BACKUP_TABLES.map(t=>[t,[]]))};
  const candidate={...baseline,tables:Object.fromEntries(CANDIDATE_BACKUP_TABLES.map(t=>[t,[]]))};
  try{
   vi.stubEnv("CCP_WORKSPACE_SCHEMA_CANDIDATE","false");
   expect(workspaceSchemaCandidateEnabled()).toBe(false);
   expect(parseExportPayload(baseline)).not.toBeNull();expect(parseExportPayload(candidate)).toBeNull();
   vi.stubEnv("CCP_WORKSPACE_SCHEMA_CANDIDATE","true");
   vi.stubEnv("CI","true");
   vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.invalid");
   expect(workspaceSchemaCandidateEnabled()).toBe(false);
   vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","http://127.0.0.1:54321");
   expect(workspaceSchemaCandidateEnabled()).toBe(true);
   expect(parseExportPayload(candidate)).not.toBeNull();expect(parseExportPayload(baseline)).toBeNull();
  }finally{vi.unstubAllEnvs()}
 });
 it("preserves the private imported PGN in a browser export, not either model export format",()=>{
  const tables={lichess_chapter_snapshots:[{teacher_id:owner,private_pgn:"synthetic chapter content",digest:"a".repeat(64)}],
   chess_games:[{teacher_id:owner,pgn:"synthetic teacher-authored game"}],lesson_recording_drafts:[{teacher_id:owner,revision:1,private_payload:{lessonNote:"synthetic unfinished recording"}}]};
  const projection=safeExportValue(tables);
  expect(projection).toEqual({lichess_chapter_snapshots:[{teacher_id:owner,digest:"a".repeat(64)}],chess_games:tables.chess_games,lesson_recording_drafts:[{teacher_id:owner,revision:1}]});
  const payload={contract:"chesscoachpal-clean-successor-2026-12-03" as const,owner_id:owner,exported_at:"2026-12-14T00:00:00Z",teacher_profile:{},tables};
  expect(tableCsv(csvTables(payload).lichess_chapter_snapshots)).toContain("synthetic chapter content");
  expect(tableCsv(csvTables(payload,{redactContacts:true}).lichess_chapter_snapshots)).not.toContain("synthetic chapter content");
  expect(tableCsv(csvTables(payload,{redactContacts:true}).lichess_chapter_snapshots)).not.toContain("private_pgn");
  expect(tableCsv(csvTables(payload).lesson_recording_drafts)).toContain("synthetic unfinished recording");
  expect(tableCsv(csvTables(payload,{redactContacts:true}).lesson_recording_drafts)).not.toContain("synthetic unfinished recording");
 });
});
