"use client";

import { useCallback, useMemo } from "react";
import { BringExportDialog } from "@/components/bring-export-dialog";
import { getBringDeeplink } from "@/lib/bring";
import type { BringLanguage } from "@/lib/ingredient-translator";
import type { CachedShoppingEntry } from "@/lib/ai-shopping-list-types";
import { getWeekShoppingListAction } from "./actions";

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
  initialCachedEntries = null,
}: {
  weekId: string;
  userId: string;
  recipes: Recipe[];
  initialCachedEntries?: CachedShoppingEntry[] | null;
}) {
  const rawIngredients = useMemo(
    () => recipes.flatMap((recipe) => recipe.ingredients),
    [recipes]
  );

  const loadCachedEntries = useCallback(async () => {
    const result = await getWeekShoppingListAction(weekId);
    return "entries" in result ? result.entries : null;
  }, [weekId]);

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
      initialCachedEntries={initialCachedEntries}
      loadCachedEntries={loadCachedEntries}
    />
  );
}
