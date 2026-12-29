import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";
import {SEED_TEACHER} from "./helpers/auth";

test("PARITY:PARITY-notifications-list-mark compares website and MCP read/unread state",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.SUPABASE_SERVICE_ROLE_KEY!,
   {auth:{persistSession:false,autoRefreshToken:false}});
 const auth=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
   {auth:{persistSession:false,autoRefreshToken:false}});
 const signed=await auth.auth.signInWithPassword(SEED_TEACHER);
 expect(signed.error).toBeNull();
 const teacherId=signed.data.user!.id;
 const stamp=randomUUID();
 const inserted=await admin.from("notifications").insert([
   {teacher_id:teacherId,type:"event_rsvp",title:"MCP read "+stamp,body:"Synthetic first"},
   {teacher_id:teacherId,type:"event_rsvp",title:"Website read "+stamp,body:"Synthetic second"},
 ]).select("id");
 expect(inserted.error).toBeNull();
 const ids=inserted.data!.map(x=>x.id as string);
 expect(ids).toHaveLength(2);
 const website=await page.request.get("/api/notifications");
 expect(website.status(),await website.text()).toBe(200);
 const websiteRows=(await website.json()).notifications as Array<{id:string;read_at:string|null}>;
 const fromMcp=await call("ccp_notifications_list",{});
 expect(fromMcp.error).toBeUndefined();
 const modelRows=fromMcp.data.notifications as Array<{id:string;read_at:string|null}>;
 for(const id of ids){
   expect(websiteRows.find(x=>x.id===id)?.read_at).toBeNull();
   expect(modelRows.find(x=>x.id===id)?.read_at).toBeNull();
 }
 const mcpEdit=await call("ccp_notifications_mark_read",{id:ids[0]});
 expect(mcpEdit.error).toBeUndefined();
 expect(mcpEdit.data.ok).toBe(true);
 const webAfter=await page.request.get("/api/notifications");
 expect(webAfter.status()).toBe(200);
 const updated=(await webAfter.json()).notifications as Array<{id:string;read_at:string|null}>;
 expect(updated.find(x=>x.id===ids[0])?.read_at).toBeTruthy();
 expect(updated.find(x=>x.id===ids[1])?.read_at).toBeNull();
 const webEdit=await page.request.patch("/api/notifications",{data:{id:ids[1]}});
 expect(webEdit.status(),await webEdit.text()).toBe(200);
 const modelAfter=await call("ccp_notifications_list",{});
 expect(modelAfter.error).toBeUndefined();
 for(const id of ids)
   expect((modelAfter.data.notifications as Array<{id:string;read_at:string|null}>)
     .find(x=>x.id===id)?.read_at).toBeTruthy();
 // Device push subscription is browser/device authorization, never MCP impersonation.
});

isolatedTeacherTest("notification inbox keeps failed reads visible and reconciles successful reads with MCP",async({page,request,isolatedTeacher})=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const signed=await auth.auth.signInWithPassword(isolatedTeacher);
 expect(signed.error).toBeNull();
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const stamp=randomUUID(),title="Club RSVP "+stamp;
 const fixture=await admin.from("notifications").insert([title,"Team RSVP "+stamp].map(name=>({
  teacher_id:signed.data.user!.id,type:"event_rsvp",title:name,body:"Synthetic invitation response",
 }))).select("id,title");
 expect(fixture.error).toBeNull();
 const id=fixture.data!.find(n=>n.title===title)!.id;
 await page.goto("/dashboard");
 const bell=page.getByRole("button",{name:/^Notifications/});
 const panel=page.getByRole("dialog",{name:"Notifications",exact:true});
 await bell.click();
 const mark=panel.getByRole("button",{name:"Mark "+title+" as read",exact:true});
 await expect(mark).toBeVisible();
 let refuse=true;
 await page.route("**/api/notifications",async route=>{
  if(refuse&&route.request().method()==="PATCH"){
   refuse=false;
   return route.fulfill({status:503,json:{error:"Unavailable"}});
  }
  return route.continue();
 });
 await mark.click();
 await expect(panel.getByRole("alert")).toBeVisible();
 await expect(mark).toBeVisible();
 await panel.getByRole("button",{name:"Try again",exact:true}).click();
 await expect(mark).toHaveCount(0);
 const read=async()=>((await call("ccp_notifications_list",{})).data.notifications as Array<{id:string;read_at:string|null}>).find(n=>n.id===id)?.read_at;
 const first=await read();
 expect(first).toBeTruthy();
 expect((await call("ccp_notifications_mark_read",{id})).error).toBeUndefined();
 expect(await read()).toBe(first);
 await panel.getByRole("button",{name:"Mark all read"}).click();
 await expect(panel.getByText("All caught up",{exact:true})).toBeVisible();
 await expect(bell).toHaveAccessibleName("Notifications");
 expect((await call("ccp_notifications_list",{})).data.unreadCount).toBe(0);
 await panel.getByRole("button",{name:"Recently read"}).click();
 await expect(panel.getByText(title,{exact:true})).toBeVisible();
 await page.keyboard.press("Escape");await expect(panel).toBeHidden();await expect(bell).toBeFocused();
 await bell.click();
 await expect(panel.getByText("All caught up",{exact:true})).toBeVisible();
 await expect(panel.getByText(title,{exact:true})).toHaveCount(0);
});
