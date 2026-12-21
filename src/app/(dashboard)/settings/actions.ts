"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import {
  createPersonalApiToken,
  revokeUserApiToken,
} from "@/lib/mcp-auth";

export async function createPersonalTokenAction(name: string): Promise<
  | {
      id: string;
      name: string;
      token: string;
      tokenPrefix: string;
      createdAt: string;
    }
  | { error: string }
> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  try {
    const created = await createPersonalApiToken(session.user.id, name);
    revalidatePath("/settings");
    return {
      id: created.id,
      name: created.name,
      token: created.token,
      tokenPrefix: created.tokenPrefix,
      createdAt: created.createdAt.toISOString(),
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to create token",
    };
  }
}

export async function revokeTokenAction(
  tokenId: string
): Promise<{ success: true } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const revoked = await revokeUserApiToken(session.user.id, tokenId);
  if (!revoked) {
    return { error: "Token not found or already revoked" };
  }

  revalidatePath("/settings");
  return { success: true };
}
