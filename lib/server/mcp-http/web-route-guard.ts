import "server-only";

/** Combined self-host/dev deployments retain the shared Fetch adapter.
 * In split production, a missing MCP upstream must never activate Web's
 * adapter. Keep this check at the route boundary, before any auth/DB work.
 */
export function standaloneMcpUnavailable(): Response | null {
  if (process.env.CCP_MCP_STANDALONE !== "1") return null;
  return Response.json({error:"mcp_runtime_unavailable"},{
    status:503,headers:{"Cache-Control":"no-store","Retry-After":"5"},
  });
}
