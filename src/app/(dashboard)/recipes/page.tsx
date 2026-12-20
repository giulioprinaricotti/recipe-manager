import { Suspense } from "react";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { formatLastCooked, getSeasonForDate } from "@/lib/meal-history";
import { getLastCookedMapForUser } from "@/lib/meal-history-db";
import { RecipeBrowser, type RecipeBrowserItem } from "./recipe-browser";

export default async function RecipesPage() {
  const session = await auth();
  const userId = session!.user.id;
  const now = new Date();

  // Legacy favourites granted before recipes became private. Listed alongside
  // own recipes; no new cross-user favourites can be created.
  const [favourites, lastCookedMap] = await Promise.all([
    prisma.favourite.findMany({
      where: { userId },
      select: { recipeId: true },
    }),
    getLastCookedMapForUser(userId, now),
  ]);
  const favouriteIds = new Set(favourites.map((f) => f.recipeId));

  const recipes = await prisma.recipe.findMany({
    where: {
      OR: [{ userId }, { id: { in: Array.from(favouriteIds) } }],
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      userId: true,
      title: true,
      description: true,
      imageUrl: true,
      prepTime: true,
      cookTime: true,
      servings: true,
      tags: true,
      searchIndex: true,
      proteinType: true,
      dishCategory: true,
      updatedAt: true,
      ingredients: {
        orderBy: { order: "asc" },
        select: { name: true },
      },
      user: { select: { name: true, email: true } },
    },
  });

  const items: RecipeBrowserItem[] = recipes.map((recipe) => {
    const isOwn = recipe.userId === userId;
    const lastCooked = lastCookedMap.get(recipe.id) ?? null;
    return {
      id: recipe.id,
      title: recipe.title,
      description: recipe.description,
      imageUrl: recipe.imageUrl,
      prepTime: recipe.prepTime,
      cookTime: recipe.cookTime,
      servings: recipe.servings,
      tags: recipe.tags,
      ingredients: recipe.ingredients.map((i) => i.name),
      searchIndex: recipe.searchIndex,
      proteinType: recipe.proteinType,
      dishCategory: recipe.dishCategory,
      isOwn,
      isLegacyShared: !isOwn && favouriteIds.has(recipe.id),
      authorName: recipe.user.name || recipe.user.email,
      updatedAtMs: recipe.updatedAt.getTime(),
      lastCookedMs: lastCooked ? lastCooked.getTime() : null,
      lastCookedLabel: formatLastCooked(lastCooked, now),
    };
  });

  const currentSeason = getSeasonForDate(now);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold">My Recipes</h1>
        <Button asChild>
          <Link href="/recipes/new">Add Recipe</Link>
        </Button>
      </div>
      <Suspense fallback={null}>
        <RecipeBrowser recipes={items} currentSeason={currentSeason} />
      </Suspense>
    </div>
  );
}
