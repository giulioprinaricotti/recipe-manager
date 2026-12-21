import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  createAuthorizationCode,
  validateAuthorizationRequest,
} from "@/lib/oauth";

function strField(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  return typeof value === "string" ? value : null;
}

export async function POST(req: Request): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const formData = await req.formData();
  const decision = strField(formData, "decision");

  const validation = await validateAuthorizationRequest({
    clientId: strField(formData, "client_id"),
    redirectUri: strField(formData, "redirect_uri"),
    responseType: strField(formData, "response_type"),
    codeChallenge: strField(formData, "code_challenge"),
    codeChallengeMethod: strField(formData, "code_challenge_method"),
    scope: strField(formData, "scope"),
    state: strField(formData, "state"),
    resource: strField(formData, "resource"),
  });

  if (!validation.ok) {
    return NextResponse.json(
      {
        error: validation.error,
        error_description: validation.errorDescription,
      },
      { status: 400 }
    );
  }

  const { request } = validation;
  const redirectTarget = new URL(request.redirectUri);

  if (decision !== "approve") {
    redirectTarget.searchParams.set("error", "access_denied");
    redirectTarget.searchParams.set(
      "error_description",
      "The user denied the authorization request"
    );
    if (request.state) {
      redirectTarget.searchParams.set("state", request.state);
    }
    return NextResponse.redirect(redirectTarget, 303);
  }

  const code = await createAuthorizationCode({
    clientId: request.clientId,
    userId: session.user.id,
    redirectUri: request.redirectUri,
    codeChallenge: request.codeChallenge,
    scope: request.scope,
    resource: request.resource,
  });

  redirectTarget.searchParams.set("code", code);
  if (request.state) {
    redirectTarget.searchParams.set("state", request.state);
  }

  return NextResponse.redirect(redirectTarget, 303);
}
