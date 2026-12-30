import {createHash,randomUUID} from "node:crypto";
import {createServer,type Server} from "node:http";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";

type Issued={scope:string;challenge:string};
async function startMockLichess(){
  const codes=new Map<string,Issued>();
  const tokens=new Map<string,string>();
  const revoked=new Set<string>();
  let failRevoke=false;
  let moves="1. e4 e5 (1... c5) 2. Nf3 *";
  const app=createServer(async(req,res)=>{
    const url=new URL(req.url??"/","http://127.0.0.1:3999");
    if(req.method==="GET"&&url.pathname==="/oauth"){
      const code="mock_"+randomUUID().replaceAll("-","");
      codes.set(code,{scope:url.searchParams.get("scope")??"",
        challenge:url.searchParams.get("code_challenge")??""});
      const callback=new URL(url.searchParams.get("redirect_uri")??"");
      callback.searchParams.set("state",url.searchParams.get("state")??"");
      callback.searchParams.set("code",code);
      res.writeHead(302,{Location:callback.toString()});res.end();return;
    }
    if(req.method==="POST"&&url.pathname==="/api/token"){
      let payload="";
      for await(const chunk of req)payload+=String(chunk);
      const form=new URLSearchParams(payload);
      const code=form.get("code")??"";
      const issued=codes.get(code);
      const challenge=createHash("sha256").update(form.get("code_verifier")??"").digest("base64url");
      if(!issued||issued.challenge!==challenge){
        res.writeHead(400);res.end();return;
      }
      codes.delete(code);
      const token="synthetic_"+randomUUID().replaceAll("-","");
      tokens.set(token,issued.scope);
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({access_token:token,token_type:"Bearer",scope:issued.scope}));return;
    }
    if(req.method==="GET"&&url.pathname==="/api/account"){
      const token=(req.headers.authorization??"").replace(/^Bearer /,"");
      if(!tokens.has(token)||revoked.has(token)){res.writeHead(401);res.end();return;}
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({id:"mockchesscoach",username:"mockchesscoach"}));return;
    }
    if(req.method==="GET"&&(url.pathname==="/api/study/by/mockchesscoach"||
       url.pathname==="/api/study/StUd1234.pgn")){
      const token=(req.headers.authorization??"").replace(/^Bearer /,"");
      if(!tokens.get(token)?.includes("study:read")||revoked.has(token)){
        res.writeHead(401);res.end();return;
      }
      if(url.pathname==="/api/study/by/mockchesscoach"){
        res.writeHead(200,{"Content-Type":"application/x-ndjson"});
        res.end(JSON.stringify({id:"StUd1234",name:"Synthetic chess endgames",
          createdAt:1400000000000,updatedAt:1800000000000})+"\n");
        return;
      }
      const pgn=Array.from({length:40},(_,i)=>{
        const index=i+1;
        const chapterId="Ch"+String(index).padStart(6,"0");
        const name=index===32?"Rook endgame: Lucena position":"Opening chapter "+index;
        return [
          `[Event "Synthetic chess endgames: ${name}"]`,
          '[StudyName "Synthetic chess endgames"]',
          `[ChapterName "${name}"]`,
          `[ChapterURL "https://lichess.org/study/StUd1234/${chapterId}"]`,
          `[Opening "${index===32?"Lucena bridge":"Four Knights"}"]`,
          `[ECO "${index===32?"E00":"C47"}"]`,
          '[Result "*"]',"",index===32?moves:"*",
        ].join("\n");
      }).join("\n\n");
      res.writeHead(200,{"Content-Type":"application/x-chess-pgn"});
      res.end(pgn);return;
    }
    if(req.method==="DELETE"&&url.pathname==="/api/token"){
      if(failRevoke){res.writeHead(503);res.end();return;}
      const token=(req.headers.authorization??"").replace(/^Bearer /,"");
      revoked.add(token);res.writeHead(204);res.end();return;
    }
    res.writeHead(404);res.end();
  });
  await new Promise<void>((resolve,reject)=>{
    app.once("error",reject);app.listen(3999,"127.0.0.1",resolve);
  });
  return {server:app,tokens,revoked,setMoves:(value:string)=>{moves=value;},setFailRevoke:(v:boolean)=>{failRevoke=v;}};
}
async function close(server:Server){
  await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
}

test("PARITY:PARITY-lichess-oauth-provider-consent authenticates browser PKCE and keeps MCP credentials redacted",async({page,request})=>{
  const provider=await startMockLichess();
  try {
    const call=await delegatedTool(page,request);
    // The seeded account is reused across tests. Clean a previous synthetic
    // connection before measuring this test's own connect/revoke events.
    const cleared=await page.request.delete("/api/lichess/connection",{
      data:{confirmed:true},
    });
    expect(cleared.status(),await cleared.text()).toBe(200);
    const revokedBefore=provider.revoked.size;
    const initial=await page.request.get("/api/lichess/connection");
    expect(initial.status()).toBe(200);
    const status=await call("ccp_lichess_connection_status",{});
    expect(status.error).toBeUndefined();
    expect(status.data).toEqual(await initial.json());
    const handoff=await call("ccp_lichess_connect_handoff",{mode:"read"});
    expect(handoff.error).toBeUndefined();
    expect(handoff.data.connectUrl).toBe("http://localhost:3000/api/lichess/connect?mode=read");
    const accountHandoff=await call("ccp_lichess_connect_handoff",{
      mode:"write",returnTo:"account",
    });
    expect(accountHandoff.error).toBeUndefined();
    expect(accountHandoff.data.connectUrl)
      .toBe("http://localhost:3000/api/lichess/connect?mode=write&returnTo=account");
    expect(JSON.stringify(accountHandoff)).not.toContain("access_token");

    const unsafeReturn=await page.request.get("/api/lichess/connect?mode=read&returnTo=https://example.com");
    expect(unsafeReturn.status()).toBe(400);
    await page.goto("/account#connections");
    const accountLichess=page.getByRole("region",{name:"Lichess study connection"});
    await expect(accountLichess.getByRole("link",{name:"Connect Lichess studies (read-only)"}))
      .toHaveAttribute("href","/api/lichess/connect?mode=read&returnTo=account");
    await accountLichess.getByRole("link",{name:"Connect Lichess studies (read-only)"}).click();
    await page.waitForURL(u=>u.pathname==="/account"&&u.searchParams.get("lichess")==="connected");
    await expect(accountLichess).toContainText("Connected as mockchesscoach");
    await expect(accountLichess.getByRole("button",{name:"Disconnect Lichess"})).toBeVisible();
    const connected=await call("ccp_lichess_connection_status",{});
    expect(connected.error).toBeUndefined();
    expect(connected.data).toMatchObject({
      connected:true,username:"mockchesscoach",scopes:["study:read"],canPublish:false,
    });
    const browser=await page.request.get("/api/lichess/connection");
    expect(browser.status()).toBe(200);
    expect(await browser.json()).toEqual(connected.data);
    const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:secret,error:secretError}=await admin.from("teacher_lichess_connections")
      .select("token_ciphertext,token_sha256,teacher_id").single();
    expect(secretError).toBeNull();
    expect(secret!.token_ciphertext).toMatch(/^enc\.v1\./);
    expect(JSON.stringify(connected.data)).not.toContain(secret!.token_ciphertext);
    expect(JSON.stringify(connected.data)).not.toContain([...provider.tokens.keys()][0]);
    const denied=await page.request.delete("/api/lichess/connection",{data:{confirmed:false}});
    expect(denied.status()).toBe(400);
    expect((await call("ccp_lichess_connection_status",{})).data.connected).toBe(true);

    await accountLichess.getByRole("link",{name:/Enable study publishing/}).click();
    await page.waitForURL(u=>u.pathname==="/account"&&u.searchParams.get("lichess")==="connected");
    await expect(accountLichess).toContainText("study:write");
    await page.goto("/learning#source-connection");
    await page.locator("#source-connection").getByRole("link",{name:"Source connection",exact:true}).click();
    await expect(page).toHaveURL(/\/account#connections$/);
    const materialsLichess=page.getByRole("region",{name:"Lichess study connection"});
    await expect(materialsLichess).toContainText("Connected as mockchesscoach");
    await expect(materialsLichess.getByRole("button",{name:"Disconnect Lichess"})).toBeVisible();
    const elevated=await call("ccp_lichess_connection_status",{});
    expect(elevated.data).toMatchObject({
      connected:true,scopes:["study:read","study:write"],canPublish:true,
    });
    expect(provider.revoked.size-revokedBefore).toBe(1);
    expect(elevated.data.previousRevokeFailed).toBe(false);
    provider.setFailRevoke(true);
    const disconnected=await call("ccp_lichess_connection_disconnect",{confirmed:true});
    expect(disconnected.error).toBeUndefined();
    expect(disconnected.data).toMatchObject({
      disconnected:true,providerRevoked:false,manualRevokeRequired:true,
    });
    expect(disconnected.data.manualRevokeUrl).toMatch(/^https:\/\/lichess\.org/);
    const after=await page.request.get("/api/lichess/connection");
    expect(await after.json()).toMatchObject({connected:false,canPublish:false});
    await page.reload();
    await expect(page.getByRole("region",{name:"Lichess study connection"})
      .getByRole("link",{name:"Connect Lichess studies (read-only)"})).toBeVisible();
    expect((await call("ccp_lichess_connection_status",{})).data)
      .toEqual(await after.json());
    const repeated=await page.request.delete("/api/lichess/connection",{data:{confirmed:true}});
    expect(repeated.status()).toBe(200);
    expect(await repeated.json()).toMatchObject({
      disconnected:true,providerRevoked:null,manualRevokeRequired:false,
    });
    const {data:events,error:eventsError}=await admin.from("teacher_lichess_connection_events")
      .select("action,provider_revoked").order("created_at");
    expect(eventsError).toBeNull();
    expect(events?.slice(-3).map(e=>e.action)).toEqual(["connected","reconnected","disconnected"]);
    expect(events?.at(-1)?.provider_revoked).toBe(false);
  }finally{
    await page.request.delete("/api/lichess/connection",{
      data:{confirmed:true},
    }).catch(()=>{});
    await close(provider.server);
  }
});

test("PARITY:PARITY-lichess-tenant-security never returns another coach's provider connection",async({page,request})=>{
  const call=await delegatedTool(page,request);
  // Verify tenant isolation against an account with no existing personal
  // provider connection, even after earlier scenarios used this seed user.
  expect((await page.request.delete("/api/lichess/connection",{
    data:{confirmed:true},
  })).status()).toBe(200);
  const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  const email="foreign-lichess-"+randomUUID()+"@example.com";
  const {data:foreign,error:userError}=await admin.auth.admin.createUser({
    email,password:"SyntheticForeignTenant-123!",email_confirm:true,
  });
  expect(userError).toBeNull();
  const id=foreign.user!.id;
  try{
    expect((await admin.from("teachers").insert({
      id,email,display_name:"Foreign Lichess teacher",
    })).error).toBeNull();
    expect((await admin.from("teacher_lichess_connections").insert({
      teacher_id:id,lichess_username:"private-foreign-coach",
      scopes:["study:read"],token_ciphertext:"enc.v1.synthetic-protected",
      token_sha256:"1".repeat(64),
    })).error).toBeNull();
    const website=await page.request.get("/api/lichess/connection");
    expect(website.status()).toBe(200);
    expect((await website.json()).connected).toBe(false);
    const mcp=await call("ccp_lichess_connection_status",{});
    expect(mcp.error).toBeUndefined();
    expect(mcp.data).toEqual(await website.json());
    const {data:still}=await admin.from("teacher_lichess_connections")
      .select("lichess_username").eq("teacher_id",id).single();
    expect(still?.lichess_username).toBe("private-foreign-coach");
  }finally{
    expect((await admin.auth.admin.deleteUser(id)).error).toBeNull();
  }
});


test("PARITY:PARITY-lichess-study-chapter-32 searches actual OAuth-authorized PGN metadata in website and MCP",async({page,request},info)=>{
  const provider=await startMockLichess();
  try{
    const call=await delegatedTool(page,request);
    expect((await page.request.delete("/api/lichess/connection",{
      data:{confirmed:true},
    })).status()).toBe(200);
    const disconnected=await page.request.get("/api/lichess/studies");
    expect(disconnected.status()).toBe(409);
    const modelDisconnected=await call("ccp_lichess_studies_search",{});
    expect(modelDisconnected.error).toBeDefined();

    await page.goto("/api/lichess/connect?mode=read");
    await page.waitForURL(u=>u.pathname==="/learning"&&u.searchParams.get("lichess")==="connected");
    const listing=await page.request.get("/api/lichess/studies?query=chess");
    expect(listing.status(),await listing.text()).toBe(200);
    const studies=await listing.json();
    expect(studies.studies).toMatchObject([
      {id:"StUd1234",name:"Synthetic chess endgames"},
    ]);
    const mcpList=await call("ccp_lichess_studies_search",{query:"chess"});
    expect(mcpList.error).toBeUndefined();
    expect(mcpList.data).toEqual(studies);
    expect(JSON.stringify(mcpList.data)).not.toContain([...provider.tokens.keys()][0]);

    // PGN's ChapterName, StudyName, ECO, Opening and ChapterURL tags are
    // authoritative. The 32nd chapter is not confused with "Chapter 3".
    const url="/api/lichess/studies?studyId=StUd1234&chapterNumber=32&query=Lucena";
    const website=await page.request.get(url);
    expect(website.status(),await website.text()).toBe(200);
    const chapter=await website.json();
    expect(chapter.chapterCount).toBe(40);
    expect(chapter.matches).toHaveLength(1);
    expect(chapter.matches[0]).toMatchObject({
      studyId:"StUd1234",studyName:"Synthetic chess endgames",
      chapterNumber:32,chapterName:"Rook endgame: Lucena position",
      chapterUrl:"https://lichess.org/study/StUd1234/Ch000032",
      opening:"Lucena bridge",eco:"E00",
    });
    const model=await call("ccp_lichess_studies_search",{
      studyId:"StUd1234",chapterNumber:32,query:"Lucena",limit:50,
    });
    expect(model.error).toBeUndefined();
    expect(model.data).toEqual(chapter);
    expect(JSON.stringify(model.data)).not.toContain([...provider.tokens.keys()][0]);

    await page.goto("/learning#source-search");
    const browser=page.getByRole("region",{name:"Lichess study and chapter search",exact:true});
    await browser.getByRole("button",{name:"Browse studies",exact:true}).click();
    await browser.getByRole("button",{name:"Synthetic chess endgames",exact:true}).click();
    await browser.getByRole("button",{name:/Rook endgame: Lucena position/}).click();
    await expect(browser.locator(".ccp-inspector").getByRole("heading",{name:"Rook endgame: Lucena position"})).toBeVisible();
    await expect(browser.getByRole("link",{name:"Open original source"})).toHaveAttribute("href","https://lichess.org/study/StUd1234/Ch000032");
    await expect(browser.locator(".ccp-material-replay")).toHaveAttribute("data-ply","0");
    await expect(browser.locator(".ccp-material-replay-board").getByRole("gridcell")).toHaveCount(64);
    await page.screenshot({path:info.outputPath("lichess-chapter.png"),animations:"disabled"});
    await browser.getByRole("button",{name:"Next move",exact:true}).click();
    await expect(browser.locator(".ccp-material-replay")).toHaveAttribute("data-ply","1");
    const replay=await page.request.get("/api/lichess/studies?studyId=StUd1234&chapterId=Ch000032");
    expect(replay.status()).toBe(200);
    const replayBody=await replay.json();
    expect(replayBody.positions[2].branches[0][1].label).toBe("1... c5");
    expect(replayBody).not.toHaveProperty("pgn");
    const modelReplay=await call("ccp_lichess_chapter_replay_info",{studyId:"StUd1234",chapterId:"Ch000032"});
    expect(modelReplay.error).toBeUndefined();
    const {positions,...replayInfo}=replayBody;
    expect(positions[1].label).toBe("1. e4");
    expect(modelReplay.data).toEqual(replayInfo);
    expect(modelReplay.data).not.toHaveProperty("positions");
    expect(modelReplay.data).not.toHaveProperty("pgn");
    expect((await page.request.get("/api/lichess/studies?studyId=StUd1234&chapterId=Ch000099")).status()).toBe(404);
    const impossible=await page.request.get(
      "/api/lichess/studies?studyId=StUd1234&chapterNumber=64");
    expect(impossible.status()).toBe(200);
    expect((await impossible.json()).matches).toHaveLength(0);
    expect((await page.request.get("/api/lichess/studies?chapterNumber=32")).status()).toBe(400);
    expect((await call("ccp_lichess_studies_search",{chapterNumber:32})).error?.code)
      .toBe("VALIDATION_ERROR");
    expect((await page.request.get("/api/lichess/studies?studyId=../secret")).status()).toBe(400);

    const disconnect=await page.request.delete("/api/lichess/connection",{
      data:{confirmed:true},
    });
    expect(disconnect.status()).toBe(200);
    expect((await page.request.get(url)).status()).toBe(409);
    expect((await call("ccp_lichess_studies_search",{
      studyId:"StUd1234",chapterNumber:32,
    })).error).toBeDefined();
  }finally{
    await page.request.delete("/api/lichess/connection",{
      data:{confirmed:true},
    }).catch(()=>{});
    await close(provider.server);
  }
});

isolatedTeacherTest("PARITY: candidate study import, shared review receipt and exact stored snapshot",async({page,request,isolatedTeacher})=>{

 const provider=await startMockLichess();
 try{
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const tools=new Map((await call.listTools()).map(t=>[t.name,t]));
  for(const name of ["ccp_lichess_study_import_preview","ccp_lichess_study_import_commit","ccp_lichess_snapshot_replay_info"])expect(tools.get(name)?.inputSchema,name).toBeDefined();
  await page.request.delete("/api/lichess/connection",{data:{confirmed:true}});
  await page.goto("/api/lichess/connect?mode=read");
  await page.waitForURL(u=>u.pathname==="/learning"&&u.searchParams.get("lichess")==="connected");
  await page.goto("/learning#source-search");
  const browser=page.getByRole("region",{name:"Lichess study and chapter search",exact:true});
  await browser.getByRole("button",{name:"Browse studies",exact:true}).click();
  await browser.getByRole("button",{name:"Synthetic chess endgames",exact:true}).click();
  await browser.getByRole("button",{name:"Import study",exact:true}).click();
  const panel=browser.getByRole("region",{name:"Review study import",exact:true});
  const previewResponse=page.waitForResponse(res=>res.url().endsWith("/api/lichess/import")&&res.request().method()==="POST");
  await panel.getByRole("button",{name:"Preview changes",exact:true}).click();
  const preview=await previewResponse;expect(preview.status(),await preview.text()).toBe(200);
  const plan=await preview.json();expect(plan.committable).toBe(true);expect(plan.chapters).toHaveLength(40);
  await expect(panel.getByRole("list")).toBeFocused();
  await expect(panel.getByRole("listitem")).toHaveCount(40);
  const commitResponse=page.waitForResponse(res=>res.url().endsWith("/api/lichess/import")&&res.request().method()==="POST");
  await panel.getByRole("button",{name:"Import reviewed study",exact:true}).click();
  const commit=await commitResponse;expect(commit.status(),await commit.text()).toBe(200);
  const receipt=await commit.json();expect(receipt).toMatchObject({created:40,refreshed:0,reused:0,replayed:false});
  const replay=await call("ccp_lichess_study_import_commit",{reviewId:plan.reviewId,confirmed:true});
  expect(replay.error).toBeUndefined();expect(replay.data).toEqual({...receipt,replayed:true});
  const chapter=receipt.chapters.find((c:{chapterId:string})=>c.chapterId==="Ch000032");
  expect(chapter).toBeDefined();
  const second=await call("ccp_lichess_study_import_preview",{studyId:"StUd1234",chapterIds:["Ch000032"],destination:{collectionId:receipt.collectionId},confirmedExternal:true});
  expect(second.error).toBeUndefined();expect(second.data.chapters[0]).toMatchObject({action:"reuse",materialId:chapter.materialId});
  const secondCommit=await page.request.post("/api/lichess/import",{data:{action:"commit",input:{reviewId:second.data.reviewId,confirmed:true}}});
  expect(secondCommit.status(),await secondCommit.text()).toBe(200);
  expect(await secondCommit.json()).toMatchObject({created:0,reused:1,refreshed:0});
  const input={materialId:chapter.materialId,contentRevision:chapter.contentRevision};
  const saved=await page.request.get("/api/lichess/import?"+new URLSearchParams({materialId:input.materialId,contentRevision:String(input.contentRevision)}));
  expect(saved.status(),await saved.text()).toBe(200);
  const {positions,...info}=await saved.json();expect(positions).toHaveLength(4);
  const mcp=await call("ccp_lichess_snapshot_replay_info",input);
  expect(mcp.error).toBeUndefined();expect(mcp.data).toEqual(info);
  expect(mcp.data).not.toHaveProperty("pgn");
  const selection={studyId:"StUd1234",chapterIds:["Ch000032"],destination:{collectionId:receipt.collectionId},confirmedExternal:true};
  provider.setMoves("1. e4 e5 (1... e4) *");
  expect((await call("ccp_lichess_study_import_preview",selection)).error).toBeDefined();
  provider.setMoves("1. d4 d5 *");
  const refresh=await call("ccp_lichess_study_import_preview",selection);
  expect(refresh.error).toBeUndefined();
  expect(refresh.data.chapters).toMatchObject([{action:"refresh",materialId:chapter.materialId,chapterId:"Ch000032"}]);
  const stale=await call("ccp_lichess_study_import_preview",selection);
  expect(stale.error).toBeUndefined();
  const commitReview=(reviewId:string)=>page.request.post("/api/lichess/import",{data:{action:"commit",input:{reviewId,confirmed:true}}});
  const updated=await commitReview(refresh.data.reviewId);
  expect(updated.status(),await updated.text()).toBe(200);
  const refreshed=await updated.json();
  expect(refreshed).toMatchObject({created:0,refreshed:1,reused:0});
  expect(refreshed.chapters[0].materialId).toBe(input.materialId);
  expect(refreshed.chapters[0].contentRevision).toBeGreaterThan(input.contentRevision);
  expect((await commitReview(stale.data.reviewId)).status()).toBe(409);
  expect((await call("ccp_lichess_snapshot_replay_info",input)).data).toEqual(info);
  const latest=await call("ccp_lichess_snapshot_replay_info",{...input,contentRevision:refreshed.chapters[0].contentRevision});
  expect(latest.data).toMatchObject({mainlinePlies:2,digest:refresh.data.chapters[0].digest});
  // Stored replay must work even after the provider connection is removed.
  expect((await page.request.delete("/api/lichess/connection",{data:{confirmed:true}})).status()).toBe(200);
  await panel.getByRole("link",{name:"Rook endgame: Lucena position",exact:true}).click();
  await expect(page).toHaveURL(u=>u.pathname==="/learning"&&u.searchParams.get("material")===chapter.materialId&&u.hash==="#material-library");
  await expect(page.locator("#material-library .ccp-inspector").getByRole("heading",{name:"Rook endgame: Lucena position",exact:true})).toBeVisible();
  await expect(page.getByRole("region",{name:"Saved Lichess snapshot"})).toBeVisible();
  await page.getByRole("region",{name:"Saved Lichess snapshot"}).getByRole("button",{name:"Next move",exact:true}).click();
  await expect(page.getByRole("region",{name:"Saved Lichess snapshot"}).locator(".ccp-material-replay")).toHaveAttribute("data-ply","1");
 }finally{
  await page.request.delete("/api/lichess/connection",{data:{confirmed:true}}).catch(()=>{});
  await close(provider.server);
 }
});
