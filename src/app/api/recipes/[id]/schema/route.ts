import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseBringLanguage } from "@/lib/ingredient-translator";
import {
  buildBringShoppingList,
  filterSkippedBringItems,
  parseSkipParam,
} from "@/lib/bring-shopping-list";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const lang = parseBringLanguage(req.nextUrl.searchParams.get("lang"));
  const skipSet = parseSkipParam(req.nextUrl.searchParams.get("skip"));

  const recipe = await prisma.recipe.findUnique({
    where: { id },
    include: {
      ingredients: { orderBy: { order: "asc" } },
      instructions: { orderBy: { stepNumber: "asc" } },
    },
  });

  if (!recipe) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const fullList = buildBringShoppingList(recipe.ingredients, lang);
  const selected = filterSkippedBringItems(fullList, skipSet);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: recipe.title,
    ...(recipe.description && { description: recipe.description }),
    ...(recipe.imageUrl && { image: recipe.imageUrl }),
    ...(recipe.servings && { recipeYield: String(recipe.servings) }),
    ...(recipe.prepTime && { prepTime: `PT${recipe.prepTime}M` }),
    ...(recipe.cookTime && { cookTime: `PT${recipe.cookTime}M` }),
    recipeIngredient: selected.map((item) => item.formattedLine),
    recipeInstructions: recipe.instructions.map((step) => ({
      "@type": "HowToStep",
      text: step.description,
    })),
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
