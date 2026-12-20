import {
  aggregateIngredients,
  cleanIngredientName,
  normalizeName,
  type AggregatableIngredient,
} from "./ingredient-aggregator";
import {
  foldLookupKey,
  translateIngredientName,
  type BringLanguage,
} from "./ingredient-translator";
import { formatIngredientLines } from "./ingredient-utils";
import { toBringCatalogName } from "./bring-catalog";

export interface BringShoppingListItem {
  /** Stable 0-based position in the exported list, used in `&skip=0,3,5`. */
  index: number;
  name: string;
  quantity: string | null;
  unit: string | null;
  optional: boolean;
  alternativeGroupId: string | null;
  /** Ready-to-send line for Bring! JSON-LD and clipboard copy. */
  formattedLine: string;
  /** Pantry staples start unchecked in the pre-export checklist (FEN-36). */
  isPantry: boolean;
}

/**
 * Normalized Italian canonical keys for pantry staples that most households
 * already have at home (FEN-36). Checked after translating each item's name
 * to IT so pantry detection works uniformly for IT, FR, and EN recipes/exports.
 */
export const PANTRY_STAPLE_KEYS = new Set<string>([
  "sale",
  "pepe",
  "pepe nero",
  "pepe bianco",
  "pepe di cayenna",
  "olio",
  "olio d'oliva",
  "olio extravergine d'oliva",
  "olio di semi",
  "aceto",
  "aceto balsamico",
  "aceto di vino bianco",
  "aceto di mele",
  "zucchero",
  "zucchero di canna",
  "zucchero vanigliato",
  "farina",
  "farina 00",
  "acqua",
  "bicarbonato",
  "lievito",
  "lievito per dolci",
  "paprica",
  "paprica affumicata",
  "cumino",
  "cumino in polvere",
  "origano",
  "peperoncino",
  "peperoncino in fiocchi",
  "peperoncino in polvere",
  "cannella",
  "noce moscata",
  "salsa di soia",
  "senape",
  "senape di digione",
  "miele",
  "vaniglia",
  "estratto di vaniglia",
  "dado",
  "dado vegetale",
  "alloro",
  "herbes de provence",
  "pangrattato",
]);

export function isPantryIngredient(name: string): boolean {
  if (!name) return false;
  const cleaned = cleanIngredientName(name);
  const itName = translateIngredientName(cleaned, "it");
  const key = normalizeName(foldLookupKey(itName));
  return PANTRY_STAPLE_KEYS.has(key);
}

/**
 * Single shared Bring! export pipeline used by both API schema routes and the
 * pre-export checklist UI (FEN-33, FEN-34, FEN-35, FEN-36, FEN-104):
 *   1. Clean recipe phrases & prep/size noise from display names;
 *   2. Translate to the target Bring! locale (IT / FR / EN);
 *   3. Aggregate duplicates across recipes (including count units & mixed qty);
 *   4. Map exact matches to Bring!'s locale article catalog for accurate icons;
 *   5. Format display lines and flag pantry staples.
 */
export function buildBringShoppingList(
  rawIngredients: AggregatableIngredient[],
  lang: BringLanguage = "it"
): BringShoppingListItem[] {
  const cleanedAndTranslated = rawIngredients.map((it) => {
    const cleaned = cleanIngredientName(it.name);
    const translated = translateIngredientName(cleaned, lang);
    return {
      ...it,
      name: translated,
    };
  });

  const aggregated = aggregateIngredients(cleanedAndTranslated);

  return aggregated.map((it, index) => {
    const catalogName = toBringCatalogName(it.name, lang);
    const withCatalogName = {
      name: catalogName,
      quantity: it.quantity ?? null,
      unit: it.unit ?? null,
      optional: it.optional ?? false,
      alternativeGroupId: it.alternativeGroupId ?? null,
    };
    const [formattedLine] = formatIngredientLines([withCatalogName]);
    return {
      index,
      ...withCatalogName,
      formattedLine,
      isPantry: isPantryIngredient(it.name),
    };
  });
}

export function parseSkipParam(param: string | null | undefined): Set<number> {
  const set = new Set<number>();
  if (!param) return set;
  for (const part of param.split(",")) {
    const n = Number.parseInt(part.trim(), 10);
    if (Number.isInteger(n) && n >= 0) {
      set.add(n);
    }
  }
  return set;
}

export function filterSkippedBringItems(
  items: BringShoppingListItem[],
  skippedIndices: Set<number>
): BringShoppingListItem[] {
  if (skippedIndices.size === 0) return items;
  return items.filter((item) => !skippedIndices.has(item.index));
}
