import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { hashSecret, verifyBearerToken } from "./mcp-auth";
import { registerDueforchetteTools } from "./mcp-server";

interface MockRecipe {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  imageAttribution: string | null;
  servings: number | null;
  prepTime: number | null;
  cookTime: number | null;
  tags: string[];
  searchIndex: string | null;
  proteinType: string | null;
  dishCategory: string | null;
  updatedAt: Date;
  ingredients: Array<{
    name: string;
    quantity: string | null;
    unit: string | null;
    order: number;
    optional: boolean;
    alternativeGroupId: string | null;
  }>;
  instructions: Array<{ stepNumber: number; description: string }>;
}

interface MockMealPlan {
  id: string;
  userId: string;
  weekStart: Date;
  shoppingListCache: unknown;
  shoppingListHash: string | null;
  items: Array<{ id: string; mealPlanId: string; recipeId: string; order: number }>;
}

interface MockToken {
  id: string;
  userId: string;
  kind: string;
  clientId: string | null;
  tokenHash: string;
  scopes: string[];
  expiresAt: Date | null;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
}

const state = vi.hoisted(() => ({
  recipes: [] as MockRecipe[],
  mealPlans: [] as MockMealPlan[],
  favourites: [] as Array<{ userId: string; recipeId: string }>,
  tokens: [] as MockToken[],
  nextId: 1,
}));

const scrapeRecipeMock = vi.hoisted(() => vi.fn());
const enrichMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const refreshCacheMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("./recipe-scraper", () => ({
  scrapeRecipe: scrapeRecipeMock,
}));

vi.mock("./recipe-enrichment-db", () => ({
  enrichAndPersistRecipe: enrichMock,
}));

vi.mock("./ai-shopping-list-db", () => ({
  resolveMealPlanShoppingList: vi.fn(async ({ rawIngredients }) =>
    rawIngredients.map(
      (
        i: {
          name: string;
          quantity?: string | null;
          unit?: string | null;
          optional?: boolean;
        },
        index: number
      ) => ({
        index,
        name: i.name,
        quantity: i.quantity ?? null,
        unit: i.unit ?? null,
        optional: Boolean(i.optional),
        alternativeGroupId: null,
        isPantry: false,
        formattedLine: [i.quantity, i.unit, i.name].filter(Boolean).join(" "),
      })
    )
  ),
  refreshMealPlanShoppingListCache: refreshCacheMock,
}));

vi.mock("./prisma", () => {
  const findPlan = (userId: string, weekStart: Date) =>
    state.mealPlans.find(
      (p) => p.userId === userId && p.weekStart.getTime() === weekStart.getTime()
    );

  const hydratePlan = (plan: MockMealPlan) => ({
    ...plan,
    items: [...plan.items]
      .sort((a, b) => a.order - b.order)
      .map((item) => ({
        ...item,
        recipe: state.recipes.find((r) => r.id === item.recipeId)!,
      })),
  });

  return {
    prisma: {
      apiToken: {
        findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) =>
          state.tokens.find((t) => t.tokenHash === where.tokenHash) ?? null
        ),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: { lastUsedAt: Date } }) => {
          const tok = state.tokens.find((t) => t.id === where.id);
          if (tok) tok.lastUsedAt = data.lastUsedAt;
          return tok;
        }),
      },
      favourite: {
        findMany: vi.fn(async ({ where }: { where: { userId: string } }) =>
          state.favourites.filter((f) => f.userId === where.userId)
        ),
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { userId_recipeId: { userId: string; recipeId: string } };
          }) =>
            state.favourites.find(
              (f) =>
                f.userId === where.userId_recipeId.userId &&
                f.recipeId === where.userId_recipeId.recipeId
            ) ?? null
        ),
      },
      recipe: {
        findUnique: vi.fn(
          async ({ where }: { where: { id: string; userId?: string } }) =>
            state.recipes.find(
              (r) =>
                r.id === where.id &&
                (where.userId === undefined || r.userId === where.userId)
            ) ?? null
        ),
        findMany: vi.fn(
          async ({
            where,
          }: {
            where?: {
              userId?: string;
              id?: { in: string[] };
              OR?: Array<{ userId?: string; id?: { in: string[] } }>;
            };
          }) => {
            return state.recipes.filter((r) => {
              if (!where) return true;
              if (where.userId && r.userId !== where.userId) return false;
              if (where.id?.in && !where.id.in.includes(r.id)) return false;
              if (where.OR) {
                return where.OR.some(
                  (clause) =>
                    (clause.userId !== undefined && r.userId === clause.userId) ||
                    (clause.id?.in !== undefined && clause.id.in.includes(r.id))
                );
              }
              return true;
            });
          }
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const id = `rec-created-${state.nextId++}`;
          const created: MockRecipe = {
            id,
            userId: data.userId as string,
            title: data.title as string,
            description: (data.description as string | null) ?? null,
            sourceUrl: (data.sourceUrl as string | null) ?? null,
            imageUrl: (data.imageUrl as string | null) ?? null,
            imageAttribution: (data.imageAttribution as string | null) ?? null,
            servings: (data.servings as number | null) ?? null,
            prepTime: (data.prepTime as number | null) ?? null,
            cookTime: (data.cookTime as number | null) ?? null,
            tags: (data.tags as string[]) ?? [],
            searchIndex: (data.searchIndex as string | null) ?? null,
            proteinType: (data.proteinType as string | null) ?? null,
            dishCategory: (data.dishCategory as string | null) ?? null,
            updatedAt: new Date(),
            ingredients: (
              (data.ingredients as { create?: MockRecipe["ingredients"] })?.create ??
              []
            ),
            instructions: (
              (data.instructions as { create?: MockRecipe["instructions"] })?.create ??
              []
            ),
          };
          state.recipes.push(created);
          return created;
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Partial<MockRecipe>;
          }) => {
            const rec = state.recipes.find((r) => r.id === where.id);
            if (!rec) throw new Error("Not found");
            Object.assign(rec, data);
            return rec;
          }
        ),
      },
      mealPlan: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { userId_weekStart: { userId: string; weekStart: Date } };
          }) => {
            const plan = findPlan(
              where.userId_weekStart.userId,
              where.userId_weekStart.weekStart
            );
            return plan ? hydratePlan(plan) : null;
          }
        ),
        findMany: vi.fn(
          async ({
            where,
          }: {
            where: {
              userId: string;
              weekStart?: { gte?: Date; lte?: Date };
            };
          }) =>
            state.mealPlans
              .filter((p) => {
                if (p.userId !== where.userId) return false;
                if (where.weekStart?.gte && p.weekStart < where.weekStart.gte)
                  return false;
                if (where.weekStart?.lte && p.weekStart > where.weekStart.lte)
                  return false;
                return true;
              })
              .sort((a, b) => b.weekStart.getTime() - a.weekStart.getTime())
              .map(hydratePlan)
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
          }: {
            where: { userId_weekStart: { userId: string; weekStart: Date } };
            create: { userId: string; weekStart: Date };
          }) => {
            let plan = findPlan(
              where.userId_weekStart.userId,
              where.userId_weekStart.weekStart
            );
            if (!plan) {
              plan = {
                id: `mp-${state.nextId++}`,
                userId: create.userId,
                weekStart: create.weekStart,
                shoppingListCache: null,
                shoppingListHash: null,
                items: [],
              };
              state.mealPlans.push(plan);
            }
            return plan;
          }
        ),
      },
      mealPlanItem: {
        findFirst: vi.fn(async ({ where }: { where: { mealPlanId: string } }) => {
          const plan = state.mealPlans.find((p) => p.id === where.mealPlanId);
          if (!plan || plan.items.length === 0) return null;
          return [...plan.items].sort((a, b) => b.order - a.order)[0];
        }),
        findMany: vi.fn(
          async ({
            where,
          }: {
            where: { mealPlan: { userId: string; weekStart?: { lte?: Date } } };
          }) => {
            const results: Array<{
              recipeId: string;
              mealPlan: { weekStart: Date };
            }> = [];
            for (const plan of state.mealPlans) {
              if (plan.userId !== where.mealPlan.userId) continue;
              if (
                where.mealPlan.weekStart?.lte &&
                plan.weekStart > where.mealPlan.weekStart.lte
              ) {
                continue;
              }
              for (const item of plan.items) {
                results.push({
                  recipeId: item.recipeId,
                  mealPlan: { weekStart: plan.weekStart },
                });
              }
            }
            return results;
          }
        ),
        create: vi.fn(
          async ({
            data,
          }: {
            data: { mealPlanId: string; recipeId: string; order: number };
          }) => {
            const plan = state.mealPlans.find((p) => p.id === data.mealPlanId)!;
            if (plan.items.some((i) => i.recipeId === data.recipeId)) {
              throw new Error("Unique constraint failed");
            }
            const item = { id: `mpi-${state.nextId++}`, ...data };
            plan.items.push(item);
            return item;
          }
        ),
        deleteMany: vi.fn(
          async ({
            where,
          }: {
            where: { mealPlanId: string; recipeId: string };
          }) => {
            const plan = state.mealPlans.find((p) => p.id === where.mealPlanId);
            if (!plan) return { count: 0 };
            const before = plan.items.length;
            plan.items = plan.items.filter((i) => i.recipeId !== where.recipeId);
            return { count: before - plan.items.length };
          }
        ),
      },
    },
  };
});

const TOKEN_A = "df_user_a_secret_token_1234567890";
const TOKEN_B = "df_user_b_secret_token_1234567890";
const TOKEN_REVOKED = "df_revoked_token_1234567890";

async function parseMcpResponse(res: Response): Promise<Record<string, unknown>> {
  const ct = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (ct.includes("application/json")) {
    return JSON.parse(text);
  }
  // Streamable HTTP SSE format: extract last `data: {...}` line
  const dataLines = text
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  return JSON.parse(dataLines[dataLines.length - 1]);
}

describe("MCP server (/api/mcp) — auth, tools, and multi-tenant isolation", () => {
  let scheduledTasks: Array<() => Promise<void> | void>;
  let handler: (req: Request) => Promise<Response>;

  async function rpc(
    token: string | null,
    method: string,
    params: Record<string, unknown> = {}
  ) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const req = new Request("https://www.dueforchette.it/api/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }),
    });
    return handler(req);
  }

  async function callTool(
    token: string,
    name: string,
    args: Record<string, unknown> = {}
  ) {
    const res = await rpc(token, "tools/call", { name, arguments: args });
    expect(res.status).toBe(200);
    const payload = await parseMcpResponse(res);
    return payload.result as {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    scheduledTasks = [];
    state.nextId = 1;
    state.favourites = [];
    state.tokens = [
      {
        id: "tok-a",
        userId: "user-a",
        kind: "personal",
        clientId: null,
        tokenHash: hashSecret(TOKEN_A),
        scopes: ["mcp"],
        expiresAt: null,
        revokedAt: null,
        lastUsedAt: null,
      },
      {
        id: "tok-b",
        userId: "user-b",
        kind: "personal",
        clientId: null,
        tokenHash: hashSecret(TOKEN_B),
        scopes: ["mcp"],
        expiresAt: null,
        revokedAt: null,
        lastUsedAt: null,
      },
      {
        id: "tok-rev",
        userId: "user-a",
        kind: "personal",
        clientId: null,
        tokenHash: hashSecret(TOKEN_REVOKED),
        scopes: ["mcp"],
        expiresAt: null,
        revokedAt: new Date("2026-12-01T00:00:00Z"),
        lastUsedAt: null,
      },
    ];

    state.recipes = [
      {
        id: "rec-a-1",
        userId: "user-a",
        title: "Velouté de potimarron",
        description: "Autumn pumpkin soup",
        sourceUrl: null,
        imageUrl: null,
        imageAttribution: null,
        servings: 2,
        prepTime: 15,
        cookTime: 25,
        tags: ["autumn", "vegetarian", "main"],
        searchIndex: "zucca pumpkin soup vellutata",
        proteinType: "vegetarian",
        dishCategory: "soup",
        updatedAt: new Date("2026-12-10T00:00:00Z"),
        ingredients: [
          {
            name: "potimarron",
            quantity: "600",
            unit: "g",
            order: 0,
            optional: false,
            alternativeGroupId: null,
          },
        ],
        instructions: [{ stepNumber: 1, description: "Simmer and blend." }],
      },
      {
        id: "rec-b-secret",
        userId: "user-b",
        title: "User B Secret Lasagna",
        description: "Private recipe of user B",
        sourceUrl: null,
        imageUrl: null,
        imageAttribution: null,
        servings: 4,
        prepTime: 40,
        cookTime: 50,
        tags: ["winter", "main"],
        searchIndex: "lasagna carne meat",
        proteinType: "meat",
        dishCategory: "pasta",
        updatedAt: new Date("2026-12-15T00:00:00Z"),
        ingredients: [
          {
            name: "ragù",
            quantity: "500",
            unit: "g",
            order: 0,
            optional: false,
            alternativeGroupId: null,
          },
        ],
        instructions: [{ stepNumber: 1, description: "Bake 45 minutes." }],
      },
    ];

    state.mealPlans = [
      {
        id: "mp-a-w50",
        userId: "user-a",
        weekStart: new Date("2026-12-07T00:00:00.000Z"), // 2026-W50
        shoppingListCache: null,
        shoppingListHash: null,
        items: [
          {
            id: "mpi-1",
            mealPlanId: "mp-a-w50",
            recipeId: "rec-a-1",
            order: 0,
          },
        ],
      },
      {
        id: "mp-b-w50",
        userId: "user-b",
        weekStart: new Date("2026-12-07T00:00:00.000Z"),
        shoppingListCache: null,
        shoppingListHash: null,
        items: [
          {
            id: "mpi-2",
            mealPlanId: "mp-b-w50",
            recipeId: "rec-b-secret",
            order: 0,
          },
        ],
      },
    ];

    const core = createMcpHandler(
      (server) => {
        registerDueforchetteTools(server, {
          scheduleBackground: (fn) => {
            scheduledTasks.push(fn);
          },
        });
      },
      {
        serverInfo: { name: "dueforchette", version: "1.0.0" },
        telemetry: false,
      }
    );

    handler = withMcpAuth(
      core,
      async (_req, bearer) => verifyBearerToken(bearer),
      {
        required: true,
        resourceMetadataPath: "/.well-known/oauth-protected-resource",
      }
    );
  });

  it("returns 401 with WWW-Authenticate pointing to RFC 9728 metadata when token is missing, invalid, or revoked", async () => {
    for (const token of [null, "df_invalid", TOKEN_REVOKED]) {
      const res = await rpc(token, "tools/list");
      expect(res.status).toBe(401);
      const wwwAuth = res.headers.get("www-authenticate") ?? "";
      expect(wwwAuth).toContain("Bearer");
      expect(wwwAuth).toContain(
        "https://www.dueforchette.it/.well-known/oauth-protected-resource"
      );
    }
  });

  it("lists all 12 tools, exposes no delete tool, and accepts no userId parameter on any tool", async () => {
    const res = await rpc(TOKEN_A, "tools/list");
    expect(res.status).toBe(200);
    const body = await parseMcpResponse(res);
    const tools = (
      body.result as {
        tools: Array<{ name: string; inputSchema?: { properties?: Record<string, unknown> } }>;
      }
    ).tools;

    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "add_to_meal_plan",
      "create_recipe",
      "get_meal_plan",
      "get_recipe",
      "get_taste_profile",
      "import_recipe_from_url",
      "list_meal_plans",
      "list_tags",
      "remove_from_meal_plan",
      "search_recipes",
      "suggest_week",
      "update_recipe_tags",
    ]);

    for (const tool of tools) {
      expect(tool.name).not.toMatch(/delete/i);
      expect(tool.inputSchema?.properties ?? {}).not.toHaveProperty("userId");
    }
  });

  it("strictly isolates reads and writes across users (User A cannot see or touch User B)", async () => {
    // 1. search_recipes: User A sees only rec-a-1, never rec-b-secret
    const searchRes = await callTool(TOKEN_A, "search_recipes", {});
    const searchData = JSON.parse(searchRes.content[0].text);
    expect(searchData.recipes.map((r: { id: string }) => r.id)).toEqual([
      "rec-a-1",
    ]);

    // Multilingual search (IT "zucca" matches FR "Velouté de potimarron")
    const zuccaRes = await callTool(TOKEN_A, "search_recipes", {
      query: "zucca",
    });
    expect(
      JSON.parse(zuccaRes.content[0].text).recipes.map((r: { id: string }) => r.id)
    ).toEqual(["rec-a-1"]);

    // 2. get_recipe: User A cannot read User B's private recipe
    const forbiddenGet = await callTool(TOKEN_A, "get_recipe", {
      recipeId: "rec-b-secret",
    });
    expect(forbiddenGet.isError).toBe(true);

    // User B CAN read their own recipe
    const ownGet = await callTool(TOKEN_B, "get_recipe", {
      recipeId: "rec-b-secret",
    });
    expect(ownGet.isError).toBeUndefined();
    expect(JSON.parse(ownGet.content[0].text).title).toBe("User B Secret Lasagna");

    // 3. update_recipe_tags: User A cannot modify User B's recipe tags
    const forbiddenTag = await callTool(TOKEN_A, "update_recipe_tags", {
      recipeId: "rec-b-secret",
      tags: ["vegan"],
    });
    expect(forbiddenTag.isError).toBe(true);
    expect(
      state.recipes.find((r) => r.id === "rec-b-secret")?.tags
    ).toEqual(["winter", "main"]);

    // 4. add_to_meal_plan: User A cannot add User B's recipe to a meal plan
    const forbiddenPlanAdd = await callTool(TOKEN_A, "add_to_meal_plan", {
      weekId: "2026-W52",
      recipeId: "rec-b-secret",
    });
    expect(forbiddenPlanAdd.isError).toBe(true);

    // 5. get_meal_plan & list_meal_plans: User A only sees User A's W50 menu
    const planA = await callTool(TOKEN_A, "get_meal_plan", {
      weekId: "2026-W50",
    });
    const planAData = JSON.parse(planA.content[0].text);
    expect(planAData.recipes.map((r: { id: string }) => r.id)).toEqual([
      "rec-a-1",
    ]);
    expect(planAData.shoppingList).toHaveLength(1);

    // 6. remove_from_meal_plan: User A removing User B's recipe from W50 does not affect User B
    await callTool(TOKEN_A, "remove_from_meal_plan", {
      weekId: "2026-W50",
      recipeId: "rec-b-secret",
    });
    expect(
      state.mealPlans.find((p) => p.id === "mp-b-w50")?.items.map((i) => i.recipeId)
    ).toEqual(["rec-b-secret"]);

    // 7. get_taste_profile: User A sees only User A's recipes & history
    const profileA = await callTool(TOKEN_A, "get_taste_profile");
    const profileData = JSON.parse(profileA.content[0].text);
    expect(profileData.totalCatalogRecipes).toBe(1);
    expect(profileData.coupleConstraints.maxMeatPerWeek).toBe(1);
    expect(profileData.topCookedRecipes[0].id).toBe("rec-a-1");
  });

  it("supports create_recipe, import_recipe_from_url, suggest_week, and meal plan mutations with background tasks", async () => {
    // create_recipe owned by User A
    const created = await callTool(TOKEN_A, "create_recipe", {
      title: "Pasta al pesto",
      servings: 2,
      prepTime: 10,
      cookTime: 10,
      tags: ["vegetarian", "less-than-20min", "main"],
      ingredients: [
        { name: "trofie", quantity: "200", unit: "g" },
        { name: "pesto", quantity: "100", unit: "g" },
      ],
      instructions: ["Cuocere la pasta.", "Condire con il pesto."],
    });
    expect(created.isError).toBeUndefined();
    const createdData = JSON.parse(created.content[0].text);
    expect(createdData.title).toBe("Pasta al pesto");

    // Verify background enrichment was scheduled
    expect(scheduledTasks).toHaveLength(1);
    await scheduledTasks[0]();
    expect(enrichMock).toHaveBeenCalledWith(createdData.id);

    // Verify User B cannot see User A's newly created recipe
    const bView = await callTool(TOKEN_B, "get_recipe", {
      recipeId: createdData.id,
    });
    expect(bView.isError).toBe(true);

    // add_to_meal_plan & remove_from_meal_plan trigger shopping list cache refresh
    const added = await callTool(TOKEN_A, "add_to_meal_plan", {
      weekId: "2026-W52",
      recipeId: createdData.id,
    });
    expect(added.isError).toBeUndefined();
    expect(scheduledTasks).toHaveLength(2);
    await scheduledTasks[1]();
    expect(refreshCacheMock).toHaveBeenCalledTimes(1);

    const removed = await callTool(TOKEN_A, "remove_from_meal_plan", {
      weekId: "2026-W52",
      recipeId: createdData.id,
    });
    expect(JSON.parse(removed.content[0].text).removed).toBe(true);
    expect(scheduledTasks).toHaveLength(3);
    await scheduledTasks[2]();
    expect(refreshCacheMock).toHaveBeenCalledTimes(2);

    // import_recipe_from_url: returns clear error when no JSON-LD exists
    scrapeRecipeMock.mockResolvedValueOnce(null);
    const noMarkup = await callTool(TOKEN_A, "import_recipe_from_url", {
      url: "https://example.com/blog-post",
    });
    expect(noMarkup.isError).toBe(true);
    expect(noMarkup.content[0].text).toMatch(/structured recipe markup/i);

    // import_recipe_from_url: saves scraped recipe for User A
    scrapeRecipeMock.mockResolvedValueOnce({
      title: "Risotto ai funghi",
      servings: 2,
      prepTime: 10,
      cookTime: 25,
      ingredients: ["200 g riso carnaroli", "300 g funghi porcini"],
      instructions: ["Tostare il riso e cuocere col brodo."],
      sourceUrl: "https://example.com/risotto",
    });
    const imported = await callTool(TOKEN_A, "import_recipe_from_url", {
      url: "https://example.com/risotto",
      tags: ["autumn"],
    });
    expect(imported.isError).toBeUndefined();
    expect(JSON.parse(imported.content[0].text).title).toBe("Risotto ai funghi");

    // suggest_week & list_tags
    const suggested = await callTool(TOKEN_A, "suggest_week", {
      weekId: "2026-W52",
      count: 3,
    });
    expect(suggested.isError).toBeUndefined();
    expect(JSON.parse(suggested.content[0].text).recipes.length).toBeGreaterThan(0);

    const tags = await callTool(TOKEN_A, "list_tags");
    expect(JSON.parse(tags.content[0].text).tags.length).toBeGreaterThan(5);
  });
});
