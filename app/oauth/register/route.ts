import { standaloneMcpUnavailable } from "@/lib/server/mcp-http/web-route-guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const unavailable = standaloneMcpUnavailable();
  if (unavailable) return unavailable;
  return (await import("@/lib/server/mcp-http/register")).POST(req);
}
