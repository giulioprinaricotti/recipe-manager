import { NextResponse } from "next/server";
import { OAUTH_CORS_HEADERS, registerOAuthClient } from "@/lib/oauth";

const RESPONSE_HEADERS = {
  ...OAUTH_CORS_HEADERS,
  "Cache-Control": "no-store",
};

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        error: "invalid_client_metadata",
        error_description: "Request body must be valid JSON",
      },
      { status: 400, headers: RESPONSE_HEADERS }
    );
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      {
        error: "invalid_client_metadata",
        error_description: "Request body must be a JSON object",
      },
      { status: 400, headers: RESPONSE_HEADERS }
    );
  }

  const record = body as Record<string, unknown>;
  const clientName =
    typeof record.client_name === "string" ? record.client_name : undefined;
  const redirectUris = Array.isArray(record.redirect_uris)
    ? record.redirect_uris.filter((u): u is string => typeof u === "string")
    : [];

  const result = await registerOAuthClient({
    clientName,
    redirectUris,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        error_description: result.errorDescription,
      },
      { status: 400, headers: RESPONSE_HEADERS }
    );
  }

  return NextResponse.json(result.client, {
    status: 201,
    headers: RESPONSE_HEADERS,
  });
}
