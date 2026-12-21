import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { listActiveUserApiTokens } from "@/lib/mcp-auth";
import { SettingsClient } from "./settings-client";

async function resolveMcpEndpointUrl(): Promise<string> {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") || "https";
  if (host) {
    return `${proto}://${host}/api/mcp`;
  }
  const base = process.env.NEXTAUTH_URL?.replace(/\/+$/, "");
  return `${base || "https://www.dueforchette.it"}/api/mcp`;
}

export default async function SettingsPage() {
  const session = await auth();
  const userId = session!.user.id;

  const [{ personalTokens, oauthConnections }, mcpEndpointUrl] =
    await Promise.all([
      listActiveUserApiTokens(userId),
      resolveMcpEndpointUrl(),
    ]);

  return (
    <SettingsClient
      mcpEndpointUrl={mcpEndpointUrl}
      initialPersonalTokens={personalTokens.map((t) => ({
        id: t.id,
        name: t.name,
        tokenPrefix: t.tokenPrefix,
        clientName: t.clientName,
        createdAt: t.createdAt.toISOString(),
        lastUsedAt: t.lastUsedAt ? t.lastUsedAt.toISOString() : null,
      }))}
      initialOAuthConnections={oauthConnections.map((t) => ({
        id: t.id,
        name: t.name,
        tokenPrefix: t.tokenPrefix,
        clientName: t.clientName,
        createdAt: t.createdAt.toISOString(),
        lastUsedAt: t.lastUsedAt ? t.lastUsedAt.toISOString() : null,
      }))}
    />
  );
}
