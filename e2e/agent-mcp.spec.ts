import {reviewedGroupEnd,reviewedWorkplaceEnd} from "./helpers/native-membership";
import {reviewedPlannedTeaching} from "./helpers/native-lesson";
import {insertTestBillingAccount,createAssignedPayer} from "./helpers/canonical-payer";
import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SEED_TEACHER, signInAsTeacher } from "./helpers/auth";

test("delegated OAuth PKCE -> real MCP calls -> idempotent attendance/topic -> immediate revocation", async ({page, request}) => {
  const origin = "http://localhost:3000";
  // Local loopback callback avoids depending on a fake external DNS name in CI.
  const callback = "http://localhost:3000/oauth/synthetic-callback";
  const verifier = "s".repeat(64);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const resource = origin + "/mcp";

  const forbidden = await request.post("/mcp", { data: {jsonrpc:"2.0",id:1,method:"tools/list"} });
  expect(forbidden.status()).toBe(401);
  expect(forbidden.headers()["www-authenticate"]).toContain("oauth-protected-resource");

  const reg = await request.post("/oauth/register", {data:{
    client_name:"Synthetic MCP client",redirect_uris:[callback],
    token_endpoint_auth_method:"none",
  }});
  expect(reg.status(), await reg.text()).toBe(201);
  const clientId = (await reg.json()).client_id as string;

  await signInAsTeacher(page);
  const params = new URLSearchParams({
    client_id:clientId,redirect_uri:callback,response_type:"code",
    resource,code_challenge_method:"S256",code_challenge:challenge,
    state:"synthetic-state-1234",scope:"coach:read coach:write",
  });
  await page.goto("/oauth/authorize?"+params.toString());
  await expect(page.getByRole("heading",{name:"Authorize AI connector"})).toBeVisible();
  await expect(page.getByText("coach:read coach:write", {exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Authorize"}).click();
  await page.waitForURL(url => url.pathname === "/oauth/synthetic-callback" &&
    url.searchParams.has("code"), {waitUntil:"commit",timeout:20000});
  const code = new URL(page.url()).searchParams.get("code");
  expect(code).toBeTruthy();

  const tokenResp = await request.post("/oauth/token",{form:{
    grant_type:"authorization_code",client_id:clientId,
    redirect_uri:callback,code:code!,code_verifier:verifier,resource,
  }});
  expect(tokenResp.status(),await tokenResp.text()).toBe(200);
  const token = await tokenResp.json();
  expect(token.expires_in).toBe(600);

  const exchangeAgain = await request.post("/oauth/token",{form:{
    grant_type:"authorization_code",client_id:clientId,
    redirect_uri:callback,code:code!,code_verifier:verifier,resource,
  }});
  expect(exchangeAgain.status()).toBe(400);

  const mcp = async (method:string, params?:unknown) => {
    const response=await request.post("/mcp",{headers:{
      Authorization:"Bearer "+token.access_token,
      "MCP-Protocol-Version":"2025-06-18",
    },data:{jsonrpc:"2.0",id:randomUUID(),method,params}});
    expect(response.status(),await response.text()).toBe(200);
    return (await response.json()).result;
  };
  expect((await mcp("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"synthetic",version:"1"}})).serverInfo.name)
    .toBe("ChessCoachPal");
  const listedTools = (await mcp("tools/list")).tools as Array<{
    name:string;inputSchema:Record<string,unknown>;
  }>;
  const names = listedTools.map(tool=>tool.name);
  // Clients such as Claude Desktop can display a union-schema tool in
  // connector settings yet silently omit it from deferred tool discovery.
  // MCP tool input schemas MUST have a root object, without root combinators.
  for(const tool of listedTools){
    expect(tool.inputSchema?.type,tool.name+" inputSchema root").toBe("object");
    expect(tool.inputSchema?.anyOf,tool.name+" root anyOf").toBeUndefined();
    expect(tool.inputSchema?.oneOf,tool.name+" root oneOf").toBeUndefined();
    expect(tool.inputSchema?.allOf,tool.name+" root allOf").toBeUndefined();
  }
  for(const name of ["ccp_learning_materials_create","ccp_learning_materials_update"]){
    const schema=listedTools.find(tool=>tool.name===name)?.inputSchema;
    expect(schema,name+" must be discoverable").toBeDefined();
    expect(schema?.properties).toHaveProperty("kind");
    expect(schema?.properties).toHaveProperty("details");
  }
  expect(names).toContain("ccp_attendance_record");
  // Pre-1.0 policy: expose only current unversioned names, never legacy aliases.
  expect(names.every((name:string) => /^ccp_(?!v\d+_)[a-z][a-z0-9_]*$/.test(name))).toBe(true);
  expect(names).not.toContain("ccp_v1_attendance_record");
  const legacyCall = await mcp("tools/call", {name:"ccp_v1_attendance_record",arguments:{}});
  expect(legacyCall.isError).toBe(true);
  expect(legacyCall.structuredContent?.error?.code).toBe("NOT_FOUND");

  const userClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
  });
  const {data:{session},error} = await userClient.auth.signInWithPassword(SEED_TEACHER);
  expect(error).toBeNull();
  expect(session).not.toBeNull();
  const postDomain = async (payload:Record<string,unknown>) => {
    const r=await request.post("/api/agent/v1",{data:payload,headers:{
      Authorization:"Bearer "+session!.access_token,
    }});
    expect(r.status(),await r.text()).toBeLessThan(300);
    return (await r.json()).data;
  };
  const suffix=randomUUID().slice(0,10);
  // Typed reusable chess materials: website and MCP share one teacher-owned
  // domain service. Game and puzzle must have distinct typed records.
  for (const toolName of ["ccp_learning_materials_list",
    "ccp_learning_materials_get","ccp_learning_materials_create"])
    expect(names).toContain(toolName);
  const gameRequestId=randomUUID();
  const gameArguments={
    kind:"game",title:"MCP Steinitz game "+suffix,description:"Annotated source game",
    sourceUrl:null,requestId:gameRequestId,
    details:{pgn:"1. e4 e5 2. Nf3 Nc6 *",whitePlayer:"White",blackPlayer:"Black",result:"*"},
  };
  const gameCreated=(await mcp("tools/call",{name:"ccp_learning_materials_create",
    arguments:gameArguments})).structuredContent;
  expect(gameCreated.error).toBeUndefined();
  expect(gameCreated.data.replayed).toBe(false);
  const typedGameMaterialId=gameCreated.data.material.id as string;
  const websiteGame=await page.request.get("/api/training/materials?id="+typedGameMaterialId);
  expect(websiteGame.status(),await websiteGame.text()).toBe(200);
  expect(gameCreated.data.material).toEqual(await websiteGame.json());
  expect(gameCreated.data.material.chess_games.pgn).toContain("Nf3");
  expect(gameCreated.data.material.chess_puzzles).toBeNull();
  // Canonical typed-material correction now uses one atomic root+subtype
  // revision-checked transaction in both website and delegated MCP.
  expect(names).toContain("ccp_learning_materials_update");
  const correction={
    ...gameArguments,title:"MCP Steinitz game "+suffix+" corrected",
    materialId:typedGameMaterialId,
    expectedRevision:gameCreated.data.material.revision as number,
    requestId:randomUUID(),confirmed:true,
  };
  const correctedWeb=await page.request.patch("/api/training/materials",{data:correction});
  expect(correctedWeb.status(),await correctedWeb.text()).toBe(200);
  const correctedMaterial=(await correctedWeb.json()).material;
  expect(correctedMaterial.revision).toBe(correction.expectedRevision+1);
  expect(correctedMaterial.title).toBe(correction.title);
  const correctedMcp=(await mcp("tools/call",{name:"ccp_learning_materials_get",
    arguments:{materialId:typedGameMaterialId}})).structuredContent;
  expect(correctedMcp.data).toEqual(correctedMaterial);
  const correctedReplay=(await mcp("tools/call",{name:"ccp_learning_materials_update",
    arguments:correction})).structuredContent;
  expect(correctedReplay.error).toBeUndefined();
  expect(correctedReplay.data.replayed).toBe(true);
  expect(correctedReplay.data.resultingRevision).toBe(correctedMaterial.revision);
  const correctionConflict=(await mcp("tools/call",{name:"ccp_learning_materials_update",
    arguments:{...correction,title:"Different correction using same key"}})).structuredContent;
  expect(correctionConflict.error.code).toBe("IDEMPOTENCY_CONFLICT");
  const correctionStale=(await mcp("tools/call",{name:"ccp_learning_materials_update",
    arguments:{...correction,requestId:randomUUID()}})).structuredContent;
  expect(correctionStale.error.code).toBe("STALE_REVISION");
  const concurrentCorrection={
    ...correction,requestId:randomUUID(),
    expectedRevision:correctedMaterial.revision as number,
    title:"MCP Steinitz game "+suffix+" concurrently revised",
  };
  const [parallelWeb,parallelMcp]=await Promise.all([
    page.request.patch("/api/training/materials",{data:concurrentCorrection}),
    mcp("tools/call",{name:"ccp_learning_materials_update",
      arguments:concurrentCorrection}),
  ]);
  expect(parallelWeb.status(),await parallelWeb.text()).toBe(200);
  expect(parallelMcp.structuredContent.error).toBeUndefined();
  const webParallel=await parallelWeb.json();
  const modelParallel=parallelMcp.structuredContent.data;
  expect(webParallel.resultingRevision).toBe(correctedMaterial.revision+1);
  expect(modelParallel.resultingRevision).toBe(webParallel.resultingRevision);
  expect(webParallel.material.id).toBe(typedGameMaterialId);
  expect(modelParallel.material.id).toBe(typedGameMaterialId);
  expect([webParallel.replayed,modelParallel.replayed].sort()).toEqual([false,true]);
  const gameReplay=(await mcp("tools/call",{name:"ccp_learning_materials_create",
    arguments:gameArguments})).structuredContent;
  expect(gameReplay.data.replayed).toBe(true);
  expect(gameReplay.data.material.id).toBe(typedGameMaterialId);
  const gameConflict=(await mcp("tools/call",{name:"ccp_learning_materials_create",
    arguments:{...gameArguments,title:"Changed title with same request ID"}})).structuredContent;
  expect(gameConflict.error.code).toBe("IDEMPOTENCY_CONFLICT");

  const puzzleRequest={
    kind:"puzzle",title:"Website fork puzzle "+suffix,description:"Synthetic position",sourceUrl:null,
    requestId:randomUUID(),
    details:{fen:"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",solution:null,themes:["fork"]},
  };
  const puzzleWeb=await page.request.post("/api/training/materials",{data:puzzleRequest});
  expect(puzzleWeb.status(),await puzzleWeb.text()).toBe(201);
  const puzzleId=(await puzzleWeb.json()).material.id as string;
  const puzzleMcp=(await mcp("tools/call",{name:"ccp_learning_materials_get",
    arguments:{materialId:puzzleId}})).structuredContent;
  expect(puzzleMcp.error).toBeUndefined();
  expect(puzzleMcp.data.chess_puzzles.themes).toEqual(["fork"]);
  expect(puzzleMcp.data.chess_games).toBeNull();
  for (const toolName of ["ccp_learning_material_relations_list",
    "ccp_learning_material_relation_change"])
    expect(names).toContain(toolName);
  const linkInput={
    fromMaterialId:puzzleId,toMaterialId:typedGameMaterialId,
    relationType:"extracted_from",action:"link",
    expectedRevision:puzzleMcp.data.revision as number,
    requestId:randomUUID(),confirmed:true,
  };
  const linkedWeb=await page.request.post("/api/training/materials/relations",{data:linkInput});
  expect(linkedWeb.status(),await linkedWeb.text()).toBe(200);
  const linkResult=await linkedWeb.json();
  expect(linkResult.receipt.replayed).toBe(false);
  expect(linkResult.source.revision).toBe(linkInput.expectedRevision+1);
  const relationList=(await mcp("tools/call",{
    name:"ccp_learning_material_relations_list",
    arguments:{materialId:puzzleId},
  })).structuredContent;
  expect(relationList.error).toBeUndefined();
  const relationsWeb=await page.request.get("/api/training/materials/relations?"+
    new URLSearchParams({materialId:puzzleId}));
  expect(relationsWeb.status(),await relationsWeb.text()).toBe(200);
  expect(relationList.data).toEqual(await relationsWeb.json());
  expect(relationList.data.relations).toEqual(expect.arrayContaining([
    expect.objectContaining({from_material_id:puzzleId,to_material_id:typedGameMaterialId,
      relation_type:"extracted_from"}),
  ]));
  const linkReplay=(await mcp("tools/call",{
    name:"ccp_learning_material_relation_change",arguments:linkInput,
  })).structuredContent;
  expect(linkReplay.error).toBeUndefined();
  expect(linkReplay.data.receipt.replayed).toBe(true);
  const linkConflict=(await mcp("tools/call",{
    name:"ccp_learning_material_relation_change",
    arguments:{...linkInput,requestId:randomUUID(),expectedRevision:linkInput.expectedRevision},
  })).structuredContent;
  expect(linkConflict.error.code).toBe("STALE_REVISION");
  const unlinkArgs={...linkInput,action:"unlink",
    expectedRevision:linkResult.source.revision,requestId:randomUUID()};
  const unlinked=(await mcp("tools/call",{
    name:"ccp_learning_material_relation_change",arguments:unlinkArgs,
  })).structuredContent;
  expect(unlinked.error).toBeUndefined();
  expect(unlinked.data.receipt.replayed).toBe(false);
  const emptyRelations=await page.request.get("/api/training/materials/relations?"+
    new URLSearchParams({materialId:puzzleId}));
  expect(emptyRelations.status()).toBe(200);
  expect((await emptyRelations.json()).relations).toEqual([]);
  // Archive is not destructive: it requires a dependency preview, can be
  // replayed across clients, and preserves the typed record for restoration.
  for(const name of ["ccp_learning_material_archive_preview",
    "ccp_learning_material_lifecycle_change"])
    expect(names).toContain(name);
  const archivePreview=(await mcp("tools/call",{
    name:"ccp_learning_material_archive_preview",
    arguments:{materialId:puzzleId},
  })).structuredContent;
  expect(archivePreview.error).toBeUndefined();
  expect(archivePreview.data.canArchive).toBe(true);
  expect(archivePreview.data.assignmentCount).toBe(0);
  const materialArchivePreviewWeb=await page.request.get("/api/training/materials/lifecycle?"+
    new URLSearchParams({materialId:puzzleId}));
  expect(materialArchivePreviewWeb.status()).toBe(200);
  expect(archivePreview.data).toEqual(await materialArchivePreviewWeb.json());
  const archiveInput={
    materialId:puzzleId,expectedRevision:archivePreview.data.revision as number,
    action:"archive",requestId:randomUUID(),confirmed:true,
  };
  const [archiveBrowser,archiveModel]=await Promise.all([
    page.request.post("/api/training/materials/lifecycle",{data:archiveInput}),
    mcp("tools/call",{name:"ccp_learning_material_lifecycle_change",
      arguments:archiveInput}),
  ]);
  expect(archiveBrowser.status(),await archiveBrowser.text()).toBe(200);
  expect(archiveModel.structuredContent.error).toBeUndefined();
  const archiveWeb=await archiveBrowser.json();
  const archiveMcp=archiveModel.structuredContent;
  expect(archiveMcp.data.material.archived_at).not.toBeNull();
  expect(archiveMcp.data.receipt.revision).toBe(archiveWeb.receipt.revision);
  expect([archiveWeb.receipt.replayed,archiveMcp.data.receipt.replayed].sort()).toEqual([false,true]);
  const archivedList=await page.request.get("/api/training/materials?"+
    new URLSearchParams({kind:"puzzle",query:"Website fork puzzle "+suffix,limit:"30",offset:"0"}));
  expect(archivedList.status()).toBe(200);
  expect((await archivedList.json()).total).toBe(0);
  const archivedListMcp=(await mcp("tools/call",{
    name:"ccp_learning_materials_list",
    arguments:{kind:"puzzle",query:"Website fork puzzle "+suffix,
      includeArchived:true,limit:30,offset:0},
  })).structuredContent;
  expect(archivedListMcp.error).toBeUndefined();
  expect(archivedListMcp.data.materials.some((m:{id:string})=>m.id===puzzleId)).toBe(true);
  const materialRestore=await page.request.post("/api/training/materials/lifecycle",{data:{
    materialId:puzzleId,expectedRevision:archiveMcp.data.material.revision,
    action:"restore",requestId:randomUUID(),confirmed:true,
  }});
  expect(materialRestore.status(),await materialRestore.text()).toBe(200);
  expect((await materialRestore.json()).material.archived_at).toBeNull();
  const invalidFen=await page.request.post("/api/training/materials",{data:{
    ...puzzleRequest,requestId:randomUUID(),
    details:{...puzzleRequest.details,fen:"not a valid chess FEN"},
  }});
  expect(invalidFen.status()).toBe(400);
  const catalogList=(await mcp("tools/call",{name:"ccp_learning_materials_list",
    arguments:{kind:"game",query:"MCP Steinitz game "+suffix,limit:30,offset:0}})).structuredContent;
  expect(catalogList.error).toBeUndefined();
  const websiteCatalog=await page.request.get("/api/training/materials?"+
    new URLSearchParams({kind:"game",query:"MCP Steinitz game "+suffix,limit:"30",offset:"0"}));
  expect(websiteCatalog.status()).toBe(200);
  expect(catalogList.data).toEqual(await websiteCatalog.json());
  expect(catalogList.data.total).toBe(1);
  // Dashboard and notifications share the exact same tenant-scoped service.
  expect(names).toContain("ccp_dashboard_summary");
  const dashboard = (await mcp("tools/call", {
    name: "ccp_dashboard_summary", arguments: {},
  })).structuredContent.data;
  const websiteDashboard = await page.request.get("/api/dashboard/summary");
  expect(websiteDashboard.status()).toBe(200);
  expect(dashboard).toEqual(await websiteDashboard.json());
  expect(dashboard.studentCount).toBeGreaterThan(0);

  for (const toolName of ["ccp_notifications_list", "ccp_notifications_mark_read"])
    expect(names).toContain(toolName);
  const notificationsBefore = (await mcp("tools/call", {
    name: "ccp_notifications_list", arguments: {},
  })).structuredContent.data;
  const websiteNotifications = await page.request.get("/api/notifications");
  expect(websiteNotifications.status()).toBe(200);
  expect(notificationsBefore).toEqual(await websiteNotifications.json());

  // Seed a real notification via synthetic CI admin, never by delegated MCP.
  const notificationAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: seededNotification, error: notificationSeedError } = await notificationAdmin
    .from("notifications").insert({
      teacher_id: session!.user.id, type: "event_rsvp",
      title: "MCP synthetic " + suffix, body: "Synthetic parity check",
    }).select("id").single();
  expect(notificationSeedError).toBeNull();
  expect(seededNotification?.id).toBeTruthy();
  const marked = (await mcp("tools/call", {
    name: "ccp_notifications_mark_read", arguments: { id: seededNotification!.id },
  })).structuredContent;
  expect(marked.data.ok).toBe(true);
  const websiteAfter = await page.request.get("/api/notifications");
  expect(websiteAfter.status()).toBe(200);
  expect((await websiteAfter.json()).notifications.find((n:{id:string}) =>
    n.id === seededNotification!.id).read_at).toBeTruthy();
  const markAll = (await mcp("tools/call", {
    name: "ccp_notifications_mark_read", arguments: { all: true },
  })).structuredContent;
  expect(markAll.data.ok).toBe(true);
  const afterAll = (await mcp("tools/call", {
    name: "ccp_notifications_list", arguments: {},
  })).structuredContent.data;
  const webAfterAll = await page.request.get("/api/notifications");
  expect(afterAll).toEqual(await webAfterAll.json());

  const workplace=await postDomain({action:"workplaces.create",name:"Agent test "+suffix,timezone:"UTC"});
  const student=await postDomain({action:"students.create",name:"Agent synthetic learner "+suffix});

  // Instructor-assigned homework has its own lifecycle, distinct from the
  // typed chess material and independently reviewed skill assessments.
  for(const toolName of ["ccp_training_assignments_list",
    "ccp_training_assignments_create","ccp_training_attempt_record",
    "ccp_training_review_record"])
    expect(names).toContain(toolName);
  const homeworkInput={
    studentIds:[student.id],materialId:typedGameMaterialId,
    instructions:"Annotate two alternative moves",dueOn:null,
    requestId:randomUUID(),confirmed:true,
  };
  const assigned=(await mcp("tools/call",{
    name:"ccp_training_assignments_create",arguments:homeworkInput,
  })).structuredContent;
  expect(assigned.error).toBeUndefined();
  expect(assigned.data.studentCount).toBe(1);
  expect(assigned.data.replayed).toBe(false);
  const homeworkId=assigned.data.assignmentIds[0] as string;
  const replayedHomework=(await mcp("tools/call",{
    name:"ccp_training_assignments_create",arguments:homeworkInput,
  })).structuredContent;
  expect(replayedHomework.data.assignmentIds[0]).toBe(homeworkId);
  expect(replayedHomework.data.replayed).toBe(true);
  const homeworkRange=new URLSearchParams({studentId:student.id,limit:"30",offset:"0"});
  const homeworkWeb=await page.request.get("/api/training/assignments?"+homeworkRange);
  expect(homeworkWeb.status(),await homeworkWeb.text()).toBe(200);
  const homeworkMcp=(await mcp("tools/call",{
    name:"ccp_training_assignments_list",
    arguments:{studentId:student.id,limit:30,offset:0},
  })).structuredContent;
  expect(homeworkMcp.error).toBeUndefined();
  expect(homeworkMcp.data).toEqual(await homeworkWeb.json());
  expect(homeworkMcp.data.assignments[0].learning_materials.kind).toBe("game");
  const attemptArgs={
    assignmentId:homeworkId,outcome:"completed",note:"Coach observed homework completed",
    requestId:randomUUID(),confirmed:true,
  };
  const attemptResult=(await mcp("tools/call",{
    name:"ccp_training_attempt_record",arguments:attemptArgs,
  })).structuredContent;
  expect(attemptResult.error).toBeUndefined();
  const completedAttemptId=attemptResult.data.attemptId as string;
  const attemptRepeat=(await mcp("tools/call",{
    name:"ccp_training_attempt_record",arguments:attemptArgs,
  })).structuredContent;
  expect(attemptRepeat.data.attemptId).toBe(completedAttemptId);
  expect(attemptRepeat.data.replayed).toBe(true);
  const review=await page.request.patch("/api/training/assignments",{data:{
    action:"review",assignmentId:homeworkId,attemptId:completedAttemptId,
    verdict:"needs_work",feedback:"Explain the missed candidate move",
    requestId:randomUUID(),confirmed:true,
  }});
  expect(review.status(),await review.text()).toBe(200);
  const reviewedHomework=(await mcp("tools/call",{
    name:"ccp_training_assignments_list",
    arguments:{studentId:student.id,limit:30,offset:0},
  })).structuredContent;
  expect(reviewedHomework.error).toBeUndefined();
  expect(reviewedHomework.data.assignments[0].assignment_attempts[0].outcome).toBe("completed");
  expect(reviewedHomework.data.assignments[0].assignment_reviews[0].verdict).toBe("needs_work");
  const reviewedWeb=await page.request.get("/api/training/assignments?"+homeworkRange);
  expect(reviewedHomework.data).toEqual(await reviewedWeb.json());
  // The student-focused next-lesson briefing is deterministic, offline-ready
  // and identical when read via authenticated website or delegated MCP.
  expect(names).toContain("ccp_coach_briefing_get");
  const briefingTo=new Date().toISOString().slice(0,10);
  const briefingFrom=new Date(Date.now()-30*86400000).toISOString().slice(0,10);
  const briefingInput={studentId:student.id,from:briefingFrom,to:briefingTo,limit:20};
  const briefingMcp=(await mcp("tools/call",{
    name:"ccp_coach_briefing_get",arguments:briefingInput,
  })).structuredContent;
  expect(briefingMcp.error).toBeUndefined();
  const briefingWeb=await page.request.get("/api/coaching/briefing?"+
    new URLSearchParams({studentId:student.id,from:briefingFrom,to:briefingTo,limit:"20"}));
  expect(briefingWeb.status(),await briefingWeb.text()).toBe(200);
  expect(briefingMcp.data).toEqual(await briefingWeb.json());
  expect(briefingMcp.data.student.name).toBe(student.name);
  expect(briefingMcp.data.homework.entries.some(
    (entry:{id:string})=>entry.id===homeworkId)).toBe(true);
  expect(briefingMcp.data.basis).toBe("stored_teacher_owned_records_no_inferred_mastery");
  const invalidHomework=(await mcp("tools/call",{
    name:"ccp_training_assignments_create",
    arguments:{...homeworkInput,requestId:randomUUID(),materialId:randomUUID()},
  })).structuredContent;
  expect(invalidHomework.error.code).toBe("NOT_FOUND");

  const group=await postDomain({action:"groups.create",workplaceId:workplace.id,name:"Class "+suffix});
  await postDomain({action:"workplaces.enroll",idempotencyKey:randomUUID(),workplaceId:workplace.id,studentId:student.id});
  const groupDay=(await mcp("tools/call",{name:"ccp_coaching_list_group_memberships",
    arguments:{groupId:group.id,on:null,includeHistory:true}})).structuredContent.data.on;
  await postDomain({action:"groups.enroll",groupId:group.id,studentId:student.id,startsOn:groupDay,
    endsOn:null,idempotencyKey:randomUUID(),confirmed:true});
  const sessionRecord=(await postDomain({action:"sessions.create",idempotencyKey:randomUUID(),confirmed:true,
    workplaceId:workplace.id,groupId:group.id,studentId:null,adHocStudents:null,location:null,
    durationResolution:"specified",title:"Agent lesson "+suffix,
    startsAt:"2027-04-12T14:00:00.000Z",durationMinutes:60,lessonNote:"Original"})).session;
  // The history evidence clock counts observed attendance, not booked time.
  const recorded=await postDomain({action:"sessions.complete",sessionId:sessionRecord.id,
    observations:reviewedPlannedTeaching(sessionRecord),
    attendance:[{studentId:student.id,status:"present",note:"Actual coaching completed",expectedUpdatedAt:null}],
    expectedUpdatedAt:sessionRecord.updated_at,idempotencyKey:randomUUID(),confirmed:true});
  expect(recorded).toBeTruthy();
  // The website and the delegated MCP grant must return identical scoped report data.
  const reportArgs = { workplaceId: workplace.id, from: "2027-04-12", to: "2027-04-12" };
  expect(names).toContain("ccp_reports_workplace_summary");
  const reportCall = (await mcp("tools/call", {
    name: "ccp_reports_workplace_summary", arguments: reportArgs,
  })).structuredContent;
  expect(reportCall.error).toBeUndefined();
  const websiteReport = await page.request.get("/api/coaching/report?" + new URLSearchParams(reportArgs));
  expect(websiteReport.status(), await websiteReport.text()).toBe(200);
  expect(reportCall.data).toEqual(await websiteReport.json());
  expect(reportCall.data.report.teachingMinutes).toBe(60);
  const csvReport = (await mcp("tools/call", {
    name: "ccp_reports_workplace_summary", arguments: { ...reportArgs, format: "csv" },
  })).structuredContent;
  expect(csvReport.data.report).toEqual(reportCall.data.report);
  expect(csvReport.data.export).toContain("Evidenced teaching minutes");
  const textReport = (await mcp("tools/call", {
    name: "ccp_reports_workplace_summary", arguments: { ...reportArgs, format: "text" },
  })).structuredContent;
  expect(textReport.data.export).toContain("Evidenced teaching minutes: 60");
  const invalidReport = (await mcp("tools/call", {
    name: "ccp_reports_workplace_summary", arguments: { ...reportArgs, from: "2027-04-13" },
  })).structuredContent;
  expect(invalidReport.error.code).toBe("VALIDATION_ERROR");

  // Chess learning tool contract: agents can propose and link, but cannot approve.
  for (const name of ["ccp_chess_categories_list","ccp_chess_observations_propose",
    "ccp_material_links_create","ccp_chess_observations_list","ccp_material_links_list"]) {
    expect(names).toContain(name);
  }
  expect(names).not.toContain("ccp_chess_observations_approve");
  const catResult=(await mcp("tools/call",{
    name:"ccp_chess_categories_list",arguments:{},
  })).structuredContent;
  const endgames=catResult.data.find((c:{name:string})=>c.name==="Endgames");
  expect(endgames).toBeTruthy();
  const proposed=(await mcp("tools/call",{
    name:"ccp_chess_observations_propose",arguments:{
      studentId:student.id,sessionId:sessionRecord.id,categoryId:endgames.id,
      observation:"Needs pawn-endgame opposition practice",requestId:randomUUID(),
    },
  })).structuredContent;
  expect(proposed.data.source).toBe("agent");
  expect(proposed.data.verified_at).toBeNull();
  const typedMaterial=(await mcp("tools/call",{
    name:"ccp_learning_materials_create",arguments:{
      kind:"study_chapter",title:"Synthetic study of opposition "+suffix,
      description:"",sourceUrl:"https://lichess.org/study/Ab12Cd34",
      details:{provider:"lichess",studyId:"Ab12Cd34",chapterId:null},
      requestId:randomUUID(),
    },
  })).structuredContent;
  expect(typedMaterial.error).toBeUndefined();
  const canonicalMaterialId=typedMaterial.data.material.id as string;
  const linked=(await mcp("tools/call",{
    name:"ccp_material_links_create",arguments:{
      studentId:student.id,sessionId:sessionRecord.id,
      materialId:canonicalMaterialId,requestId:randomUUID(),confirmed:true,
    },
  })).structuredContent;
  expect(linked.data.link.material_id).toBe(canonicalMaterialId);
  const observations=(await mcp("tools/call",{
    name:"ccp_chess_observations_list",arguments:{studentId:student.id},
  })).structuredContent.data;
  expect(observations.some((v:{id:string})=>v.id===proposed.data.id)).toBe(true);
  const associations=(await mcp("tools/call",{
    name:"ccp_material_links_list",arguments:{studentId:student.id},
  })).structuredContent.data.links;
  expect(associations.some((v:{id:string})=>v.id===linked.data.link.id)).toBe(true);
  // Explicit material evidence is different from a resource URL being linked.
  // Teacher-confirmed stage, workplace, session roster and page summaries must
  // match between the website and the delegated OAuth client.
  for(const toolName of ["ccp_materials_history_list",
    "ccp_materials_history_record","ccp_materials_history_void","ccp_materials_aggregate"])
    expect(names).toContain(toolName);
  const emptyMaterial=(await mcp("tools/call",{name:"ccp_materials_history_list",
    arguments:{studentId:student.id,workplaceId:workplace.id},
  })).structuredContent;
  expect(emptyMaterial.error).toBeUndefined();
  expect(emptyMaterial.data.total).toBe(0); // Linking a study is not teaching it.
  const materialClaimKey=randomUUID();
  const materialClaimArgs={
    studentId:student.id,workplaceId:workplace.id,sessionId:sessionRecord.id,
    materialId:canonicalMaterialId,stage:"taught",occurredOn:"2027-04-12",
    note:"Opposition and corresponding squares",requestId:materialClaimKey,confirmed:true,
  };
  const materialWritten=(await mcp("tools/call",{name:"ccp_materials_history_record",
    arguments:materialClaimArgs,
  })).structuredContent;
  expect(materialWritten.error).toBeUndefined();
  expect(materialWritten.data.replayed).toBe(false);
  const materialId=materialWritten.data.id as string;
  const materialReplayed=(await mcp("tools/call",{name:"ccp_materials_history_record",
    arguments:materialClaimArgs,
  })).structuredContent;
  expect(materialReplayed.error).toBeUndefined();
  expect(materialReplayed.data.replayed).toBe(true);
  expect(materialReplayed.data.id).toBe(materialId);
  const materialChangedKey=(await mcp("tools/call",{name:"ccp_materials_history_record",
    arguments:{...materialClaimArgs,stage:"completed"},
  })).structuredContent;
  expect(materialChangedKey.error.code).toBe("IDEMPOTENCY_CONFLICT");
  const materialRange=new URLSearchParams({
    studentId:student.id,workplaceId:workplace.id,from:"2027-04-12",to:"2027-04-12",
  });
  const materialWeb=await page.request.get("/api/coaching/materials?"+materialRange);
  expect(materialWeb.status(),await materialWeb.text()).toBe(200);
  const materialMcp=(await mcp("tools/call",{name:"ccp_materials_history_list",
    arguments:{studentId:student.id,workplaceId:workplace.id,
      from:"2027-04-12",to:"2027-04-12"},
  })).structuredContent;
  expect(materialMcp.data).toEqual(await materialWeb.json());
  expect(materialMcp.data.entries[0].id).toBe(materialId);
  expect(materialMcp.data.pageSummary.uniqueSessionMaterialCount).toBe(1);
  expect(materialMcp.data.truthBasis).toBe("explicit_teacher_record_only");
  const fullAggregate=(await mcp("tools/call",{name:"ccp_materials_aggregate",
    arguments:{studentId:student.id,workplaceId:workplace.id,from:"2027-04-12",to:"2027-04-12"},
  })).structuredContent;
  const webAggregate=await page.request.get("/api/coaching/materials?"+materialRange+"&aggregate=true");
  expect(webAggregate.status(),await webAggregate.text()).toBe(200);
  expect(fullAggregate.data).toEqual(await webAggregate.json());
  expect(fullAggregate.data.summaryScope).toBe("entire_filtered_history");
  expect(fullAggregate.data.stages.taught).toBe(1);
  expect(fullAggregate.data.stages.completed).toBe(0);
  const materialVoided=await page.request.patch("/api/coaching/materials",{
    data:{entryId:materialId,expectedUpdatedAt:materialWritten.data.updated_at,
      reason:"Synthetic correction: the study was not actually taught",confirmed:true},
  });
  expect(materialVoided.status(),await materialVoided.text()).toBe(200);
  const materialGone=(await mcp("tools/call",{name:"ccp_materials_history_list",
    arguments:{studentId:student.id},
  })).structuredContent;
  expect(materialGone.data.entries.some((row:{id:string})=>row.id===materialId)).toBe(false);
  const afterVoidAggregate=(await mcp("tools/call",{name:"ccp_materials_aggregate",
    arguments:{studentId:student.id,workplaceId:workplace.id},
  })).structuredContent;
  expect(afterVoidAggregate.data.evidenceClaims).toBe(0);
  const materialAudit=(await mcp("tools/call",{name:"ccp_materials_history_list",
    arguments:{studentId:student.id,includeVoided:true},
  })).structuredContent;
  expect(materialAudit.data.entries.find((row:{id:string})=>row.id===materialId).void_reason)
    .toContain("not actually taught");
  const staleMaterial=(await mcp("tools/call",{name:"ccp_materials_history_void",
    arguments:{entryId:materialId,expectedUpdatedAt:materialWritten.data.updated_at,
      reason:"Attempted second removal",confirmed:true},
  })).structuredContent;
  expect(staleMaterial.error.code).toBe("CONFLICT");

  const missingApproval=(await mcp("tools/call",{
    name:"ccp_chess_observations_approve",arguments:{observationId:proposed.data.id},
  })).structuredContent;
  expect(missingApproval.error.code).toBe("NOT_FOUND");
  const websiteObservation=(await postDomain({action:"chess.observations.list",studentId:student.id}))
    .find((v:{id:string})=>v.id===proposed.data.id);
  expect(websiteObservation.verified_at).toBeNull();

  // The delegated MCP bearer MUST NOT expose a second teacher's records.
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!, {auth:{persistSession:false,autoRefreshToken:false}});
  // Only one canonical historical occurrence is persisted and counted.
  expect(names).toContain("ccp_lessons_history_unified");
  const historyArgs={from:"2027-04-12",to:"2027-04-12",studentId:student.id};
  const unifiedMcp=(await mcp("tools/call",{
    name:"ccp_lessons_history_unified",arguments:historyArgs,
  })).structuredContent;
  expect(unifiedMcp.error).toBeUndefined();
  const unifiedSite=await page.request.get("/api/coaching/unified-lessons?"+
    new URLSearchParams(historyArgs));
  expect(unifiedSite.status(),await unifiedSite.text()).toBe(200);
  expect(unifiedMcp.data).toEqual(await unifiedSite.json());
  expect(unifiedMcp.data.total).toBe(1);
  expect(unifiedMcp.data.summary.canonicalSessionCount).toBe(1);
  expect(unifiedMcp.data.summary.bookedInstructorMinutes).toBe(60);
  expect(unifiedMcp.data.summary.evidencedInstructorMinutes).toBe(60);
  expect(unifiedMcp.data.entries).toHaveLength(1);
  expect(unifiedMcp.data.entries[0]).toMatchObject({
    kind:"coaching",id:sessionRecord.id,
  });
  const focusedWorkplace=(await mcp("tools/call",{
    name:"ccp_lessons_history_unified",
    arguments:{from:"2027-04-12",to:"2027-04-12",workplaceId:workplace.id},
  })).structuredContent.data;
  expect(focusedWorkplace.summary.canonicalSessionCount).toBe(1);
  const invalidHistory=(await mcp("tools/call",{
    name:"ccp_lessons_history_unified",
    arguments:{from:"2027-04-13",to:"2027-04-12"},
  })).structuredContent;
  expect(invalidHistory.error.code).toBe("VALIDATION_ERROR");

  const otherEmail = "mcp-isolation-" + suffix + "@example.com";
  const {data:otherUser,error:otherError} = await admin.auth.admin.createUser({
    email:otherEmail,password:"SyntheticPassword-123!",email_confirm:true,
  });
  expect(otherError).toBeNull();
  expect(otherUser.user).toBeTruthy();
  const otherId = otherUser.user!.id;
  const {error:otherTeacherError} = await admin.from("teachers").insert({
    id:otherId,email:otherEmail,display_name:"Synthetic MCP Teacher B",
  });
  expect(otherTeacherError).toBeNull();
  const {data:foreignWorkplace,error:foreignWorkplaceError}=await admin.from("workplaces")
    .select("id").eq("teacher_id",otherId).single();
  expect(foreignWorkplaceError).toBeNull();
  const foreignReport = (await mcp("tools/call", {
    name: "ccp_reports_workplace_summary",
    arguments: { workplaceId: foreignWorkplace!.id, from: "2027-04-12", to: "2027-04-13" },
  })).structuredContent;
  expect(foreignReport.error.code).toBe("NOT_FOUND");
  const blockedTimeline=(await mcp("tools/call",{
    name:"ccp_lessons_history_unified",
    arguments:{from:"2027-04-12",to:"2027-04-13",
      workplaceId:foreignWorkplace!.id},
  })).structuredContent;
  expect(blockedTimeline.error.code).toBe("NOT_FOUND");

  const {data:foreignStudent,error:foreignStudentError}=await admin.from("students")
    .insert({teacher_id:otherId,name:"Private student "+suffix}).select("id").single();
  expect(foreignStudentError).toBeNull();
  const {error:foreignEnrollError}=await admin.from("workplace_enrollments").insert({
    teacher_id:otherId,workplace_id:foreignWorkplace!.id,student_id:foreignStudent!.id,
  });
  expect(foreignEnrollError).toBeNull();
  // Construct the second teacher's real session through its own authenticated
  // native domain command. The service role must not insert canonical lessons.
  const otherClient=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
  });
  const otherLogin=await otherClient.auth.signInWithPassword({email:otherEmail,password:"SyntheticPassword-123!"});
  expect(otherLogin.error).toBeNull();
  expect(otherLogin.data.session).not.toBeNull();
  const foreignCreated=await request.post("/api/agent/v1",{headers:{
    Authorization:"Bearer "+otherLogin.data.session!.access_token,
  },data:{
    action:"sessions.create",workplaceId:foreignWorkplace!.id,studentId:foreignStudent!.id,
    groupId:null,adHocStudents:null,title:"Private session "+suffix,
    startsAt:"2027-04-13T14:00:00.000Z",durationResolution:"specified",durationMinutes:60,
    location:null,lessonNote:"Other teacher private note",confirmed:true,idempotencyKey:randomUUID(),
  }});
  expect(foreignCreated.status(),await foreignCreated.text()).toBeLessThan(300);
  const foreignSession=(await foreignCreated.json()).data.session;
  expect(foreignSession.id).toBeTruthy();
  const foreignStored=await admin.from("teaching_sessions").select("teacher_id,lesson_note")
    .eq("id",foreignSession.id).single();
  expect(foreignStored.error).toBeNull();
  expect(foreignStored.data).toEqual({teacher_id:otherId,lesson_note:"Other teacher private note"});
  const outside=(await mcp("tools/call",{
    name:"ccp_sessions_participants",arguments:{sessionId:foreignSession!.id},
  }));
  expect(outside.isError).toBe(true);
  expect(outside.structuredContent.error.code).toBe("NOT_FOUND");
  const scopedSessions=(await mcp("tools/call",{
    name:"ccp_sessions_list",arguments:{query:"Private session "+suffix},
  })).structuredContent.data;
  expect(scopedSessions).toEqual([]);

  const foreignMaterial=(await mcp("tools/call",{
    name:"ccp_materials_history_list",arguments:{studentId:foreignStudent!.id},
  })).structuredContent;
  expect(foreignMaterial.error.code).toBe("NOT_FOUND");
  const foreignMaterialWrite=(await mcp("tools/call",{
    name:"ccp_materials_history_record",arguments:{
      studentId:foreignStudent!.id,materialId:canonicalMaterialId,
      stage:"taught",occurredOn:"2027-04-12",requestId:randomUUID(),confirmed:true,
    },
  })).structuredContent;
  expect(foreignMaterialWrite.error.code).toBe("NOT_FOUND");

  // A name is not a stable ID: ambiguous matches return candidates, not a guessed write.
  const duplicateName = "Synthetic duplicate " + suffix;
  const duplicateA = await postDomain({action:"students.create",name:duplicateName});
  const duplicateB = await postDomain({action:"students.create",name:duplicateName});
  const ambiguous=(await mcp("tools/call",{
    name:"ccp_students_search",arguments:{query:duplicateName},
  }));
  expect(ambiguous.isError).toBe(true);
  expect(ambiguous.structuredContent.error.code).toBe("NEEDS_RESOLUTION");
  expect(ambiguous.structuredContent.error.candidates.map((x:{id:string})=>x.id).sort())
    .toEqual([duplicateA.id,duplicateB.id].sort());

  const list = (await mcp("tools/call",{
    name:"ccp_sessions_list",arguments:{query:"Agent lesson "+suffix},
  })).structuredContent.data;
  const current = list.find((s:{id:string})=>s.id===sessionRecord.id);
  expect(current.revision).toBeTruthy();

  const preview = (await mcp("tools/call",{
    name:"ccp_attendance_preview",arguments:{sessionId:sessionRecord.id},
  })).structuredContent.data;
  expect(preview.participants).toHaveLength(1);
  expect(preview.attendance).toHaveLength(1);
  const attendanceArgs = {
    sessionId:sessionRecord.id,studentId:student.id,status:"present",
    note:"",expectedUpdatedAt:preview.attendance[0].updated_at,
    expectedSessionUpdatedAt:current.revision,noticeAt:null,cancelReason:"",confirmed:true,
    idempotencyKey:randomUUID(),
  };
  const first=(await mcp("tools/call",{name:"ccp_attendance_record",arguments:attendanceArgs})).structuredContent;
  expect(first.data.attendance[0].status).toBe("present");
  const retry=(await mcp("tools/call",{name:"ccp_attendance_record",arguments:attendanceArgs})).structuredContent;
  expect(retry.data).toEqual({...first.data,replayed:true});

  const conflict=(await mcp("tools/call",{name:"ccp_attendance_record",arguments:{
    ...attendanceArgs,idempotencyKey:randomUUID(),status:"absent",
  }}));
  expect(conflict.isError).toBe(true);
  expect(conflict.structuredContent.error.code).toBe("CONFLICT");

  const update=(await mcp("tools/call",{name:"ccp_sessions_note_update",arguments:{
    sessionId:sessionRecord.id,lessonNote:"Practiced opposition",
    expectedUpdatedAt:first.data.session.updated_at,idempotencyKey:randomUUID(),confirmed:true,
  }})).structuredContent;
  expect(update.error,JSON.stringify(update.error)).toBeUndefined();
  expect(update.data.operation).toBe("sessions.note.update");

  const fromWebsite = (await postDomain({action:"sessions.list"}))
    .find((s:{id:string})=>s.id===sessionRecord.id);
  expect(fromWebsite.lesson_note).toBe("Practiced opposition");
  const afterAttendance = (await postDomain({action:"attendance.list",sessionId:sessionRecord.id}));
  expect(afterAttendance[0].status).toBe("present");


  // The 2b tool surface is exercised over real delegated OAuth/MCP, with a
  // synthetic database and website-domain readback; no vendor accounts involved.
  const call = async (name:string, args:Record<string,unknown>) =>
    (await mcp("tools/call",{name,arguments:args}));
  for (const name of [
    "ccp_workplaces_create","ccp_workplaces_update","ccp_workplaces_enroll",
    "ccp_students_create","ccp_students_update",
    "ccp_groups_create","ccp_groups_update","ccp_groups_enroll",
    "ccp_groups_unenroll","ccp_sessions_create","ccp_sessions_reschedule",
    "ccp_sessions_cancel","ccp_sessions_details",
  ]) expect(names).toContain(name);

  const workplaceArgs={name:"MCP workplace "+suffix,timezone:"UTC",currency:"USD",
    locale:"en",policy:{},idempotencyKey:randomUUID()};
  const madeWorkplace=(await call("ccp_workplaces_create",workplaceArgs)).structuredContent.data;
  expect(madeWorkplace.actorId).toBe(session!.user.id);
  expect(madeWorkplace.clientId).toBe(clientId);
  expect(madeWorkplace.revision).toBeTruthy();
  expect((await call("ccp_workplaces_create",workplaceArgs)).structuredContent.data)
    .toEqual(madeWorkplace);
  const differentPayloadReplay=await call("ccp_workplaces_create",{
    ...workplaceArgs,name:"Not another workplace", 
  });
  expect(differentPayloadReplay.isError).toBe(true);
  expect(differentPayloadReplay.structuredContent.error.code).toBe("CONFLICT");
  expect(JSON.stringify(madeWorkplace)).not.toContain(workplaceArgs.name);
  expect((await postDomain({action:"workplaces.list"}))
    .some((x:{id:string})=>x.id===madeWorkplace.entityId)).toBe(true);
  const workplaceUpdateArgs={workplaceId:madeWorkplace.entityId,
    name:"Renamed MCP workplace "+suffix,expectedUpdatedAt:madeWorkplace.revision,
    idempotencyKey:randomUUID()};
  const revisedWorkplace=(await call("ccp_workplaces_update",workplaceUpdateArgs))
    .structuredContent.data;
  expect(revisedWorkplace.revision).not.toBe(madeWorkplace.revision);
  const staleWorkplace=await call("ccp_workplaces_update",{
    ...workplaceUpdateArgs,name:"Should not overwrite",idempotencyKey:randomUUID(),
  });
  expect(staleWorkplace.isError).toBe(true);
  expect(staleWorkplace.structuredContent.error.code).toBe("CONFLICT");

  const madeStudent=(await call("ccp_students_create",{
    name:"MCP learner "+suffix,level:"Beginner",idempotencyKey:randomUUID(),
  })).structuredContent.data;
  const studentUpdate=(await call("ccp_students_update",{
    studentId:madeStudent.entityId,level:"Intermediate",
    expectedUpdatedAt:madeStudent.revision,idempotencyKey:randomUUID(),
  })).structuredContent.data;
  expect(studentUpdate.revision).not.toBe(madeStudent.revision);
  expect((await postDomain({action:"students.search",query:"MCP learner "+suffix}))
    .find((s:{id:string})=>s.id===madeStudent.entityId).level).toBe("Intermediate");
  const joined=(await call("ccp_workplaces_enroll",{
    workplaceId:madeWorkplace.entityId,studentId:madeStudent.entityId,
    idempotencyKey:randomUUID(),
  })).structuredContent;
  expect(joined.data.operation).toBe("workplaces.enroll");
  const enrollments=(await call("ccp_workplaces_enrollments",{
    workplaceId:madeWorkplace.entityId,
  })).structuredContent.data;
  expect(enrollments.some((r:{student_id:string})=>r.student_id===madeStudent.entityId)).toBe(true);

  const madeGroup=(await call("ccp_groups_create",{
    workplaceId:madeWorkplace.entityId,name:"MCP group "+suffix,idempotencyKey:randomUUID(),
  })).structuredContent.data;
  const revisedGroup=(await call("ccp_groups_update",{
    groupId:madeGroup.entityId,workplaceId:madeWorkplace.entityId,
    name:"Updated MCP group "+suffix,expectedUpdatedAt:madeGroup.revision,
    idempotencyKey:randomUUID(),
  })).structuredContent.data;
  expect(revisedGroup.revision).not.toBe(madeGroup.revision);
  const invoke=async(name:string,args:Record<string,unknown>)=>(await call(name,args)).structuredContent;
  const createdGroupDay=async()=> {
    const r=await invoke("ccp_coaching_list_group_memberships",{groupId:madeGroup.entityId,on:null,includeHistory:true});
    expect(r.error).toBeUndefined();return r.data.on as string;
  };
  const enrollArgs={groupId:madeGroup.entityId,studentId:madeStudent.entityId,
    startsOn:await createdGroupDay(),endsOn:null,confirmed:true,idempotencyKey:randomUUID()};
  const enrollmentReceipt=await invoke("ccp_groups_enroll",enrollArgs);
  expect(enrollmentReceipt.error).toBeUndefined();
  expect(await invoke("ccp_groups_enroll",enrollArgs)).toEqual(enrollmentReceipt);
  expect((await invoke("ccp_groups_members",{groupId:madeGroup.entityId})).data).toHaveLength(1);

  const future=(days:number)=>new Date(Date.parse(enrollArgs.startsOn+"T00:00:00Z")+days*86400000).toISOString().slice(0,10);
  const lessonStart=future(180)+"T10:00:00.000Z";
  const lessonArgs={workplaceId:madeWorkplace.entityId,groupId:madeGroup.entityId,studentId:null,adHocStudents:null,location:null,
    durationResolution:"specified",confirmed:true,title:"MCP new lesson "+suffix,startsAt:lessonStart,
    durationMinutes:60,lessonNote:"Synthetic",idempotencyKey:randomUUID()};
  const scheduledReply=await invoke("ccp_sessions_create",lessonArgs);
  expect(scheduledReply.error).toBeUndefined();
  const scheduled=scheduledReply.data,sessionId=scheduled.session.id as string;
  expect((await invoke("ccp_sessions_create",lessonArgs)).data).toEqual({...scheduled,replayed:true});
  const lessonDetails=(await invoke("ccp_sessions_details",{sessionId})).data;
  expect(lessonDetails.participants).toHaveLength(1);
  const collided=await invoke("ccp_sessions_create",{...lessonArgs,title:"Overlaps",idempotencyKey:randomUUID()});
  expect(collided.error?.code).toBe("23P01");

  const next=future(181)+"T10:00:00.000Z";
  const rescheduleArgs={sessionId,newStart:next,reviewedLocalStart:next.slice(0,19),reviewedOffsetMinutes:0,
    location:null,durationResolution:"specified",durationMinutes:45,expectedUpdatedAt:scheduled.session.updated_at,
    reason:"Synthetic reviewed reschedule",confirmed:true,idempotencyKey:randomUUID()};
  const moved=await invoke("ccp_sessions_reschedule",rescheduleArgs);
  expect(moved.error).toBeUndefined();
  expect((await invoke("ccp_sessions_reschedule",rescheduleArgs)).data).toEqual({...moved.data,replayed:true});
  const staleMove=await invoke("ccp_sessions_reschedule",{...rescheduleArgs,idempotencyKey:randomUUID()});
  expect(staleMove.error?.code).toBe("23514");
  const fromSite=(await postDomain({action:"sessions.list"})).find((s:{id:string})=>s.id===sessionId);
  expect(new Date(fromSite.starts_at).toISOString()).toBe(next);
  expect(fromSite.duration_minutes).toBe(45);
  await postDomain({action:"sessions.update",sessionId,expectedUpdatedAt:fromSite.updated_at,
    changes:{lessonNote:"Website correction after MCP"},attendance:[],confirmed:true,idempotencyKey:randomUUID()});
  const corrected=(await invoke("ccp_sessions_details",{sessionId})).data;
  expect(corrected.lesson_note).toBe("Website correction after MCP");
  const groupClosureReview=await reviewedGroupEnd(invoke,madeGroup.entityId,madeStudent.entityId);
  expect((await invoke("ccp_groups_unenroll",groupClosureReview)).error?.code).toBe("CONFLICT");
  const canceled=await invoke("ccp_sessions_cancel",{
    sessionId,expectedUpdatedAt:corrected.updated_at,
    changes:{status:"cancelled",instructorOutcome:"not_performed",instructorOutcomeNote:"Synthetic reviewed cancellation"},
    attendance:[{studentId:madeStudent.entityId,status:"teacher_cancelled",expectedUpdatedAt:null,
      note:"Synthetic booking cancelled",cancelReason:"Reviewed group membership change"}],
    idempotencyKey:randomUUID(),confirmed:true,
  });
  expect(canceled.error).toBeUndefined();
  expect(canceled.data.session.status).toBe("cancelled");
  const removed=await invoke("ccp_groups_unenroll",groupClosureReview);
  expect(removed.error).toBeUndefined();
  expect((await invoke("ccp_groups_unenroll",groupClosureReview)).data).toEqual(removed.data);
  expect((await invoke("ccp_groups_members",{groupId:madeGroup.entityId})).data).toHaveLength(0);
  expect((await invoke("ccp_sessions_details",{sessionId})).data.participants).toHaveLength(1);

  // Reviewed workplace closure remains symmetrical, including exact dependent
  // group decisions. An omitted group review cannot silently close a class.
  expect(names).toContain("ccp_workplaces_unenroll");
  const membershipStudent=(await invoke("ccp_students_create",{
    name:"Workplace lifecycle "+suffix,idempotencyKey:randomUUID(),
  })).data.entityId as string;
  const workplaceJoin=()=>({workplaceId:madeWorkplace.entityId,studentId:membershipStudent,idempotencyKey:randomUUID()});
  await postDomain({action:"workplaces.enroll",...workplaceJoin()});
  const endInput=await reviewedWorkplaceEnd(invoke,madeWorkplace.entityId,membershipStudent);
  const removeMcp=await invoke("ccp_workplaces_unenroll",endInput);
  expect(removeMcp.error).toBeUndefined();
  expect((await invoke("ccp_workplaces_unenroll",endInput)).data).toEqual(removeMcp.data);
  const siteRoster=await postDomain({action:"workplaces.enrollments",workplaceId:madeWorkplace.entityId});
  expect(siteRoster.some((r:{student_id:string})=>r.student_id===membershipStudent)).toBe(false);
  expect((await invoke("ccp_workplaces_unenroll_preview",{workplaceId:madeWorkplace.entityId,studentId:membershipStudent})).error?.code).toBe("NOT_FOUND");
  expect((await invoke("ccp_workplaces_enroll",workplaceJoin())).error).toBeUndefined();
  const removeSite=await postDomain({action:"workplaces.unenroll",...await reviewedWorkplaceEnd(invoke,madeWorkplace.entityId,membershipStudent)});
  expect(removeSite).toBeTruthy();
  expect((await invoke("ccp_workplaces_enrollments",{workplaceId:madeWorkplace.entityId})).data.some((r:{student_id:string})=>r.student_id===membershipStudent)).toBe(false);
  expect((await invoke("ccp_workplaces_enroll",workplaceJoin())).error).toBeUndefined();
  const child=await invoke("ccp_groups_enroll",{groupId:madeGroup.entityId,studentId:membershipStudent,
    startsOn:await createdGroupDay(),endsOn:null,confirmed:true,idempotencyKey:randomUUID()});
  expect(child.error).toBeUndefined();
  const finalReview=await reviewedWorkplaceEnd(invoke,madeWorkplace.entityId,membershipStudent);
  expect(finalReview.groupReviews).toHaveLength(1);
  const incomplete={...finalReview,groupReviews:[],idempotencyKey:randomUUID()};
  expect((await invoke("ccp_workplaces_unenroll",incomplete)).error?.code).toBe("CONFLICT");
  const siteBlocked=await page.request.post("/api/agent/v1",{data:{action:"workplaces.unenroll",...incomplete},
    headers:{Authorization:"Bearer "+session!.access_token}});
  expect(siteBlocked.status()).toBe(409);
  expect((await invoke("ccp_groups_members",{groupId:madeGroup.entityId})).data.some((r:{student_id:string})=>r.student_id===membershipStudent)).toBe(true);
  const closed=await invoke("ccp_workplaces_unenroll",finalReview);
  expect(closed.error).toBeUndefined();
  expect((await invoke("ccp_groups_members",{groupId:madeGroup.entityId})).data.some((r:{student_id:string})=>r.student_id===membershipStudent)).toBe(false);
  expect((await invoke("ccp_workplaces_unenroll_preview",{workplaceId:foreignWorkplace!.id,studentId:membershipStudent})).error?.code).toBe("NOT_FOUND");

  const blockedTenant=await call("ccp_groups_create",{
    workplaceId:foreignWorkplace!.id,name:"Cross-tenant attempt",
    idempotencyKey:randomUUID(),
  });
  expect(blockedTenant.isError).toBe(true);
  expect(blockedTenant.structuredContent.error.code).toBe("NOT_FOUND");
  const blockedStudent=await call("ccp_workplaces_enroll",{
    workplaceId:madeWorkplace.entityId,studentId:foreignStudent!.id,
    idempotencyKey:randomUUID(),
  });
  expect(blockedStudent.isError).toBe(true);
  expect(blockedStudent.structuredContent.error.code).toBe("NOT_FOUND");

  // Browser/MCP student profile parity: chess fields, notes, aliases, archived records.
  for (const toolName of ["ccp_students_roster","ccp_students_profile",
    "ccp_students_profile_edit","ccp_students_archive_preview",
    "ccp_students_delete_impact","ccp_students_delete"]) expect(names).toContain(toolName);
  const profileId=madeStudent.entityId;
  const oldProfile=(await call("ccp_students_profile",{studentId:profileId})).structuredContent.data;
  const oldSite=await page.request.get("/api/students/"+profileId);
  expect(oldSite.status()).toBe(200);
  expect(oldProfile.name).toBe((await oldSite.json()).name);
  expect(oldProfile.teacher_notes).toBeUndefined();
  const aliases=["כינוי סינתטי "+suffix,"Synthetic alias "+suffix];
  const profileEdit=(await call("ccp_students_profile_edit",{
    studentId:profileId,expectedUpdatedAt:oldProfile.updated_at,confirmed:true,
    changes:{nameAliases:aliases,strength:7,lichessUsername:"lichess_test",
      chesscomUsername:"Chesscom_test",lichessRating:1450,chesscomRating:1510,
      teacherNotes:"Private synthetic notes"},
  })).structuredContent;
  expect(profileEdit.error).toBeUndefined();
  expect(profileEdit.data.strength).toBe(7);
  const webProfile=await page.request.get("/api/students/"+profileId);
  expect(webProfile.status()).toBe(200);
  const actualProfile=await webProfile.json();
  expect(actualProfile.name_aliases).toEqual(aliases);
  expect(actualProfile.teacher_notes).toBe("Private synthetic notes");
  expect(actualProfile.lichess_rating).toBe(1450);
  const aliasSearch=(await call("ccp_students_search",{query:aliases[0]})).structuredContent;
  expect(aliasSearch.error).toBeUndefined();
  expect(aliasSearch.data.some((row:{id:string})=>row.id===profileId)).toBe(true);
  expect(aliasSearch.data.find((row:{id:string})=>row.id===profileId).teacher_notes).toBeUndefined();
  const privateProfile=(await call("ccp_students_profile",{
    studentId:profileId,includePrivate:true,confirmed:true,
  })).structuredContent.data;
  expect(privateProfile.teacher_notes).toBe("Private synthetic notes");
  const staleEdit=(await call("ccp_students_profile_edit",{
    studentId:profileId,expectedUpdatedAt:oldProfile.updated_at,confirmed:true,
    changes:{strength:6},
  })).structuredContent;
  expect(staleEdit.error.code).toBe("CONFLICT");
  const roster=(await call("ccp_students_roster",{
    includeArchived:true,offset:0,limit:100,
  })).structuredContent.data;
  expect(roster.students.some((row:{id:string})=>row.id===profileId)).toBe(true);
  expect(roster.students.find((row:{id:string})=>row.id===profileId).teacher_notes).toBeUndefined();
  const forbiddenProfile=(await call("ccp_students_profile",{
    studentId:foreignStudent!.id,
  })).structuredContent;
  expect(forbiddenProfile.error.code).toBe("NOT_FOUND");
  // Ending a group membership alone does not end workplace enrollment.
  // The teacher must explicitly unenroll a former pupil before global archive.
  const profileUnenroll=(await call("ccp_workplaces_unenroll",{
    workplaceId:madeWorkplace.entityId,studentId:profileId,confirmed:true,
  })).structuredContent;
  expect(profileUnenroll.error).toBeUndefined();
  const previewMcp=(await call("ccp_students_archive_preview",{
    studentId:profileId,
  })).structuredContent.data;
  const previewWeb=await page.request.get("/api/students/"+profileId+"?archivePreview=true");
  expect(previewWeb.status()).toBe(200);
  expect(previewMcp).toEqual(await previewWeb.json());
  expect(previewMcp.canArchive).toBe(true);
  const foreignPreview=(await call("ccp_students_archive_preview",{
    studentId:foreignStudent!.id,
  })).structuredContent;
  expect(foreignPreview.error.code).toBe("NOT_FOUND");
  const genericArchive=(await call("ccp_students_profile_edit",{
    studentId:profileId,expectedUpdatedAt:actualProfile.updated_at,confirmed:true,
    changes:{archived:true},
  })).structuredContent;
  expect(genericArchive.error).toBeDefined();
  const archiveReview=(await call("ccp_students_lifecycle_preview",{
    studentId:profileId,
  })).structuredContent;
  expect(archiveReview.error).toBeUndefined();
  const archive=(await call("ccp_students_lifecycle_commit",{
    studentId:profileId,mode:"archive",selectedWorkplaceIds:[],
    expectedUpdatedAt:archiveReview.data.expectedUpdatedAt,
    requestId:randomUUID(),
    reason:"Teacher explicitly reviewed archived student commitments",
    confirmed:true,
  })).structuredContent;
  expect(archive.error).toBeUndefined();
  expect(archive.data.archived).toBe(true);
  const activeRoster=(await call("ccp_students_roster",{
    includeArchived:false,limit:100,
  })).structuredContent.data.students;
  expect(activeRoster.some((row:{id:string})=>row.id===profileId)).toBe(false);
  const archivedFromWebsite=await page.request.get("/api/students/"+profileId);
  expect((await archivedFromWebsite.json()).archived_at).toBeTruthy();
  const legacyRestore=await page.request.put("/api/students/"+profileId,{
    data:{archived:false},
  });
  expect(legacyRestore.status()).toBe(400);
  const restoreReview=(await call("ccp_students_lifecycle_preview",{
    studentId:profileId,
  })).structuredContent;
  expect(restoreReview.error).toBeUndefined();
  const restore=await page.request.post("/api/agent/v1",{data:{
    action:"students.lifecycleCommit",studentId:profileId,mode:"reactivate",
    selectedWorkplaceIds:[],expectedUpdatedAt:restoreReview.data.expectedUpdatedAt,
    requestId:randomUUID(),reason:"Teacher reviewed student return without workplace",
    confirmed:true,
  },headers:{Authorization:"Bearer "+session!.access_token}});
  expect(restore.status(),await restore.text()).toBe(200);
  expect((await restore.json()).data.archived).toBe(false);
  expect((await page.request.get("/api/students/"+profileId).then(r=>r.json())).archived_at)
    .toBeNull();
  // Reactivation does not silently restore historical workplace membership.
  // Re-enroll explicitly before this longer scenario creates a new lesson.
  const rejoined=(await call("ccp_workplaces_enroll",{
    workplaceId:madeWorkplace.entityId,studentId:profileId,
    idempotencyKey:randomUUID(),
  })).structuredContent;
  expect(rejoined.error).toBeUndefined();

  const historicalImpact=(await call("ccp_students_delete_impact",{
    studentId:profileId,
  })).structuredContent.data;
  expect(historicalImpact.canDelete).toBe(false);
  expect(historicalImpact.blockers.sessionParticipants).toBeGreaterThan(0);
  const blockedDelete=(await call("ccp_students_delete",{
    studentId:profileId,expectedUpdatedAt:historicalImpact.updatedAt,confirmed:true,
  })).structuredContent;
  expect(blockedDelete.error.code).toBe("HISTORY_DEPENDENCIES");
  const empty=(await call("ccp_students_create",{
    name:"Unlinked deletion test "+suffix,idempotencyKey:randomUUID(),
  })).structuredContent.data;
  const studentDeleteImpact=(await call("ccp_students_delete_impact",{
    studentId:empty.entityId,
  })).structuredContent.data;
  const impactWeb=await page.request.get("/api/students/"+empty.entityId+"?deletePreview=true");
  expect(impactWeb.status()).toBe(200);
  expect(studentDeleteImpact).toEqual(await impactWeb.json());
  expect(studentDeleteImpact.canDelete).toBe(true);
  expect((await call("ccp_students_delete_impact",{
    studentId:foreignStudent!.id,
  })).structuredContent.error.code).toBe("NOT_FOUND");
  expect((await page.request.delete("/api/students/"+empty.entityId)).status()).toBe(400);
  // A linked row added *after* an empty preview must make even a raw
  // authenticated SQL DELETE fail, not cascade teaching/workplace history.
  const addedMembership=await postDomain({action:"workplaces.enroll",
    idempotencyKey:randomUUID(),workplaceId:madeWorkplace.entityId,studentId:empty.entityId});
  expect(addedMembership.student_id).toBe(empty.entityId);
  const rawDelete=await userClient.from("students").delete()
    .eq("teacher_id",session!.user.id).eq("id",empty.entityId);
  expect(rawDelete.error?.code).toBe("23503");
  expect(rawDelete.error?.message).toContain("HISTORY_DEPENDENCIES");
  const staleMcpDelete=(await call("ccp_students_delete",{
    studentId:empty.entityId,expectedUpdatedAt:studentDeleteImpact.updatedAt,confirmed:true,
  })).structuredContent;
  expect(staleMcpDelete.error.code).toBe("HISTORY_DEPENDENCIES");
  const staleWebsiteDelete=await page.request.delete("/api/students/"+empty.entityId,{
    data:{confirmed:true,expectedUpdatedAt:studentDeleteImpact.updatedAt},
  });
  expect(staleWebsiteDelete.status()).toBe(409);
  expect((await staleWebsiteDelete.json()).code).toBe("HISTORY_DEPENDENCIES");
  // Direct membership deletion must not destroy evidence or unblock profile erasure.
  const {error:membershipRemovalError}=await userClient.from("workplace_enrollments")
    .delete().eq("teacher_id",session!.user.id)
    .eq("workplace_id",madeWorkplace.entityId).eq("student_id",empty.entityId);
  expect(membershipRemovalError?.code).toBe("42501");
  const endReview=(await call("ccp_workplaces_unenroll_preview",{
    workplaceId:madeWorkplace.entityId,studentId:empty.entityId,
  })).structuredContent;
  expect(endReview.error).toBeUndefined();
  const endedEmpty=(await call("ccp_workplaces_unenroll",{
    workplaceId:madeWorkplace.entityId,studentId:empty.entityId,
    expectedRevision:endReview.data.revision,idempotencyKey:randomUUID(),
    reason:"Teacher reviewed and closed the synthetic workplace membership",
    confirmed:true,
  })).structuredContent;
  expect(endedEmpty.error).toBeUndefined();
  const retained=(await call("ccp_students_delete_impact",{
    studentId:empty.entityId,
  })).structuredContent.data;
  expect(retained.blockers.workplaceMemberships).toBeGreaterThan(0);

  const trulyEmpty=(await call("ccp_students_create",{
    name:"Truly unlinked deletion test "+suffix,idempotencyKey:randomUUID(),
  })).structuredContent.data;
  const genuinelyEmptyImpact=(await call("ccp_students_delete_impact",{
    studentId:trulyEmpty.entityId,
  })).structuredContent.data;
  expect(genuinelyEmptyImpact.canDelete).toBe(true);
  const removedStudent=(await call("ccp_students_delete",{
    studentId:trulyEmpty.entityId,expectedUpdatedAt:genuinelyEmptyImpact.updatedAt,confirmed:true,
  })).structuredContent;
  expect(removedStudent.error).toBeUndefined();
  expect(removedStudent.data.deleted).toBe(true);
  expect((await page.request.get("/api/students/"+trulyEmpty.entityId)).status()).toBe(404);

  // Skill dimensions and append-only assessments use the same scoped
  // website/MCP service. Never delete seed dimensions or another coach's data.
  for(const toolName of ["ccp_skill_dimensions_list","ccp_skill_dimensions_create",
    "ccp_skill_dimensions_update","ccp_skill_dimensions_delete_impact",
    "ccp_skill_dimensions_delete","ccp_student_skill_assessments_list",
    "ccp_student_skill_assessments_record"])expect(names).toContain(toolName);
  const skillsSite=await page.request.get("/api/skills/dimensions");
  expect(skillsSite.status()).toBe(200);
  const skillTool=await call("ccp_skill_dimensions_list",{});
  expect(skillTool.structuredContent.data).toEqual(await skillsSite.json());
  const freshDimension=await call("ccp_skill_dimensions_create",{
    name:"Synthetic chess tactics "+suffix,confirmed:true,
  });
  expect(freshDimension.isError).toBe(false);
  const dimId=freshDimension.structuredContent.data.id as string;
  const rename=await page.request.put("/api/skills/dimensions/"+dimId,{
    data:{name:"Synthetic chess calculation "+suffix},
  });
  expect(rename.status(),await rename.text()).toBe(200);
  const refreshedSkills=(await call("ccp_skill_dimensions_list",{})).structuredContent.data;
  expect(refreshedSkills.find((x:{id:string})=>x.id===dimId).name)
    .toBe("Synthetic chess calculation "+suffix);
  const assessed=await call("ccp_student_skill_assessments_record",{
    studentId:profileId,confirmed:true,
    ratings:[{dimensionId:dimId,rating:4,note:"Synthetic tactical pattern"}],
  });
  expect(assessed.isError).toBe(false);
  const assessmentId=assessed.structuredContent.data[0].id as string;
  const skillHistory=await page.request.get("/api/students/"+profileId+"/skills");
  expect(skillHistory.status()).toBe(200);
  expect((await skillHistory.json()).some((x:{id:string})=>x.id===assessmentId)).toBe(true);
  const mcpHistory=(await call("ccp_student_skill_assessments_list",{
    studentId:profileId,
  })).structuredContent.data;
  expect(mcpHistory.some((x:{id:string})=>x.id===assessmentId)).toBe(true);
  const deniedSkill=(await call("ccp_student_skill_assessments_list",{
    studentId:foreignStudent!.id,
  })).structuredContent;
  expect(deniedSkill.error.code).toBe("NOT_FOUND");
  const dimensionPreview=(await call("ccp_skill_dimensions_delete_impact",{
    dimensionId:dimId,
  })).structuredContent.data;
  expect(dimensionPreview.assessmentCount).toBe(1);
  const rejectWrongCount=(await call("ccp_skill_dimensions_delete",{
    dimensionId:dimId,expectedAssessmentCount:0,confirmed:true,
  })).structuredContent;
  expect(rejectWrongCount.error.code).toBe("CONFLICT");
  const refusedHistoryLoss=(await call("ccp_skill_dimensions_delete",{
    dimensionId:dimId,expectedAssessmentCount:1,confirmed:true,
  })).structuredContent;
  expect(refusedHistoryLoss.error.code).toBe("CONFLICT");
  const afterRefusal=await page.request.get("/api/students/"+profileId+"/skills");
  expect(afterRefusal.status()).toBe(200);
  expect((await afterRefusal.json()).some((x:{id:string})=>x.id===assessmentId)).toBe(true);
  const intactDimension=(await call("ccp_skill_dimensions_delete_impact",{
    dimensionId:dimId,
  })).structuredContent.data;
  expect(intactDimension).toMatchObject({assessmentCount:1,canDelete:false});

  // Canonical Contacts lifecycle with redaction; legacy household operations
  // are ABSENT rather than compatibility adapters.
  for(const toolName of [
    "ccp_contacts_list","ccp_contacts_detail","ccp_contacts_create",
    "ccp_contacts_update","ccp_contacts_links_list",
    "ccp_billing_accounts_list","ccp_billing_accounts_create",
  ])expect(names).toContain(toolName);
  for(const oldName of ["ccp_guardians_list","ccp_guardians_create",
    "ccp_guardians_update","ccp_guardians_rotate_portal_token"])
    expect(names).not.toContain(oldName);
  const addedContact=(await call("ccp_contacts_create",{
    displayName:"Synthetic chess contact "+suffix,
    email:"synthetic-"+suffix+"@example.com",
    idempotencyKey:randomUUID(),confirmed:true,
  })).structuredContent;
  expect(addedContact.error).toBeUndefined();
  expect(addedContact.data.email).toBeUndefined();
  const contactId=addedContact.data.id as string;
  const websiteContact=await page.request.get("/api/contacts/"+contactId);
  expect(websiteContact.status(),await websiteContact.text()).toBe(200);
  expect((await websiteContact.json()).email).toContain("synthetic-");
  const fullContact=(await call("ccp_contacts_detail",{
    contactId,includeDetails:true,confirmed:true,
  })).structuredContent.data;
  expect(fullContact.email).toContain("synthetic-");
  expect(JSON.stringify(fullContact)).not.toContain("token_digest");
  const updateContact=await page.request.patch("/api/contacts/"+contactId,{
    data:{displayName:"Chess academy test "+suffix,
      expectedRevision:1,idempotencyKey:randomUUID()},
  });
  expect(updateContact.status(),await updateContact.text()).toBe(200);
  const contactFromMcp=(await call("ccp_contacts_detail",{
    contactId,
  })).structuredContent.data;
  expect(contactFromMcp.displayName).toBe("Chess academy test "+suffix);
  const {data:foreignContact,error:foreignContactError}=await admin
    .from("contacts").insert({teacher_id:otherId,
      display_name:"Other coach contact "+suffix}).select("id").single();
  expect(foreignContactError).toBeNull();
  const unreadable=(await call("ccp_contacts_detail",{
    contactId:foreignContact!.id,includeDetails:true,confirmed:true,
  })).structuredContent;
  expect(unreadable.error.code).toBe("NOT_FOUND");
  expect((await page.request.get("/api/guardians")).status()).toBe(404);

  // Canonical calendar operations are independently exercised by the
  // named authenticated parity suites. Never re-introduce legacy actions.
  for(const toolName of [
    "ccp_recurring_slots_list","ccp_recurring_slots_create",
    "ccp_recurring_slots_update","ccp_recurring_slots_delete",
    "ccp_private_sessions_create","ccp_session_attendance_set",
    "ccp_session_attendance_bulk_set","ccp_session_notes_save",
  ])expect(names).toContain(toolName);

  // Teacher-scoped events share website/MCP domain service. No emails sent in synthetic test.
  for(const toolName of ["ccp_events_list","ccp_events_detail",
    "ccp_events_create","ccp_events_update","ccp_events_delete_impact",
    "ccp_events_delete","ccp_events_email_invites"])expect(names).toContain(toolName);
  const eventAdded=(await call("ccp_events_create",{
    title:"Synthetic chess tournament "+suffix,startsAt:"2026-12-18T16:00:00+02:00",
    endsAt:"2026-12-18T18:00:00+02:00",
    location:"Test chess classroom",studentIds:[profileId],confirmed:true,
  })).structuredContent;
  expect(eventAdded.error).toBeUndefined();
  const testEventId=eventAdded.data.event.id as string;
  const eventSite=await page.request.get("/api/events/"+testEventId);
  expect(eventSite.status(),await eventSite.text()).toBe(200);
  const siteEvent=(await eventSite.json()).event;
  expect(siteEvent.students.some((x:{studentId:string})=>x.studentId===profileId)).toBe(true);
  const agentEvent=(await call("ccp_events_detail",{eventId:testEventId})).structuredContent.data.event;
  expect(agentEvent.title).toBe(siteEvent.title);
  expect(agentEvent.rsvps).toEqual([]);
  const eventsOverview=(await call("ccp_events_list",{})).structuredContent.data.events;
  expect(eventsOverview.some((x:{id:string})=>x.id===testEventId)).toBe(true);
  const eventUpdate=await page.request.put("/api/events/"+testEventId,{data:{location:"Updated lesson venue"}});
  expect(eventUpdate.status(),await eventUpdate.text()).toBe(200);
  expect((await call("ccp_events_detail",{eventId:testEventId})).structuredContent.data.event.location)
    .toBe("Updated lesson venue");
  const eventImpact=(await call("ccp_events_delete_impact",{
    eventId:testEventId,
  })).structuredContent.data;
  expect(eventImpact.studentCount).toBe(1);
  const invalidEvent=await call("ccp_events_detail",{eventId:randomUUID()});
  expect(invalidEvent.structuredContent.error.code).toBe("NOT_FOUND");
  const removedEvent=(await call("ccp_events_delete",{
    eventId:testEventId,confirmed:true,
  })).structuredContent;
  expect(removedEvent.error).toBeUndefined();
  const eventMissing=await page.request.get("/api/events/"+testEventId);
  expect(eventMissing.status()).toBe(404);

  // Studio preferences share the same validation and secret-masking service.
  for(const toolName of ["ccp_teacher_settings_get","ccp_teacher_settings_update"])
    expect(names).toContain(toolName);
  const webPolicyResponse=await page.request.get("/api/settings/policy");
  expect(webPolicyResponse.status(),await webPolicyResponse.text()).toBe(200);
  const originalPolicy=await webPolicyResponse.json();
  const mcpPolicy=(await call("ccp_teacher_settings_get",{})).structuredContent.data;
  expect(mcpPolicy.business_name).toBe(originalPolicy.business_name);
  expect(mcpPolicy.timezone).toBe(originalPolicy.timezone);
  expect(mcpPolicy.stripe_secret_key).toBeNull();
  expect(mcpPolicy.ai_api_key).toBeNull();
  expect(mcpPolicy.payment_qr_code).toBeNull();
  const updatedPolicy=(await call("ccp_teacher_settings_update",{
    changes:{businessName:"Synthetic chess academy "+suffix},confirmed:true,
  })).structuredContent;
  expect(updatedPolicy.error).toBeUndefined();
  expect(updatedPolicy.data.business_name).toBe("Synthetic chess academy "+suffix);
  const policyBrowser=await page.request.get("/api/settings/policy");
  expect((await policyBrowser.json()).business_name).toBe("Synthetic chess academy "+suffix);
  const restorePolicy=await page.request.put("/api/settings/policy",{
    data:{businessName:originalPolicy.business_name},
  });
  expect(restorePolicy.status(),await restorePolicy.text()).toBe(200);

  // Read-only financial parity. Seed a fully owned invoice and payment
  // through CI's service role, then compare website CSV and MCP output.
  for(const toolName of ["ccp_billing_invoices_list",
    "ccp_billing_invoice_detail","ccp_billing_payments_export"])
    expect(names).toContain(toolName);
  const {data:acctGuardian,error:acctGError}=await insertTestBillingAccount(admin,{teacherId:session!.user.id,displayName:"Accounting family "+suffix,email:"accounting-"+suffix+"@example.com"});
  expect(acctGError).toBeNull();
  const {data:acctInvoice,error:acctIError}=await admin.from("invoices").insert({
    teacher_id:session!.user.id,billing_account_id:acctGuardian!.id,status:"sent",
    period_start:"2026-11-01",period_end:"2026-11-30",currency:"USD",subtotal_cents:12500,
  }).select("id").single();
  expect(acctIError).toBeNull();
  const {error:acctPError}=await admin.from("payments").insert({
    invoice_id:acctInvoice!.id,amount_cents:2500,method:"manual",note:"=2+2",
    // The export filters payment recording time, not the invoice period.
    recorded_at:"2026-11-15T12:00:00.000Z",
  });
  expect(acctPError).toBeNull();
  const websiteBill=await page.request.get("/api/billing/invoices/"+acctInvoice!.id);
  expect(websiteBill.status(),await websiteBill.text()).toBe(200);
  const originalBill=await websiteBill.json();
  expect(originalBill.billingAccount.displayName).toContain("Accounting family");
  const safeBill=(await call("ccp_billing_invoice_detail",{
    invoiceId:acctInvoice!.id,
  })).structuredContent.data;
  expect(safeBill.id).toBe(originalBill.id);
  expect(JSON.stringify(safeBill)).not.toMatch(/token_digest|portal_token/i);
  expect(safeBill.stripe_checkout_url).toBeUndefined();
  expect(safeBill.billingAccount).toMatchObject({id:acctGuardian!.id});
  expect(safeBill.payments[0].note).toBeUndefined();
  const confirmedBill=(await call("ccp_billing_invoice_detail",{
    invoiceId:acctInvoice!.id,includePrivate:true,confirmed:true,
  })).structuredContent.data;
  expect(confirmedBill.billingAccount.contactId).toBe(acctGuardian!.contactId);
  expect(JSON.stringify(confirmedBill)).not.toMatch(/token_digest|portal_token/i);
  const billPage=(await call("ccp_billing_invoices_list",{limit:100,offset:0}))
    .structuredContent.data.invoices;
  expect(billPage.some((x:{id:string})=>x.id===acctInvoice!.id)).toBe(true);
  const accountCsvSite=await page.request.get("/api/billing/export?from=2026-11-01&to=2026-11-30");
  expect(accountCsvSite.status(),await accountCsvSite.text()).toBe(200);
  const accountCsvMcp=(await call("ccp_billing_payments_export",{
    from:"2026-11-01",to:"2026-11-30",confirmed:true,
  })).structuredContent.data;
  expect(accountCsvMcp.csv).toBe(await accountCsvSite.text());
  expect(accountCsvMcp.csv).toContain("'=2+2");

  // Financial mutations require explicit teacher confirmation and status checks.
  // No email is sent in the mutation tests.
  for(const toolName of ["ccp_billing_invoice_draft_update",
    "ccp_billing_invoice_void","ccp_billing_invoice_delete",
    "ccp_billing_invoice_send"])expect(names).toContain(toolName);
  const {data:mutableInvoice,error:mutableError}=await admin.from("invoices").insert({
    teacher_id:session!.user.id,billing_account_id:acctGuardian!.id,status:"draft",
    period_start:"2027-01-01",period_end:"2027-01-31",currency:"USD",subtotal_cents:0,
  }).select("id").single();
  expect(mutableError).toBeNull();
  const mutableId=mutableInvoice!.id as string;
  const changedDraft=(await call("ccp_billing_invoice_draft_update",{
    invoiceId:mutableId,changes:{notes:"Synthetic reviewed draft "+suffix},confirmed:true,
  })).structuredContent;
  expect(changedDraft.error).toBeUndefined();
  const changedFromSite=await page.request.get("/api/billing/invoices/"+mutableId);
  expect(changedFromSite.status(),await changedFromSite.text()).toBe(200);
  expect((await changedFromSite.json()).notes).toBe("Synthetic reviewed draft "+suffix);
  const voidedDraft=(await call("ccp_billing_invoice_void",{
    invoiceId:mutableId,confirmed:true,
  })).structuredContent;
  expect(voidedDraft.error).toBeUndefined();
  const voidSite=await page.request.get("/api/billing/invoices/"+mutableId);
  expect((await voidSite.json()).status).toBe("void");
  const deletedDraft=(await call("ccp_billing_invoice_delete",{
    invoiceId:mutableId,confirmed:true,
  })).structuredContent;
  expect(deletedDraft.error).toBeUndefined();
  const noDraft=await page.request.get("/api/billing/invoices/"+mutableId);
  expect(noDraft.status()).toBe(404);
  const invalidInvoice=(await call("ccp_billing_invoice_void",{
    invoiceId:randomUUID(),confirmed:true,
  })).structuredContent;
  expect(invalidInvoice.error.code).toBe("NOT_FOUND");

  // Prepaid chess lessons: draft invoice and balance parity, no charge/email.
  for(const toolName of ["ccp_credits_packages_list","ccp_credits_package_create",
    "ccp_credits_package_expiry","ccp_credits_redemption_return"])
    expect(names).toContain(toolName);
  // This older MCP harness returns the complete JSON-RPC result. Normalize
  // to the same structured reply used by the delegated parity helper.
  await createAssignedPayer(async(name,args)=>(await call(name,args)).structuredContent,{
    studentId:profileId,workplaceId:madeWorkplace.entityId,
    effectiveFrom:new Date().toISOString().slice(0,10),
  });
  const prepaidPackage=(await call("ccp_credits_package_create",{
    studentId:profileId,workplaceId:madeWorkplace.entityId,
    credits:4,durationMinutes:45,priceCents:10000,
    // The funded contract must begin within an active workplace period.
    startsOn:new Date().toISOString().slice(0,10),
    expiresOn:"2027-03-31",confirmed:true,
  })).structuredContent;
  expect(prepaidPackage.error).toBeUndefined();
  const prepaidId=prepaidPackage.data.packageId as string;
  const prepaidInvoice=await page.request.get("/api/billing/invoices/"+prepaidPackage.data.invoiceId);
  expect(prepaidInvoice.status(),await prepaidInvoice.text()).toBe(200);
  expect((await prepaidInvoice.json()).invoice_items.some((x:{kind:string})=>x.kind==="credit_package"))
    .toBe(true);
  const prepaidWebsite=await page.request.get("/api/billing/credit-packages?studentId="+profileId);
  expect(prepaidWebsite.status(),await prepaidWebsite.text()).toBe(200);
  const prepaidWebList=(await prepaidWebsite.json()).packages;
  const prepaidMcpList=(await call("ccp_credits_packages_list",{
    studentId:profileId,
  })).structuredContent.data.packages;
  expect(prepaidMcpList).toEqual(prepaidWebList);
  expect(prepaidMcpList.some((x:{id:string})=>x.id===prepaidId)).toBe(true);
  const adjustmentPreview=(await call("ccp_credits_adjustment_preview",{
    packageId:prepaidId,
  })).structuredContent;
  expect(adjustmentPreview.error).toBeUndefined();
  const expiryChanged=await page.request.patch("/api/billing/credit-packages/"+prepaidId,{
    data:{expiresOn:"2027-04-30",
      expectedBalance:adjustmentPreview.data.availableCredits,
      requestId:randomUUID(),reason:"Teacher reviewed additional validity for prepaid credits",
      confirmed:true},
  });
  expect(expiryChanged.status(),await expiryChanged.text()).toBe(200);
  const prepaidAfterChange=(await call("ccp_credits_packages_list",{
    studentId:profileId,
  })).structuredContent.data.packages;
  expect(prepaidAfterChange.find((x:{id:string})=>x.id===prepaidId).expiresOn)
    .toBe("2027-04-30");
  const nonExistentRedemption=(await call("ccp_credits_redemption_return",{
    redemptionId:randomUUID(),confirmed:true,
  })).structuredContent;
  expect(nonExistentRedemption.error.code).toBe("NOT_FOUND");

  // Manual payments are real-world receipts, not a request to charge a card.
  for(const name of ["ccp_billing_manual_payment_record","ccp_billing_manual_payment_delete"])
    expect(names).toContain(name);
  const manualKey=randomUUID();
  const manualArgs={invoiceId:acctInvoice!.id,amountCents:1200,
    note:"Cash received at chess class",idempotencyKey:manualKey,confirmed:true};
  const manualWrite=(await call("ccp_billing_manual_payment_record",manualArgs)).structuredContent;
  expect(manualWrite.error).toBeUndefined();
  expect(manualWrite.data.amountCents).toBe(1200);
  const manualPaymentId=manualWrite.data.paymentId as string;
  const manualFromSite=await page.request.get("/api/billing/invoices/"+acctInvoice!.id);
  expect(manualFromSite.status(),await manualFromSite.text()).toBe(200);
  expect((await manualFromSite.json()).payments.some((x:{id:string})=>x.id===manualPaymentId)).toBe(true);
  const manualReplay=(await call("ccp_billing_manual_payment_record",manualArgs)).structuredContent;
  expect(manualReplay.error).toBeUndefined();
  expect(manualReplay.data.replayed).toBe(true);
  expect(manualReplay.data.paymentId).toBe(manualPaymentId);
  const manualConflict=(await call("ccp_billing_manual_payment_record",{
    ...manualArgs,amountCents:1500,
  })).structuredContent;
  expect(manualConflict.error.code).toBe("IDEMPOTENCY_CONFLICT");
  const manualRemoved=await page.request.delete(
    "/api/billing/invoices/"+acctInvoice!.id+"/payments/"+manualPaymentId);
  expect(manualRemoved.status(),await manualRemoved.text()).toBe(200);
  const manualAfterDelete=await page.request.get("/api/billing/invoices/"+acctInvoice!.id);
  expect((await manualAfterDelete.json()).payments.some((x:{id:string})=>x.id===manualPaymentId)).toBe(false);

  // Backup/restore parity: the AI-visible export intentionally omits portal
  // tokens, whereas the authenticated website download is a full backup.
  for(const name of ["ccp_settings_export","ccp_settings_import_preview",
    "ccp_settings_import_apply"])expect(names).toContain(name);
  const webBackup=await page.request.get("/api/settings/export");
  expect(webBackup.status(),await webBackup.text()).toBe(200);
  const websiteBackup=await webBackup.json();
  const transferExport=(await call("ccp_settings_export",{confirmed:true})).structuredContent;
  if(transferExport.error){
    expect(transferExport.error.code).toBe("EXPORT_TOO_LARGE");
  }else{
    expect(transferExport.data.portalCredentialsExcluded).toBe(true);
    expect(transferExport.data.restorable).toBe(false);
    const safeBackup=transferExport.data.export;
    expect(safeBackup.contract).toBe(websiteBackup.contract);
    expect(safeBackup.tables.students.length).toBe(websiteBackup.tables.students.length);
    expect(JSON.stringify(safeBackup.tables.portal_access_grants??[])).not.toContain("token_digest");
  }
  const importPayload=websiteBackup;
  const importPreview=(await call("ccp_settings_import_preview",{payload:importPayload})).structuredContent;
  if(importPreview.error){
    expect(importPreview.error.code).toBe("IMPORT_TOO_LARGE");
  }else{
    expect(importPreview.data.operatorRestoreRequired).toBe(true);
    expect(importPreview.data.counts.students).toBe(websiteBackup.tables.students.length);
    const badDigest=(await call("ccp_settings_import_apply",{
      payload:importPayload,expectedSha256:"0".repeat(64),confirmed:true,
    })).structuredContent;
    expect(badDigest.error.code).toBe("PREVIEW_CHANGED");
    const imported=(await call("ccp_settings_import_apply",{
      payload:importPayload,expectedSha256:importPreview.data.sha256,confirmed:true,
    })).structuredContent;
    expect(imported.error.code).toBe("OPERATOR_RESTORE_REQUIRED");
  }
  // The same spreadsheet mapping/preview and scoped import are available via
  // website multipart upload and delegated MCP JSON/base64 workflow.
  for(const name of ["ccp_import_spreadsheet_parse",
    "ccp_import_spreadsheet_preview","ccp_import_spreadsheet_suggest",
    "ccp_import_spreadsheet_commit"])expect(names).toContain(name);
  const csvStudent="Imported CSV chess student "+suffix;
  const csvText=["Student Name,Guardian Name,Email",
    csvStudent+",Chess parent "+suffix+",csv-"+suffix+"@example.com"].join("\n")+"\n";
  const parsedFile=(await call("ccp_import_spreadsheet_parse",{
    filename:"chess-students.csv",base64:Buffer.from(csvText).toString("base64"),
  })).structuredContent;
  expect(parsedFile.error).toBeUndefined();
  expect(parsedFile.data.previewTotal).toBe(1);
  const browserParse=await page.request.post("/api/import/spreadsheet/parse",{
    multipart:{file:{name:"chess-students.csv",mimeType:"text/csv",buffer:Buffer.from(csvText)}},
  });
  expect(browserParse.status(),await browserParse.text()).toBe(200);
  const browserParsed=await browserParse.json();
  expect(parsedFile.data.rows).toEqual(browserParsed.rows);
  expect(parsedFile.data.mapping).toEqual(browserParsed.mapping);
  const remapped=(await call("ccp_import_spreadsheet_preview",{
    rows:parsedFile.data.rows,mapping:parsedFile.data.mapping,
  })).structuredContent;
  expect(remapped.error).toBeUndefined();
  const webRemapped=await page.request.put("/api/import/spreadsheet/parse",{
    data:{rows:parsedFile.data.rows,mapping:parsedFile.data.mapping},
  });
  expect(webRemapped.status(),await webRemapped.text()).toBe(200);
  expect(remapped.data).toEqual(await webRemapped.json());
  const mapped=(await call("ccp_import_spreadsheet_suggest",{
    headers:parsedFile.data.headers,useAi:false,
  })).structuredContent;
  expect(mapped.error).toBeUndefined();
  expect(mapped.data.mapping.student_name).toBe("Student Name");
  const approvedSpreadsheet=(await call("ccp_import_spreadsheet_preview",{
    rows:parsedFile.data.rows,mapping:parsedFile.data.mapping,workplaceId:madeWorkplace.entityId,
  })).structuredContent;
  expect(approvedSpreadsheet.error).toBeUndefined();
  const {reviewDigest,reviewedEnvelope}=approvedSpreadsheet.data;
  const csvCommitted=(await call("ccp_import_spreadsheet_commit",{
    rows:parsedFile.data.rows,mapping:parsedFile.data.mapping,
    workplaceId:madeWorkplace.entityId,reviewDigest,reviewedEnvelope,confirmed:true,
  })).structuredContent;
  expect(csvCommitted.error).toBeUndefined();
  expect(csvCommitted.data.studentsCreated).toBe(1);
  const importedRoster=await page.request.get("/api/students?query="+encodeURIComponent(csvStudent));
  expect(importedRoster.status(),await importedRoster.text()).toBe(200);
  expect((await importedRoster.json()).students.some((s:{name:string})=>s.name===csvStudent)).toBe(true);
  const importReplay=await page.request.post("/api/import/spreadsheet/commit",{
    data:{rows:parsedFile.data.rows,mapping:parsedFile.data.mapping,
      workplaceId:madeWorkplace.entityId,reviewDigest,reviewedEnvelope,confirmed:true},
  });
  expect(importReplay.status(),await importReplay.text()).toBe(200);
  expect(await importReplay.json()).toEqual(csvCommitted.data);
  expect(JSON.stringify(csvCommitted.data)).not.toContain("portal_token");

  // Last five teacher-business route families: invoice generation, refresh,
  // PDF, Stripe-link guard and bulk invoice actions use the same domain service.
  for(const toolName of [
    "ccp_billing_generation_preview","ccp_billing_generation_commit",
    "ccp_billing_invoice_regenerate","ccp_billing_invoice_pdf",
    "ccp_billing_invoice_checkout","ccp_billing_invoices_bulk",
  ])expect(names).toContain(toolName);
  const generationLesson=(await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
    workplaceId:madeWorkplace.entityId,studentId:profileId,
    title:"Generated invoice teaching session",startsAt:"2027-08-18T16:00:00Z",
    durationMinutes:50,lessonNote:"",idempotencyKey:randomUUID(),
  })).structuredContent;
  expect(generationLesson.error).toBeUndefined();
  const generationLessonId=generationLesson.data.session.id as string;
  const genAttendance=(await call("ccp_session_attendance_set",{
    sessionId:generationLessonId,studentId:profileId,status:"present",
    note:"",noticeAt:null,cancelReason:"",expectedUpdatedAt:null,
    idempotencyKey:randomUUID(),confirmed:true,notifyFamily:false,
  })).structuredContent;
  expect(genAttendance.error).toBeUndefined();
  const configuredGenRate=(await call("ccp_teacher_settings_update",{
    changes:{defaultRateCents:4000},confirmed:true,
  })).structuredContent;
  expect(configuredGenRate.error).toBeUndefined();
  const generationDates={periodStart:"2027-08-01",periodEnd:"2027-08-31"};
  const generationWeb=await page.request.post("/api/billing/generate",{
    data:generationDates,
  });
  expect(generationWeb.status(),await generationWeb.text()).toBe(200);
  const generationMcp=(await call("ccp_billing_generation_preview",
    generationDates)).structuredContent;
  expect(generationMcp.error).toBeUndefined();
  expect(generationMcp.data.totalCents).toBe((await generationWeb.json()).totalCents);
  expect(generationMcp.data.totalBillingAccounts).toBe(1);
  const generated=(await call("ccp_billing_generation_commit",{
    ...generationDates,confirmed:true,
  })).structuredContent;
  expect(generated.error).toBeUndefined();
  expect(generated.data.count).toBe(1);
  const generatedId=generated.data.created[0] as string;
  const generatedSite=await page.request.get("/api/billing/invoices/"+generatedId);
  expect(generatedSite.status(),await generatedSite.text()).toBe(200);
  expect((await generatedSite.json()).invoice_items).toHaveLength(1);
  const regenSite=await page.request.post("/api/billing/invoices/"+generatedId+"/regenerate");
  expect(regenSite.status(),await regenSite.text()).toBe(200);
  const afterRegen=await page.request.get("/api/billing/invoices/"+generatedId);
  expect((await afterRegen.json()).subtotal_cents).toBe((await regenSite.json()).subtotalCents);
  const regenMcp=(await call("ccp_billing_invoice_regenerate",{
    invoiceId:generatedId,confirmed:true,
  })).structuredContent;
  expect(regenMcp.error).toBeUndefined();
  expect(regenMcp.data.ok).toBe(true);
  const invoicePdf=(await call("ccp_billing_invoice_pdf",{
    invoiceId:generatedId,confirmed:true,
  })).structuredContent;
  expect(invoicePdf.error).toBeUndefined();
  expect(invoicePdf.data.mimeType).toBe("application/pdf");
  expect(Buffer.from(invoicePdf.data.base64,"base64").subarray(0,4).toString()).toBe("%PDF");
  const invoicePdfWeb=await page.request.get("/api/billing/invoices/"+generatedId+"/pdf");
  expect(invoicePdfWeb.status(),await invoicePdfWeb.text()).toBe(200);
  expect((await invoicePdfWeb.body()).subarray(0,4).toString()).toBe("%PDF");
  const checkoutMcp=(await call("ccp_billing_invoice_checkout",{
    invoiceId:generatedId,confirmed:true,confirmedExternal:true,
  })).structuredContent;
  // Synthetic tenant has no Stripe secret: neither surface may create payment links.
  expect(checkoutMcp.error.code).toBe("VALIDATION_ERROR");
  const checkoutWeb=await page.request.post("/api/billing/invoices/"+generatedId+"/checkout");
  expect(checkoutWeb.status()).toBe(400);
  const duplicateBulk=await page.request.post("/api/billing/invoices/bulk",{
    data:{ids:[generatedId,generatedId],action:"send"},
  });
  expect(duplicateBulk.status()).toBe(400);
  const duplicateMcp=(await call("ccp_billing_invoices_bulk",{
    ids:[generatedId,generatedId],action:"void",confirmed:true,
  })).structuredContent;
  expect(duplicateMcp.error.code).toBe("VALIDATION_ERROR");
  const bulkVoid=(await call("ccp_billing_invoices_bulk",{
    ids:[generatedId],action:"void",confirmed:true,
  })).structuredContent;
  expect(bulkVoid.error).toBeUndefined();
  expect(bulkVoid.data.succeeded).toBe(1);
  const voidedSite=await page.request.get("/api/billing/invoices/"+generatedId);
  expect((await voidedSite.json()).status).toBe("void");
  const deletedSite=await page.request.post("/api/billing/invoices/bulk",{
    data:{action:"delete",ids:[generatedId]},
  });
  expect(deletedSite.status(),await deletedSite.text()).toBe(200);
  expect((await deletedSite.json()).succeeded).toBe(1);
  const missingGenerated=(await call("ccp_billing_invoice_detail",{
    invoiceId:generatedId,
  })).structuredContent;
  expect(missingGenerated.error.code).toBe("NOT_FOUND");

  // Legacy /api/agent/v1 website learning actions now have matching
  // delegated MCP category/observation/resource correction and approval.
  for(const toolName of ["ccp_chess_categories_create",
    "ccp_chess_categories_update","ccp_chess_observations_update",
    "ccp_material_links_update"])
    expect(names).toContain(toolName);
  const madeCategory=(await call("ccp_chess_categories_create",{
    name:"Chess endgames "+suffix,description:"Synthetic tests",
    sortOrder:200,confirmed:true,
  })).structuredContent;
  expect(madeCategory.error).toBeUndefined();
  const learningCategoryId=madeCategory.data.id as string;
  const fromWebCategories=await page.request.post("/api/agent/v1",{
    data:{action:"chess.categories.list"},
  });
  expect(fromWebCategories.status(),await fromWebCategories.text()).toBe(200);
  expect((await fromWebCategories.json()).data.some(
    (x:{id:string})=>x.id===learningCategoryId)).toBe(true);
  const categoryEdited=await page.request.post("/api/agent/v1",{
    data:{action:"chess.categories.update",categoryId:learningCategoryId,
      name:"King and pawn endgames "+suffix},
  });
  expect(categoryEdited.status(),await categoryEdited.text()).toBe(200);
  const fromMcpCategories=(await call("ccp_chess_categories_list",{}))
    .structuredContent.data;
  expect(fromMcpCategories.find((x:{id:string})=>x.id===learningCategoryId).name)
    .toBe("King and pawn endgames "+suffix);
  const proposedLearning=(await call("ccp_chess_observations_propose",{
    studentId:profileId,categoryId:learningCategoryId,
    observation:"Student understands the key squares",requestId:randomUUID(),
  })).structuredContent;
  expect(proposedLearning.error).toBeUndefined();
  const observationId=proposedLearning.data.id as string;
  const correctedLearning=(await call("ccp_chess_observations_update",{
    observationId,observation:"Student understands opposition and key squares",
    confirmed:true,
  })).structuredContent;
  expect(correctedLearning.error).toBeUndefined();
  const observationFromWeb=await page.request.post("/api/agent/v1",{
    data:{action:"chess.observations.list",studentId:profileId},
  });
  expect(observationFromWeb.status(),await observationFromWeb.text()).toBe(200);
  expect((await observationFromWeb.json()).data.find(
    (x:{id:string})=>x.id===observationId).observation)
    .toBe("Student understands opposition and key squares");
  const deniedBearerApproval=await request.post("/api/agent/v1",{
    data:{action:"chess.observations.approve",observationId},
    headers:{Authorization:"Bearer "+session!.access_token},
  });
  expect(deniedBearerApproval.status()).toBe(403);
  expect((await deniedBearerApproval.json()).error.code).toBe("BROWSER_APPROVAL_REQUIRED");
  const approvedInBrowser=await page.request.post("/api/agent/v1",{
    data:{action:"chess.observations.approve",observationId},
  });
  expect(approvedInBrowser.status(),await approvedInBrowser.text()).toBe(200);
  expect((await approvedInBrowser.json()).data.verified_at).toBeTruthy();
  const approvedReadMcp=(await call("ccp_chess_observations_list",{
    studentId:profileId,
  })).structuredContent.data;
  expect(approvedReadMcp.find((x:{id:string})=>x.id===observationId).verified_at).toBeTruthy();
  const afterApprovalSite=await page.request.post("/api/agent/v1",{
    data:{action:"chess.observations.list",studentId:profileId},
  });
  expect((await afterApprovalSite.json()).data.find(
    (x:{id:string})=>x.id===observationId).verified_at).toBeTruthy();
  const study=(await call("ccp_learning_materials_create",{
    kind:"study_chapter",title:"Synthetic linked endgame study "+suffix,
    description:"",sourceUrl:"https://lichess.org/study/abcdefgh",
    details:{provider:"lichess",studyId:"abcdefgh",chapterId:null},
    requestId:randomUUID(),
  })).structuredContent;
  expect(study.error).toBeUndefined();
  const firstMaterialId=study.data.material.id as string;
  const linkCreated=(await call("ccp_material_links_create",{
    studentId:profileId,materialId:firstMaterialId,
    requestId:randomUUID(),confirmed:true,
  })).structuredContent;
  expect(linkCreated.error).toBeUndefined();
  const linkId=linkCreated.data.link.id as string;
  const alternative=(await call("ccp_learning_materials_create",{
    kind:"external_link",title:"Alternative training study "+suffix,
    description:"",sourceUrl:"https://example.org/endgame",
    details:{},requestId:randomUUID(),
  })).structuredContent;
  expect(alternative.error).toBeUndefined();
  const linkEdited=await page.request.post("/api/agent/v1",{
    data:{action:"materials.links.update",linkId,
      materialId:alternative.data.material.id,
      expectedRevision:linkCreated.data.link.revision,confirmed:true},
  });
  expect(linkEdited.status(),await linkEdited.text()).toBe(200);
  const materialRead=(await call("ccp_material_links_list",{
    studentId:profileId,
  })).structuredContent.data;
  expect(materialRead.links.find((x:{id:string})=>x.id===linkId).material_id)
    .toBe(alternative.data.material.id);

  // A delegated read-only OAuth grant must neither list nor invoke any write
  // tool, even if the client guesses a valid, versioned tool name.
  const roReg=await request.post("/oauth/register",{data:{
    client_name:"Read-only synthetic MCP",redirect_uris:[callback],
    token_endpoint_auth_method:"none",
  }});
  expect(roReg.status()).toBe(201);
  const roClientId=(await roReg.json()).client_id as string;
  const roParams=new URLSearchParams({
    client_id:roClientId,redirect_uri:callback,response_type:"code",
    resource,code_challenge_method:"S256",code_challenge:challenge,
    state:"read-only-synthetic",scope:"coach:read",
  });
  await page.goto("/oauth/authorize?"+roParams.toString());
  await expect(page.getByRole("heading",{name:"Authorize AI connector"})).toBeVisible();
  await page.getByRole("button",{name:"Authorize"}).click();
  await page.waitForURL(u=>u.pathname==="/oauth/synthetic-callback" &&
    u.searchParams.has("code"),{waitUntil:"commit",timeout:20000});
  const roCode=new URL(page.url()).searchParams.get("code")!;
  const roResp=await request.post("/oauth/token",{form:{
    grant_type:"authorization_code",client_id:roClientId,redirect_uri:callback,
    code:roCode,code_verifier:verifier,resource,
  }});
  expect(roResp.status(),await roResp.text()).toBe(200);
  const roToken=(await roResp.json()).access_token as string;
  const roCall=async (method:string,params?:unknown)=>{
    const res=await request.post("/mcp",{headers:{
      Authorization:"Bearer "+roToken,"MCP-Protocol-Version":"2025-06-18",
    },data:{jsonrpc:"2.0",id:randomUUID(),method,params}});
    expect(res.status(),await res.text()).toBe(200);
    return (await res.json()).result;
  };
  const roNames=(await roCall("tools/list")).tools.map((x:{name:string})=>x.name);
  expect(roNames).toContain("ccp_students_search");
  expect(roNames).not.toContain("ccp_students_create");
  expect(roNames).not.toContain("ccp_sessions_cancel");
  const forbiddenWrite=await roCall("tools/call",{
    name:"ccp_students_create",arguments:{
      name:"Never create with read-only token",idempotencyKey:randomUUID(),
    },
  });
  expect(forbiddenWrite.isError).toBe(true);
  expect(forbiddenWrite.structuredContent.error.code).toBe("FORBIDDEN");

  const connections=await page.request.get("/api/agent/connections");
  expect(connections.status()).toBe(200);
  const grants=(await connections.json()).connections as {id:string;client_id:string}[];
  const grant=grants.find(g=>g.client_id===clientId);
  expect(grant).toBeTruthy();
  // Both surfaces use the same teacher-scoped, secret-free grant service.
  expect(names).toContain("ccp_connections_list");
  expect(names).toContain("ccp_connections_revoke");
  expect(roNames).toContain("ccp_connections_list");
  expect(roNames).not.toContain("ccp_connections_revoke");
  const connectedByMcp=(await call("ccp_connections_list",{})).structuredContent.data.connections;
  expect(connectedByMcp.map((x:{id:string})=>x.id).sort())
    .toEqual(grants.map(x=>x.id).sort());
  expect(connectedByMcp.every((x:{access_token?:string;refresh_token?:string})=>
    x.access_token===undefined&&x.refresh_token===undefined)).toBe(true);
  const readOnlyGrant=grants.find(x=>x.client_id===roClientId);
  expect(readOnlyGrant).toBeTruthy();
  const revokedViaMcp=(await call("ccp_connections_revoke",{
    connectionId:readOnlyGrant!.id,confirmed:true,
  })).structuredContent;
  expect(revokedViaMcp.error).toBeUndefined();
  const disabledReadOnly=await request.post("/mcp",{
    headers:{Authorization:"Bearer "+roToken},
    data:{jsonrpc:"2.0",id:randomUUID(),method:"tools/list"},
  });
  expect(disabledReadOnly.status()).toBe(401);

  // Expiration rejects the old access token. Refresh rotates both credentials.
  const {error:expireError}=await admin.from("agent_oauth_grants").update({
    access_expires_at:new Date(Date.now()-60000).toISOString(),
  }).eq("id",grant!.id);
  expect(expireError).toBeNull();
  const expired=await request.post("/mcp",{
    headers:{Authorization:"Bearer "+token.access_token},
    data:{jsonrpc:"2.0",id:8,method:"tools/list"},
  });
  expect(expired.status()).toBe(401);
  const refreshed=await request.post("/oauth/token",{form:{
    grant_type:"refresh_token",client_id:clientId,resource,
    refresh_token:token.refresh_token,
  }});
  expect(refreshed.status(),await refreshed.text()).toBe(200);
  const rotated=await refreshed.json();
  expect(rotated.access_token).not.toBe(token.access_token);
  const replayRefresh=await request.post("/oauth/token",{form:{
    grant_type:"refresh_token",client_id:clientId,resource,
    refresh_token:token.refresh_token,
  }});
  expect(replayRefresh.status()).toBe(400);
  const active=await request.post("/mcp",{
    headers:{Authorization:"Bearer "+rotated.access_token},
    data:{jsonrpc:"2.0",id:9,method:"tools/list"},
  });
  expect(active.status(),await active.text()).toBe(200);
  const revoke=await page.request.delete("/api/agent/connections",{
    headers:{Origin:origin},data:{id:grant!.id},
  });
  expect(revoke.status(),await revoke.text()).toBe(200);
  const blocked=await request.post("/mcp",{
    headers:{Authorization:"Bearer "+rotated.access_token},
    data:{jsonrpc:"2.0",id:10,method:"tools/list"},
  });
  expect(blocked.status()).toBe(401);
});
