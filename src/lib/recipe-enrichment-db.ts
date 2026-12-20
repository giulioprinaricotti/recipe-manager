import { prisma } from "./prisma";
import { enrichRecipe } from "./recipe-enrichment";

/**
 * Load a recipe from the database, compute its multilingual search index +
 * protein/dish classification, and persist the result. Intended for background
 * execution via Next.js `after()` so recipe saves stay instant.
 */
export async function enrichAndPersistRecipe(recipeId: string): Promise<void> {
  try {
    const recipe = await prisma.recipe.findUnique({
      where: { id: recipeId },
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
    if (!recipe) return;

    const { enrichment } = await enrichRecipe({
      title: recipe.title,
      description: recipe.description,
      tags: recipe.tags,
      ingredients: recipe.ingredients.map((i) => i.name),
    });

    await prisma.recipe.update({
      where: { id: recipeId },
      data: {
        searchIndex: enrichment.searchIndex,
        proteinType: enrichment.proteinType,
        dishCategory: enrichment.dishCategory,
      },
    });
  } catch (err) {
    console.error(`Background enrichment failed for recipe ${recipeId}:`, err);
  }
}
