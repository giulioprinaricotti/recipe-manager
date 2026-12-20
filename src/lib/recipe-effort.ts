/**
 * Recipe effort & weekly cooking-time helpers.
 *
 * A recipe counts as "intense" when total time is >= 50 min or active prep
 * alone is >= 30 min — matching the natural split in couple weeknight cooking.
 */

export const INTENSE_TOTAL_MINUTES = 50;
export const INTENSE_PREP_MINUTES = 30;
export const MAX_RECOMMENDED_INTENSE_PER_WEEK = 2;

export interface TimedRecipe {
  prepTime?: number | null;
  cookTime?: number | null;
}

export function getRecipeTotalMinutes(recipe: TimedRecipe): number | null {
  const hasPrep = typeof recipe.prepTime === "number" && recipe.prepTime >= 0;
  const hasCook = typeof recipe.cookTime === "number" && recipe.cookTime >= 0;
  if (!hasPrep && !hasCook) return null;
  return (hasPrep ? recipe.prepTime! : 0) + (hasCook ? recipe.cookTime! : 0);
}

export function isIntenseRecipe(recipe: TimedRecipe): boolean {
  const total = getRecipeTotalMinutes(recipe);
  if (total === null) return false;
  if (total >= INTENSE_TOTAL_MINUTES) return true;
  if (typeof recipe.prepTime === "number" && recipe.prepTime >= INTENSE_PREP_MINUTES) {
    return true;
  }
  return false;
}

export function formatTotalMinutes(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export interface WeekEffortSummary {
  totalMinutes: number;
  intenseCount: number;
  timedCount: number;
  missingTimeCount: number;
}

export function summarizeWeekEffort(recipes: TimedRecipe[]): WeekEffortSummary {
  let totalMinutes = 0;
  let intenseCount = 0;
  let timedCount = 0;
  let missingTimeCount = 0;

  for (const r of recipes) {
    const total = getRecipeTotalMinutes(r);
    if (total === null) {
      missingTimeCount += 1;
      continue;
    }
    timedCount += 1;
    totalMinutes += total;
    if (isIntenseRecipe(r)) {
      intenseCount += 1;
    }
  }

  return { totalMinutes, intenseCount, timedCount, missingTimeCount };
}
