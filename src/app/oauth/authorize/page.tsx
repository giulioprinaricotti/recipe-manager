import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { validateAuthorizationRequest } from "@/lib/oauth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function firstParam(
  params: SearchParamsRecord,
  key: string
): string | undefined {
  const val = params[key];
  return Array.isArray(val) ? val[0] : val;
}

export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const params = await searchParams;
  const session = await auth();

  if (!session?.user?.id) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") {
        query.set(key, value);
      } else if (Array.isArray(value) && value[0]) {
        query.set(key, value[0]);
      }
    }
    const qs = query.toString();
    const callbackUrl = qs ? `/oauth/authorize?${qs}` : "/oauth/authorize";
    redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  }

  const validation = await validateAuthorizationRequest({
    clientId: firstParam(params, "client_id"),
    redirectUri: firstParam(params, "redirect_uri"),
    responseType: firstParam(params, "response_type"),
    codeChallenge: firstParam(params, "code_challenge"),
    codeChallengeMethod: firstParam(params, "code_challenge_method"),
    scope: firstParam(params, "scope"),
    state: firstParam(params, "state"),
    resource: firstParam(params, "resource"),
  });

  if (!validation.ok) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Invalid Authorization Request</CardTitle>
            <CardDescription>{validation.error}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {validation.errorDescription}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { request } = validation;
  const redirectHost = new URL(request.redirectUri).host;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Authorize {request.clientName}</CardTitle>
          <CardDescription>
            Signed in as{" "}
            <span className="font-medium text-foreground">
              {session.user.email}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              {request.clientName}
            </span>{" "}
            is requesting access to your dueforchette account via MCP.
          </p>
          <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-1.5">
            <p className="font-medium text-foreground">This app will be able to:</p>
            <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
              <li>
                Search and read your recipes, meal plans, shopping lists, and
                cooking history
              </li>
              <li>
                Create or import new recipes, update tags, and add or remove
                recipes in weekly meal plans
              </li>
            </ul>
            <p className="pt-1 text-xs text-muted-foreground">
              It cannot delete recipes from your catalog or access any other
              user&apos;s data. You can revoke access anytime from Settings.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            You will be redirected to{" "}
            <span className="font-mono text-foreground">{redirectHost}</span>.
          </p>
        </CardContent>
        <CardFooter>
          <form
            method="POST"
            action="/api/oauth/authorize"
            className="flex w-full gap-3"
          >
            <input type="hidden" name="client_id" value={request.clientId} />
            <input
              type="hidden"
              name="redirect_uri"
              value={request.redirectUri}
            />
            <input type="hidden" name="response_type" value="code" />
            <input
              type="hidden"
              name="code_challenge"
              value={request.codeChallenge}
            />
            <input type="hidden" name="code_challenge_method" value="S256" />
            <input type="hidden" name="scope" value={request.scope} />
            {request.state && (
              <input type="hidden" name="state" value={request.state} />
            )}
            {request.resource && (
              <input type="hidden" name="resource" value={request.resource} />
            )}
            <Button
              type="submit"
              name="decision"
              value="deny"
              variant="outline"
              className="flex-1"
            >
              Deny
            </Button>
            <Button
              type="submit"
              name="decision"
              value="approve"
              className="flex-1"
            >
              Approve
            </Button>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}
