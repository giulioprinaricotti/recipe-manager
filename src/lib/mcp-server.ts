import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { refreshMealPlanShoppingListCache } from "./ai-shopping-list-db";
import { requireAuthenticatedUserId } from "./mcp-auth";
import {
  addRecipeToUserMealPlan,
  getUserMealPlanDetail,
  getUserTasteProfile,
  listUserMealPlans,
  removeRecipeFromUserMealPlan,
  suggestWeekForUser,
} from "./meal-plan-service";
import { enrichAndPersistRecipe } from "./recipe-enrichment-db";
import {
  createUserRecipe,
  getUserRecipeDetail,
  importRecipeFromUrlForUser,
  searchUserRecipes,
  updateUserRecipeTags,
} from "./recipe-service";
import { RECIPE_TAGS, TAG_CATEGORIES, type TagSlug } from "./tags";
import { getWeekStart, toWeekId } from "./weeks";

const TAG_SLUGS = RECIPE_TAGS.map((t) => t.slug) as [TagSlug, ...TagSlug[]];
const WEEK_ID_SCHEMA = z
  .string()
  .regex(/^\d{4}-W\d{2}$/, "Expected ISO week format YYYY-Www (e.g. 2026-W51)");

export type BackgroundTaskScheduler = (fn: () => Promise<void> | void) => void;

export interface RegisterToolsOptions {
  scheduleBackground?: BackgroundTaskScheduler;
}

function jsonResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(message: string) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: message }],
  };
}

function getCurrentWeekId(now: Date = new Date()): string {
  return toWeekId(getWeekStart(now));
}

function getNextWeekId(now: Date = new Date()): string {
  const next = getWeekStart(now);
  next.setUTCDate(next.getUTCDate() + 7);
  return toWeekId(next);
}

export const MCP_SERVER_INSTRUCTIONS = `dueforchette is a personal recipe manager and weekly meal planner for couples.
- All tools operate strictly on the authenticated user's recipes and meal plans.
- Week identifiers use ISO week format YYYY-Www (e.g. "2026-W51"). Call get_taste_profile first when planning a week to see currentWeekId, nextWeekId, recent history, protein mix, overdue seasonal ingredients, and couple constraints (3-4 recipes/week, max 1 meat, max 1-2 intense).
- Recipes can be searched across Italian, French, and English.
- Recipe deletion is intentionally unavailable via MCP; deletions happen only inside the dueforchette web app.`;

export function registerDueforchetteTools(
  server: McpServer,
  options: RegisterToolsOptions = {}
): void {
  const scheduleBackground: BackgroundTaskScheduler =
    options.scheduleBackground ??
    ((fn) => {
      Promise.resolve()
        .then(fn)
        .catch((err) => console.error("MCP background task failed:", err));
    });

  // ---------------------------------------------------------------------------
  // Read tools (FEN-39)
  // ---------------------------------------------------------------------------

  server.registerTool(
    "get_taste_profile",
    {
      title: "Get Taste Profile",
      description:
        "Returns the authenticated user's cooking profile: top most-cooked recipes, catalog & cooked protein distribution, the last 3 cooked weeks, overdue in-season star ingredients, current/next week IDs, and couple meal-planning constraints (3-4 recipes/week, max 1 meat, max 1-2 intense).",
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (_args, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const profile = await getUserTasteProfile(userId);
      return jsonResult(profile);
    }
  );

  server.registerTool(
    "search_recipes",
    {
      title: "Search Recipes",
      description:
        "Search and filter the user's recipe catalog across Italian, French, and English (matches titles, ingredients, synonyms, tags, and search index). Supports filtering by tags, protein category, favourites, and recipes not cooked in the last N weeks.",
      inputSchema: z.object({
        query: z
          .string()
          .max(200)
          .optional()
          .describe("Free-text search in IT, FR, or EN (e.g. 'zucca', 'saumon', 'quick pasta')."),
        tags: z
          .array(z.enum(TAG_SLUGS))
          .optional()
          .describe("Allowed tag slugs (matches recipes having at least one of these tags)."),
        protein: z
          .enum(["all", "no-meat", "vegetarian", "fish", "meat"])
          .optional()
          .describe("Optional protein filter."),
        favouritesOnly: z
          .boolean()
          .optional()
          .describe("If true, only return favourited recipes."),
        notCookedInWeeks: z
          .number()
          .int()
          .min(1)
          .max(104)
          .optional()
          .describe("Only return recipes never cooked or cooked at least N weeks ago."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Maximum number of results to return (default 30, max 100)."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (args, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const result = await searchUserRecipes(userId, {
        query: args.query,
        tags: args.tags,
        proteinFilter: args.protein,
        favouritesOnly: args.favouritesOnly,
        notCookedInWeeks: args.notCookedInWeeks,
        limit: args.limit,
      });
      return jsonResult(result);
    }
  );

  server.registerTool(
    "get_recipe",
    {
      title: "Get Recipe",
      description:
        "Fetch full details for a single recipe belonging to the user: structured ingredients, ordered instructions, prep/cook times, servings, tags, protein type, source URL, and when it was last cooked.",
      inputSchema: z.object({
        recipeId: z.string().min(1).describe("The recipe ID."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ recipeId }, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const recipe = await getUserRecipeDetail(userId, recipeId);
      if (!recipe) {
        return errorResult("Recipe not found.");
      }
      return jsonResult(recipe);
    }
  );

  server.registerTool(
    "list_meal_plans",
    {
      title: "List Meal Plans",
      description:
        "List the user's weekly meal plans over a date/week range, including recipe titles, total cooking times, meat count, and intense-recipe counter.",
      inputSchema: z.object({
        pastWeeks: z
          .number()
          .int()
          .min(0)
          .max(52)
          .optional()
          .describe("Number of past weeks to include (default 8). Ignored if fromWeekId/toWeekId is provided."),
        futureWeeks: z
          .number()
          .int()
          .min(0)
          .max(16)
          .optional()
          .describe("Number of future weeks to include (default 4). Ignored if fromWeekId/toWeekId is provided."),
        fromWeekId: WEEK_ID_SCHEMA.optional().describe(
          "Start ISO week (inclusive), e.g. '2026-W40'."
        ),
        toWeekId: WEEK_ID_SCHEMA.optional().describe(
          "End ISO week (inclusive), e.g. '2026-W52'."
        ),
        includeEmpty: z
          .boolean()
          .optional()
          .describe("If true, also include empty weeks in the range."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (args, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const result = await listUserMealPlans(userId, args);
      if ("error" in result) {
        return errorResult(result.error);
      }
      return jsonResult(result);
    }
  );

  server.registerTool(
    "get_meal_plan",
    {
      title: "Get Meal Plan",
      description:
        "Get a specific week's meal plan (defaults to the current week), including its recipes, total cooking effort, intense count, and clean aggregated Bring! shopping list.",
      inputSchema: z.object({
        weekId: WEEK_ID_SCHEMA.optional().describe(
          "ISO week identifier (e.g. '2026-W51'). Defaults to the current week."
        ),
        lang: z
          .enum(["it", "fr", "en"])
          .optional()
          .describe("Language for the aggregated shopping list (default 'it')."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ weekId, lang }, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const targetWeekId = weekId ?? getCurrentWeekId();
      const result = await getUserMealPlanDetail(
        userId,
        targetWeekId,
        lang ?? "it"
      );
      if ("error" in result) {
        return errorResult(result.error);
      }
      return jsonResult(result);
    }
  );

  server.registerTool(
    "list_tags",
    {
      title: "List Allowed Tags",
      description:
        "Returns the complete list of allowed recipe tag slugs, labels, and categories in dueforchette.",
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (_args, ctx) => {
      requireAuthenticatedUserId(ctx.http?.authInfo);
      return jsonResult({
        categories: TAG_CATEGORIES,
        tags: RECIPE_TAGS.map(({ slug, label, category }) => ({
          slug,
          label,
          category,
        })),
      });
    }
  );

  // ---------------------------------------------------------------------------
  // Write & planning tools (FEN-40 — intentionally NO recipe delete tool)
  // ---------------------------------------------------------------------------

  server.registerTool(
    "create_recipe",
    {
      title: "Create Recipe",
      description:
        "Save a new private recipe to the authenticated user's catalog and trigger multilingual search/protein enrichment in the background. IMPORTANT: Keep ingredient names clean, concise, and in the desired language (e.g. Italian when creating recipes in Italian, without prep notes or quantities embedded in the name — put numeric quantities in 'quantity' and units like 'g', 'ml', 'tbsp' in 'unit') so the Bring! shopping list stays clean.",
      inputSchema: z.object({
        title: z.string().trim().min(1).max(200).describe("Recipe title."),
        description: z
          .string()
          .max(2000)
          .optional()
          .describe("Short summary of the dish."),
        servings: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Number of servings (typically 2 for a couple)."),
        prepTime: z
          .number()
          .int()
          .min(0)
          .max(1440)
          .optional()
          .describe("Active prep time in minutes."),
        cookTime: z
          .number()
          .int()
          .min(0)
          .max(1440)
          .optional()
          .describe("Cooking time in minutes."),
        tags: z
          .array(z.enum(TAG_SLUGS))
          .optional()
          .describe("Allowed tag slugs (call list_tags to inspect valid values)."),
        sourceUrl: z
          .string()
          .url()
          .optional()
          .describe("Original source URL if adapted from the web."),
        ingredients: z
          .array(
            z.object({
              name: z
                .string()
                .trim()
                .min(1)
                .max(200)
                .describe(
                  "Clean ingredient name in the desired language (e.g. 'zucca', 'cipolla rossa', 'olio extravergine d\\'oliva')."
                ),
              quantity: z
                .string()
                .max(40)
                .optional()
                .describe("Quantity only, e.g. '300', '2', '1/2', 'q.b.'."),
              unit: z
                .string()
                .max(40)
                .optional()
                .describe("Unit only, e.g. 'g', 'ml', 'tbsp', 'cloves'. Omit for plain counts."),
              optional: z.boolean().optional(),
            })
          )
          .min(1)
          .max(100),
        instructions: z
          .array(z.string().trim().min(1).max(2000))
          .min(1)
          .max(100)
          .describe("Ordered cooking steps."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
    },
    async (args, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const result = await createUserRecipe(userId, args);
      if ("error" in result) {
        return errorResult(result.error);
      }

      scheduleBackground(() => enrichAndPersistRecipe(result.recipe.id));
      return jsonResult(result.recipe);
    }
  );

  server.registerTool(
    "import_recipe_from_url",
    {
      title: "Import Recipe From URL",
      description:
        "Scrape a recipe page using schema.org/Recipe JSON-LD structured markup, clean its ingredients and suggest tags with AI when available, and save it as a private recipe for the authenticated user. If the site lacks structured recipe markup, returns a clear error so you can fall back to create_recipe.",
      inputSchema: z.object({
        url: z.string().url().describe("Public http(s) URL of the recipe page."),
        tags: z
          .array(z.enum(TAG_SLUGS))
          .optional()
          .describe("Optional additional allowed tag slugs to attach."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
    },
    async ({ url, tags }, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const result = await importRecipeFromUrlForUser(userId, url, tags);
      if ("error" in result) {
        return errorResult(result.error);
      }

      scheduleBackground(() => enrichAndPersistRecipe(result.recipe.id));
      return jsonResult(result.recipe);
    }
  );

  server.registerTool(
    "update_recipe_tags",
    {
      title: "Update Recipe Tags",
      description:
        "Replace the tags on one of the authenticated user's recipes using only allowed dueforchette tag slugs.",
      inputSchema: z.object({
        recipeId: z.string().min(1).describe("The recipe ID."),
        tags: z
          .array(z.enum(TAG_SLUGS))
          .describe("Complete replacement list of allowed tag slugs."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ recipeId, tags }, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const result = await updateUserRecipeTags(userId, recipeId, tags);
      if ("error" in result) {
        return errorResult(result.error);
      }

      scheduleBackground(() => enrichAndPersistRecipe(recipeId));
      return jsonResult(result);
    }
  );

  server.registerTool(
    "suggest_week",
    {
      title: "Suggest Weekly Menu",
      description:
        "Generate a balanced weekly meal plan proposal from the user's catalog respecting seasonality, recency cooldown, dish variety, max-meat cap (default 1), and max-intense cap (default 1, relaxing softly to 2). Does not save changes — use add_to_meal_plan to commit selected recipes.",
      inputSchema: z.object({
        weekId: WEEK_ID_SCHEMA.optional().describe(
          "Target ISO week (defaults to next week)."
        ),
        count: z
          .number()
          .int()
          .min(1)
          .max(7)
          .optional()
          .describe("Number of recipes to propose (default 4)."),
        maxMeat: z
          .number()
          .int()
          .min(0)
          .max(7)
          .nullable()
          .optional()
          .describe("Maximum meat recipes (default 1; pass null for no cap)."),
        maxIntense: z
          .number()
          .int()
          .min(0)
          .max(7)
          .nullable()
          .optional()
          .describe("Maximum intense recipes (default 1; pass null for no cap)."),
        cooldownWeeks: z
          .number()
          .int()
          .min(0)
          .max(26)
          .optional()
          .describe("Avoid recipes cooked within this many weeks (default 3)."),
        excludeIds: z
          .array(z.string())
          .optional()
          .describe("Recipe IDs to exclude from the proposal."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
      },
    },
    async (args, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const targetWeekId = args.weekId ?? getNextWeekId();
      const result = await suggestWeekForUser(userId, targetWeekId, {
        count: args.count,
        maxMeat: args.maxMeat,
        maxIntense: args.maxIntense,
        cooldownWeeks: args.cooldownWeeks,
        excludeIds: args.excludeIds,
      });
      if ("error" in result) {
        return errorResult(result.error);
      }
      return jsonResult(result);
    }
  );

  server.registerTool(
    "add_to_meal_plan",
    {
      title: "Add Recipe to Meal Plan",
      description:
        "Add one of the authenticated user's recipes to a week's meal plan and refresh the cached Bring! shopping list in the background.",
      inputSchema: z.object({
        weekId: WEEK_ID_SCHEMA.describe("Target ISO week (e.g. '2026-W52')."),
        recipeId: z.string().min(1).describe("The recipe ID to add."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
    },
    async ({ weekId, recipeId }, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const result = await addRecipeToUserMealPlan(userId, weekId, recipeId);
      if ("error" in result) {
        return errorResult(result.error);
      }

      scheduleBackground(() =>
        refreshMealPlanShoppingListCache(userId, result.weekStart)
      );

      return jsonResult({
        added: true,
        weekId: result.weekId,
        recipeId: result.recipeId,
        recipeTitle: result.recipeTitle,
      });
    }
  );

  server.registerTool(
    "remove_from_meal_plan",
    {
      title: "Remove Recipe from Meal Plan",
      description:
        "Remove a recipe from a week's meal plan (does not delete the recipe from the catalog) and refresh the cached Bring! shopping list in the background.",
      inputSchema: z.object({
        weekId: WEEK_ID_SCHEMA.describe("Target ISO week (e.g. '2026-W52')."),
        recipeId: z.string().min(1).describe("The recipe ID to remove from the week."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
    },
    async ({ weekId, recipeId }, ctx) => {
      const userId = requireAuthenticatedUserId(ctx.http?.authInfo);
      const result = await removeRecipeFromUserMealPlan(
        userId,
        weekId,
        recipeId
      );
      if ("error" in result) {
        return errorResult(result.error);
      }

      scheduleBackground(() =>
        refreshMealPlanShoppingListCache(userId, result.weekStart)
      );

      return jsonResult({
        removed: result.removedCount > 0,
        weekId: result.weekId,
        recipeId: result.recipeId,
      });
    }
  );
}
