import "server-only";
import { oauthOrigin, resourceUri } from "@/lib/server/agent-oauth-core";

export function GET() {
  try {
    return Response.json({
      resource: resourceUri(),
      authorization_servers: [oauthOrigin()],
      bearer_methods_supported: ["header"],
      scopes_supported: ["coach:read", "coach:write"],
    }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch {
    return Response.json({error:"not_configured"}, {status:503});
  }
}
