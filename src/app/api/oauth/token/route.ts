import { NextResponse } from "next/server";
import {
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  OAUTH_CORS_HEADERS,
} from "@/lib/oauth";

const RESPONSE_HEADERS = {
  ...OAUTH_CORS_HEADERS,
  "Cache-Control": "no-store",
  Pragma: "no-cache",
};

function parseBasicAuthClientId(req: Request): string | undefined {
  const header = req.headers.get("authorization");
  if (!header || !header.toLowerCase().startsWith("basic ")) return undefined;
  try {
    const decoded = Buffer.from(header.slice(6).trim(), "base64").toString(
      "utf8"
    );
    const sep = decoded.indexOf(":");
    if (sep <= 0) return undefined;
    return decodeURIComponent(decoded.slice(0, sep));
  } catch {
    return undefined;
  }
}

async function parseTokenRequestBody(
  req: Request
): Promise<Record<string, string> | null> {
  const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
  const raw = await req.text();
  if (!raw.trim()) return {};

  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return null;
      }
      const result: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === "string") result[k] = v;
      }
      return result;
    } catch {
      return null;
    }
  }

  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    !contentType
  ) {
    // Try URL-encoded form first; fall back to JSON if payload starts with `{`.
    if (!contentType && raw.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const result: Record<string, string> = {};
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof v === "string") result[k] = v;
          }
          return result;
        }
      } catch {
        return null;
      }
    }
    const params = new URLSearchParams(raw);
    const result: Record<string, string> = {};
    for (const [k, v] of params.entries()) {
      result[k] = v;
    }
    return result;
  }

  return null;
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}

export async function POST(req: Request): Promise<Response> {
  const body = await parseTokenRequestBody(req);
  if (!body) {
    return NextResponse.json(
      {
        error: "invalid_request",
        error_description:
          "Body must be application/x-www-form-urlencoded or application/json",
      },
      { status: 400, headers: RESPONSE_HEADERS }
    );
  }

  const grantType = body.grant_type;
  const clientId = body.client_id ?? parseBasicAuthClientId(req);

  if (grantType === "authorization_code") {
    const result = await exchangeAuthorizationCode({
      code: body.code,
      clientId,
      redirectUri: body.redirect_uri,
      codeVerifier: body.code_verifier,
      resource: body.resource,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, error_description: result.errorDescription },
        { status: result.status, headers: RESPONSE_HEADERS }
      );
    }

    return NextResponse.json(result.token, {
      status: 200,
      headers: RESPONSE_HEADERS,
    });
  }

  if (grantType === "refresh_token") {
    const result = await exchangeRefreshToken({
      refreshToken: body.refresh_token,
      clientId,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, error_description: result.errorDescription },
        { status: result.status, headers: RESPONSE_HEADERS }
      );
    }

    return NextResponse.json(result.token, {
      status: 200,
      headers: RESPONSE_HEADERS,
    });
  }

  return NextResponse.json(
    {
      error: "unsupported_grant_type",
      error_description:
        "Supported grant types are authorization_code and refresh_token",
    },
    { status: 400, headers: RESPONSE_HEADERS }
  );
}
