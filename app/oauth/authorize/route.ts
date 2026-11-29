import { standaloneMcpUnavailable } from "@/lib/server/mcp-http/web-route-guard";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const unavailable = standaloneMcpUnavailable();
  if (unavailable) return unavailable;
  return (await import("@/lib/server/mcp-http/authorize")).GET(req);
}

export async function POST(req: Request) {
  const unavailable = standaloneMcpUnavailable();
  if (unavailable) return unavailable;
  return (await import("@/lib/server/mcp-http/authorize")).POST(req);
}
