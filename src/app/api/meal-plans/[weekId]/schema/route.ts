import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fromWeekId, formatWeekLabel } from "@/lib/weeks";
import { parseBringLanguage } from "@/lib/ingredient-translator";
import {
  filterSkippedBringItems,
  parseSkipParam,
} from "@/lib/bring-shopping-list";
import { resolveMealPlanShoppingList } from "@/lib/ai-shopping-list-db";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ weekId: string }> }
) {
  const { weekId } = await params;
  const userId = req.nextUrl.searchParams.get("userId");
  const lang = parseBringLanguage(req.nextUrl.searchParams.get("lang"));
  const skipSet = parseSkipParam(req.nextUrl.searchParams.get("skip"));

  if (!userId) {
    return NextResponse.json({ error: "Missing userId" }, { status: 400 });
  }

  const weekStart = fromWeekId(weekId);

  const mealPlan = await prisma.mealPlan.findUnique({
    where: {
      userId_weekStart: { userId, weekStart },
    },
    include: {
      items: {
        include: {
          recipe: {
            include: {
              ingredients: { orderBy: { order: "asc" } },
            },
          },
        },
        orderBy: { order: "asc" },
      },
    },
  });

  if (!mealPlan) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const rawIngredients = mealPlan.items.flatMap(
    (item) => item.recipe.ingredients
  );
  const fullList = await resolveMealPlanShoppingList({
    mealPlanId: mealPlan.id,
    rawIngredients,
    existingCache: mealPlan.shoppingListCache,
    existingHash: mealPlan.shoppingListHash,
    lang,
  });
  const selected = filterSkippedBringItems(fullList, skipSet);
  const allIngredients = selected.map((item) => item.formattedLine);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: `Meal Plan – ${formatWeekLabel(weekStart)}`,
    recipeIngredient: allIngredients,
  };

  const html = `<!DOCTYPE html>
<html>
<head>
<script type="application/ld+json">
${JSON.stringify(jsonLd)}
</script>
</head>
<body></body>
</html>`;

  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
