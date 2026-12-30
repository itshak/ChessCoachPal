import {createHash,randomUUID} from "node:crypto";
import {createServer,type Server} from "node:http";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";

const sampleFen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const draft={studyId:"StUd1234",chapterName:"Reviewed chess photo",
  fen:sampleFen,moves:"1. e4 e5 2. Nf3 Nc6",orientation:"white" as const};
async function startProvider(chapterPrefix="PuZz"){
 const codes=new Map<string,{scope:string;challenge:string}>();
 const tokens=new Map<string,string>();
 const imports:Array<{chapterId:string;pgn:string;name:string}>=[];
 let failImport=false;
 const app=createServer(async(req,res)=>{
  const url=new URL(req.url??"/","http://127.0.0.1:3999");
  if(req.method==="GET"&&url.pathname==="/oauth"){
   const code="puzzle_"+randomUUID().replaceAll("-","");
   codes.set(code,{scope:url.searchParams.get("scope")??"",
     challenge:url.searchParams.get("code_challenge")??""});
   const next=new URL(url.searchParams.get("redirect_uri")??"");
   next.searchParams.set("code",code);
   next.searchParams.set("state",url.searchParams.get("state")??"");
   res.writeHead(302,{Location:next.toString()});res.end();return;
  }
  if(req.method==="POST"&&url.pathname==="/api/token"){
   let text="";
   for await(const chunk of req)text+=String(chunk);
   const form=new URLSearchParams(text);
   const issued=codes.get(form.get("code")??"");
   const challenge=createHash("sha256")
    .update(form.get("code_verifier")??"").digest("base64url");
   if(!issued||issued.challenge!==challenge){res.writeHead(400);res.end();return;}
   codes.delete(form.get("code")??"");
   const token="puzzle_synthetic_"+randomUUID().replaceAll("-","");
   tokens.set(token,issued.scope);
   res.writeHead(200,{"Content-Type":"application/json"});
   res.end(JSON.stringify({access_token:token,token_type:"Bearer",
     scope:issued.scope}));return;
  }
  if(req.method==="GET"&&url.pathname==="/api/account"){
   const token=(req.headers.authorization??"").replace(/^Bearer /,"");
   if(!tokens.has(token)){res.writeHead(401);res.end();return;}
   res.writeHead(200,{"Content-Type":"application/json"});
   res.end(JSON.stringify({id:"mockchesscoach",username:"mockchesscoach"}));return;
  }
  if(req.method==="DELETE"&&url.pathname==="/api/token"){
   res.writeHead(204);res.end();return;
  }
  // Safe provider capacity probe introduced by the integrated Puzzles-series
  // workflow; the original publishing tests have a one-chapter destination.
  if(req.method==="GET"&&url.pathname==="/api/study/StUd1234.pgn"){
   const token=(req.headers.authorization??"").replace(/^Bearer /,"");
   if(!tokens.get(token)?.includes("study:read")){res.writeHead(403);res.end();return;}
   res.writeHead(200,{"Content-Type":"application/x-chess-pgn"});
   res.end('[Event "Synthetic Puzzles starter"]\n'+
    '[StudyName "Puzzles"]\n[ChapterName "Starter"]\n'+
    '[ChapterURL "https://lichess.org/study/StUd1234/Ch000001"]\n\n*');
   return;
  }
  if(req.method==="POST"&&url.pathname==="/api/study/StUd1234/import-pgn"){
   const token=(req.headers.authorization??"").replace(/^Bearer /,"");
   if(!tokens.get(token)?.includes("study:write")){
    res.writeHead(403);res.end();return;
   }
   let body="";
   for await(const chunk of req)body+=String(chunk);
   const form=new URLSearchParams(body);
   const pgn=form.get("pgn")??"";
   const name=form.get("name")??"";
   if(!pgn.includes('[SetUp "1"]')||!pgn.includes('[FEN "'+sampleFen+'"]')||
      !name||form.get("mode")!=="practice"){
    res.writeHead(400);res.end();return;
   }
   const chapterId=chapterPrefix+String(imports.length+1).padStart(4,"0");
   imports.push({chapterId,pgn,name});
   if(failImport){res.writeHead(503);res.end();return;}
   res.writeHead(200,{"Content-Type":"application/json"});
   res.end(JSON.stringify({chapters:[{id:chapterId,name,
    players:[{name:"Puzzle",rating:0},{name:"Puzzle",rating:0}],status:"*"}]}));
   return;
  }
  res.writeHead(404);res.end();
 });
 await new Promise<void>((resolve,reject)=>{
  app.once("error",reject);app.listen(3999,"127.0.0.1",resolve);
 });
 return {server:app,imports,setFailImport:(v:boolean)=>{failImport=v;},tokens};
}
async function close(server:Server){
 await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
}

test("PARITY:PARITY-lichess-fen-visual-correction-requires-revalidation-before-sharing",async({page,request})=>{
 await delegatedTool(page,request); // authenticated teacher website
 await page.goto("/learning#source-evidence");
 const panel=page.locator('section[aria-label="FEN position validation"]');
 const fenInput=panel.getByRole("textbox",{name:"Reviewed six-field FEN"});
 await fenInput.fill(sampleFen);
 await panel.getByRole("button",{name:"Validate and review (no provider write)"}).click();
 await expect(panel.getByRole("button",{name:"Edit e2"})).toBeVisible();
 await panel.getByRole("combobox",{name:"Piece to place"}).selectOption(".");
 await panel.getByRole("button",{name:"Edit e2"}).click();
 await expect(fenInput).toHaveValue(sampleFen.replace("/PPPPPPPP/","/PPPP1PPP/"));
 await expect(panel.getByRole("button",{name:"Edit e2"})).toHaveCount(0);
 await panel.getByRole("button",{name:"Validate and review (no provider write)"}).click();
 await expect(panel.getByRole("button",{name:"Edit e2"})).toBeVisible();
});

test("PARITY:PARITY-lichess-image-fen-human-review makes identical website and MCP board proposals without publishing",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const website=await page.request.post("/api/lichess/puzzles/preview",{data:draft});
 expect(website.status(),await website.text()).toBe(200);
 const reviewed=await website.json();
 expect(reviewed.board).toHaveLength(8);
 expect(reviewed.board[0][4]).toBe("k");
 expect(reviewed.board[7][4]).toBe("K");
 expect(reviewed.sideToMove).toBe("white");
 expect(reviewed.sha256).toMatch(/^[a-f0-9]{64}$/);
 expect(reviewed).toMatchObject({rulesEngine:"GigaChess",continuationMovesVerified:true,legalPlyCount:4});
 const model=await call("ccp_lichess_puzzle_preview",draft);
 expect(model.error).toBeUndefined();
 expect(model.data).toEqual(reviewed);
 expect(JSON.stringify(model.data)).not.toContain("Bearer");
 const malformed={...draft,fen:"8/8/8/8/8/8/8/8 w - - 0 1"};
 expect((await page.request.post("/api/lichess/puzzles/preview",{
  data:malformed,
 })).status()).toBe(400);
 expect((await call("ccp_lichess_puzzle_preview",malformed)).error?.code)
  .toBe("VALIDATION_ERROR");
 // The browser and delegated MCP must reject syntactically valid but
 // chess-illegal continuations before any Lichess provider write.
 for(const moves of ["1. e5","1. e4 e5 2. Nf6","1. e4 e5 2. Nf3 Nc6 3. O-O"]){
  const illegal={...draft,moves};
  const web=await page.request.post("/api/lichess/puzzles/preview",{data:illegal});
  expect(web.status(),await web.text()).toBe(400);
  expect((await call("ccp_lichess_puzzle_preview",illegal)).error?.code).toBe("VALIDATION_ERROR");
 }
 const unsafe={...draft,moves:'1. e4\\n[FEN "unreviewed"]'};
 expect((await page.request.post("/api/lichess/puzzles/preview",{
  data:unsafe,
 })).status()).toBe(400);
 expect((await call("ccp_lichess_puzzle_preview",unsafe)).error?.code)
  .toBe("VALIDATION_ERROR");
});

test("PARITY:PARITY-lichess-approved-puzzle-provider-import requires write scope and publishes one chapter despite cross-client retries",async({page,request})=>{
 const provider=await startProvider();
 try{
  const call=await delegatedTool(page,request);
  const webPreview=await page.request.post("/api/lichess/puzzles/preview",{
   data:draft,
  });
  expect(webPreview.status()).toBe(200);
  const preview=await webPreview.json();
  const firstKey=randomUUID();
  const approved={...draft,expectedSha256:preview.sha256,
    idempotencyKey:firstKey,confirmed:true,confirmedExternal:true};

  await page.goto("/api/lichess/connect?mode=read");
  await page.waitForURL(u=>u.pathname==="/learning"&&u.searchParams.get("lichess")==="connected");
  expect((await page.request.post("/api/lichess/puzzles",{
    data:approved,
  })).status()).toBe(403);
  expect((await call("ccp_lichess_puzzle_publish",approved)).error?.code)
    .toBe("SCOPE_DENIED");
  expect(provider.imports).toHaveLength(0);

  await page.goto("/api/lichess/connect?mode=write");
  await page.waitForURL(u=>u.pathname==="/learning"&&u.searchParams.get("lichess")==="connected");
  expect((await page.request.post("/api/lichess/puzzles",{
   data:{...approved,confirmedExternal:false},
  })).status()).toBe(400);
  expect((await call("ccp_lichess_puzzle_publish",{
   ...approved,confirmedExternal:false,
  })).error?.code).toBe("VALIDATION_ERROR");
  expect(provider.imports).toHaveLength(0);

  const first=await call("ccp_lichess_puzzle_publish",approved);
  expect(first.error).toBeUndefined();
  expect(first.data).toMatchObject({
   ok:true,replayed:false,studyId:"StUd1234",
   chapterId:"PuZz0001",chapterName:draft.chapterName,
   chapterUrl:"https://lichess.org/study/StUd1234/PuZz0001",
  });
  expect(provider.imports).toHaveLength(1);
  expect(provider.imports[0].pgn).toContain('[FEN "'+sampleFen+'"]');
  const storedMaterial=await page.request.get("/api/training/materials?id="+first.data.materialId);
  expect(storedMaterial.status(),await storedMaterial.text()).toBe(200);
  const catalogChapter=await storedMaterial.json();
  expect(catalogChapter.kind).toBe("study_chapter");
  expect(catalogChapter.chess_study_chapters).toMatchObject({
   provider:"lichess",study_id:draft.studyId,chapter_id:"PuZz0001",
  });
  expect(catalogChapter.source_url).toBe(first.data.chapterUrl);
  const typedMcp=await call("ccp_learning_materials_get",{materialId:first.data.materialId});
  expect(typedMcp.error).toBeUndefined();
  expect(typedMcp.data).toEqual(catalogChapter);
  const replayWebsite=await page.request.post("/api/lichess/puzzles",{
   data:approved,
  });
  expect(replayWebsite.status(),await replayWebsite.text()).toBe(200);
  expect(await replayWebsite.json()).toMatchObject({
   ok:true,replayed:true,chapterId:"PuZz0001",materialId:first.data.materialId,
  });
  expect(provider.imports).toHaveLength(1);

  const changedDraft={...draft,chapterName:"A second reviewed puzzle"};
  const secondPreview=await call("ccp_lichess_puzzle_preview",changedDraft);
  expect(secondPreview.error).toBeUndefined();
  const secondApproved={...changedDraft,expectedSha256:secondPreview.data.sha256,
   idempotencyKey:randomUUID(),confirmed:true,confirmedExternal:true};
  const second=await page.request.post("/api/lichess/puzzles",{
   data:secondApproved,
  });
  expect(second.status(),await second.text()).toBe(200);
  expect(await second.json()).toMatchObject({
   ok:true,replayed:false,chapterId:"PuZz0002",
  });
  const replayMcp=await call("ccp_lichess_puzzle_publish",secondApproved);
  expect(replayMcp.error).toBeUndefined();
  expect(replayMcp.data).toMatchObject({ok:true,replayed:true,chapterId:"PuZz0002"});
  expect(provider.imports).toHaveLength(2);
  const misuse=await call("ccp_lichess_puzzle_publish",{
   ...secondApproved,idempotencyKey:firstKey,
  });
  expect(misuse.error?.code).toBe("IDEMPOTENCY_CONFLICT");
  expect(provider.imports).toHaveLength(2);

  // A provider 503 is ambiguous: it may have created the chapter.
  // Neither interface automatically retries the same content after it.
  provider.setFailImport(true);
  const third={...draft,chapterName:"Ambiguous provider receipt"};
  const thirdPreview=await call("ccp_lichess_puzzle_preview",third);
  expect(thirdPreview.error).toBeUndefined();
  const attempt={...third,expectedSha256:thirdPreview.data.sha256,
   idempotencyKey:randomUUID(),confirmed:true,confirmedExternal:true};
  const ambiguous=await page.request.post("/api/lichess/puzzles",{data:attempt});
  expect(ambiguous.status()).toBe(503);
  expect((await ambiguous.json()).code).toBe("PROVIDER_RECONCILIATION_REQUIRED");
  expect(provider.imports).toHaveLength(3);
  const noDuplicate=await call("ccp_lichess_puzzle_publish",attempt);
  expect(noDuplicate.error?.code).toBe("PROVIDER_RECONCILIATION_REQUIRED");
  expect(provider.imports).toHaveLength(3);
  const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.SUPABASE_SERVICE_ROLE_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
   });
  const {data:receipts,error}=await admin.from("lichess_puzzle_publications")
   .select("status,provider_chapter_id,content_hash,teacher_id");
  expect(error).toBeNull();
  expect(receipts?.filter(r=>r.status==="published")).toHaveLength(2);
  expect(receipts?.filter(r=>r.status==="attempted")).toHaveLength(1);
  expect(JSON.stringify(receipts)).not.toContain([...provider.tokens.keys()][0]);
 }finally{await close(provider.server);}
});


test("PARITY:PARITY-lichess-image-extraction-consent rejects unsafe uploads equally via website and MCP",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
   Buffer.alloc(64)]).toString("base64");
 const missingConsent=await page.request.post("/api/lichess/puzzles/preview",{
  data:{kind:"image",imageBase64:png,mediaType:"image/png"},
 });
 expect(missingConsent.status(),await missingConsent.text()).toBe(400);
 const mcpNoApproval=await call("ccp_lichess_image_fen_propose",{
  imageBase64:png,mediaType:"image/png",confirmed:true,
 });
 expect(mcpNoApproval.error?.code).toBe("VALIDATION_ERROR");
 // A mismatched MIME/magic header must fail before provider settings and
 // external network access on both pathways, even after explicit consent.
 const website=await page.request.post("/api/lichess/puzzles/preview",{
  data:{kind:"image",imageBase64:png,mediaType:"image/jpeg",confirmedExternal:true},
 });
 expect(website.status(),await website.text()).toBe(400);
 expect((await website.json()).code).toBe("VALIDATION_ERROR");
 const mcp=await call("ccp_lichess_image_fen_propose",{
  imageBase64:png,mediaType:"image/jpeg",confirmedExternal:true,confirmed:true,
 });
 expect(mcp.error?.code).toBe("VALIDATION_ERROR");
});


test("PARITY:PARITY-image-photo-vision-to-reviewed-FEN-to-published-typed-study uses one website/MCP workflow",async({page,request})=>{
  // Production never accepts synthetic inference hosts. The E2E runner
  // explicitly configures an exact fixed loopback endpoint in CI.
  test.skip(process.env.CI!=="true"||
    process.env.CCP_SYNTHETIC_VISION_ORIGIN!=="http://127.0.0.1:3998",
    "Requires synthetic CI-only vision provider origin");

  let visionCount=0;
  const expectedPlacement=sampleFen.split(" ")[0];
  const vision=createServer(async(req,res)=>{
    if(req.method!=="POST"||req.url!=="/v1/chat/completions"){
      res.writeHead(404);res.end();return;
    }
    const authorization=req.headers.authorization??"";
    if(!authorization.startsWith("Bearer synthetic-chess-vision-")){
      res.writeHead(401);res.end();return;
    }
    let content="";
    for await(const chunk of req)content+=String(chunk);
    const body=JSON.parse(content);
    if(!JSON.stringify(body.messages).includes("image/png")){
      res.writeHead(400);res.end();return;
    }
    visionCount++;
    // Deliberately incorrect game-state fields: a photo never proves these.
    const hallucinatedState=expectedPlacement+" b KQkq e3 17 45";
    res.writeHead(200,{"Content-Type":"application/json"});
    res.end(JSON.stringify({choices:[{message:{
      content:JSON.stringify({fen:hallucinatedState,notes:"Synthetic board placement only"}),
    }}]}));
  });
  await new Promise<void>((resolve,reject)=>{
    vision.once("error",reject);vision.listen(3998,"127.0.0.1",resolve);
  });
  let provider:Awaited<ReturnType<typeof startProvider>>|null=null;
  let policySet=false;
  try{
    // The provider must allocate a new chapter across test server restarts.
    // Reusing PuZz0001 would deliberately collide with the earlier study.
    provider=await startProvider("ViZn");
    const call=await delegatedTool(page,request);
    const before=await page.request.get("/api/settings/policy");
    expect(before.status(),await before.text()).toBe(200);
    const policy=await before.json();
    expect(policy.ai?.apiKey?.configured).toBe(false);
    const setPolicy=await page.request.put("/api/settings/policy",{data:{
      aiProvider:"openai",aiApiKey:"synthetic-chess-vision-"+randomUUID(),
    }});
    expect(setPolicy.status(),await setPolicy.text()).toBe(200);
    policySet=true;

    // A real minimal PNG is used as the synthetic input; the provider never
    // sees real children's photos or credentials in this test.
    const imageBase64=
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==";
    const payload={imageBase64,mediaType:"image/png",confirmedExternal:true};
    const web=await page.request.post("/api/lichess/puzzles/preview",{
      data:{kind:"image",...payload},
    });
    expect(web.status(),await web.text()).toBe(200);
    const candidate=await web.json();
    const mcp=await call("ccp_lichess_image_fen_propose",{...payload,confirmed:true});
    expect(mcp.error).toBeUndefined();
    expect(mcp.data).toEqual(candidate);
    expect(candidate.proposedFen).toBe(expectedPlacement+" w - - 0 1");
    expect(candidate.needsTeacherReview).toBe(true);
    expect(candidate.unknownGameState).toEqual([
      "sideToMove","castlingRights","enPassant","halfmoveClock","fullmoveNumber",
    ]);
    expect(candidate.source).toBe("UNVERIFIED_IMAGE_AI_PROPOSAL");
    expect(visionCount).toBe(2);
    expect(JSON.stringify(candidate)).not.toContain("synthetic-chess-vision-");

    // The teacher corrects every game-state placeholder before PGN approval.
    const reviewedDraft={...draft,chapterName:"Vision-reviewed Lichess chapter "+randomUUID().slice(0,8),
      fen:sampleFen};
    const previewWeb=await page.request.post("/api/lichess/puzzles/preview",{data:reviewedDraft});
    expect(previewWeb.status(),await previewWeb.text()).toBe(200);
    const preview=await previewWeb.json();
    const previewMcp=await call("ccp_lichess_puzzle_preview",reviewedDraft);
    expect(previewMcp.error).toBeUndefined();
    expect(previewMcp.data).toEqual(preview);
    expect(preview.pgn).toContain('[SetUp "1"]');

    // Provider OAuth scope is upgraded only through the secure browser.
    await page.goto("/api/lichess/connect?mode=write");
    await page.waitForURL(u=>u.pathname==="/learning"&&u.searchParams.get("lichess")==="connected");
    const approved={...reviewedDraft,expectedSha256:preview.sha256,
      idempotencyKey:randomUUID(),confirmed:true,confirmedExternal:true};
    const published=await call("ccp_lichess_puzzle_publish",approved);
    expect(published.error).toBeUndefined();
    expect(published.data.ok).toBe(true);
    expect(published.data.chapterId).toBe("ViZn0001");
    expect(provider.imports).toHaveLength(1);
    expect(provider.imports[0].pgn).toContain('[FEN "'+sampleFen+'"]');
    const materialWeb=await page.request.get("/api/training/materials?id="+published.data.materialId);
    expect(materialWeb.status(),await materialWeb.text()).toBe(200);
    const typed=await materialWeb.json();
    expect(typed.kind).toBe("study_chapter");
    expect(typed.chess_study_chapters.chapter_id).toBe(published.data.chapterId);
    const replay=await page.request.post("/api/lichess/puzzles",{data:approved});
    expect(replay.status(),await replay.text()).toBe(200);
    expect((await replay.json()).materialId).toBe(published.data.materialId);
    expect(provider.imports).toHaveLength(1);
  }finally{
    if(policySet){
      const cleared=await page.request.put("/api/settings/policy",{
        data:{aiProvider:"none",clearAiApiKey:true},
      });
      expect(cleared.status(),await cleared.text()).toBe(200);
    }
    if(provider)await close(provider.server);
    await close(vision);
  }
});
