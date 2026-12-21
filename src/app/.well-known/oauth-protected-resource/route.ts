import {
  generateProtectedResourceMetadata,
  getPublicOrigin,
  metadataCorsOptionsRequestHandler,
} from "mcp-handler";
import { DEFAULT_MCP_SCOPES } from "@/lib/mcp-auth";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Cache-Control": "max-age=3600",
  "Content-Type": "application/json",
};

export function GET(req: Request): Response {
  const origin = getPublicOrigin(req);
  const metadata = generateProtectedResourceMetadata({
    authServerUrls: [origin],
    resourceUrl: `${origin}/api/mcp`,
    additionalMetadata: {
      bearer_methods_supported: ["header"],
      scopes_supported: [...DEFAULT_MCP_SCOPES],
    },
  });

  return new Response(JSON.stringify(metadata), {
    status: 200,
    headers: CORS_HEADERS,
  });
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
