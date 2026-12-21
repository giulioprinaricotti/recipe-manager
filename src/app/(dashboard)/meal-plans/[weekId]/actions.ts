"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fromWeekId } from "@/lib/weeks";
import {
  getOrGenerateMealPlanEntries,
  refreshMealPlanShoppingListCache,
} from "@/lib/ai-shopping-list-db";
import type { CachedShoppingEntry } from "@/lib/ai-shopping-list-types";
import { formatLastCooked } from "@/lib/meal-history";
import { getLastCookedMapForUser } from "@/lib/meal-history-db";
import {
  addRecipeToUserMealPlan,
  removeRecipeFromUserMealPlan,
  suggestWeekForUser,
  swapSuggestedRecipeForUser,
  type SuggestedRecipeDTO,
} from "@/lib/meal-plan-service";

export type { SuggestedRecipeDTO };

export interface PickerRecipe {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  tags: string[];
  ingredients: string[];
  searchIndex: string | null;
  proteinType: string | null;
  dishCategory: string | null;
  lastCookedLabel: string;
  alreadyAdded: boolean;
}

export async function addRecipeToMealPlan(
  weekId: string,
  recipeId: string
): Promise<{ success: true } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const result = await addRecipeToUserMealPlan(session.user.id, weekId, recipeId);
  if ("error" in result) {
    return result;
  }

  const userId = session.user.id;
  after(() => refreshMealPlanShoppingListCache(userId, result.weekStart));

  revalidatePath(`/meal-plans/${weekId}`);
  revalidatePath("/meal-plans");

  return { success: true };
}

export async function removeRecipeFromMealPlan(
  weekId: string,
  recipeId: string
): Promise<{ success: true } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const result = await removeRecipeFromUserMealPlan(
    session.user.id,
    weekId,
    recipeId
  );
  if ("error" in result) {
    return result;
  }

  const userId = session.user.id;
  after(() => refreshMealPlanShoppingListCache(userId, result.weekStart));

  revalidatePath(`/meal-plans/${weekId}`);
  revalidatePath("/meal-plans");

  return { success: true };
}

export async function getRecipesForPicker(
  weekId: string
): Promise<{ recipes: PickerRecipe[] }> {
  const session = await auth();
  if (!session?.user?.id) return { recipes: [] };

  const userId = session.user.id;
  const weekStart = fromWeekId(weekId);
  const now = new Date();

  const [recipes, mealPlan, lastCookedMap] = await Promise.all([
    prisma.recipe.findMany({
      where: { userId },
      select: {
        id: true,
        title: true,
        description: true,
        imageUrl: true,
        tags: true,
        searchIndex: true,
        proteinType: true,
        dishCategory: true,
        ingredients: {
          orderBy: { order: "asc" },
          select: { name: true },
        },
      },
      orderBy: { title: "asc" },
    }),
    prisma.mealPlan.findUnique({
      where: {
        userId_weekStart: { userId, weekStart },
      },
      select: { items: { select: { recipeId: true } } },
    }),
    getLastCookedMapForUser(userId, now),
  ]);

  const addedIds = new Set(mealPlan?.items.map((i) => i.recipeId) ?? []);

  return {
    recipes: recipes.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      imageUrl: r.imageUrl,
      tags: r.tags,
      ingredients: r.ingredients.map((i) => i.name),
      searchIndex: r.searchIndex,
      proteinType: r.proteinType,
      dishCategory: r.dishCategory,
      lastCookedLabel: formatLastCooked(lastCookedMap.get(r.id) ?? null, now),
      alreadyAdded: addedIds.has(r.id),
    })),
  };
}

export async function suggestWeekAction(
  weekId: string,
  options?: {
    count?: number;
    maxMeat?: number | null;
    maxIntense?: number | null;
    excludeIds?: string[];
  }
): Promise<
  | { recipes: SuggestedRecipeDTO[]; totalCatalogCount: number }
  | { error: string }
> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const result = await suggestWeekForUser(session.user.id, weekId, options);
  if ("error" in result) {
    return result;
  }

  return {
    recipes: result.recipes,
    totalCatalogCount: result.totalCatalogCount,
  };
}

export async function swapSuggestedRecipeAction(
  weekId: string,
  params: {
    pinnedIds: string[];
    excludeIds: string[];
    maxMeat?: number | null;
    maxIntense?: number | null;
  }
): Promise<{ recipe: SuggestedRecipeDTO | null } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  return swapSuggestedRecipeForUser(session.user.id, weekId, params);
}

export async function confirmSuggestedWeekAction(
  weekId: string,
  recipeIds: string[]
): Promise<{ success: true } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const uniqueIds = Array.from(new Set(recipeIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { error: "No recipes selected" };
  }

  const userId = session.user.id;
  const weekStart = fromWeekId(weekId);

  const owned = await prisma.recipe.findMany({
    where: { userId, id: { in: uniqueIds } },
    select: { id: true },
  });
  const ownedSet = new Set(owned.map((r) => r.id));
  const validIds = uniqueIds.filter((id) => ownedSet.has(id));
  if (validIds.length === 0) {
    return { error: "No valid recipes found" };
  }

  const mealPlan = await prisma.mealPlan.upsert({
    where: { userId_weekStart: { userId, weekStart } },
    create: { userId, weekStart },
    update: {},
    include: {
      items: {
        select: { recipeId: true, order: true },
        orderBy: { order: "desc" },
      },
    },
  });

  const existingIds = new Set(mealPlan.items.map((i) => i.recipeId));
  let nextOrder = (mealPlan.items[0]?.order ?? -1) + 1;

  const toCreate = validIds
    .filter((id) => !existingIds.has(id))
    .map((recipeId) => ({
      mealPlanId: mealPlan.id,
      recipeId,
      order: nextOrder++,
    }));

  if (toCreate.length > 0) {
    await prisma.mealPlanItem.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
  }

  after(() => refreshMealPlanShoppingListCache(userId, weekStart));

  revalidatePath(`/meal-plans/${weekId}`);
  revalidatePath("/meal-plans");

  return { success: true };
}

export async function getWeekShoppingListAction(
  weekId: string
): Promise<{ entries: CachedShoppingEntry[] | null } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const weekStart = fromWeekId(weekId);
  const mealPlan = await prisma.mealPlan.findUnique({
    where: {
      userId_weekStart: { userId: session.user.id, weekStart },
    },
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

  if (!mealPlan) {
    return { entries: [] };
  }

  const rawIngredients = mealPlan.items.flatMap(
    (item) => item.recipe.ingredients
  );
  const entries = await getOrGenerateMealPlanEntries({
    mealPlanId: mealPlan.id,
    rawIngredients,
    existingCache: mealPlan.shoppingListCache,
    existingHash: mealPlan.shoppingListHash,
  });

  return { entries };
}
