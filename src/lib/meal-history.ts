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

export interface RotationRecipeCandidate {
  id: string;
  tags: string[];
  lastCooked: Date | null;
}

const NON_MAIN_TAGS = new Set(["breakfast", "dessert"]);

/**
 * Pick recipes that haven't been cooked in a while (at least `minWeeksAgo` or
 * never cooked), preferring current-season dishes and skipping desserts/breakfasts
 * and any excluded IDs (e.g. recipes already planned for this/next week).
 */
export function selectForgottenSeasonalRecipes<T extends RotationRecipeCandidate>(
  recipes: T[],
  options: {
    targetSeason: SeasonSlug;
    referenceWeekStart: Date;
    excludeIds?: Iterable<string>;
    minWeeksAgo?: number;
    limit?: number;
  }
): T[] {
  const excluded = new Set(options.excludeIds ?? []);
  const minWeeksAgo = options.minWeeksAgo ?? 4;
  const limit = options.limit ?? 5;

  const eligible = recipes.filter((r) => {
    if (excluded.has(r.id)) return false;
    if (!r.tags.includes("main") && r.tags.some((t) => NON_MAIN_TAGS.has(t))) {
      return false;
    }
    const weeks = weeksSince(r.lastCooked, options.referenceWeekStart);
    if (r.lastCooked !== null && (weeks === null || weeks < minWeeksAgo)) {
      return false;
    }
    return true;
  });

  const seasonRank = (tags: string[]) => {
    const seasonTags = tags.filter((t) =>
      (SEASON_SLUGS as readonly string[]).includes(t)
    );
    if (seasonTags.includes(options.targetSeason)) return 2;
    if (seasonTags.length === 0) return 1;
    return 0;
  };

  return eligible
    .sort((a, b) => {
      const seasonDiff = seasonRank(b.tags) - seasonRank(a.tags);
      if (seasonDiff !== 0) return seasonDiff;

      // Never cooked first, then oldest cooked week first.
      if (a.lastCooked === null && b.lastCooked === null) return 0;
      if (a.lastCooked === null) return -1;
      if (b.lastCooked === null) return 1;
      return a.lastCooked.getTime() - b.lastCooked.getTime();
    })
    .slice(0, limit);
}
