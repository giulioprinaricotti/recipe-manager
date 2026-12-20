import catalogIt from "./bring-catalog.it.json";
import catalogFr from "./bring-catalog.fr.json";
import catalogEn from "./bring-catalog.en.json";
import { normalizeName } from "./ingredient-aggregator";
import { foldLookupKey, type BringLanguage } from "./ingredient-translator";

/**
 * Exact normalized lookup against Bring!'s locale article catalogs (FEN-35).
 *
 * Bring! matches shopping-list icons by exact article name in the user's app
 * locale (e.g. Italian Bring! expects "Zucchine" plural, not "zucchina").
 *
 * Only exact matches on the normalized form are used — never fuzzy matching,
 * because a wrong icon (like "Assorbenti" for zucchine) is worse than a
 * generic icon.
 *
 * Static JSON snapshots are kept in `src/lib/bring-catalog.{it,fr,en}.json`
 * (see README for refresh commands).
 */

function buildNormalizedCatalog(
  raw: Record<string, string>
): Map<string, string> {
  const map = new Map<string, string>();
  for (const label of Object.values(raw)) {
    const key = normalizeName(foldLookupKey(label));
    if (key && !map.has(key)) {
      map.set(key, label);
    }
  }
  return map;
}

const CATALOGS: Record<BringLanguage, Map<string, string>> = {
  it: buildNormalizedCatalog(catalogIt),
  fr: buildNormalizedCatalog(catalogFr),
  en: buildNormalizedCatalog(catalogEn),
};

export function toBringCatalogName(
  name: string,
  lang: BringLanguage = "it"
): string {
  if (!name) return name;
  const key = normalizeName(foldLookupKey(name));
  if (!key) return name;
  return CATALOGS[lang].get(key) ?? name;
}
