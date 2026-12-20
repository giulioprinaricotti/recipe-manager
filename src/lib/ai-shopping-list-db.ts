import type { Prisma } from "@/generated/prisma";
import { prisma } from "./prisma";
import type { AggregatableIngredient } from "./ingredient-aggregator";
import type { BringLanguage } from "./ingredient-translator";
import {
  buildBringShoppingList,
  type BringShoppingListItem,
} from "./bring-shopping-list";
import {
  computeShoppingIngredientsHash,
  generateAIShoppingList,
} from "./ai-shopping-list";
import {
  materializeCachedShoppingList,
  parseCachedShoppingEntries,
  type CachedShoppingEntry,
} from "./ai-shopping-list-types";

/**
 * Return valid cached AI entries if `existingHash` matches the current week's
 * raw ingredients; otherwise return null (cache miss / stale).
 */
export function getFreshCachedEntries(
  rawIngredients: AggregatableIngredient[],
  existingCache: unknown,
  existingHash: string | null | undefined
): CachedShoppingEntry[] | null {
  if (rawIngredients.length === 0) return [];
  const currentHash = computeShoppingIngredientsHash(rawIngredients);
  if (existingHash !== currentHash) return null;
  return parseCachedShoppingEntries(existingCache);
}

/**
 * Return cached AI shopping entries for a meal plan, generating and persisting
 * them via Haiku on cache miss/staleness. Returns null if AI is unavailable.
 */
export async function getOrGenerateMealPlanEntries(params: {
  mealPlanId: string;
  rawIngredients: AggregatableIngredient[];
  existingCache: unknown;
  existingHash: string | null | undefined;
}): Promise<CachedShoppingEntry[] | null> {
  const fresh = getFreshCachedEntries(
    params.rawIngredients,
    params.existingCache,
    params.existingHash
  );
  if (fresh) return fresh;

  const generated = await generateAIShoppingList(params.rawIngredients);
  if (!generated) return null;

  const currentHash = computeShoppingIngredientsHash(params.rawIngredients);
  try {
    await prisma.mealPlan.update({
      where: { id: params.mealPlanId },
      data: {
        shoppingListCache: generated as unknown as Prisma.InputJsonValue,
        shoppingListHash: currentHash,
      },
    });
  } catch (err) {
    console.error(`Failed to persist shoppingListCache for ${params.mealPlanId}:`, err);
  }

  return generated;
}

/**
 * Resolve the Bring! shopping list for a meal plan in `lang`, using the AI
 * cache when available and falling back seamlessly to the deterministic
 * pipeline if Haiku is unavailable.
 */
export async function resolveMealPlanShoppingList(params: {
  mealPlanId: string;
  rawIngredients: AggregatableIngredient[];
  existingCache: unknown;
  existingHash: string | null | undefined;
  lang: BringLanguage;
}): Promise<BringShoppingListItem[]> {
  const entries = await getOrGenerateMealPlanEntries(params);
  if (entries) {
    return materializeCachedShoppingList(entries, params.lang);
  }
  return buildBringShoppingList(params.rawIngredients, params.lang);
}

/**
 * Background helper intended for Next.js `after()` whenever a week's meal plan
 * changes, so opening "Add to Bring" later is an instant 0ms cache hit.
 */
export async function refreshMealPlanShoppingListCache(
  userId: string,
  weekStart: Date
): Promise<void> {
  try {
    const mealPlan = await prisma.mealPlan.findUnique({
      where: { userId_weekStart: { userId, weekStart } },
      include: {
        items: {
          include: {
            recipe: {
              include: {
                ingredients: { orderBy: { order: "asc" } },
              },
            },
          },
          orderBy: { order: "asc" },
        },
      },
    });
    if (!mealPlan) return;

    const rawIngredients = mealPlan.items.flatMap(
      (item) => item.recipe.ingredients
    );
    if (rawIngredients.length === 0) {
      await prisma.mealPlan.update({
        where: { id: mealPlan.id },
        data: { shoppingListCache: [], shoppingListHash: null },
      });
      return;
    }

    await getOrGenerateMealPlanEntries({
      mealPlanId: mealPlan.id,
      rawIngredients,
      existingCache: mealPlan.shoppingListCache,
      existingHash: mealPlan.shoppingListHash,
    });
  } catch (err) {
    console.error("Background shopping list cache refresh failed:", err);
  }
}
