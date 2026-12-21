import { after } from "next/server";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { verifyBearerToken } from "@/lib/mcp-auth";
import {
  MCP_SERVER_INSTRUCTIONS,
  registerDueforchetteTools,
} from "@/lib/mcp-server";

export const maxDuration = 60;

const MCP_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

const mcpHandler = createMcpHandler(
  (server) => {
    registerDueforchetteTools(server, {
      scheduleBackground: (fn) => after(fn),
    });
  },
  {
    serverInfo: {
      name: "dueforchette",
      version: "1.0.0",
    },
    instructions: MCP_SERVER_INSTRUCTIONS,
    telemetry: false,
  }
);

const authenticatedHandler = withMcpAuth(
  mcpHandler,
  async (_req, bearerToken) => verifyBearerToken(bearerToken),
  {
    required: true,
    resourceMetadataPath: "/.well-known/oauth-protected-resource",
  }
);

async function handleWithCors(req: Request): Promise<Response> {
  const response = await authenticatedHandler(req);
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(MCP_CORS_HEADERS)) {
    if (!headers.has(key)) {
      headers.set(key, value);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
}

export {
  handleWithCors as GET,
  handleWithCors as POST,
  handleWithCors as DELETE,
};
