import { standaloneMcpUnavailable } from "@/lib/server/mcp-http/web-route-guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const unavailable = standaloneMcpUnavailable();
  if (unavailable) return unavailable;
  return (await import("@/lib/server/mcp-http/transport")).GET();
}

export async function POST(req: Request) {
  const unavailable = standaloneMcpUnavailable();
  if (unavailable) return unavailable;
  return (await import("@/lib/server/mcp-http/transport")).POST(req);
}

export async function DELETE() {
  const unavailable = standaloneMcpUnavailable();
  if (unavailable) return unavailable;
  return (await import("@/lib/server/mcp-http/transport")).DELETE();
}
