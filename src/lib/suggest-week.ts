import {
  getSeasonForDate,
  SEASON_SLUGS,
  weeksSince,
  type SeasonSlug,
} from "./meal-history";
import {
  inferDishCategoryHeuristic,
  inferProteinTypeHeuristic,
  isDishCategory,
  isProteinType,
  type DishCategory,
  type ProteinType,
} from "./recipe-enrichment";
import { isIntenseRecipe } from "./recipe-effort";

export interface SuggestCandidate {
  id: string;
  title: string;
  tags: string[];
  ingredients: string[];
  prepTime?: number | null;
  cookTime?: number | null;
  proteinType?: string | null;
  dishCategory?: string | null;
  lastCooked: Date | null;
  isFavourite: boolean;
}

export interface SuggestWeekOptions {
  /** Monday UTC of the week being planned. */
  weekStart: Date;
  /** Number of recipes to propose (typically 3 or 4). */
  count?: number;
  /** Maximum recipes classified as `meat`. Pass `null` for no cap. Default: 1. */
  maxMeat?: number | null;
  /** Maximum intense recipes (>=50m total or >=30m prep). Pass `null` for no cap. Default: 1. */
  maxIntense?: number | null;
  /** Weeks during which a cooked recipe is avoided unless catalog is small. Default: 3. */
  cooldownWeeks?: number;
  /** Recipe IDs to exclude (e.g. rejected or already shown in another slot). */
  excludeIds?: string[];
  /** Injectable RNG in [0, 1) for deterministic tests. Default: Math.random. */
  rng?: () => number;
}

export interface SuggestReplacementOptions {
  weekStart: Date;
  /** Recipes kept in the other slots (used for meat cap & dish diversity). */
  pinned: SuggestCandidate[];
  /** Recipe IDs not allowed as replacement (e.g. pinned + current + already skipped). */
  excludeIds?: string[];
  maxMeat?: number | null;
  maxIntense?: number | null;
  cooldownWeeks?: number;
  rng?: () => number;
}

const NON_MAIN_MEAL_TAGS = new Set(["breakfast", "dessert"]);

function resolveProtein(c: SuggestCandidate): ProteinType {
  if (isProteinType(c.proteinType)) return c.proteinType;
  return inferProteinTypeHeuristic(c.tags, c.ingredients, c.title);
}

function resolveDishCategory(c: SuggestCandidate): DishCategory {
  if (isDishCategory(c.dishCategory)) return c.dishCategory;
  return inferDishCategoryHeuristic(c.title, c.tags);
}

function getSeasonTags(tags: string[]): SeasonSlug[] {
  return tags.filter((t): t is SeasonSlug =>
    (SEASON_SLUGS as readonly string[]).includes(t)
  );
}

function isNonMainDish(c: SuggestCandidate): boolean {
  if (c.tags.includes("main")) return false;
  return c.tags.some((t) => NON_MAIN_MEAL_TAGS.has(t));
}

function isWithinCooldown(
  lastCooked: Date | null,
  weekStart: Date,
  cooldownWeeks: number
): boolean {
  if (!lastCooked) return false;
  const weeks = weeksSince(lastCooked, weekStart);
  if (weeks === null) {
    // Cooked in a week after or equal to target week
    return true;
  }
  return weeks < cooldownWeeks;
}

function computeBaseScore(
  candidate: SuggestCandidate,
  weekStart: Date,
  targetSeason: SeasonSlug,
  cooldownWeeks: number,
  rng: () => number
): number {
  let score = 0;

  // 1. Recency (never cooked & oldest cooked rank highest)
  const weeks = weeksSince(candidate.lastCooked, weekStart);
  if (weeks === null && candidate.lastCooked === null) {
    score += 32;
  } else if (weeks === null) {
    score -= 20;
  } else if (weeks >= 8) {
    score += 28;
  } else if (weeks >= 5) {
    score += 22;
  } else if (weeks >= cooldownWeeks) {
    score += 14;
  } else {
    // Within cooldown: penalize proportionally to how recent it was
    score -= (cooldownWeeks - weeks) * 10;
  }

  // 2. Seasonality
  const seasonTags = getSeasonTags(candidate.tags);
  if (seasonTags.includes(targetSeason)) {
    score += 16;
  } else if (seasonTags.length > 0) {
    score -= 16;
  } else {
    // Year-round / untagged season
    score += 3;
  }

  // 3. Favourites boost
  if (candidate.isFavourite) {
    score += 6;
  }

  // 4. Weeknight practicality mild boost
  if (
    candidate.tags.includes("less-than-20min") ||
    candidate.tags.includes("one-pan")
  ) {
    score += 3;
  }

  // 5. Controlled jitter so repeated "Suggest others" vary meaningfully
  //    without overriding strong recency/seasonality signals.
  score += rng() * 12;

  return score;
}

interface ScoredCandidate {
  id: string;
  candidate: SuggestCandidate;
  protein: ProteinType;
  dishCategory: DishCategory;
  intense: boolean;
  withinCooldown: boolean;
  nonMain: boolean;
  score: number;
}

function pickBestCandidate(
  pool: ScoredCandidate[],
  usedIds: Set<string>,
  usedDishCategories: Set<DishCategory>,
  meatCount: number,
  maxMeat: number | null,
  intenseCount: number,
  maxIntense: number | null
): ScoredCandidate | null {
  const remaining = pool.filter((s) => !usedIds.has(s.id));
  if (remaining.length === 0) return null;

  const respectsMeat = (s: ScoredCandidate) =>
    maxMeat === null || s.protein !== "meat" || meatCount < maxMeat;
  const respectsIntense = (s: ScoredCandidate) =>
    maxIntense === null || !s.intense || intenseCount < maxIntense;
  const respectsSoftIntense = (s: ScoredCandidate) =>
    maxIntense === null || !s.intense || intenseCount < Math.max(maxIntense, 2);
  const distinctDish = (s: ScoredCandidate) =>
    s.dishCategory === "other" || !usedDishCategories.has(s.dishCategory);

  // Tiered filtering: prefer main dishes outside cooldown, respecting meat cap,
  // intense-effort cap (1, relaxing softly to 2), and dish diversity.
  const tiers: Array<(s: ScoredCandidate) => boolean> = [
    (s) => !s.nonMain && !s.withinCooldown && respectsMeat(s) && respectsIntense(s) && distinctDish(s),
    (s) => !s.nonMain && !s.withinCooldown && respectsMeat(s) && respectsIntense(s),
    (s) => !s.nonMain && !s.withinCooldown && respectsMeat(s) && respectsSoftIntense(s) && distinctDish(s),
    (s) => !s.nonMain && respectsMeat(s) && respectsIntense(s) && distinctDish(s),
    (s) => !s.nonMain && respectsMeat(s) && respectsSoftIntense(s),
    (s) => !s.nonMain && respectsMeat(s) && distinctDish(s),
    (s) => !s.nonMain && respectsMeat(s),
    (s) => respectsMeat(s) && distinctDish(s),
    (s) => respectsMeat(s),
    (s) => !s.nonMain && !s.withinCooldown,
    (s) => !s.nonMain,
    () => true,
  ];

  for (const predicate of tiers) {
    const eligible = remaining.filter(predicate);
    if (eligible.length > 0) {
      eligible.sort((a, b) => b.score - a.score);
      return eligible[0];
    }
  }

  return null;
}

/**
 * Propose a balanced week of recipes deterministically (zero AI, zero DB).
 *
 * Balances recency (least recently cooked / never cooked), seasonality,
 * favourites, max-meat cap (default 1), max-intense cap (default 1, relaxing
 * softly to 2), and dish-category variety.
 */
export function suggestWeek(
  candidates: SuggestCandidate[],
  options: SuggestWeekOptions
): SuggestCandidate[] {
  const count = Math.max(0, options.count ?? 4);
  if (count === 0 || candidates.length === 0) return [];

  const maxMeat = options.maxMeat === undefined ? 1 : options.maxMeat;
  const maxIntense = options.maxIntense === undefined ? 1 : options.maxIntense;
  const cooldownWeeks = options.cooldownWeeks ?? 3;
  const rng = options.rng ?? Math.random;
  const excluded = new Set(options.excludeIds ?? []);
  const targetSeason = getSeasonForDate(options.weekStart);

  const scored: ScoredCandidate[] = candidates
    .filter((c) => !excluded.has(c.id))
    .map((candidate) => ({
      candidate,
      id: candidate.id,
      protein: resolveProtein(candidate),
      dishCategory: resolveDishCategory(candidate),
      intense: isIntenseRecipe(candidate),
      withinCooldown: isWithinCooldown(
        candidate.lastCooked,
        options.weekStart,
        cooldownWeeks
      ),
      nonMain: isNonMainDish(candidate),
      score: computeBaseScore(
        candidate,
        options.weekStart,
        targetSeason,
        cooldownWeeks,
        rng
      ),
    }));

  const picked: SuggestCandidate[] = [];
  const usedIds = new Set<string>();
  const usedDishCategories = new Set<DishCategory>();
  let meatCount = 0;
  let intenseCount = 0;

  while (picked.length < count) {
    const next = pickBestCandidate(
      scored,
      usedIds,
      usedDishCategories,
      meatCount,
      maxMeat,
      intenseCount,
      maxIntense
    );
    if (!next) break;

    picked.push(next.candidate);
    usedIds.add(next.candidate.id);
    if (next.dishCategory !== "other") {
      usedDishCategories.add(next.dishCategory);
    }
    if (next.protein === "meat") {
      meatCount += 1;
    }
    if (next.intense) {
      intenseCount += 1;
    }
  }

  return picked;
}

/**
 * Pick a single replacement recipe for one slot in a draft week, respecting
 * the meat cap, intense cap, and dish diversity of the pinned recipes.
 */
export function suggestReplacement(
  candidates: SuggestCandidate[],
  options: SuggestReplacementOptions
): SuggestCandidate | null {
  const maxMeat = options.maxMeat === undefined ? 1 : options.maxMeat;
  const maxIntense = options.maxIntense === undefined ? 1 : options.maxIntense;
  const cooldownWeeks = options.cooldownWeeks ?? 3;
  const rng = options.rng ?? Math.random;
  const targetSeason = getSeasonForDate(options.weekStart);

  const excluded = new Set<string>([
    ...(options.excludeIds ?? []),
    ...options.pinned.map((p) => p.id),
  ]);

  const usedDishCategories = new Set<DishCategory>();
  let meatCount = 0;
  let intenseCount = 0;
  for (const p of options.pinned) {
    const dish = resolveDishCategory(p);
    if (dish !== "other") usedDishCategories.add(dish);
    if (resolveProtein(p) === "meat") meatCount += 1;
    if (isIntenseRecipe(p)) intenseCount += 1;
  }

  const scored: ScoredCandidate[] = candidates
    .filter((c) => !excluded.has(c.id))
    .map((candidate) => ({
      candidate,
      id: candidate.id,
      protein: resolveProtein(candidate),
      dishCategory: resolveDishCategory(candidate),
      intense: isIntenseRecipe(candidate),
      withinCooldown: isWithinCooldown(
        candidate.lastCooked,
        options.weekStart,
        cooldownWeeks
      ),
      nonMain: isNonMainDish(candidate),
      score: computeBaseScore(
        candidate,
        options.weekStart,
        targetSeason,
        cooldownWeeks,
        rng
      ),
    }));

  const next = pickBestCandidate(
    scored,
    new Set<string>(),
    usedDishCategories,
    meatCount,
    maxMeat,
    intenseCount,
    maxIntense
  );
  return next?.candidate ?? null;
}
