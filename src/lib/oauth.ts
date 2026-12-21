import crypto from "crypto";
import { prisma } from "./prisma";
import {
  DEFAULT_MCP_SCOPES,
  OAUTH_ACCESS_TOKEN_PREFIX,
  OAUTH_REFRESH_TOKEN_PREFIX,
  extractTokenPrefix,
  generateOpaqueSecret,
  hashSecret,
} from "./mcp-auth";

export const OAUTH_CLIENT_ID_PREFIX = "dfc_";
export const OAUTH_AUTH_CODE_PREFIX = "dfcode_";
export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 3600; // 1 hour
export const OAUTH_REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 3600; // 90 days
export const OAUTH_AUTH_CODE_TTL_SECONDS = 300; // 5 minutes

export const OAUTH_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const PKCE_VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
const PKCE_CHALLENGE_RE = /^[A-Za-z0-9\-_]{43,128}$/;
const LOCALHOST_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function computePkceS256Challenge(verifier: string): string {
  return crypto
    .createHash("sha256")
    .update(verifier, "ascii")
    .digest("base64url");
}

export function verifyPkceS256(
  verifier: string,
  expectedChallenge: string
): boolean {
  if (!PKCE_VERIFIER_RE.test(verifier)) return false;
  if (!PKCE_CHALLENGE_RE.test(expectedChallenge)) return false;

  const computed = Buffer.from(computePkceS256Challenge(verifier), "utf8");
  const expected = Buffer.from(expectedChallenge, "utf8");
  if (computed.length !== expected.length) return false;

  return crypto.timingSafeEqual(computed, expected);
}

/**
 * Validate OAuth redirect URIs per RFC 7591 / OAuth 2.1:
 * allows `https://` URLs or `http://localhost` / loopback (`127.0.0.1`, `[::1]`),
 * and rejects fragments, credentials, or arbitrary `http://` / non-HTTP schemes.
 */
export function isValidRedirectUri(uri: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return false;
  }

  if (parsed.hash) return false;
  if (parsed.username || parsed.password) return false;
  if (!parsed.hostname) return false;

  if (parsed.protocol === "https:") {
    return true;
  }

  if (parsed.protocol === "http:") {
    return LOCALHOST_HOSTS.has(parsed.hostname.toLowerCase());
  }

  return false;
}

export { getSafeCallbackUrl } from "./oauth-redirect";

export interface RegisteredOAuthClient {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: "none";
  client_id_issued_at: number;
}

export async function registerOAuthClient(input: {
  clientName?: string;
  redirectUris: string[];
}): Promise<
  | { ok: true; client: RegisteredOAuthClient }
  | { ok: false; error: string; errorDescription: string }
> {
  if (!Array.isArray(input.redirectUris) || input.redirectUris.length === 0) {
    return {
      ok: false,
      error: "invalid_redirect_uri",
      errorDescription: "redirect_uris must be a non-empty array",
    };
  }

  if (input.redirectUris.length > 20) {
    return {
      ok: false,
      error: "invalid_redirect_uri",
      errorDescription: "Too many redirect_uris",
    };
  }

  const dedupedUris = Array.from(new Set(input.redirectUris));
  for (const uri of dedupedUris) {
    if (typeof uri !== "string" || !isValidRedirectUri(uri)) {
      return {
        ok: false,
        error: "invalid_redirect_uri",
        errorDescription: `Invalid redirect_uri: ${uri}. Only https:// and http://localhost URIs are allowed.`,
      };
    }
  }

  const clientName =
    (input.clientName?.trim() || "MCP Client").slice(0, 100);
  const clientId = generateOpaqueSecret(OAUTH_CLIENT_ID_PREFIX, 18);

  const created = await prisma.oAuthClient.create({
    data: {
      clientId,
      clientName,
      redirectUris: dedupedUris,
    },
  });

  return {
    ok: true,
    client: {
      client_id: created.clientId,
      client_name: created.clientName,
      redirect_uris: created.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      client_id_issued_at: Math.floor(created.createdAt.getTime() / 1000),
    },
  };
}

export interface ValidatedAuthRequest {
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  state: string | null;
  resource: string | null;
}

export async function validateAuthorizationRequest(params: {
  clientId?: string | null;
  redirectUri?: string | null;
  responseType?: string | null;
  codeChallenge?: string | null;
  codeChallengeMethod?: string | null;
  scope?: string | null;
  state?: string | null;
  resource?: string | null;
}): Promise<
  | { ok: true; request: ValidatedAuthRequest }
  | { ok: false; error: string; errorDescription: string; redirectUri?: string; state?: string | null }
> {
  const clientId = params.clientId?.trim();
  const redirectUri = params.redirectUri?.trim();

  if (!clientId) {
    return {
      ok: false,
      error: "invalid_request",
      errorDescription: "Missing client_id",
    };
  }

  const client = await prisma.oAuthClient.findUnique({
    where: { clientId },
    select: { clientId: true, clientName: true, redirectUris: true },
  });

  if (!client) {
    return {
      ok: false,
      error: "invalid_client",
      errorDescription: "Unknown client_id",
    };
  }

  if (!redirectUri || !client.redirectUris.includes(redirectUri)) {
    return {
      ok: false,
      error: "invalid_request",
      errorDescription: "redirect_uri is missing or not registered for this client",
    };
  }

  if (params.responseType !== "code") {
    return {
      ok: false,
      error: "unsupported_response_type",
      errorDescription: "Only response_type=code is supported",
      redirectUri,
      state: params.state ?? null,
    };
  }

  if (params.codeChallengeMethod !== "S256") {
    return {
      ok: false,
      error: "invalid_request",
      errorDescription: "PKCE code_challenge_method=S256 is required",
      redirectUri,
      state: params.state ?? null,
    };
  }

  const codeChallenge = params.codeChallenge?.trim() ?? "";
  if (!PKCE_CHALLENGE_RE.test(codeChallenge)) {
    return {
      ok: false,
      error: "invalid_request",
      errorDescription: "Missing or invalid PKCE code_challenge",
      redirectUri,
      state: params.state ?? null,
    };
  }

  const scope = normalizeScopeString(params.scope);

  return {
    ok: true,
    request: {
      clientId: client.clientId,
      clientName: client.clientName,
      redirectUri,
      codeChallenge,
      scope,
      state: params.state ?? null,
      resource: params.resource?.trim() || null,
    },
  };
}

function normalizeScopeString(scope: string | null | undefined): string {
  const tokens = (scope ?? "")
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (tokens.length === 0) {
    return DEFAULT_MCP_SCOPES.join(" ");
  }
  if (!tokens.includes("mcp")) {
    tokens.push("mcp");
  }
  return Array.from(new Set(tokens)).join(" ");
}

function normalizeResourceUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

export async function createAuthorizationCode(
  input: {
    clientId: string;
    userId: string;
    redirectUri: string;
    codeChallenge: string;
    scope: string;
    resource: string | null;
  },
  now: Date = new Date()
): Promise<string> {
  const rawCode = generateOpaqueSecret(OAUTH_AUTH_CODE_PREFIX, 32);
  const expiresAt = new Date(now.getTime() + OAUTH_AUTH_CODE_TTL_SECONDS * 1000);

  await prisma.oAuthAuthCode.create({
    data: {
      codeHash: hashSecret(rawCode),
      clientId: input.clientId,
      userId: input.userId,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      scope: input.scope,
      resource: input.resource,
      expiresAt,
    },
  });

  return rawCode;
}

export interface OAuthTokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export type OAuthTokenResult =
  | { ok: true; token: OAuthTokenResponse }
  | { ok: false; status: number; error: string; errorDescription: string };

async function issueOAuthTokenPair(params: {
  userId: string;
  clientId: string;
  clientName: string;
  scopes: string[];
  now: Date;
}): Promise<OAuthTokenResponse> {
  const accessToken = generateOpaqueSecret(OAUTH_ACCESS_TOKEN_PREFIX, 32);
  const refreshToken = generateOpaqueSecret(OAUTH_REFRESH_TOKEN_PREFIX, 32);
  const expiresAt = new Date(
    params.now.getTime() + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000
  );
  const refreshExpiresAt = new Date(
    params.now.getTime() + OAUTH_REFRESH_TOKEN_TTL_SECONDS * 1000
  );

  await prisma.apiToken.create({
    data: {
      userId: params.userId,
      name: params.clientName,
      kind: "oauth",
      tokenHash: hashSecret(accessToken),
      tokenPrefix: extractTokenPrefix(accessToken),
      clientId: params.clientId,
      refreshTokenHash: hashSecret(refreshToken),
      refreshExpiresAt,
      scopes: params.scopes,
      expiresAt,
    },
  });

  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: params.scopes.join(" "),
  };
}

export async function exchangeAuthorizationCode(
  params: {
    code?: string | null;
    clientId?: string | null;
    redirectUri?: string | null;
    codeVerifier?: string | null;
    resource?: string | null;
  },
  now: Date = new Date()
): Promise<OAuthTokenResult> {
  const code = params.code?.trim();
  const clientId = params.clientId?.trim();
  const redirectUri = params.redirectUri?.trim();
  const codeVerifier = params.codeVerifier?.trim();

  if (!code || !clientId || !redirectUri || !codeVerifier) {
    return {
      ok: false,
      status: 400,
      error: "invalid_request",
      errorDescription:
        "code, client_id, redirect_uri, and code_verifier are required",
    };
  }

  const record = await prisma.oAuthAuthCode.findUnique({
    where: { codeHash: hashSecret(code) },
    include: {
      client: { select: { clientName: true } },
    },
  });

  if (!record) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "Invalid or expired authorization code",
    };
  }

  if (record.usedAt !== null || record.expiresAt.getTime() <= now.getTime()) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "Authorization code has expired or already been used",
    };
  }

  if (record.clientId !== clientId || record.redirectUri !== redirectUri) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "client_id or redirect_uri does not match authorization code",
    };
  }

  if (
    record.resource &&
    params.resource &&
    normalizeResourceUrl(record.resource) !== normalizeResourceUrl(params.resource)
  ) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "resource does not match authorization code",
    };
  }

  if (!verifyPkceS256(codeVerifier, record.codeChallenge)) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "PKCE code_verifier verification failed",
    };
  }

  // Atomic single-use redemption prevents race-condition replays.
  const redeemed = await prisma.oAuthAuthCode.updateMany({
    where: {
      id: record.id,
      usedAt: null,
      expiresAt: { gt: now },
    },
    data: { usedAt: now },
  });

  if (redeemed.count !== 1) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "Authorization code has already been used",
    };
  }

  const scopes = normalizeScopeString(record.scope).split(" ");
  const token = await issueOAuthTokenPair({
    userId: record.userId,
    clientId: record.clientId,
    clientName: record.client.clientName,
    scopes,
    now,
  });

  return { ok: true, token };
}

export async function exchangeRefreshToken(
  params: {
    refreshToken?: string | null;
    clientId?: string | null;
  },
  now: Date = new Date()
): Promise<OAuthTokenResult> {
  const refreshToken = params.refreshToken?.trim();
  const clientId = params.clientId?.trim();

  if (!refreshToken) {
    return {
      ok: false,
      status: 400,
      error: "invalid_request",
      errorDescription: "refresh_token is required",
    };
  }

  const existing = await prisma.apiToken.findUnique({
    where: { refreshTokenHash: hashSecret(refreshToken) },
    include: {
      client: { select: { clientName: true } },
    },
  });

  if (!existing || existing.kind !== "oauth" || !existing.clientId) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "Invalid refresh token",
    };
  }

  if (clientId && existing.clientId !== clientId) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "Refresh token does not belong to this client",
    };
  }

  if (
    existing.revokedAt !== null ||
    (existing.refreshExpiresAt !== null &&
      existing.refreshExpiresAt.getTime() <= now.getTime())
  ) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "Refresh token has expired or been revoked",
    };
  }

  // Atomic rotation: revoke the previous token pair before issuing a new one.
  const revoked = await prisma.apiToken.updateMany({
    where: {
      id: existing.id,
      revokedAt: null,
    },
    data: { revokedAt: now },
  });

  if (revoked.count !== 1) {
    return {
      ok: false,
      status: 400,
      error: "invalid_grant",
      errorDescription: "Refresh token has already been rotated",
    };
  }

  const token = await issueOAuthTokenPair({
    userId: existing.userId,
    clientId: existing.clientId,
    clientName: existing.client?.clientName ?? existing.name,
    scopes:
      existing.scopes.length > 0 ? existing.scopes : [...DEFAULT_MCP_SCOPES],
    now,
  });

  return { ok: true, token };
}
