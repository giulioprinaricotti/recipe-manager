import crypto from "crypto";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { prisma } from "./prisma";

export const PERSONAL_TOKEN_PREFIX = "df_";
export const OAUTH_ACCESS_TOKEN_PREFIX = "dfo_";
export const OAUTH_REFRESH_TOKEN_PREFIX = "dfr_";
export const DEFAULT_MCP_SCOPES = ["mcp"] as const;

export function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret, "utf8").digest("hex");
}

export function generateOpaqueSecret(prefix: string, byteLength = 32): string {
  return `${prefix}${crypto.randomBytes(byteLength).toString("base64url")}`;
}

export function extractTokenPrefix(rawToken: string): string {
  return rawToken.slice(0, 12);
}

export interface CreatedPersonalToken {
  id: string;
  name: string;
  token: string;
  tokenPrefix: string;
  createdAt: Date;
}

export async function createPersonalApiToken(
  userId: string,
  name: string
): Promise<CreatedPersonalToken> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error("Token name is required");
  }
  if (trimmedName.length > 80) {
    throw new Error("Token name must be 80 characters or fewer");
  }

  const rawToken = generateOpaqueSecret(PERSONAL_TOKEN_PREFIX, 32);
  const record = await prisma.apiToken.create({
    data: {
      userId,
      name: trimmedName,
      kind: "personal",
      tokenHash: hashSecret(rawToken),
      tokenPrefix: extractTokenPrefix(rawToken),
      scopes: [...DEFAULT_MCP_SCOPES],
    },
    select: {
      id: true,
      name: true,
      tokenPrefix: true,
      createdAt: true,
    },
  });

  return {
    id: record.id,
    name: record.name,
    token: rawToken,
    tokenPrefix: record.tokenPrefix,
    createdAt: record.createdAt,
  };
}

export async function revokeUserApiToken(
  userId: string,
  tokenId: string,
  now: Date = new Date()
): Promise<boolean> {
  const result = await prisma.apiToken.updateMany({
    where: {
      id: tokenId,
      userId,
      revokedAt: null,
    },
    data: { revokedAt: now },
  });
  return result.count > 0;
}

export interface ListedApiToken {
  id: string;
  name: string;
  kind: string;
  tokenPrefix: string;
  clientId: string | null;
  clientName: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
}

export async function listActiveUserApiTokens(
  userId: string
): Promise<{ personalTokens: ListedApiToken[]; oauthConnections: ListedApiToken[] }> {
  const tokens = await prisma.apiToken.findMany({
    where: {
      userId,
      revokedAt: null,
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      kind: true,
      tokenPrefix: true,
      clientId: true,
      createdAt: true,
      lastUsedAt: true,
      expiresAt: true,
      client: { select: { clientName: true } },
    },
  });

  const mapped: ListedApiToken[] = tokens.map((t) => ({
    id: t.id,
    name: t.name,
    kind: t.kind,
    tokenPrefix: t.tokenPrefix,
    clientId: t.clientId,
    clientName: t.client?.clientName ?? null,
    createdAt: t.createdAt,
    lastUsedAt: t.lastUsedAt,
    expiresAt: t.expiresAt,
  }));

  return {
    personalTokens: mapped.filter((t) => t.kind === "personal"),
    oauthConnections: mapped.filter((t) => t.kind === "oauth"),
  };
}

/**
 * Verify a Bearer token (either personal `df_...` or OAuth `dfo_...`).
 * Returns MCP `AuthInfo` on success with verified `userId` in `extra.userId`,
 * or `undefined` if missing, invalid, revoked, or expired.
 */
export async function verifyBearerToken(
  bearerToken: string | undefined,
  now: Date = new Date()
): Promise<AuthInfo | undefined> {
  const trimmed = bearerToken?.trim();
  if (!trimmed) return undefined;

  const tokenHash = hashSecret(trimmed);
  const record = await prisma.apiToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      kind: true,
      clientId: true,
      scopes: true,
      expiresAt: true,
      revokedAt: true,
    },
  });

  if (!record) return undefined;
  if (record.revokedAt !== null) return undefined;
  if (record.expiresAt !== null && record.expiresAt.getTime() <= now.getTime()) {
    return undefined;
  }

  // Best-effort lastUsedAt update; never block or fail auth on write hiccup.
  prisma.apiToken
    .update({
      where: { id: record.id },
      data: { lastUsedAt: now },
    })
    .catch((err) => {
      console.error(`Failed to update lastUsedAt for token ${record.id}:`, err);
    });

  return {
    token: trimmed,
    clientId: record.clientId ?? "personal-token",
    scopes: record.scopes.length > 0 ? record.scopes : [...DEFAULT_MCP_SCOPES],
    expiresAt: record.expiresAt
      ? Math.floor(record.expiresAt.getTime() / 1000)
      : undefined,
    extra: {
      userId: record.userId,
      tokenId: record.id,
      tokenKind: record.kind,
    },
  };
}

/**
 * Extract the verified authenticated userId from MCP tool context.
 * Never trusts any tool argument — only the verified AuthInfo attached by `withMcpAuth`.
 */
export function requireAuthenticatedUserId(authInfo: AuthInfo | undefined): string {
  const userId = authInfo?.extra?.userId;
  if (typeof userId !== "string" || !userId.trim()) {
    throw new Error("Unauthorized: missing authenticated user context");
  }
  return userId;
}
