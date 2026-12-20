"use client";

import { useMemo } from "react";
import { BringExportDialog } from "@/components/bring-export-dialog";
import { getBringDeeplink } from "@/lib/bring";
import type { BringLanguage } from "@/lib/ingredient-translator";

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
  const rawIngredients = useMemo(
    () => recipes.flatMap((recipe) => recipe.ingredients),
    [recipes]
  );

  function buildBringUrl(lang: BringLanguage, skippedIndices: number[]): string {
    const params = new URLSearchParams({ userId, lang });
    if (skippedIndices.length > 0) {
      params.set("skip", skippedIndices.join(","));
    }
    const schemaUrl = `${window.location.origin}/api/meal-plans/${weekId}/schema?${params.toString()}`;
    return getBringDeeplink(schemaUrl);
  }

  return (
    <BringExportDialog
      rawIngredients={rawIngredients}
      buildBringUrl={buildBringUrl}
    />
  );
}
