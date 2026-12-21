import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  oAuthClient: {
    create: vi.fn(),
    findUnique: vi.fn(),
  },
  oAuthAuthCode: {
    create: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
  },
  apiToken: {
    create: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
  },
}));

vi.mock("./prisma", () => ({
  prisma: prismaMock,
}));

import { hashSecret } from "./mcp-auth";
import {
  computePkceS256Challenge,
  createAuthorizationCode,
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  getSafeCallbackUrl,
  isValidRedirectUri,
  registerOAuthClient,
  validateAuthorizationRequest,
  verifyPkceS256,
} from "./oauth";
import {
  OPTIONS as tokenOptions,
  POST as tokenPost,
} from "@/app/api/oauth/token/route";
import {
  OPTIONS as registerOptions,
  POST as registerPost,
} from "@/app/api/oauth/register/route";
import {
  GET as protectedResourceGet,
  OPTIONS as protectedResourceOptions,
} from "@/app/.well-known/oauth-protected-resource/route";
import {
  GET as authServerGet,
  OPTIONS as authServerOptions,
} from "@/app/.well-known/oauth-authorization-server/route";

describe("OAuth 2.1 core & PKCE", () => {
  const now = new Date("2026-12-20T12:00:00.000Z");
  const validVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk-extra1234";
  const validChallenge = computePkceS256Challenge(validVerifier);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("PKCE S256", () => {
    it("verifies matching verifier and S256 challenge", () => {
      expect(verifyPkceS256(validVerifier, validChallenge)).toBe(true);
    });

    it("rejects mismatched, short, or malformed verifiers", () => {
      expect(verifyPkceS256("wrong-" + validVerifier, validChallenge)).toBe(false);
      expect(verifyPkceS256("too-short", validChallenge)).toBe(false);
      expect(verifyPkceS256("invalid chars!".repeat(5), validChallenge)).toBe(false);
      expect(verifyPkceS256(validVerifier, "short")).toBe(false);
    });
  });

  describe("redirect URI & callbackUrl validation", () => {
    it("accepts https and localhost/loopback http URIs and rejects unsafe ones", () => {
      expect(isValidRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
      expect(isValidRedirectUri("http://localhost:3000/callback")).toBe(true);
      expect(isValidRedirectUri("http://127.0.0.1:8787/cb")).toBe(true);

      expect(isValidRedirectUri("http://evil.example.com/cb")).toBe(false);
      expect(isValidRedirectUri("javascript:alert(1)")).toBe(false);
      expect(isValidRedirectUri("https://claude.ai/cb#fragment")).toBe(false);
      expect(isValidRedirectUri("https://user:pass@claude.ai/cb")).toBe(false);
      expect(isValidRedirectUri("not-a-url")).toBe(false);
    });

    it("prevents open redirects in login callbackUrl", () => {
      expect(getSafeCallbackUrl("/oauth/authorize?client_id=1")).toBe(
        "/oauth/authorize?client_id=1"
      );
      expect(getSafeCallbackUrl("https://evil.com")).toBe("/recipes");
      expect(getSafeCallbackUrl("//evil.com")).toBe("/recipes");
      expect(getSafeCallbackUrl("/\\evil.com")).toBe("/recipes");
      expect(getSafeCallbackUrl(null)).toBe("/recipes");
    });
  });

  describe("Dynamic Client Registration (RFC 7591)", () => {
    it("registers a client with valid https/localhost redirect URIs", async () => {
      prismaMock.oAuthClient.create.mockImplementation(async ({ data }) => ({
        ...data,
        createdAt: now,
      }));

      const res = await registerOAuthClient({
        clientName: "Claude",
        redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.client.client_id.startsWith("dfc_")).toBe(true);
        expect(res.client.client_name).toBe("Claude");
        expect(res.client.token_endpoint_auth_method).toBe("none");
      }
    });

    it("rejects non-localhost http redirect URIs", async () => {
      const res = await registerOAuthClient({
        clientName: "Bad",
        redirectUris: ["http://attacker.test/callback"],
      });
      expect(res.ok).toBe(false);
    });
  });

  describe("validateAuthorizationRequest", () => {
    it("requires registered client, exact redirect_uri, response_type=code, and PKCE S256", async () => {
      prismaMock.oAuthClient.findUnique.mockResolvedValue({
        clientId: "dfc_1",
        clientName: "Claude",
        redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
      });

      const ok = await validateAuthorizationRequest({
        clientId: "dfc_1",
        redirectUri: "https://claude.ai/api/mcp/auth_callback",
        responseType: "code",
        codeChallenge: validChallenge,
        codeChallengeMethod: "S256",
        state: "xyz",
      });
      expect(ok.ok).toBe(true);

      const plainPkce = await validateAuthorizationRequest({
        clientId: "dfc_1",
        redirectUri: "https://claude.ai/api/mcp/auth_callback",
        responseType: "code",
        codeChallenge: validChallenge,
        codeChallengeMethod: "plain",
      });
      expect(plainPkce.ok).toBe(false);

      const wrongRedirect = await validateAuthorizationRequest({
        clientId: "dfc_1",
        redirectUri: "https://evil.test/cb",
        responseType: "code",
        codeChallenge: validChallenge,
        codeChallengeMethod: "S256",
      });
      expect(wrongRedirect.ok).toBe(false);
    });
  });

  describe("exchangeAuthorizationCode", () => {
    it("exchanges a valid single-use code with PKCE S256 and blocks replay", async () => {
      prismaMock.oAuthAuthCode.create.mockResolvedValue({});
      const rawCode = await createAuthorizationCode(
        {
          clientId: "dfc_1",
          userId: "user-a",
          redirectUri: "https://claude.ai/api/mcp/auth_callback",
          codeChallenge: validChallenge,
          scope: "mcp",
          resource: "https://www.dueforchette.it/api/mcp",
        },
        now
      );

      const storedCode = {
        id: "code-row-1",
        codeHash: hashSecret(rawCode),
        clientId: "dfc_1",
        userId: "user-a",
        redirectUri: "https://claude.ai/api/mcp/auth_callback",
        codeChallenge: validChallenge,
        scope: "mcp",
        resource: "https://www.dueforchette.it/api/mcp",
        expiresAt: new Date(now.getTime() + 300_000),
        usedAt: null,
        client: { clientName: "Claude" },
      };

      prismaMock.oAuthAuthCode.findUnique.mockResolvedValue(storedCode);
      prismaMock.oAuthAuthCode.updateMany.mockResolvedValueOnce({ count: 1 });
      prismaMock.apiToken.create.mockResolvedValue({});

      const first = await exchangeAuthorizationCode(
        {
          code: rawCode,
          clientId: "dfc_1",
          redirectUri: "https://claude.ai/api/mcp/auth_callback",
          codeVerifier: validVerifier,
          resource: "https://www.dueforchette.it/api/mcp",
        },
        now
      );

      expect(first.ok).toBe(true);
      if (first.ok) {
        expect(first.token.access_token.startsWith("dfo_")).toBe(true);
        expect(first.token.refresh_token.startsWith("dfr_")).toBe(true);
        expect(first.token.token_type).toBe("Bearer");
        expect(first.token.expires_in).toBe(3600);
      }

      // Replay attempt fails when atomic updateMany yields 0 rows
      prismaMock.oAuthAuthCode.updateMany.mockResolvedValueOnce({ count: 0 });
      const replay = await exchangeAuthorizationCode(
        {
          code: rawCode,
          clientId: "dfc_1",
          redirectUri: "https://claude.ai/api/mcp/auth_callback",
          codeVerifier: validVerifier,
        },
        now
      );
      expect(replay.ok).toBe(false);
      if (!replay.ok) {
        expect(replay.error).toBe("invalid_grant");
      }
    });

    it("rejects wrong PKCE verifier, expired code, or mismatched redirect_uri", async () => {
      const storedCode = {
        id: "code-row-2",
        codeHash: hashSecret("dfcode_abc"),
        clientId: "dfc_1",
        userId: "user-a",
        redirectUri: "https://claude.ai/api/mcp/auth_callback",
        codeChallenge: validChallenge,
        scope: "mcp",
        resource: null,
        expiresAt: new Date(now.getTime() + 60_000),
        usedAt: null,
        client: { clientName: "Claude" },
      };
      prismaMock.oAuthAuthCode.findUnique.mockResolvedValue(storedCode);

      const badVerifier = await exchangeAuthorizationCode(
        {
          code: "dfcode_abc",
          clientId: "dfc_1",
          redirectUri: "https://claude.ai/api/mcp/auth_callback",
          codeVerifier: "wrong-verifier-that-is-definitely-at-least-43-chars-long",
        },
        now
      );
      expect(badVerifier.ok).toBe(false);

      const badRedirect = await exchangeAuthorizationCode(
        {
          code: "dfcode_abc",
          clientId: "dfc_1",
          redirectUri: "https://other.test/cb",
          codeVerifier: validVerifier,
        },
        now
      );
      expect(badRedirect.ok).toBe(false);

      const expired = await exchangeAuthorizationCode(
        {
          code: "dfcode_abc",
          clientId: "dfc_1",
          redirectUri: "https://claude.ai/api/mcp/auth_callback",
          codeVerifier: validVerifier,
        },
        new Date(now.getTime() + 120_000)
      );
      expect(expired.ok).toBe(false);
    });
  });

  describe("exchangeRefreshToken (rotation)", () => {
    it("rotates refresh tokens atomically and rejects reused/revoked tokens", async () => {
      const oldRefresh = "dfr_old_refresh_token_1234567890";
      prismaMock.apiToken.findUnique.mockResolvedValueOnce({
        id: "tok-old",
        userId: "user-a",
        name: "Claude",
        kind: "oauth",
        clientId: "dfc_1",
        scopes: ["mcp"],
        revokedAt: null,
        refreshExpiresAt: new Date(now.getTime() + 86400_000),
        client: { clientName: "Claude" },
      });
      prismaMock.apiToken.updateMany.mockResolvedValueOnce({ count: 1 });
      prismaMock.apiToken.create.mockResolvedValueOnce({});

      const rotated = await exchangeRefreshToken(
        { refreshToken: oldRefresh, clientId: "dfc_1" },
        now
      );

      expect(rotated.ok).toBe(true);
      if (rotated.ok) {
        expect(rotated.token.refresh_token).not.toBe(oldRefresh);
        expect(rotated.token.access_token.startsWith("dfo_")).toBe(true);
      }
      expect(prismaMock.apiToken.updateMany).toHaveBeenCalledWith({
        where: { id: "tok-old", revokedAt: null },
        data: { revokedAt: now },
      });

      // Second use of the same old refresh token now sees revokedAt != null
      prismaMock.apiToken.findUnique.mockResolvedValueOnce({
        id: "tok-old",
        userId: "user-a",
        name: "Claude",
        kind: "oauth",
        clientId: "dfc_1",
        scopes: ["mcp"],
        revokedAt: now,
        refreshExpiresAt: new Date(now.getTime() + 86400_000),
        client: { clientName: "Claude" },
      });

      const replay = await exchangeRefreshToken(
        { refreshToken: oldRefresh, clientId: "dfc_1" },
        now
      );
      expect(replay.ok).toBe(false);
      if (!replay.ok) {
        expect(replay.error).toBe("invalid_grant");
      }
    });

    it("rejects refresh token used by a different client_id", async () => {
      prismaMock.apiToken.findUnique.mockResolvedValueOnce({
        id: "tok-old",
        userId: "user-a",
        name: "Claude",
        kind: "oauth",
        clientId: "dfc_1",
        scopes: ["mcp"],
        revokedAt: null,
        refreshExpiresAt: new Date(now.getTime() + 86400_000),
        client: { clientName: "Claude" },
      });

      const res = await exchangeRefreshToken(
        { refreshToken: "dfr_x", clientId: "dfc_other" },
        now
      );
      expect(res.ok).toBe(false);
    });
  });

  describe("OAuth HTTP routes & discovery metadata", () => {
    it("serves RFC 9728 and RFC 8414 metadata + CORS OPTIONS", async () => {
      const prReq = new Request(
        "https://www.dueforchette.it/.well-known/oauth-protected-resource"
      );
      const prRes = protectedResourceGet(prReq);
      expect(prRes.status).toBe(200);
      expect(prRes.headers.get("access-control-allow-origin")).toBe("*");
      const prJson = await prRes.json();
      expect(prJson.resource).toBe("https://www.dueforchette.it/api/mcp");
      expect(prJson.authorization_servers).toEqual([
        "https://www.dueforchette.it",
      ]);

      expect(protectedResourceOptions().status).toBe(200);

      const asReq = new Request(
        "https://www.dueforchette.it/.well-known/oauth-authorization-server"
      );
      const asRes = authServerGet(asReq);
      expect(asRes.status).toBe(200);
      const asJson = await asRes.json();
      expect(asJson.issuer).toBe("https://www.dueforchette.it");
      expect(asJson.authorization_endpoint).toBe(
        "https://www.dueforchette.it/oauth/authorize"
      );
      expect(asJson.token_endpoint).toBe(
        "https://www.dueforchette.it/api/oauth/token"
      );
      expect(asJson.registration_endpoint).toBe(
        "https://www.dueforchette.it/api/oauth/register"
      );
      expect(asJson.code_challenge_methods_supported).toEqual(["S256"]);

      expect(authServerOptions().status).toBe(200);
    });

    it("handles DCR POST and OPTIONS on /api/oauth/register", async () => {
      expect((await registerOptions()).status).toBe(204);

      prismaMock.oAuthClient.create.mockImplementation(async ({ data }) => ({
        ...data,
        createdAt: now,
      }));
      const res = await registerPost(
        new Request("https://www.dueforchette.it/api/oauth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            client_name: "Claude Mobile",
            redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
          }),
        })
      );
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.client_id).toMatch(/^dfc_/);
    });

    it("accepts both application/x-www-form-urlencoded and application/json on /api/oauth/token", async () => {
      expect((await tokenOptions()).status).toBe(204);

      // Form-urlencoded request
      prismaMock.apiToken.findUnique.mockResolvedValueOnce(null);
      const formRes = await tokenPost(
        new Request("https://www.dueforchette.it/api/oauth/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: "dfr_missing",
          }).toString(),
        })
      );
      expect(formRes.status).toBe(400);
      expect((await formRes.json()).error).toBe("invalid_grant");

      // JSON request
      prismaMock.apiToken.findUnique.mockResolvedValueOnce(null);
      const jsonRes = await tokenPost(
        new Request("https://www.dueforchette.it/api/oauth/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            grant_type: "refresh_token",
            refresh_token: "dfr_missing",
          }),
        })
      );
      expect(jsonRes.status).toBe(400);
      expect((await jsonRes.json()).error).toBe("invalid_grant");
    });
  });
});
