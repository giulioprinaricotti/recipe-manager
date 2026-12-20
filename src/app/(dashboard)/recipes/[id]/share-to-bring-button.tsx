"use client";

import { BringExportDialog } from "@/components/bring-export-dialog";
import { getBringDeeplink, formatIngredientsForBring } from "@/lib/bring";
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
  function buildBringUrl(lang: BringLanguage): string {
    const schemaUrl = `${window.location.origin}/api/recipes/${recipeId}/schema?lang=${lang}`;
    return getBringDeeplink(schemaUrl, servings);
  }

  function buildClipboardText(lang: BringLanguage): string {
    const translated = ingredients.map((it) => ({
      ...it,
      name: translateIngredientName(it.name, lang),
    }));
    return formatIngredientsForBring(translated);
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
      buildBringUrl={buildBringUrl}
      buildClipboardText={buildClipboardText}
      onCopy={handleCopyOrShare}
    />
  );
}
