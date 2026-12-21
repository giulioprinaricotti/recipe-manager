"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Plug, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createPersonalTokenAction, revokeTokenAction } from "./actions";

export interface SerializedTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  clientName: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

interface SettingsClientProps {
  initialPersonalTokens: SerializedTokenItem[];
  initialOAuthConnections: SerializedTokenItem[];
  mcpEndpointUrl: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function SettingsClient({
  initialPersonalTokens,
  initialOAuthConnections,
  mcpEndpointUrl,
}: SettingsClientProps) {
  const [personalTokens, setPersonalTokens] = useState(initialPersonalTokens);
  const [oauthConnections, setOAuthConnections] = useState(
    initialOAuthConnections
  );
  const [tokenName, setTokenName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<{
    name: string;
    token: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCopy(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsCreating(true);

    const result = await createPersonalTokenAction(tokenName);
    setIsCreating(false);

    if ("error" in result) {
      setError(result.error);
      return;
    }

    setNewlyCreatedToken({ name: result.name, token: result.token });
    setPersonalTokens((prev) => [
      {
        id: result.id,
        name: result.name,
        tokenPrefix: result.tokenPrefix,
        clientName: null,
        createdAt: result.createdAt,
        lastUsedAt: null,
      },
      ...prev,
    ]);
    setTokenName("");
  }

  async function handleRevoke(tokenId: string, kind: "personal" | "oauth") {
    setError(null);
    setRevokingId(tokenId);
    const result = await revokeTokenAction(tokenId);
    setRevokingId(null);

    if ("error" in result) {
      setError(result.error);
      return;
    }

    if (kind === "personal") {
      setPersonalTokens((prev) => prev.filter((t) => t.id !== tokenId));
    } else {
      setOAuthConnections((prev) => prev.filter((t) => t.id !== tokenId));
    }
  }

  const claudeCodeCommand = `claude mcp add --transport http dueforchette ${mcpEndpointUrl} --header "Authorization: Bearer df_YOUR_TOKEN"`;
  const desktopConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        dueforchette: {
          type: "http",
          url: mcpEndpointUrl,
          headers: {
            Authorization: "Bearer df_YOUR_TOKEN",
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings &amp; Claude (MCP)</h1>
        <p className="text-sm text-muted-foreground">
          Connect Claude or T3 Code to your dueforchette recipes and weekly meal
          plans.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Personal Access Tokens */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <KeyRound className="size-4" />
            Personal Access Tokens
          </CardTitle>
          <CardDescription>
            Use a personal <code className="font-mono">df_...</code> Bearer
            token for Claude Desktop, Claude Code, or T3 Code. Each token is
            shown only once when created.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleCreateToken}
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
          >
            <div className="flex-1 grid gap-1.5">
              <Label htmlFor="token-name">Token name</Label>
              <Input
                id="token-name"
                placeholder="e.g. MacBook Claude Desktop"
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                maxLength={80}
                required
              />
            </div>
            <Button type="submit" disabled={isCreating || !tokenName.trim()}>
              {isCreating ? "Generating..." : "Generate Token"}
            </Button>
          </form>

          {newlyCreatedToken && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-4 space-y-2 dark:border-amber-700 dark:bg-amber-950/30">
              <p className="text-sm font-medium">
                Token &ldquo;{newlyCreatedToken.name}&rdquo; created — copy it
                now. You will not be able to see it again.
              </p>
              <div className="flex gap-2">
                <Input
                  value={newlyCreatedToken.token}
                  readOnly
                  className="font-mono text-xs bg-background"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={() =>
                    handleCopy("new-token", newlyCreatedToken.token)
                  }
                >
                  {copiedKey === "new-token" ? (
                    <>
                      <Check className="mr-1.5 size-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1.5 size-3.5" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {personalTokens.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active personal tokens yet.
            </p>
          ) : (
            <div className="divide-y rounded-md border">
              {personalTokens.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-4 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">{t.name}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{t.tokenPrefix}…</span> ·
                      Created {formatDate(t.createdAt)} · Last used{" "}
                      {formatDate(t.lastUsedAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={revokingId === t.id}
                    onClick={() => handleRevoke(t.id, "personal")}
                  >
                    <Trash2 className="mr-1.5 size-3.5" />
                    {revokingId === t.id ? "Revoking..." : "Revoke"}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Connected OAuth Apps */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Plug className="size-4" />
            Connected Apps (OAuth)
          </CardTitle>
          <CardDescription>
            Apps authorized via OAuth 2.1 (such as claude.ai web and the Claude
            iOS/Android app). Revoking disconnects them immediately.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {oauthConnections.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No connected OAuth apps yet.
            </p>
          ) : (
            <div className="divide-y rounded-md border">
              {oauthConnections.map((conn) => (
                <div
                  key={conn.id}
                  className="flex items-center justify-between gap-4 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {conn.clientName || conn.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Connected {formatDate(conn.createdAt)} · Last used{" "}
                      {formatDate(conn.lastUsedAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={revokingId === conn.id}
                    onClick={() => handleRevoke(conn.id, "oauth")}
                  >
                    <Trash2 className="mr-1.5 size-3.5" />
                    {revokingId === conn.id ? "Revoking..." : "Revoke"}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick Connect Instructions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Quick Setup</CardTitle>
          <CardDescription>
            MCP server URL:{" "}
            <code className="font-mono text-foreground">{mcpEndpointUrl}</code>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 text-sm">
          <div className="space-y-1.5">
            <h3 className="font-medium">claude.ai (Web &amp; Mobile App)</h3>
            <p className="text-muted-foreground">
              Open <span className="font-medium text-foreground">Settings → Connectors → Add custom connector</span>, paste the server URL below, and click <span className="font-medium text-foreground">Connect</span> to sign in with OAuth — no manual token needed.
            </p>
            <div className="flex gap-2">
              <Input
                value={mcpEndpointUrl}
                readOnly
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => handleCopy("mcp-url", mcpEndpointUrl)}
              >
                {copiedKey === "mcp-url" ? "Copied" : "Copy URL"}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-medium">Claude Code (CLI)</h3>
            <div className="flex items-start gap-2">
              <pre className="flex-1 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">
                {claudeCodeCommand}
              </pre>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => handleCopy("cli", claudeCodeCommand)}
              >
                {copiedKey === "cli" ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-medium">Claude Desktop &amp; T3 Code</h3>
            <p className="text-muted-foreground">
              Add a Streamable HTTP MCP server pointing to{" "}
              <code className="font-mono text-foreground">{mcpEndpointUrl}</code>{" "}
              with your personal Bearer token:
            </p>
            <div className="flex items-start gap-2">
              <pre className="flex-1 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">
                {desktopConfigSnippet}
              </pre>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => handleCopy("json", desktopConfigSnippet)}
              >
                {copiedKey === "json" ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
