import { getWeekStart } from "./weeks";

export const SEASON_SLUGS = ["spring", "summer", "autumn", "winter"] as const;
export type SeasonSlug = (typeof SEASON_SLUGS)[number];

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Map a calendar date (UTC month) to the meteorological Northern-Hemisphere season
 * matching the slugs in `src/lib/tags.ts`.
 */
export function getSeasonForDate(date: Date): SeasonSlug {
  const month = date.getUTCMonth(); // 0 = Jan ... 11 = Dec
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  if (month >= 8 && month <= 10) return "autumn";
  return "winter";
}

export interface MealPlanHistoryEntry {
  recipeId: string;
  weekStart: Date;
}

/**
 * Compute the most recent `weekStart` each recipe was planned, counting ONLY
 * weeks up to and including `currentWeekStart` (future weeks are ignored).
 */
export function computeLastCookedByRecipe(
  entries: MealPlanHistoryEntry[],
  currentWeekStart: Date
): Map<string, Date> {
  const cutoff = currentWeekStart.getTime();
  const map = new Map<string, Date>();

  for (const entry of entries) {
    const t = entry.weekStart.getTime();
    if (t > cutoff) continue;
    const prev = map.get(entry.recipeId);
    if (!prev || t > prev.getTime()) {
      map.set(entry.recipeId, entry.weekStart);
    }
  }

  return map;
}

/**
 * Whole number of weeks between `lastCooked` and `referenceWeekStart`.
 * Returns null if `lastCooked` is null/undefined or after `referenceWeekStart`.
 */
export function weeksSince(
  lastCooked: Date | null | undefined,
  referenceWeekStart: Date
): number | null {
  if (!lastCooked) return null;
  const diffMs = referenceWeekStart.getTime() - lastCooked.getTime();
  if (diffMs < 0) return null;
  return Math.round(diffMs / MS_PER_WEEK);
}

/**
 * Human-readable English label for when a recipe was last cooked (FEN-38):
 * "Never cooked", "This week", "1 week ago", "N weeks ago".
 */
export function formatLastCooked(
  lastCooked: Date | null | undefined,
  today?: Date
): string {
  const currentWeekStart = getWeekStart(today ?? new Date());
  const weeks = weeksSince(lastCooked, currentWeekStart);
  if (weeks === null) return "Never cooked";
  if (weeks === 0) return "This week";
  if (weeks === 1) return "1 week ago";
  return `${weeks} weeks ago`;
}
