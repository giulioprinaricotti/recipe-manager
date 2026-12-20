"use client";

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

export function ShareTooBringButton({
  recipeId,
  recipeTitle,
  ingredients,
  servings,
}: {
  recipeId: string;
  recipeTitle: string;
  ingredients: Ingredient[];
  servings: number | null;
}) {
  function buildBringUrl(lang: BringLanguage, skippedIndices: number[]): string {
    const params = new URLSearchParams({ lang });
    if (skippedIndices.length > 0) {
      params.set("skip", skippedIndices.join(","));
    }
    const schemaUrl = `${window.location.origin}/api/recipes/${recipeId}/schema?${params.toString()}`;
    return getBringDeeplink(schemaUrl, servings);
  }

  async function handleCopyOrShare(text: string) {
    const shareData: ShareData = {
      title: `Shopping list for ${recipeTitle}`,
      text,
    };
    if (navigator.canShare?.(shareData)) {
      await navigator.share(shareData);
    } else {
      await navigator.clipboard.writeText(text);
    }
  }

  return (
    <BringExportDialog
      rawIngredients={ingredients}
      buildBringUrl={buildBringUrl}
      onCopy={handleCopyOrShare}
    />
  );
}
