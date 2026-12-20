import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fromWeekId, formatWeekLabel } from "@/lib/weeks";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TagBadge } from "@/components/tag-badge";
import { getFreshCachedEntries } from "@/lib/ai-shopping-list-db";
import {
  formatTotalMinutes,
  isIntenseRecipe,
  summarizeWeekEffort,
} from "@/lib/recipe-effort";
import { cn } from "@/lib/utils";
import { AddRecipeDialog } from "./add-recipe-dialog";
import { RemoveRecipeButton } from "./remove-recipe-button";
import { ShareWeekToBringButton } from "./share-week-to-bring-button";
import { SuggestWeekPanel } from "./suggest-week-panel";

export default async function MealPlanWeekPage({
  params,
}: {
  params: Promise<{ weekId: string }>;
}) {
  const { weekId } = await params;
  const session = await auth();
  const weekStart = fromWeekId(weekId);

  const mealPlan = await prisma.mealPlan.findUnique({
    where: {
      userId_weekStart: {
        userId: session!.user.id,
        weekStart,
      },
    },
    include: {
      items: {
        include: {
          recipe: {
            select: {
              id: true,
              title: true,
              description: true,
              imageUrl: true,
              prepTime: true,
              cookTime: true,
              servings: true,
              tags: true,
              ingredients: {
                orderBy: { order: "asc" },
                select: { name: true, quantity: true, unit: true, optional: true, alternativeGroupId: true },
              },
            },
          },
        },
        orderBy: { order: "asc" },
      },
    },
  });

  const recipes = mealPlan?.items.map((i) => i.recipe) ?? [];
  const effort = summarizeWeekEffort(recipes);
  const rawIngredients = recipes.flatMap((r) => r.ingredients);
  const initialCachedEntries = mealPlan
    ? getFreshCachedEntries(
        rawIngredients,
        mealPlan.shoppingListCache,
        mealPlan.shoppingListHash
      )
    : null;

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <Link
          href="/meal-plans"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Meal Plans
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">
            {formatWeekLabel(weekStart)}
          </h1>
          {effort.timedCount > 0 && (
            <div className="flex items-center gap-2 mt-1">
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
                  effort.intenseCount > 2
                    ? "bg-rose-100 text-rose-800"
                    : effort.intenseCount === 2
                      ? "bg-amber-100 text-amber-800"
                      : "bg-muted text-muted-foreground"
                )}
              >
                Total: {formatTotalMinutes(effort.totalMinutes)}
                {effort.intenseCount > 0 && ` · ${effort.intenseCount} intense`}
              </span>
            </div>
          )}
        </div>
        <div className="flex gap-2">
          {recipes.length > 0 && (
            <ShareWeekToBringButton
              weekId={weekId}
              userId={session!.user.id}
              recipes={recipes}
              initialCachedEntries={initialCachedEntries}
            />
          )}
          <AddRecipeDialog weekId={weekId} />
        </div>
      </div>

      {recipes.length === 0 ? (
        <SuggestWeekPanel weekId={weekId} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {recipes.map((recipe) => (
            <div key={recipe.id} className="relative group">
              <Link href={`/recipes/${recipe.id}`}>
                <Card className="hover:shadow-md transition-shadow overflow-hidden">
                  {recipe.imageUrl && (
                    <img
                      src={recipe.imageUrl}
                      alt={recipe.title}
                      className="aspect-video w-full object-cover"
                    />
                  )}
                  <CardHeader>
                    <CardTitle>{recipe.title}</CardTitle>
                    {recipe.description && (
                      <CardDescription className="line-clamp-2">
                        {recipe.description}
                      </CardDescription>
                    )}
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      {recipe.prepTime !== null && (
                        <span>Prep: {recipe.prepTime}min</span>
                      )}
                      {recipe.cookTime !== null && (
                        <span>Cook: {recipe.cookTime}min</span>
                      )}
                      {recipe.servings && (
                        <span>Serves: {recipe.servings}</span>
                      )}
                      {isIntenseRecipe(recipe) && (
                        <span className="text-amber-700 font-medium">
                          Intense
                        </span>
                      )}
                    </div>
                    {recipe.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {recipe.tags.map((slug) => (
                          <TagBadge key={slug} slug={slug} />
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </Link>
              <RemoveRecipeButton weekId={weekId} recipeId={recipe.id} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
