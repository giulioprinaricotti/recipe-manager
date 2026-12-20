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
  inferProteinTypeHeuristic,
  isProteinType,
  type ProteinType,
} from "@/lib/recipe-enrichment";
import {
  suggestReplacement,
  suggestWeek,
  type SuggestCandidate,
} from "@/lib/suggest-week";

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

export interface SuggestedRecipeDTO {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  prepTime: number | null;
  cookTime: number | null;
  servings: number | null;
  tags: string[];
  proteinType: ProteinType;
  lastCookedLabel: string;
}

export async function addRecipeToMealPlan(
  weekId: string,
  recipeId: string
): Promise<{ success: true } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const weekStart = fromWeekId(weekId);

  const recipe = await prisma.recipe.findUnique({
    where: { id: recipeId, userId: session.user.id },
    select: { id: true },
  });
  if (!recipe) {
    return { error: "Recipe not found" };
  }

  const mealPlan = await prisma.mealPlan.upsert({
    where: {
      userId_weekStart: { userId: session.user.id, weekStart },
    },
    create: { userId: session.user.id, weekStart },
    update: {},
  });

  const lastItem = await prisma.mealPlanItem.findFirst({
    where: { mealPlanId: mealPlan.id },
    orderBy: { order: "desc" },
    select: { order: true },
  });

  try {
    await prisma.mealPlanItem.create({
      data: {
        mealPlanId: mealPlan.id,
        recipeId,
        order: (lastItem?.order ?? -1) + 1,
      },
    });
  } catch {
    return { error: "Recipe already in this week's plan" };
  }

  const userId = session.user.id;
  after(() => refreshMealPlanShoppingListCache(userId, weekStart));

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

  const weekStart = fromWeekId(weekId);

  const mealPlan = await prisma.mealPlan.findUnique({
    where: {
      userId_weekStart: { userId: session.user.id, weekStart },
    },
    select: { id: true },
  });
  if (!mealPlan) {
    return { error: "Meal plan not found" };
  }

  await prisma.mealPlanItem.deleteMany({
    where: { mealPlanId: mealPlan.id, recipeId },
  });

  const userId = session.user.id;
  after(() => refreshMealPlanShoppingListCache(userId, weekStart));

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

async function loadSuggestionContext(userId: string) {
  const now = new Date();
  const [recipes, favourites, lastCookedMap] = await Promise.all([
    prisma.recipe.findMany({
      where: { userId },
      select: {
        id: true,
        title: true,
        description: true,
        imageUrl: true,
        prepTime: true,
        cookTime: true,
        servings: true,
        tags: true,
        proteinType: true,
        dishCategory: true,
        ingredients: {
          orderBy: { order: "asc" },
          select: { name: true },
        },
      },
    }),
    prisma.favourite.findMany({
      where: { userId },
      select: { recipeId: true },
    }),
    getLastCookedMapForUser(userId, now),
  ]);

  const favouriteIds = new Set(favourites.map((f) => f.recipeId));
  const dtoById = new Map<string, SuggestedRecipeDTO>();
  const candidates: SuggestCandidate[] = [];

  for (const r of recipes) {
    const ingredientNames = r.ingredients.map((i) => i.name);
    const proteinType: ProteinType = isProteinType(r.proteinType)
      ? r.proteinType
      : inferProteinTypeHeuristic(r.tags, ingredientNames, r.title);
    const lastCooked = lastCookedMap.get(r.id) ?? null;

    candidates.push({
      id: r.id,
      title: r.title,
      tags: r.tags,
      ingredients: ingredientNames,
      prepTime: r.prepTime,
      cookTime: r.cookTime,
      proteinType,
      dishCategory: r.dishCategory,
      lastCooked,
      isFavourite: favouriteIds.has(r.id),
    });

    dtoById.set(r.id, {
      id: r.id,
      title: r.title,
      description: r.description,
      imageUrl: r.imageUrl,
      prepTime: r.prepTime,
      cookTime: r.cookTime,
      servings: r.servings,
      tags: r.tags,
      proteinType,
      lastCookedLabel: formatLastCooked(lastCooked, now),
    });
  }

  return { candidates, dtoById };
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

  const weekStart = fromWeekId(weekId);
  const { candidates, dtoById } = await loadSuggestionContext(session.user.id);

  const count = Math.min(Math.max(options?.count ?? 4, 1), 7);
  const maxMeat = options?.maxMeat === undefined ? 1 : options.maxMeat;
  const maxIntense = options?.maxIntense === undefined ? 1 : options.maxIntense;

  const chosen = suggestWeek(candidates, {
    weekStart,
    count,
    maxMeat,
    maxIntense,
    excludeIds: options?.excludeIds,
  });

  return {
    recipes: chosen
      .map((c) => dtoById.get(c.id))
      .filter((r): r is SuggestedRecipeDTO => Boolean(r)),
    totalCatalogCount: candidates.length,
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

  const weekStart = fromWeekId(weekId);
  const { candidates, dtoById } = await loadSuggestionContext(session.user.id);

  const pinnedSet = new Set(params.pinnedIds);
  const pinned = candidates.filter((c) => pinnedSet.has(c.id));

  const replacement = suggestReplacement(candidates, {
    weekStart,
    pinned,
    excludeIds: params.excludeIds,
    maxMeat: params.maxMeat === undefined ? 1 : params.maxMeat,
    maxIntense: params.maxIntense === undefined ? 1 : params.maxIntense,
  });

  return {
    recipe: replacement ? (dtoById.get(replacement.id) ?? null) : null,
  };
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
