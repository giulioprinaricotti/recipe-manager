"use client";

import { BringExportDialog } from "@/components/bring-export-dialog";
import { getBringDeeplink, formatIngredientsForBring } from "@/lib/bring";
import { aggregateIngredients } from "@/lib/ingredient-aggregator";
import {
  translateIngredientName,
  type BringLanguage,
} from "@/lib/ingredient-translator";

interface Ingredient {
  name: string;
  quantity: string | null;
  unit: string | null;
  optional: boolean;
  alternativeGroupId: string | null;
}

interface Recipe {
  title: string;
  ingredients: Ingredient[];
}

export function ShareWeekToBringButton({
  weekId,
  userId,
  recipes,
}: {
  weekId: string;
  userId: string;
  recipes: Recipe[];
}) {
  function buildBringUrl(lang: BringLanguage): string {
    const schemaUrl = `${window.location.origin}/api/meal-plans/${weekId}/schema?userId=${userId}&lang=${lang}`;
    return getBringDeeplink(schemaUrl);
  }

  function buildClipboardText(lang: BringLanguage): string {
    const translated = recipes.flatMap((recipe) =>
      recipe.ingredients.map((it) => ({
        ...it,
        name: translateIngredientName(it.name, lang),
      }))
    );
    const aggregated = aggregateIngredients(translated);
    return formatIngredientsForBring(aggregated);
  }

  return (
    <BringExportDialog
      buildBringUrl={buildBringUrl}
      buildClipboardText={buildClipboardText}
    />
  );
}
