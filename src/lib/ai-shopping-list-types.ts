import { toBringCatalogName } from "./bring-catalog";
import type { BringShoppingListItem } from "./bring-shopping-list";
import type { BringLanguage } from "./ingredient-translator";

export interface CachedShoppingEntry {
  names: {
    it: string;
    fr: string;
    en: string;
  };
  amount: string | null;
  isPantry: boolean;
}

/**
 * Runtime guard for JSON read from `MealPlan.shoppingListCache`.
 */
export function parseCachedShoppingEntries(
  raw: unknown
): CachedShoppingEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const out: CachedShoppingEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const obj = item as Record<string, unknown>;
    const names = obj.names as Record<string, unknown> | undefined;
    if (
      !names ||
      typeof names.it !== "string" ||
      typeof names.fr !== "string" ||
      typeof names.en !== "string"
    ) {
      return null;
    }
    if (obj.amount !== null && typeof obj.amount !== "string") return null;
    if (typeof obj.isPantry !== "boolean") return null;

    out.push({
      names: {
        it: names.it.trim(),
        fr: names.fr.trim(),
        en: names.en.trim(),
      },
      amount: obj.amount ? obj.amount.trim() : null,
      isPantry: obj.isPantry,
    });
  }
  return out;
}

/**
 * Convert cached trilingual AI entries into the exact `BringShoppingListItem[]`
 * format consumed by `BringExportDialog` and both `/schema` API routes,
 * applying exact Bring! catalog name matching in the chosen language.
 */
export function materializeCachedShoppingList(
  entries: CachedShoppingEntry[],
  lang: BringLanguage
): BringShoppingListItem[] {
  return entries.map((entry, index) => {
    const rawName = entry.names[lang] || entry.names.it || entry.names.en;
    const catalogName = toBringCatalogName(rawName, lang);
    const formattedLine = entry.amount
      ? `${entry.amount} ${catalogName}`
      : catalogName;

    return {
      index,
      name: catalogName,
      quantity: entry.amount,
      unit: null,
      optional: false,
      alternativeGroupId: null,
      formattedLine,
      isPantry: entry.isPantry,
    };
  });
}
