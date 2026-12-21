import {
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
  const metadata = {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [...DEFAULT_MCP_SCOPES],
  };

  return new Response(JSON.stringify(metadata), {
    status: 200,
    headers: CORS_HEADERS,
  });
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
