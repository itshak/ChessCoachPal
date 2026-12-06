import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-portable-chess-backup-restores-typed-content-homework-goals-and-audit-atomically",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const headers={origin:new URL(page.url()).origin};
 const suffix=randomUUID().slice(0,9);
 const student=(await call("ccp_students_create",{
   name:"Backup learner "+suffix,idempotencyKey:randomUUID(),
 }));
 expect(student.error).toBeUndefined();
 const studentId=student.data.entityId as string;
 const materialInput={kind:"game",title:"Teacher backup study "+suffix,
   description:"Own old-game collection",sourceUrl:null,
   details:{pgn:"1. d4 d5 2. c4 *",whitePlayer:"Coach",blackPlayer:"Student",result:"*"},
   requestId:randomUUID()};
 const created=await page.request.post("/api/training/materials",{data:materialInput});
 expect(created.status(),await created.text()).toBe(201);
 const materialId=(await created.json()).material.id as string;
 const assigned=await call("ccp_training_assignments_create",{
   studentIds:[studentId],materialId,
   instructions:"Annotate candidate moves",dueOn:null,
   requestId:randomUUID(),confirmed:true,
 });
 expect(assigned.error).toBeUndefined();
 const assignmentId=assigned.data.assignmentIds[0] as string;
 const goal={id:randomUUID(),title:"Explain c-pawn tension",
   status:"planned",targetDate:null,coachEvidence:null};
 const plan=await call("ccp_training_plans_commit",{
   studentId,title:"Positional training "+suffix,
   summary:"Coach-owned learning objectives",status:"active",
   goals:[goal],requestId:randomUUID(),confirmed:true,
 });
 expect(plan.error).toBeUndefined();
 const planId=plan.data.plan.id as string;

 // Create actual native collection membership, never fabricate backup rows.
 const list=await call("ccp_material_library_collections_list",{});
 expect(list.error).toBeUndefined();
 const create={requestId:randomUUID(),expectedLibraryRevision:list.data.libraryRevision,parentId:null,name:"Portable endgames "+suffix,description:"",beforeId:null};
 const collection=await call("ccp_material_library_collection_create",create);
 expect(collection.error).toBeUndefined();
 const libraryId=collection.data.collectionIds[0] as string;
 const add=await call("ccp_material_library_membership_add",{requestId:randomUUID(),expectedLibraryRevision:collection.data.libraryRevision,collectionId:libraryId,materialId});
 expect(add.error).toBeUndefined();
 const response=await page.request.get("/api/settings/export");
 expect(response.status(),await response.text()).toBe(200);
 const backup=await response.json();
 expect(backup.contract).toBe("chesscoachpal-clean-successor-2026-12-03");
 const only=(table:string,field:string,value:string)=>
   (backup.tables[table] as Array<Record<string,unknown>>).filter(row=>row[field]===value);
 for(const [table,rows] of Object.entries({
   material_library_collections:only("material_library_collections","id",libraryId),
   material_library_memberships:only("material_library_memberships","collection_id",libraryId),
   learning_materials:only("learning_materials","id",materialId),
   material_content_revisions:only("material_content_revisions","material_id",materialId),
   chess_games:only("chess_games","material_id",materialId),
   training_assignments:only("training_assignments","id",assignmentId),
   student_training_plans:only("student_training_plans","id",planId),
   student_training_plan_revisions:only("student_training_plan_revisions","plan_id",planId),
 }))expect(rows,table).toHaveLength(1);
 expect(only("chess_games","material_id",materialId)[0].pgn).toContain("d4");
 expect(only("student_training_plan_revisions","plan_id",planId)[0].snapshot).toBeDefined();
 const websitePreview=await page.request.put("/api/settings/import",{headers,data:{payload:backup}});
 expect(websitePreview.status(),await websitePreview.text()).toBe(200);
 const preview=await websitePreview.json();
 expect(preview).toMatchObject({operatorRestoreRequired:true,counts:{learning_materials:1,chess_games:1,training_assignments:1,student_training_plans:1,student_training_plan_revisions:1,material_library_memberships:1}});
 const mcpPreview=await call("ccp_settings_import_preview",{payload:backup});
 expect(mcpPreview.error).toBeUndefined();
 expect(mcpPreview.data).toEqual(preview);
 const approval={payload:backup,expectedSha256:preview.sha256,confirmed:true};
 const apply=await page.request.post("/api/settings/import",{headers,data:approval});
 expect(apply.status(),await apply.text()).toBe(409);
 expect((await apply.json()).code).toBe("OPERATOR_RESTORE_REQUIRED");
 expect((await call("ccp_settings_import_apply",approval)).error?.code).toBe("OPERATOR_RESTORE_REQUIRED");
 const exportedAgain=await page.request.get("/api/settings/export");
 expect(exportedAgain.status(),await exportedAgain.text()).toBe(200);
 const organization=(await exportedAgain.json()).tables;
 expect(organization).toEqual(backup.tables);
 expect(organization).not.toHaveProperty("material_library_receipts");
 const materialViaMcp=await call("ccp_learning_materials_get",{materialId});
 expect(materialViaMcp.error).toBeUndefined();
 expect(materialViaMcp.data.chess_games.pgn).toBe(materialInput.details.pgn);
 const assignedWeb=await page.request.get("/api/training/assignments?"+
   new URLSearchParams({studentId,limit:"30",offset:"0"}));
 expect(assignedWeb.status(),await assignedWeb.text()).toBe(200);
 expect((await assignedWeb.json()).assignments.some((x:{id:string})=>x.id===assignmentId)).toBe(true);
 const planAudit=await page.request.get("/api/training/plans?"+
   new URLSearchParams({planId}));
 expect(planAudit.status(),await planAudit.text()).toBe(200);
 expect((await planAudit.json()).revisions).toHaveLength(1);

 // A malformed late table must never change the existing material.
 const originalTitle=only("learning_materials","id",materialId)[0].title;
 const invalidPayload={...backup,tables:{...backup.tables,
   learning_materials:backup.tables.learning_materials.map((row:Record<string,unknown>)=>row.id===materialId?{...row,title:"Uncommitted overwrite"}:row),
   student_training_plan_revisions:{invalid:true},
 }};
 const badPreview=await page.request.put("/api/settings/import",{headers,data:{payload:invalidPayload}});
 expect(badPreview.status()).toBe(400);
 expect((await call("ccp_settings_import_preview",{payload:invalidPayload})).error?.code).toBe("VALIDATION_ERROR");
 expect((await call("ccp_settings_import_apply",{payload:invalidPayload,expectedSha256:preview.sha256,confirmed:true})).error?.code).toBe("VALIDATION_ERROR");
 const materialAfter=await page.request.get("/api/training/materials?id="+materialId);
 expect(materialAfter.status(),await materialAfter.text()).toBe(200);
 expect((await materialAfter.json()).title).toBe(originalTitle);
});
