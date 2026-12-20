import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  generateWeekRange,
  getWeekStart,
  toWeekId,
  formatWeekLabel,
} from "@/lib/weeks";
import { getSeasonForDate, weeksSince } from "@/lib/meal-history";
import { getLastCookedMapForUser } from "@/lib/meal-history-db";
import {
  inferProteinTypeHeuristic,
  isProteinType,
  type ProteinType,
} from "@/lib/recipe-enrichment";
import { computeOverdueIngredients } from "@/lib/star-ingredients";
import { getFreshCachedEntries } from "@/lib/ai-shopping-list-db";
import { getTag } from "@/lib/tags";
import {
  MealPlansDashboard,
  type PlannedRecipeItem,
  type RecentCookedItem,
  type WeekSummary,
} from "./meal-plans-dashboard";

function extractShortRange(label: string): string {
  const match = label.match(/\(([^)]+)\)$/);
  return match ? match[1] : label;
}

export default async function MealPlansPage() {
  const session = await auth();
  const userId = session!.user.id;
  const today = new Date();
  const weeks = generateWeekRange(8, 4, today);
  const currentWeekStart = getWeekStart(today);
  const nextWeekStart = new Date(currentWeekStart);
  nextWeekStart.setUTCDate(nextWeekStart.getUTCDate() + 7);

  const [mealPlans, userRecipes, lastCookedMap] = await Promise.all([
    prisma.mealPlan.findMany({
      where: {
        userId,
        weekStart: {
          gte: weeks[0],
          lte: weeks[weeks.length - 1],
        },
      },
      include: {
        items: {
          include: {
            recipe: {
              select: {
                id: true,
                title: true,
                imageUrl: true,
                prepTime: true,
                cookTime: true,
                tags: true,
                proteinType: true,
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
          orderBy: { order: "asc" },
        },
      },
    }),
    prisma.recipe.findMany({
      where: { userId },
      select: {
        id: true,
        title: true,
        tags: true,
        proteinType: true,
        searchIndex: true,
        ingredients: { select: { name: true } },
      },
    }),
    getLastCookedMapForUser(userId, today),
  ]);

  const plansByWeek = new Map(
    mealPlans.map((p) => [p.weekStart.toISOString(), p])
  );

  function toWeekSummary(weekStart: Date): WeekSummary {
    const label = formatWeekLabel(weekStart, today);
    const plan = plansByWeek.get(weekStart.toISOString());
    const recipes: PlannedRecipeItem[] = (plan?.items ?? []).map(({ recipe }) => {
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
        imageUrl: recipe.imageUrl,
        prepTime: recipe.prepTime,
        cookTime: recipe.cookTime,
        proteinType,
        ingredients: recipe.ingredients,
      };
    });

    const rawIngredients = recipes.flatMap((r) => r.ingredients);
    const cachedShoppingEntries = plan
      ? getFreshCachedEntries(
          rawIngredients,
          plan.shoppingListCache,
          plan.shoppingListHash
        )
      : null;

    return {
      weekId: toWeekId(weekStart),
      label,
      shortRange: extractShortRange(label),
      isPast: weekStart.getTime() < currentWeekStart.getTime(),
      recipes,
      cachedShoppingEntries,
    };
  }

  const thisWeek = toWeekSummary(currentWeekStart);
  const nextWeek = toWeekSummary(nextWeekStart);

  // Most recent past weeks first
  const pastWeeks = weeks
    .filter((w) => w.getTime() < currentWeekStart.getTime())
    .reverse()
    .map(toWeekSummary);

  const futureWeeks = weeks
    .filter((w) => w.getTime() > nextWeekStart.getTime())
    .map(toWeekSummary);

  // Recipes cooked in the previous 1–3 weeks (memory of what not to repeat).
  const seenRecent = new Set<string>();
  const recentlyCooked: RecentCookedItem[] = [];
  for (const week of pastWeeks.slice(0, 3)) {
    const weekStartDate = weeks.find((w) => toWeekId(w) === week.weekId);
    const wAgo = weekStartDate
      ? weeksSince(weekStartDate, currentWeekStart)
      : null;
    const label = wAgo === 1 ? "1w ago" : wAgo ? `${wAgo}w ago` : week.shortRange;
    for (const recipe of week.recipes) {
      if (seenRecent.has(recipe.id)) continue;
      seenRecent.add(recipe.id);
      recentlyCooked.push({
        id: recipe.id,
        title: recipe.title,
        weeksAgoLabel: label,
      });
    }
  }

  const nextSeason = getSeasonForDate(nextWeekStart);
  const currentSeasonLabel = getTag(nextSeason)?.label ?? nextSeason;

  const overdueIngredients = computeOverdueIngredients(
    userRecipes.map((r) => {
      const ingredientNames = r.ingredients.map((i) => i.name);
      return {
        id: r.id,
        title: r.title,
        tags: r.tags,
        ingredients: ingredientNames,
        searchIndex: r.searchIndex,
        proteinType: isProteinType(r.proteinType)
          ? r.proteinType
          : inferProteinTypeHeuristic(r.tags, ingredientNames, r.title),
        lastCooked: lastCookedMap.get(r.id) ?? null,
      };
    }),
    {
      targetSeason: nextSeason,
      referenceWeekStart: currentWeekStart,
      today,
      plannedNextWeekIds: nextWeek.recipes.map((r) => r.id),
      minWeeksAgo: 3,
      limit: 8,
    }
  );

  return (
    <MealPlansDashboard
      userId={userId}
      thisWeek={thisWeek}
      nextWeek={nextWeek}
      pastWeeks={pastWeeks}
      futureWeeks={futureWeeks}
      recentlyCooked={recentlyCooked}
      overdueIngredients={overdueIngredients}
      currentSeasonLabel={currentSeasonLabel}
    />
  );
}
