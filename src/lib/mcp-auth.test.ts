import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  apiToken: {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    findMany: vi.fn(),
  },
}));

vi.mock("./prisma", () => ({
  prisma: prismaMock,
}));

import {
  PERSONAL_TOKEN_PREFIX,
  createPersonalApiToken,
  hashSecret,
  requireAuthenticatedUserId,
  revokeUserApiToken,
  verifyBearerToken,
} from "./mcp-auth";

describe("mcp-auth", () => {
  const now = new Date("2026-12-20T12:00:00.000Z");

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.apiToken.update.mockResolvedValue({});
  });

  describe("createPersonalApiToken", () => {
    it("generates a df_ token, stores only its SHA-256 hash, and returns the raw token once", async () => {
      prismaMock.apiToken.create.mockImplementation(async ({ data }) => ({
        id: "tok-1",
        name: data.name,
        tokenPrefix: data.tokenPrefix,
        createdAt: now,
      }));

      const created = await createPersonalApiToken("user-a", "  MacBook Claude  ");

      expect(created.token.startsWith(PERSONAL_TOKEN_PREFIX)).toBe(true);
      expect(created.token.length).toBeGreaterThan(32);
      expect(created.name).toBe("MacBook Claude");
      expect(created.tokenPrefix).toBe(created.token.slice(0, 12));

      const savedData = prismaMock.apiToken.create.mock.calls[0][0].data;
      expect(savedData.userId).toBe("user-a");
      expect(savedData.kind).toBe("personal");
      expect(savedData.tokenHash).toBe(hashSecret(created.token));
      expect(savedData.tokenHash).not.toBe(created.token);
    });

    it("rejects empty or overly long names", async () => {
      await expect(createPersonalApiToken("user-a", "   ")).rejects.toThrow(
        /required/i
      );
      await expect(
        createPersonalApiToken("user-a", "a".repeat(81))
      ).rejects.toThrow(/80/);
    });
  });

  describe("verifyBearerToken", () => {
    it("authenticates a valid personal token and updates lastUsedAt", async () => {
      const rawToken = "df_valid_personal_token_example_1234567890";
      prismaMock.apiToken.findUnique.mockResolvedValue({
        id: "tok-1",
        userId: "user-a",
        kind: "personal",
        clientId: null,
        scopes: ["mcp"],
        expiresAt: null,
        revokedAt: null,
      });

      const authInfo = await verifyBearerToken(rawToken, now);

      expect(prismaMock.apiToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: hashSecret(rawToken) },
        select: expect.any(Object),
      });
      expect(authInfo).toBeDefined();
      expect(authInfo?.clientId).toBe("personal-token");
      expect(authInfo?.extra).toEqual({
        userId: "user-a",
        tokenId: "tok-1",
        tokenKind: "personal",
      });
      expect(prismaMock.apiToken.update).toHaveBeenCalledWith({
        where: { id: "tok-1" },
        data: { lastUsedAt: now },
      });
    });

    it("authenticates a valid non-expired OAuth access token", async () => {
      const rawToken = "dfo_valid_oauth_token_1234567890";
      const future = new Date(now.getTime() + 3600 * 1000);
      prismaMock.apiToken.findUnique.mockResolvedValue({
        id: "tok-oauth",
        userId: "user-b",
        kind: "oauth",
        clientId: "dfc_claude",
        scopes: ["mcp"],
        expiresAt: future,
        revokedAt: null,
      });

      const authInfo = await verifyBearerToken(rawToken, now);

      expect(authInfo?.clientId).toBe("dfc_claude");
      expect(authInfo?.expiresAt).toBe(Math.floor(future.getTime() / 1000));
      expect(authInfo?.extra?.userId).toBe("user-b");
    });

    it("rejects missing, unknown, revoked, or expired tokens", async () => {
      expect(await verifyBearerToken(undefined, now)).toBeUndefined();
      expect(await verifyBearerToken("   ", now)).toBeUndefined();

      prismaMock.apiToken.findUnique.mockResolvedValueOnce(null);
      expect(await verifyBearerToken("df_unknown", now)).toBeUndefined();

      prismaMock.apiToken.findUnique.mockResolvedValueOnce({
        id: "tok-revoked",
        userId: "user-a",
        kind: "personal",
        clientId: null,
        scopes: ["mcp"],
        expiresAt: null,
        revokedAt: new Date(now.getTime() - 1000),
      });
      expect(await verifyBearerToken("df_revoked", now)).toBeUndefined();

      prismaMock.apiToken.findUnique.mockResolvedValueOnce({
        id: "tok-expired",
        userId: "user-a",
        kind: "oauth",
        clientId: "dfc_claude",
        scopes: ["mcp"],
        expiresAt: new Date(now.getTime() - 1),
        revokedAt: null,
      });
      expect(await verifyBearerToken("dfo_expired", now)).toBeUndefined();
    });
  });

  describe("revokeUserApiToken", () => {
    it("scopes revocation strictly to the owning userId", async () => {
      prismaMock.apiToken.updateMany.mockResolvedValueOnce({ count: 1 });
      expect(await revokeUserApiToken("user-a", "tok-1", now)).toBe(true);
      expect(prismaMock.apiToken.updateMany).toHaveBeenCalledWith({
        where: { id: "tok-1", userId: "user-a", revokedAt: null },
        data: { revokedAt: now },
      });

      prismaMock.apiToken.updateMany.mockResolvedValueOnce({ count: 0 });
      expect(await revokeUserApiToken("user-b", "tok-1", now)).toBe(false);
    });
  });

  describe("requireAuthenticatedUserId", () => {
    it("extracts userId from verified AuthInfo and throws when absent", () => {
      expect(
        requireAuthenticatedUserId({
          token: "df_x",
          clientId: "personal-token",
          scopes: ["mcp"],
          extra: { userId: "user-a" },
        })
      ).toBe("user-a");

      expect(() => requireAuthenticatedUserId(undefined)).toThrow(/Unauthorized/);
      expect(() =>
        requireAuthenticatedUserId({
          token: "df_x",
          clientId: "personal-token",
          scopes: ["mcp"],
        })
      ).toThrow(/Unauthorized/);
    });
  });
});
