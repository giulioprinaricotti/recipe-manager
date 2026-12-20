/**
 * One-shot backfill script to populate `searchIndex`, `proteinType`, and
 * `dishCategory` on existing recipes.
 *
 * Usage:
 *   npx tsx scripts/backfill-recipe-enrichment.ts [--all] [--dry-run] [--limit N]
 *
 * Prerequisites:
 *   1. Run `prisma/migrations/20261220_add_recipe_search_enrichment.sql` in the
 *      Supabase SQL Editor first.
 *   2. Ensure `.env` has `DATABASE_URL` and `ANTHROPIC_API_KEY` (without
 *      ANTHROPIC_API_KEY it still runs using the deterministic heuristic).
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma";
import {
  enrichRecipe,
  isRecipeEnrichmentEnabled,
} from "../src/lib/recipe-enrichment";

const CONCURRENCY = 3;

function parseArgs(argv: string[]) {
  const all = argv.includes("--all");
  const dryRun = argv.includes("--dry-run");
  const limitIdx = argv.indexOf("--limit");
  const limit =
    limitIdx !== -1 && argv[limitIdx + 1]
      ? Number.parseInt(argv[limitIdx + 1], 10)
      : undefined;
  return {
    all,
    dryRun,
    limit: Number.isFinite(limit) && (limit ?? 0) > 0 ? limit : undefined,
  };
}

async function main() {
  const { all, dryRun, limit } = parseArgs(process.argv.slice(2));

  const connectionString = process.env.DATABASE_URL || process.env.DIRECT_URL;
  if (!connectionString) {
    console.error("Missing DATABASE_URL / DIRECT_URL in environment.");
    process.exit(1);
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const recipes = await prisma.recipe.findMany({
      where: all
        ? undefined
        : {
            OR: [
              { searchIndex: null },
              { proteinType: null },
              { dishCategory: null },
            ],
          },
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: {
        id: true,
        title: true,
        description: true,
        tags: true,
        ingredients: {
          orderBy: { order: "asc" },
          select: { name: true },
        },
      },
    });

    console.log(
      `Found ${recipes.length} recipe(s) to enrich (mode=${
        isRecipeEnrichmentEnabled() ? "haiku-ai" : "heuristic-only"
      }, dryRun=${dryRun}).`
    );

    let aiCount = 0;
    let heuristicCount = 0;
    let processed = 0;

    for (let i = 0; i < recipes.length; i += CONCURRENCY) {
      const batch = recipes.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async (recipe) => {
          const { enrichment, source } = await enrichRecipe({
            title: recipe.title,
            description: recipe.description,
            tags: recipe.tags,
            ingredients: recipe.ingredients.map((ing) => ing.name),
          });

          if (source === "ai") aiCount += 1;
          else heuristicCount += 1;

          if (!dryRun) {
            await prisma.recipe.update({
              where: { id: recipe.id },
              data: {
                searchIndex: enrichment.searchIndex,
                proteinType: enrichment.proteinType,
                dishCategory: enrichment.dishCategory,
              },
            });
          }

          processed += 1;
          console.log(
            `[${processed}/${recipes.length}] (${source}) ${recipe.title} -> protein=${enrichment.proteinType}, category=${enrichment.dishCategory}`
          );
        })
      );
    }

    console.log(
      `Done. Processed=${processed} (ai=${aiCount}, heuristic=${heuristicCount}, dryRun=${dryRun}).`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
