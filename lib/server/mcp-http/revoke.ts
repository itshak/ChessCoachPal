import "server-only";
import {boundedBody} from "./bounded-body";
import { createServiceClient } from "@/lib/supabase/service-client";
import { clientById } from "@/lib/server/agent-oauth";
import { digest } from "@/lib/server/agent-oauth-core";

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded") ||
      Number(req.headers.get("content-length") ?? 0) > 8192)
    return Response.json({error:"invalid_request"},{status:400});
  const raw=await boundedBody(req,8192);
  if(raw===null)return Response.json({error:"invalid_request"},{status:400,headers:{"Cache-Control":"no-store"}});
  const b = new URLSearchParams(raw);
  const clientId = b.get("client_id") ?? "";
  if (!await clientById(clientId)) return Response.json({error:"invalid_client"},{status:400});
  const hash = digest(b.get("token") ?? "");
  const db = createServiceClient();
  const column = b.get("token_type_hint") === "access_token" ? "access_hash" : "refresh_hash";
  await db.from("agent_oauth_grants").update({revoked_at:new Date().toISOString()})
    .eq("client_id",clientId).eq(column,hash).is("revoked_at",null);
  return new Response(null,{status:200,headers:{"Cache-Control":"no-store"}});
}
