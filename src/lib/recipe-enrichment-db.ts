import { prisma } from "./prisma";
import { enrichRecipe } from "./recipe-enrichment";

/**
 * Load a recipe from the database, compute its multilingual search index +
 * protein/dish classification (and estimate prep/cook times if missing), and
 * persist the result. Intended for background execution via Next.js `after()`.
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
        prepTime: true,
        cookTime: true,
        ingredients: {
          orderBy: { order: "asc" },
          select: { name: true },
        },
        instructions: {
          orderBy: { stepNumber: "asc" },
          select: { description: true },
        },
      },
    });
    if (!recipe) return;

    const { enrichment } = await enrichRecipe({
      title: recipe.title,
      description: recipe.description,
      tags: recipe.tags,
      ingredients: recipe.ingredients.map((i) => i.name),
      instructions: recipe.instructions.map((s) => s.description),
    });

    await prisma.recipe.update({
      where: { id: recipeId },
      data: {
        searchIndex: enrichment.searchIndex,
        proteinType: enrichment.proteinType,
        dishCategory: enrichment.dishCategory,
        // Only fill missing times — never overwrite user-entered values.
        ...(recipe.prepTime === null &&
        typeof enrichment.estimatedPrepTime === "number"
          ? { prepTime: enrichment.estimatedPrepTime }
          : {}),
        ...(recipe.cookTime === null &&
        typeof enrichment.estimatedCookTime === "number"
          ? { cookTime: enrichment.estimatedCookTime }
          : {}),
      },
    });
  } catch (err) {
    console.error(`Background enrichment failed for recipe ${recipeId}:`, err);
  }
}
