import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatIngredientLines } from "@/lib/ingredient-utils";
import {
  parseBringLanguage,
  translateIngredientName,
} from "@/lib/ingredient-translator";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const langParam = req.nextUrl.searchParams.get("lang");
  const lang = langParam ? parseBringLanguage(langParam) : null;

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

  const ingredientsForBring = lang
    ? recipe.ingredients.map((it) => ({
        ...it,
        name: translateIngredientName(it.name, lang),
      }))
    : recipe.ingredients;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: recipe.title,
    ...(recipe.description && { description: recipe.description }),
    ...(recipe.imageUrl && { image: recipe.imageUrl }),
    ...(recipe.servings && { recipeYield: String(recipe.servings) }),
    ...(recipe.prepTime && { prepTime: `PT${recipe.prepTime}M` }),
    ...(recipe.cookTime && { cookTime: `PT${recipe.cookTime}M` }),
    recipeIngredient: formatIngredientLines(ingredientsForBring),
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
