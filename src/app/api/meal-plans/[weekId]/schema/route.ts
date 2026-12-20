import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fromWeekId, formatWeekLabel } from "@/lib/weeks";
import { formatIngredientLines } from "@/lib/ingredient-utils";
import { aggregateIngredients } from "@/lib/ingredient-aggregator";
import {
  parseBringLanguage,
  translateIngredientName,
} from "@/lib/ingredient-translator";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ weekId: string }> }
) {
  const { weekId } = await params;
  const userId = req.nextUrl.searchParams.get("userId");
  const lang = parseBringLanguage(req.nextUrl.searchParams.get("lang"));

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

  // Flatten ingredients across the week, normalise IT/FR/EN -> target locale
  // so Bring! matches icons in the user's app language, then aggregate
  // duplicates (same name + unit) into a single line, then format for Bring!.
  // Translation runs before aggregation so "2 courgettes" + "1 zucchina"
  // collapse into a single line.
  const rawIngredients = mealPlan.items.flatMap(
    (item) => item.recipe.ingredients
  );
  const translated = rawIngredients.map((it) => ({
    ...it,
    name: translateIngredientName(it.name, lang),
  }));
  const aggregated = aggregateIngredients(translated);
  const allIngredients = formatIngredientLines(aggregated);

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
