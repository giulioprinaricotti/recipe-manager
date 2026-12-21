import { prisma } from "./prisma";
import { canViewRecipe } from "./recipe-access";
import {
  buildFallbackEnrichment,
  inferProteinTypeHeuristic,
  isProteinType,
  type ProteinType,
} from "./recipe-enrichment";
import { getRecipeTotalMinutes, isIntenseRecipe } from "./recipe-effort";
import {
  filterAndRankRecipes,
  type ProteinFilter,
} from "./recipe-search";
import { formatLastCooked, weeksSince } from "./meal-history";
import { getLastCookedMapForUser } from "./meal-history-db";
import { parseIngredient } from "./ingredient-parser";
import {
  cleanRecipeIngredientsWithAI,
  isIngredientCleanerEnabled,
  type CleanedIngredientRow,
} from "./ingredient-cleaner";
import { scrapeRecipe, type ScrapedRecipe } from "./recipe-scraper";
import { UnsafeUrlError } from "./safe-fetch";
import { getTag, RECIPE_TAGS, type TagSlug } from "./tags";
import { getWeekStart, toWeekId } from "./weeks";

const VALID_TAG_SLUGS = new Set<string>(RECIPE_TAGS.map((t) => t.slug));

export interface CreateRecipeIngredientInput {
  name: string;
  quantity?: string | null;
  unit?: string | null;
  optional?: boolean;
  alternativeGroupId?: string | null;
}

export interface CreateRecipeInput {
  title: string;
  description?: string | null;
  sourceUrl?: string | null;
  imageUrl?: string | null;
  imageAttribution?: string | null;
  servings?: number | null;
  prepTime?: number | null;
  cookTime?: number | null;
  tags?: string[];
  ingredients: CreateRecipeIngredientInput[];
  instructions: string[];
}

export interface CreatedRecipeSummary {
  id: string;
  title: string;
  tags: string[];
  proteinType: string | null;
  dishCategory: string | null;
}

export async function createUserRecipe(
  userId: string,
  input: CreateRecipeInput
): Promise<{ recipe: CreatedRecipeSummary } | { error: string }> {
  const title = input.title.trim();
  if (!title) {
    return { error: "Recipe title is required" };
  }

  const validTags = Array.from(
    new Set((input.tags ?? []).filter((slug) => Boolean(getTag(slug))))
  );

  const cleanedIngredients = input.ingredients
    .map((ing) => ({
      name: ing.name.trim(),
      quantity: ing.quantity?.trim() || null,
      unit: ing.unit?.trim() || null,
      optional: Boolean(ing.optional),
      alternativeGroupId: ing.alternativeGroupId ?? null,
    }))
    .filter((ing) => ing.name.length > 0)
    .map((ing, order) => ({ ...ing, order }));

  const cleanedInstructions = input.instructions
    .map((step) => step.trim())
    .filter((step) => step.length > 0)
    .map((description, i) => ({
      stepNumber: i + 1,
      description,
    }));

  const fallback = buildFallbackEnrichment({
    title,
    description: input.description,
    ingredients: cleanedIngredients.map((ing) => ing.name),
    tags: validTags,
  });

  const created = await prisma.recipe.create({
    data: {
      userId,
      title,
      description: input.description?.trim() || null,
      sourceUrl: input.sourceUrl?.trim() || null,
      imageUrl: input.imageUrl?.trim() || null,
      imageAttribution: input.imageAttribution?.trim() || null,
      servings: input.servings ?? null,
      prepTime: input.prepTime ?? null,
      cookTime: input.cookTime ?? null,
      tags: validTags,
      searchIndex: fallback.searchIndex,
      proteinType: fallback.proteinType,
      dishCategory: fallback.dishCategory,
      ingredients: {
        create: cleanedIngredients,
      },
      instructions: {
        create: cleanedInstructions,
      },
    },
    select: {
      id: true,
      title: true,
      tags: true,
      proteinType: true,
      dishCategory: true,
    },
  });

  return { recipe: created };
}

export interface ScrapedAndCleanedRecipe extends ScrapedRecipe {
  tags?: TagSlug[];
  structuredIngredients?: CleanedIngredientRow[];
}

export async function scrapeAndCleanRecipeUrl(
  url: string
): Promise<{ data: ScrapedAndCleanedRecipe } | { error: string }> {
  try {
    const normalizedUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const data = await scrapeRecipe(normalizedUrl);
    if (!data) {
      return {
        error:
          "No recipe data found at this URL. The site may not use structured recipe markup (schema.org/Recipe JSON-LD).",
      };
    }

    if (isIngredientCleanerEnabled() && data.ingredients.length > 0) {
      const parsed = data.ingredients.map((raw) => parseIngredient(raw));
      const cleaned = await cleanRecipeIngredientsWithAI({
        title: data.title,
        ingredients: parsed,
        instructions: data.instructions,
        suggestTags: true,
      });
      if (cleaned) {
        return {
          data: {
            ...data,
            structuredIngredients: cleaned.ingredients,
            tags: cleaned.tags,
          },
        };
      }
    }

    return { data };
  } catch (err) {
    if (err instanceof UnsafeUrlError) return { error: err.message };
    if (err instanceof Error && err.name === "TimeoutError") {
      return { error: "The site took too long to respond." };
    }
    const message = err instanceof Error ? err.message : "Failed to fetch URL";
    return { error: message };
  }
}

export async function importRecipeFromUrlForUser(
  userId: string,
  url: string,
  extraTags?: string[]
): Promise<
  | {
      recipe: CreatedRecipeSummary & {
        sourceUrl: string;
        ingredientCount: number;
        instructionCount: number;
      };
    }
  | { error: string }
> {
  const scraped = await scrapeAndCleanRecipeUrl(url);
  if ("error" in scraped) {
    return scraped;
  }

  const { data } = scraped;
  const structuredIngredients: CreateRecipeIngredientInput[] =
    data.structuredIngredients
      ? data.structuredIngredients
      : data.ingredients.map((raw) => parseIngredient(raw));

  const mergedTags = Array.from(
    new Set([...(data.tags ?? []), ...(extraTags ?? [])])
  );

  const created = await createUserRecipe(userId, {
    title: data.title,
    description: data.description,
    sourceUrl: data.sourceUrl,
    imageUrl: data.imageUrl,
    servings: data.servings,
    prepTime: data.prepTime,
    cookTime: data.cookTime,
    tags: mergedTags,
    ingredients: structuredIngredients,
    instructions: data.instructions,
  });

  if ("error" in created) {
    return created;
  }

  return {
    recipe: {
      ...created.recipe,
      sourceUrl: data.sourceUrl,
      ingredientCount: structuredIngredients.length,
      instructionCount: data.instructions.length,
    },
  };
}

export async function updateUserRecipeTags(
  userId: string,
  recipeId: string,
  tags: string[]
): Promise<{ id: string; title: string; tags: TagSlug[] } | { error: string }> {
  const sanitised = Array.from(
    new Set(tags.filter((t): t is TagSlug => VALID_TAG_SLUGS.has(t)))
  );

  const recipe = await prisma.recipe.findUnique({
    where: { id: recipeId, userId },
    select: { id: true, title: true },
  });

  if (!recipe) {
    return { error: "Recipe not found" };
  }

  await prisma.recipe.update({
    where: { id: recipeId },
    data: { tags: sanitised },
  });

  return { id: recipe.id, title: recipe.title, tags: sanitised };
}

export interface SearchUserRecipesOptions {
  query?: string;
  tags?: string[];
  proteinFilter?: ProteinFilter;
  favouritesOnly?: boolean;
  notCookedInWeeks?: number;
  limit?: number;
}

export interface RecipeSearchItem {
  id: string;
  title: string;
  description: string | null;
  tags: string[];
  proteinType: ProteinType;
  dishCategory: string | null;
  prepTime: number | null;
  cookTime: number | null;
  totalMinutes: number | null;
  isIntense: boolean;
  servings: number | null;
  isFavourite: boolean;
  isOwn: boolean;
  lastCookedWeek: string | null;
  lastCookedLabel: string;
  matchedIngredients: string[];
}

export async function searchUserRecipes(
  userId: string,
  options: SearchUserRecipesOptions = {},
  now: Date = new Date()
): Promise<{ totalMatches: number; recipes: RecipeSearchItem[] }> {
  const currentWeekStart = getWeekStart(now);
  const [favourites, lastCookedMap] = await Promise.all([
    prisma.favourite.findMany({
      where: { userId },
      select: { recipeId: true },
    }),
    getLastCookedMapForUser(userId, now),
  ]);
  const favouriteIds = new Set(favourites.map((f) => f.recipeId));

  const where = options.favouritesOnly
    ? { id: { in: Array.from(favouriteIds) } }
    : {
        OR: [{ userId }, { id: { in: Array.from(favouriteIds) } }],
      };

  const recipes = await prisma.recipe.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      userId: true,
      title: true,
      description: true,
      prepTime: true,
      cookTime: true,
      servings: true,
      tags: true,
      searchIndex: true,
      proteinType: true,
      dishCategory: true,
      ingredients: {
        orderBy: { order: "asc" },
        select: { name: true },
      },
    },
  });

  const searchable = recipes.map((r) => ({
    ...r,
    ingredients: r.ingredients.map((i) => i.name),
  }));

  const ranked = filterAndRankRecipes(searchable, {
    query: options.query,
    activeTags: options.tags,
    proteinFilter: options.proteinFilter ?? "all",
  });

  const filtered =
    typeof options.notCookedInWeeks === "number" && options.notCookedInWeeks > 0
      ? ranked.filter(({ recipe }) => {
          const lastCooked = lastCookedMap.get(recipe.id) ?? null;
          if (!lastCooked) return true;
          const w = weeksSince(lastCooked, currentWeekStart);
          return w !== null && w >= options.notCookedInWeeks!;
        })
      : ranked;

  const limit = Math.min(Math.max(options.limit ?? 30, 1), 100);

  return {
    totalMatches: filtered.length,
    recipes: filtered.slice(0, limit).map(({ recipe, matchedIngredients }) => {
      const lastCooked = lastCookedMap.get(recipe.id) ?? null;
      const proteinType: ProteinType = isProteinType(recipe.proteinType)
        ? recipe.proteinType
        : inferProteinTypeHeuristic(recipe.tags, recipe.ingredients, recipe.title);
      return {
        id: recipe.id,
        title: recipe.title,
        description: recipe.description,
        tags: recipe.tags,
        proteinType,
        dishCategory: recipe.dishCategory,
        prepTime: recipe.prepTime,
        cookTime: recipe.cookTime,
        totalMinutes: getRecipeTotalMinutes(recipe),
        isIntense: isIntenseRecipe(recipe),
        servings: recipe.servings,
        isFavourite: favouriteIds.has(recipe.id),
        isOwn: recipe.userId === userId,
        lastCookedWeek: lastCooked ? toWeekId(lastCooked) : null,
        lastCookedLabel: formatLastCooked(lastCooked, now),
        matchedIngredients,
      };
    }),
  };
}

export interface RecipeDetail {
  id: string;
  title: string;
  description: string | null;
  sourceUrl: string | null;
  servings: number | null;
  prepTime: number | null;
  cookTime: number | null;
  totalMinutes: number | null;
  isIntense: boolean;
  tags: string[];
  proteinType: ProteinType;
  dishCategory: string | null;
  isOwn: boolean;
  lastCookedWeek: string | null;
  lastCookedLabel: string;
  ingredients: Array<{
    quantity: string | null;
    unit: string | null;
    name: string;
    optional: boolean;
  }>;
  instructions: Array<{
    stepNumber: number;
    description: string;
  }>;
}

export async function getUserRecipeDetail(
  userId: string,
  recipeId: string,
  now: Date = new Date()
): Promise<RecipeDetail | null> {
  const access = await canViewRecipe(recipeId, userId);
  if (!access.allowed) {
    return null;
  }

  const [recipe, lastCookedMap] = await Promise.all([
    prisma.recipe.findUnique({
      where: { id: recipeId },
      select: {
        id: true,
        title: true,
        description: true,
        sourceUrl: true,
        servings: true,
        prepTime: true,
        cookTime: true,
        tags: true,
        proteinType: true,
        dishCategory: true,
        ingredients: {
          orderBy: { order: "asc" },
          select: {
            quantity: true,
            unit: true,
            name: true,
            optional: true,
          },
        },
        instructions: {
          orderBy: { stepNumber: "asc" },
          select: {
            stepNumber: true,
            description: true,
          },
        },
      },
    }),
    getLastCookedMapForUser(userId, now),
  ]);

  if (!recipe) return null;

  const ingredientNames = recipe.ingredients.map((i) => i.name);
  const proteinType: ProteinType = isProteinType(recipe.proteinType)
    ? recipe.proteinType
    : inferProteinTypeHeuristic(recipe.tags, ingredientNames, recipe.title);
  const lastCooked = lastCookedMap.get(recipe.id) ?? null;

  return {
    id: recipe.id,
    title: recipe.title,
    description: recipe.description,
    sourceUrl: recipe.sourceUrl,
    servings: recipe.servings,
    prepTime: recipe.prepTime,
    cookTime: recipe.cookTime,
    totalMinutes: getRecipeTotalMinutes(recipe),
    isIntense: isIntenseRecipe(recipe),
    tags: recipe.tags,
    proteinType,
    dishCategory: recipe.dishCategory,
    isOwn: access.isOwn,
    lastCookedWeek: lastCooked ? toWeekId(lastCooked) : null,
    lastCookedLabel: formatLastCooked(lastCooked, now),
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
  };
}
