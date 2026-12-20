import { prisma } from "./prisma";
import { getWeekStart } from "./weeks";
import { computeLastCookedByRecipe } from "./meal-history";

/**
 * Load the most recent cooked week (<= current week) for every recipe in the
 * user's meal plans using a single DB query (no N+1).
 */
export async function getLastCookedMapForUser(
  userId: string,
  referenceDate: Date = new Date()
): Promise<Map<string, Date>> {
  const currentWeekStart = getWeekStart(referenceDate);

  const items = await prisma.mealPlanItem.findMany({
    where: {
      mealPlan: {
        userId,
        weekStart: { lte: currentWeekStart },
      },
    },
    select: {
      recipeId: true,
      mealPlan: {
        select: { weekStart: true },
      },
    },
  });

  return computeLastCookedByRecipe(
    items.map((item) => ({
      recipeId: item.recipeId,
      weekStart: item.mealPlan.weekStart,
    })),
    currentWeekStart
  );
}
