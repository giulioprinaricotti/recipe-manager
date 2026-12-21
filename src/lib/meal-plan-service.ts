import { prisma } from "./prisma";
import { resolveMealPlanShoppingList } from "./ai-shopping-list-db";
import type { BringLanguage } from "./ingredient-translator";
import {
  formatLastCooked,
  getSeasonForDate,
  type SeasonSlug,
} from "./meal-history";
import { getLastCookedMapForUser } from "./meal-history-db";
import {
  formatTotalMinutes,
  getRecipeTotalMinutes,
  INTENSE_PREP_MINUTES,
  INTENSE_TOTAL_MINUTES,
  isIntenseRecipe,
  MAX_RECOMMENDED_INTENSE_PER_WEEK,
  summarizeWeekEffort,
  type WeekEffortSummary,
} from "./recipe-effort";
import {
  inferProteinTypeHeuristic,
  isProteinType,
  type ProteinType,
} from "./recipe-enrichment";
import {
  computeOverdueIngredients,
  type OverdueIngredient,
} from "./star-ingredients";
import {
  suggestReplacement,
  suggestWeek,
  type SuggestCandidate,
} from "./suggest-week";
import {
  formatWeekLabel,
  fromWeekId,
  generateWeekRange,
  getWeekStart,
  toWeekId,
} from "./weeks";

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

export async function addRecipeToUserMealPlan(
  userId: string,
  weekId: string,
  recipeId: string
): Promise<
  | { success: true; weekId: string; weekStart: Date; recipeId: string; recipeTitle: string }
  | { error: string }
> {
  let weekStart: Date;
  try {
    weekStart = fromWeekId(weekId);
  } catch {
    return { error: `Invalid weekId "${weekId}". Expected format YYYY-Www (e.g. 2026-W51).` };
  }

  const recipe = await prisma.recipe.findUnique({
    where: { id: recipeId, userId },
    select: { id: true, title: true },
  });
  if (!recipe) {
    return { error: "Recipe not found" };
  }

  const mealPlan = await prisma.mealPlan.upsert({
    where: {
      userId_weekStart: { userId, weekStart },
    },
    create: { userId, weekStart },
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

  return {
    success: true,
    weekId,
    weekStart,
    recipeId,
    recipeTitle: recipe.title,
  };
}

export async function removeRecipeFromUserMealPlan(
  userId: string,
  weekId: string,
  recipeId: string
): Promise<
  | { success: true; weekId: string; weekStart: Date; recipeId: string; removedCount: number }
  | { error: string }
> {
  let weekStart: Date;
  try {
    weekStart = fromWeekId(weekId);
  } catch {
    return { error: `Invalid weekId "${weekId}". Expected format YYYY-Www (e.g. 2026-W51).` };
  }

  const mealPlan = await prisma.mealPlan.findUnique({
    where: {
      userId_weekStart: { userId, weekStart },
    },
    select: { id: true },
  });
  if (!mealPlan) {
    return { error: "Meal plan not found" };
  }

  const deleted = await prisma.mealPlanItem.deleteMany({
    where: { mealPlanId: mealPlan.id, recipeId },
  });

  return {
    success: true,
    weekId,
    weekStart,
    recipeId,
    removedCount: deleted.count,
  };
}

export async function loadUserSuggestionContext(
  userId: string,
  now: Date = new Date()
) {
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

export async function suggestWeekForUser(
  userId: string,
  weekId: string,
  options?: {
    count?: number;
    maxMeat?: number | null;
    maxIntense?: number | null;
    cooldownWeeks?: number;
    excludeIds?: string[];
  },
  now: Date = new Date()
): Promise<
  | {
      weekId: string;
      label: string;
      recipes: SuggestedRecipeDTO[];
      effort: WeekEffortSummary & { totalFormatted: string };
      meatCount: number;
      totalCatalogCount: number;
    }
  | { error: string }
> {
  let weekStart: Date;
  try {
    weekStart = fromWeekId(weekId);
  } catch {
    return { error: `Invalid weekId "${weekId}". Expected format YYYY-Www (e.g. 2026-W51).` };
  }

  const { candidates, dtoById } = await loadUserSuggestionContext(userId, now);
  const count = Math.min(Math.max(options?.count ?? 4, 1), 7);
  const maxMeat = options?.maxMeat === undefined ? 1 : options.maxMeat;
  const maxIntense = options?.maxIntense === undefined ? 1 : options.maxIntense;

  const chosen = suggestWeek(candidates, {
    weekStart,
    count,
    maxMeat,
    maxIntense,
    cooldownWeeks: options?.cooldownWeeks,
    excludeIds: options?.excludeIds,
  });

  const recipes = chosen
    .map((c) => dtoById.get(c.id))
    .filter((r): r is SuggestedRecipeDTO => Boolean(r));
  const effort = summarizeWeekEffort(recipes);

  return {
    weekId,
    label: formatWeekLabel(weekStart, now),
    recipes,
    effort: {
      ...effort,
      totalFormatted: formatTotalMinutes(effort.totalMinutes),
    },
    meatCount: recipes.filter((r) => r.proteinType === "meat").length,
    totalCatalogCount: candidates.length,
  };
}

export async function swapSuggestedRecipeForUser(
  userId: string,
  weekId: string,
  params: {
    pinnedIds: string[];
    excludeIds: string[];
    maxMeat?: number | null;
    maxIntense?: number | null;
  },
  now: Date = new Date()
): Promise<{ recipe: SuggestedRecipeDTO | null } | { error: string }> {
  let weekStart: Date;
  try {
    weekStart = fromWeekId(weekId);
  } catch {
    return { error: `Invalid weekId "${weekId}". Expected format YYYY-Www.` };
  }

  const { candidates, dtoById } = await loadUserSuggestionContext(userId, now);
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

export interface MealPlanListEntry {
  weekId: string;
  label: string;
  weekStart: string;
  recipes: Array<{
    id: string;
    title: string;
    proteinType: ProteinType;
    prepTime: number | null;
    cookTime: number | null;
    totalMinutes: number | null;
    isIntense: boolean;
  }>;
  effort: WeekEffortSummary & { totalFormatted: string };
  meatCount: number;
}

export async function listUserMealPlans(
  userId: string,
  options: {
    pastWeeks?: number;
    futureWeeks?: number;
    fromWeekId?: string;
    toWeekId?: string;
    includeEmpty?: boolean;
  } = {},
  now: Date = new Date()
): Promise<{ plans: MealPlanListEntry[] } | { error: string }> {
  let startDate: Date;
  let endDate: Date;
  let rangeWeeks: Date[] = [];

  if (options.fromWeekId || options.toWeekId) {
    try {
      const current = getWeekStart(now);
      startDate = options.fromWeekId
        ? fromWeekId(options.fromWeekId)
        : new Date(current.getTime() - 8 * 7 * 86400000);
      endDate = options.toWeekId
        ? fromWeekId(options.toWeekId)
        : new Date(current.getTime() + 4 * 7 * 86400000);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Invalid weekId" };
    }
    if (startDate > endDate) {
      return { error: "fromWeekId must be before or equal to toWeekId" };
    }
  } else {
    const pastWeeks = Math.min(Math.max(options.pastWeeks ?? 8, 0), 52);
    const futureWeeks = Math.min(Math.max(options.futureWeeks ?? 4, 0), 16);
    rangeWeeks = generateWeekRange(pastWeeks, futureWeeks, now);
    startDate = rangeWeeks[0];
    endDate = rangeWeeks[rangeWeeks.length - 1];
  }

  const mealPlans = await prisma.mealPlan.findMany({
    where: {
      userId,
      weekStart: { gte: startDate, lte: endDate },
    },
    orderBy: { weekStart: "desc" },
    include: {
      items: {
        orderBy: { order: "asc" },
        include: {
          recipe: {
            select: {
              id: true,
              title: true,
              tags: true,
              proteinType: true,
              prepTime: true,
              cookTime: true,
              ingredients: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const byWeek = new Map(mealPlans.map((p) => [p.weekStart.toISOString(), p]));
  const targetDates =
    options.includeEmpty && rangeWeeks.length > 0
      ? [...rangeWeeks].reverse()
      : mealPlans.map((p) => p.weekStart);

  const plans: MealPlanListEntry[] = targetDates.map((weekStart) => {
    const plan = byWeek.get(weekStart.toISOString());
    const recipes = (plan?.items ?? []).map(({ recipe }) => {
      const proteinType: ProteinType = isProteinType(recipe.proteinType)
        ? recipe.proteinType
        : inferProteinTypeHeuristic(
            recipe.tags,
            recipe.ingredients.map((i) => i.name),
            recipe.title
          );
      return {
        id: recipe.id,
        title: recipe.title,
        proteinType,
        prepTime: recipe.prepTime,
        cookTime: recipe.cookTime,
        totalMinutes: getRecipeTotalMinutes(recipe),
        isIntense: isIntenseRecipe(recipe),
      };
    });
    const effort = summarizeWeekEffort(recipes);
    return {
      weekId: toWeekId(weekStart),
      label: formatWeekLabel(weekStart, now),
      weekStart: weekStart.toISOString().slice(0, 10),
      recipes,
      effort: {
        ...effort,
        totalFormatted: formatTotalMinutes(effort.totalMinutes),
      },
      meatCount: recipes.filter((r) => r.proteinType === "meat").length,
    };
  });

  return { plans };
}

export interface MealPlanDetail {
  weekId: string;
  label: string;
  weekStart: string;
  recipes: Array<{
    id: string;
    title: string;
    tags: string[];
    proteinType: ProteinType;
    servings: number | null;
    prepTime: number | null;
    cookTime: number | null;
    totalMinutes: number | null;
    isIntense: boolean;
  }>;
  effort: WeekEffortSummary & { totalFormatted: string };
  meatCount: number;
  shoppingList: Array<{
    name: string;
    quantity: string | null;
    unit: string | null;
    optional: boolean;
    isPantry: boolean;
    formattedLine: string;
  }>;
}

export async function getUserMealPlanDetail(
  userId: string,
  weekId: string,
  lang: BringLanguage = "it",
  now: Date = new Date()
): Promise<MealPlanDetail | { error: string }> {
  let weekStart: Date;
  try {
    weekStart = fromWeekId(weekId);
  } catch {
    return { error: `Invalid weekId "${weekId}". Expected format YYYY-Www (e.g. 2026-W51).` };
  }

  const mealPlan = await prisma.mealPlan.findUnique({
    where: {
      userId_weekStart: { userId, weekStart },
    },
    include: {
      items: {
        orderBy: { order: "asc" },
        include: {
          recipe: {
            select: {
              id: true,
              title: true,
              tags: true,
              proteinType: true,
              servings: true,
              prepTime: true,
              cookTime: true,
              ingredients: {
                orderBy: { order: "asc" },
                select: {
                  name: true,
                  quantity: true,
                  unit: true,
                  optional: true,
                  alternativeGroupId: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!mealPlan || mealPlan.items.length === 0) {
    const emptyEffort = summarizeWeekEffort([]);
    return {
      weekId,
      label: formatWeekLabel(weekStart, now),
      weekStart: weekStart.toISOString().slice(0, 10),
      recipes: [],
      effort: { ...emptyEffort, totalFormatted: "0m" },
      meatCount: 0,
      shoppingList: [],
    };
  }

  const recipes = mealPlan.items.map(({ recipe }) => {
    const proteinType: ProteinType = isProteinType(recipe.proteinType)
      ? recipe.proteinType
      : inferProteinTypeHeuristic(
          recipe.tags,
          recipe.ingredients.map((i) => i.name),
          recipe.title
        );
    return {
      id: recipe.id,
      title: recipe.title,
      tags: recipe.tags,
      proteinType,
      servings: recipe.servings,
      prepTime: recipe.prepTime,
      cookTime: recipe.cookTime,
      totalMinutes: getRecipeTotalMinutes(recipe),
      isIntense: isIntenseRecipe(recipe),
    };
  });

  const rawIngredients = mealPlan.items.flatMap(
    (item) => item.recipe.ingredients
  );
  const resolved = await resolveMealPlanShoppingList({
    mealPlanId: mealPlan.id,
    rawIngredients,
    existingCache: mealPlan.shoppingListCache,
    existingHash: mealPlan.shoppingListHash,
    lang,
  });

  const effort = summarizeWeekEffort(recipes);

  return {
    weekId,
    label: formatWeekLabel(weekStart, now),
    weekStart: weekStart.toISOString().slice(0, 10),
    recipes,
    effort: {
      ...effort,
      totalFormatted: formatTotalMinutes(effort.totalMinutes),
    },
    meatCount: recipes.filter((r) => r.proteinType === "meat").length,
    shoppingList: resolved.map((entry) => ({
      name: entry.name,
      quantity: entry.quantity,
      unit: entry.unit,
      optional: entry.optional,
      isPantry: entry.isPantry,
      formattedLine: entry.formattedLine,
    })),
  };
}

export interface UserTasteProfile {
  currentWeekId: string;
  nextWeekId: string;
  currentSeason: SeasonSlug;
  nextWeekSeason: SeasonSlug;
  totalCatalogRecipes: number;
  coupleConstraints: {
    recipesPerWeek: string;
    maxMeatPerWeek: number;
    maxIntensePerWeek: string;
    intenseDefinition: string;
  };
  topCookedRecipes: Array<{
    id: string;
    title: string;
    cookCount: number;
    proteinType: ProteinType;
    tags: string[];
    lastCookedLabel: string;
  }>;
  proteinDistribution: {
    catalog: Record<ProteinType, { count: number; percent: number }>;
    cookedHistory: Record<ProteinType, { count: number; percent: number }>;
  };
  lastThreeCookedWeeks: Array<{
    weekId: string;
    label: string;
    recipes: Array<{ id: string; title: string; proteinType: ProteinType }>;
    effort: WeekEffortSummary & { totalFormatted: string };
    meatCount: number;
  }>;
  forgottenSeasonalIngredients: OverdueIngredient[];
}

function buildProteinDistribution(
  types: ProteinType[]
): Record<ProteinType, { count: number; percent: number }> {
  const counts: Record<ProteinType, number> = {
    vegetarian: 0,
    vegan: 0,
    fish: 0,
    meat: 0,
  };
  for (const t of types) {
    counts[t] += 1;
  }
  const total = types.length || 1;
  return {
    vegetarian: {
      count: counts.vegetarian,
      percent: Math.round((counts.vegetarian / total) * 100),
    },
    vegan: {
      count: counts.vegan,
      percent: Math.round((counts.vegan / total) * 100),
    },
    fish: {
      count: counts.fish,
      percent: Math.round((counts.fish / total) * 100),
    },
    meat: {
      count: counts.meat,
      percent: Math.round((counts.meat / total) * 100),
    },
  };
}

export async function getUserTasteProfile(
  userId: string,
  now: Date = new Date()
): Promise<UserTasteProfile> {
  const currentWeekStart = getWeekStart(now);
  const nextWeekStart = new Date(currentWeekStart);
  nextWeekStart.setUTCDate(nextWeekStart.getUTCDate() + 7);

  const [recipes, allCookedPlans, nextWeekPlan, lastCookedMap] =
    await Promise.all([
      prisma.recipe.findMany({
        where: { userId },
        select: {
          id: true,
          title: true,
          tags: true,
          proteinType: true,
          searchIndex: true,
          prepTime: true,
          cookTime: true,
          ingredients: { select: { name: true } },
        },
      }),
      prisma.mealPlan.findMany({
        where: {
          userId,
          weekStart: { lte: currentWeekStart },
        },
        orderBy: { weekStart: "desc" },
        include: {
          items: {
            orderBy: { order: "asc" },
            include: {
              recipe: {
                select: {
                  id: true,
                  title: true,
                  tags: true,
                  proteinType: true,
                  prepTime: true,
                  cookTime: true,
                  ingredients: { select: { name: true } },
                },
              },
            },
          },
        },
      }),
      prisma.mealPlan.findUnique({
        where: { userId_weekStart: { userId, weekStart: nextWeekStart } },
        select: { items: { select: { recipeId: true } } },
      }),
      getLastCookedMapForUser(userId, now),
    ]);

  const proteinByRecipeId = new Map<string, ProteinType>();
  const catalogProteins: ProteinType[] = [];

  for (const r of recipes) {
    const p: ProteinType = isProteinType(r.proteinType)
      ? r.proteinType
      : inferProteinTypeHeuristic(
          r.tags,
          r.ingredients.map((i) => i.name),
          r.title
        );
    proteinByRecipeId.set(r.id, p);
    catalogProteins.push(p);
  }

  const cookCounts = new Map<
    string,
    { id: string; title: string; count: number; proteinType: ProteinType; tags: string[] }
  >();
  const cookedProteins: ProteinType[] = [];

  for (const plan of allCookedPlans) {
    for (const { recipe } of plan.items) {
      const p: ProteinType =
        proteinByRecipeId.get(recipe.id) ??
        (isProteinType(recipe.proteinType)
          ? recipe.proteinType
          : inferProteinTypeHeuristic(
              recipe.tags,
              recipe.ingredients.map((i) => i.name),
              recipe.title
            ));
      cookedProteins.push(p);

      const entry = cookCounts.get(recipe.id);
      if (entry) {
        entry.count += 1;
      } else {
        cookCounts.set(recipe.id, {
          id: recipe.id,
          title: recipe.title,
          count: 1,
          proteinType: p,
          tags: recipe.tags,
        });
      }
    }
  }

  const topCookedRecipes = Array.from(cookCounts.values())
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title))
    .slice(0, 10)
    .map((entry) => ({
      id: entry.id,
      title: entry.title,
      cookCount: entry.count,
      proteinType: entry.proteinType,
      tags: entry.tags,
      lastCookedLabel: formatLastCooked(lastCookedMap.get(entry.id) ?? null, now),
    }));

  const lastThreeCookedWeeks = allCookedPlans
    .filter((p) => p.items.length > 0)
    .slice(0, 3)
    .map((plan) => {
      const weekRecipes = plan.items.map(({ recipe }) => ({
        id: recipe.id,
        title: recipe.title,
        proteinType:
          proteinByRecipeId.get(recipe.id) ??
          (isProteinType(recipe.proteinType)
            ? recipe.proteinType
            : inferProteinTypeHeuristic(
                recipe.tags,
                recipe.ingredients.map((i) => i.name),
                recipe.title
              )),
        prepTime: recipe.prepTime,
        cookTime: recipe.cookTime,
      }));
      const effort = summarizeWeekEffort(weekRecipes);
      return {
        weekId: toWeekId(plan.weekStart),
        label: formatWeekLabel(plan.weekStart, now),
        recipes: weekRecipes.map(({ id, title, proteinType }) => ({
          id,
          title,
          proteinType,
        })),
        effort: {
          ...effort,
          totalFormatted: formatTotalMinutes(effort.totalMinutes),
        },
        meatCount: weekRecipes.filter((r) => r.proteinType === "meat").length,
      };
    });

  const currentSeason = getSeasonForDate(now);
  const nextWeekSeason = getSeasonForDate(nextWeekStart);
  const forgottenSeasonalIngredients = computeOverdueIngredients(
    recipes.map((r) => ({
      id: r.id,
      title: r.title,
      tags: r.tags,
      ingredients: r.ingredients.map((i) => i.name),
      searchIndex: r.searchIndex,
      proteinType: proteinByRecipeId.get(r.id) ?? "vegetarian",
      lastCooked: lastCookedMap.get(r.id) ?? null,
    })),
    {
      targetSeason: nextWeekSeason,
      referenceWeekStart: currentWeekStart,
      today: now,
      plannedNextWeekIds: nextWeekPlan?.items.map((i) => i.recipeId) ?? [],
      minWeeksAgo: 3,
      limit: 8,
    }
  );

  return {
    currentWeekId: toWeekId(currentWeekStart),
    nextWeekId: toWeekId(nextWeekStart),
    currentSeason,
    nextWeekSeason,
    totalCatalogRecipes: recipes.length,
    coupleConstraints: {
      recipesPerWeek: "3-4",
      maxMeatPerWeek: 1,
      maxIntensePerWeek: `1-${MAX_RECOMMENDED_INTENSE_PER_WEEK}`,
      intenseDefinition: `total >= ${INTENSE_TOTAL_MINUTES} min or active prep >= ${INTENSE_PREP_MINUTES} min`,
    },
    topCookedRecipes,
    proteinDistribution: {
      catalog: buildProteinDistribution(catalogProteins),
      cookedHistory: buildProteinDistribution(cookedProteins),
    },
    lastThreeCookedWeeks,
    forgottenSeasonalIngredients,
  };
}
