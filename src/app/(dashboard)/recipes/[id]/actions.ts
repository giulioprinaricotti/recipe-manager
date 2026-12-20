"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { enrichAndPersistRecipe } from "@/lib/recipe-enrichment-db";
import { RECIPE_TAGS, type TagSlug } from "@/lib/tags";
import type { RecipeContentData } from "../new/types";

const VALID_SLUGS = new Set<string>(RECIPE_TAGS.map((t) => t.slug));

export async function updateRecipeTags(
  recipeId: string,
  tags: string[]
): Promise<{ success: true } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const sanitised = tags.filter((t): t is TagSlug => VALID_SLUGS.has(t));

  const recipe = await prisma.recipe.findUnique({
    where: { id: recipeId, userId: session.user.id },
    select: { id: true },
  });

  if (!recipe) {
    return { error: "Recipe not found" };
  }

  await prisma.recipe.update({
    where: { id: recipeId },
    data: { tags: sanitised },
  });

  after(() => enrichAndPersistRecipe(recipeId));

  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath("/recipes");

  return { success: true };
}

export async function updateRecipeContent(
  recipeId: string,
  data: RecipeContentData
): Promise<{ error: string } | void> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const recipe = await prisma.recipe.findUnique({
    where: { id: recipeId, userId: session.user.id },
    select: { id: true },
  });

  if (!recipe) {
    return { error: "Recipe not found" };
  }

  await prisma.$transaction([
    prisma.ingredient.deleteMany({ where: { recipeId } }),
    prisma.instruction.deleteMany({ where: { recipeId } }),
    ...data.ingredients.map((ing, i) =>
      prisma.ingredient.create({
        data: {
          recipeId,
          name: ing.name.trim(),
          quantity: ing.quantity.trim() || null,
          unit: ing.unit.trim() || null,
          order: i,
          optional: ing.optional,
          alternativeGroupId: ing.alternativeGroupId,
        },
      })
    ),
    ...data.instructions.map((step, i) =>
      prisma.instruction.create({
        data: {
          recipeId,
          stepNumber: i + 1,
          description: step.description,
        },
      })
    ),
  ]);

  after(() => enrichAndPersistRecipe(recipeId));

  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath("/recipes");

  return undefined;
}

export async function updateRecipeMetadata(
  recipeId: string,
  data: { servings?: number; prepTime?: number; cookTime?: number }
): Promise<{ error: string } | void> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const recipe = await prisma.recipe.findUnique({
    where: { id: recipeId, userId: session.user.id },
    select: { id: true },
  });

  if (!recipe) {
    return { error: "Recipe not found" };
  }

  await prisma.recipe.update({
    where: { id: recipeId },
    data: {
      servings: data.servings ?? null,
      prepTime: data.prepTime ?? null,
      cookTime: data.cookTime ?? null,
    },
  });

  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath("/recipes");

  return undefined;
}

export async function updateRecipeTitle(
  recipeId: string,
  title: string
): Promise<{ error: string } | void> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const trimmed = title.trim();
  if (!trimmed) {
    return { error: "Title cannot be empty" };
  }

  const recipe = await prisma.recipe.findUnique({
    where: { id: recipeId, userId: session.user.id },
    select: { id: true },
  });

  if (!recipe) {
    return { error: "Recipe not found" };
  }

  await prisma.recipe.update({
    where: { id: recipeId },
    data: { title: trimmed },
  });

  after(() => enrichAndPersistRecipe(recipeId));

  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath("/recipes");

  return undefined;
}

export async function updateRecipeCoverImage(
  recipeId: string,
  imageUrl: string | undefined,
  imageAttribution: string | undefined
): Promise<{ error: string } | void> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Not authenticated" };
  }

  const recipe = await prisma.recipe.findUnique({
    where: { id: recipeId, userId: session.user.id },
    select: { id: true },
  });

  if (!recipe) {
    return { error: "Recipe not found" };
  }

  await prisma.recipe.update({
    where: { id: recipeId },
    data: {
      imageUrl: imageUrl ?? null,
      imageAttribution: imageAttribution ?? null,
    },
  });

  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath("/recipes");

  return undefined;
}
