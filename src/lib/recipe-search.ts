import { foldLookupKey, getMultilingualSynonyms } from "./ingredient-translator";
import {
  inferProteinTypeHeuristic,
  isProteinType,
  type ProteinType,
} from "./recipe-enrichment";
import { getTag } from "./tags";

export interface SearchableRecipe {
  id: string;
  title: string;
  description?: string | null;
  tags: string[];
  ingredients: string[];
  searchIndex?: string | null;
  proteinType?: string | null;
  dishCategory?: string | null;
}

export interface SearchMatch<T extends SearchableRecipe> {
  recipe: T;
  score: number;
  matchedIngredients: string[];
}

export type ProteinFilter = "all" | "no-meat" | "vegetarian" | "fish" | "meat";

function tokenizeQuery(query: string): string[] {
  const folded = foldLookupKey(query);
  if (!folded) return [];
  return folded
    .split(/[^a-z0-9']+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

/**
 * Expand a single search token into IT/FR/EN synonyms so queries work
 * across languages even on recipes that haven't been AI-backfilled yet.
 */
function expandTokenVariants(token: string): string[] {
  const synonyms = getMultilingualSynonyms(token);
  return Array.from(new Set([token, ...synonyms]));
}

export function getEffectiveProteinType(recipe: SearchableRecipe): ProteinType {
  if (isProteinType(recipe.proteinType)) return recipe.proteinType;
  return inferProteinTypeHeuristic(recipe.tags, recipe.ingredients, recipe.title);
}

export function matchesProteinFilter(
  recipe: SearchableRecipe,
  filter: ProteinFilter
): boolean {
  if (filter === "all") return true;
  const protein = getEffectiveProteinType(recipe);
  switch (filter) {
    case "no-meat":
      return protein !== "meat";
    case "vegetarian":
      return protein === "vegetarian" || protein === "vegan";
    case "fish":
      return protein === "fish";
    case "meat":
      return protein === "meat";
  }
}

/**
 * Score a single recipe against a tokenized search query.
 * Every token in the query must match at least one field (via exact substring
 * or IT/FR/EN synonym expansion). Returns null if any token fails to match.
 */
export function scoreRecipeMatch<T extends SearchableRecipe>(
  recipe: T,
  query: string
): SearchMatch<T> | null {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) {
    return { recipe, score: 0, matchedIngredients: [] };
  }

  const foldedTitle = foldLookupKey(recipe.title);
  const foldedDesc = foldLookupKey(recipe.description ?? "");
  const foldedSearchIndex = foldLookupKey(recipe.searchIndex ?? "");
  const foldedDish = foldLookupKey(recipe.dishCategory ?? "");
  const foldedTags = foldLookupKey(
    recipe.tags
      .map((slug) => `${slug} ${getTag(slug)?.label ?? ""}`)
      .join(" ")
  );
  const foldedIngredients = recipe.ingredients.map((name) => ({
    raw: name,
    folded: foldLookupKey(name),
  }));

  let totalScore = 0;
  const matchedIngredients = new Set<string>();

  // Bonus when full folded phrase appears directly in title
  const fullQuery = tokens.join(" ");
  if (tokens.length > 1 && foldedTitle.includes(fullQuery)) {
    totalScore += 30;
  }

  for (const token of tokens) {
    const variants = expandTokenVariants(token);
    let tokenScore = 0;

    for (const variant of variants) {
      const isDirect = variant === token;
      const weight = isDirect ? 1 : 0.8;

      if (foldedTitle.includes(variant)) {
        tokenScore = Math.max(tokenScore, 20 * weight);
      }

      for (const ing of foldedIngredients) {
        if (ing.folded.includes(variant)) {
          tokenScore = Math.max(tokenScore, 14 * weight);
          matchedIngredients.add(ing.raw);
        }
      }

      if (foldedSearchIndex.includes(variant)) {
        tokenScore = Math.max(tokenScore, 12 * weight);
      }

      if (foldedDish && foldedDish.includes(variant)) {
        tokenScore = Math.max(tokenScore, 10 * weight);
      }

      if (foldedTags.includes(variant)) {
        tokenScore = Math.max(tokenScore, 8 * weight);
      }

      if (foldedDesc.includes(variant)) {
        tokenScore = Math.max(tokenScore, 6 * weight);
      }
    }

    if (tokenScore === 0) {
      return null;
    }
    totalScore += tokenScore;
  }

  return {
    recipe,
    score: totalScore,
    matchedIngredients: Array.from(matchedIngredients),
  };
}

/**
 * Filter and rank recipes by text query, active tag slugs (OR within tags,
 * matching existing behaviour), and optional protein filter.
 */
export function filterAndRankRecipes<T extends SearchableRecipe>(
  recipes: T[],
  options: {
    query?: string;
    activeTags?: string[];
    proteinFilter?: ProteinFilter;
  }
): Array<SearchMatch<T>> {
  const query = options.query?.trim() ?? "";
  const activeTags = options.activeTags ?? [];
  const proteinFilter = options.proteinFilter ?? "all";

  const matches: Array<SearchMatch<T>> = [];

  for (const recipe of recipes) {
    if (
      activeTags.length > 0 &&
      !activeTags.some((tag) => recipe.tags.includes(tag))
    ) {
      continue;
    }

    if (!matchesProteinFilter(recipe, proteinFilter)) {
      continue;
    }

    const match = scoreRecipeMatch(recipe, query);
    if (match) {
      matches.push(match);
    }
  }

  if (query) {
    matches.sort((a, b) => b.score - a.score);
  }

  return matches;
}
