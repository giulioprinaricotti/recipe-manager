import { foldLookupKey } from "./ingredient-translator";
import {
  formatLastCooked,
  weeksSince,
  type SeasonSlug,
} from "./meal-history";
import type { ProteinType } from "./recipe-enrichment";

export interface StarIngredientDef {
  slug: string;
  label: string;
  /** Keyword passed to `/recipes?q=...` when opening the full catalog. */
  searchQuery: string;
  /** Seasons when this ingredient makes sense to suggest, or `"all"` year-round. */
  seasons: readonly SeasonSlug[] | "all";
  /** Folded IT / FR / EN tokens matched via word-start boundaries. */
  keywords: readonly string[];
}

export const STAR_INGREDIENTS: readonly StarIngredientDef[] = [
  // Fish & seafood (all year)
  {
    slug: "salmon",
    label: "Salmon",
    searchQuery: "salmon",
    seasons: "all",
    keywords: ["salmone", "saumon", "salmon"],
  },
  {
    slug: "mackerel-sardines",
    label: "Mackerel & sardines",
    searchQuery: "mackerel",
    seasons: "all",
    keywords: ["sgombro", "maquereau", "maquerel", "mackerel", "sardin"],
  },
  {
    slug: "mussels-clams",
    label: "Mussels & clams",
    searchQuery: "mussels",
    seasons: "all",
    keywords: ["cozz", "moule", "mussel", "vongol", "palourd", "clam"],
  },
  {
    slug: "tuna",
    label: "Tuna",
    searchQuery: "tuna",
    seasons: "all",
    keywords: ["tonno", "thon", "tuna"],
  },
  {
    slug: "shrimp",
    label: "Shrimp",
    searchQuery: "shrimp",
    seasons: "all",
    keywords: ["gamber", "crevett", "shrimp", "prawn"],
  },
  {
    slug: "cod",
    label: "Cod",
    searchQuery: "cod",
    seasons: "all",
    keywords: ["merluzzo", "cabillaud", "baccala", "cod"],
  },

  // Autumn / Winter vegetables
  {
    slug: "pumpkin",
    label: "Pumpkin & squash",
    searchQuery: "zucca",
    seasons: ["autumn", "winter"],
    keywords: ["zucca", "potimarron", "butternut", "potiron", "courge", "pumpkin", "squash"],
  },
  {
    slug: "cauliflower",
    label: "Cauliflower",
    searchQuery: "cauliflower",
    seasons: ["autumn", "winter", "spring"],
    keywords: ["cavolfiore", "chou-fleur", "cauliflower", "coliflower"],
  },
  {
    slug: "broccoli",
    label: "Broccoli",
    searchQuery: "broccoli",
    seasons: ["autumn", "winter", "spring"],
    keywords: ["broccol", "brocoli"],
  },
  {
    slug: "leeks",
    label: "Leeks",
    searchQuery: "leek",
    seasons: ["autumn", "winter", "spring"],
    keywords: ["porro", "porri", "poireau", "leek"],
  },
  {
    slug: "mushrooms",
    label: "Mushrooms",
    searchQuery: "mushroom",
    seasons: ["autumn", "winter", "spring"],
    keywords: ["funghi", "fungo", "champignon", "mushroom", "porcini", "shiitake"],
  },
  {
    slug: "fennel",
    label: "Fennel",
    searchQuery: "fennel",
    seasons: ["autumn", "winter", "spring"],
    keywords: ["finocchi", "fenouil", "fennel"],
  },
  {
    slug: "cabbage",
    label: "Cabbage & kale",
    searchQuery: "cavolo",
    seasons: ["autumn", "winter"],
    keywords: ["cavolo", "verza", "chou", "kale", "cabbage"],
  },
  {
    slug: "spinach",
    label: "Spinach",
    searchQuery: "spinach",
    seasons: ["autumn", "winter", "spring"],
    keywords: ["spinac", "epinard", "spinach", "palak"],
  },
  {
    slug: "sweet-potato",
    label: "Sweet potato",
    searchQuery: "sweet potato",
    seasons: ["autumn", "winter"],
    keywords: ["patata dolce", "patate dolci", "patate douce", "patates douces", "sweet potato"],
  },
  {
    slug: "jerusalem-artichoke",
    label: "Topinambur",
    searchQuery: "topinambur",
    seasons: ["autumn", "winter"],
    keywords: ["topinambur", "topinambour", "jerusalem artichoke"],
  },
  {
    slug: "beetroot",
    label: "Beetroot",
    searchQuery: "beetroot",
    seasons: ["autumn", "winter"],
    keywords: ["barbabietol", "betterav", "beetroot"],
  },

  // Spring / Summer vegetables
  {
    slug: "asparagus",
    label: "Asparagus",
    searchQuery: "asparagus",
    seasons: ["spring"],
    keywords: ["asparag", "asperag", "asperg"],
  },
  {
    slug: "artichokes",
    label: "Artichokes",
    searchQuery: "artichoke",
    seasons: ["spring", "winter"],
    keywords: ["carciof", "artichaut", "artichoke"],
  },
  {
    slug: "zucchini",
    label: "Zucchini",
    searchQuery: "zucchini",
    seasons: ["spring", "summer", "autumn"],
    keywords: ["zucchin", "courgett"],
  },
  {
    slug: "eggplant",
    label: "Eggplant",
    searchQuery: "eggplant",
    seasons: ["summer", "autumn"],
    keywords: ["melanzan", "aubergin", "eggplant", "caponata"],
  },
  {
    slug: "bell-pepper",
    label: "Bell peppers",
    searchQuery: "peperoni",
    seasons: ["summer", "autumn"],
    keywords: ["peperon", "poivron", "bell pepper"],
  },
  {
    slug: "peas",
    label: "Peas",
    searchQuery: "peas",
    seasons: ["spring", "summer"],
    keywords: ["pisell", "petits pois", "peas"],
  },

  // Legumes & plant proteins (all year)
  {
    slug: "lentils",
    label: "Lentils",
    searchQuery: "lentils",
    seasons: "all",
    keywords: ["lenticchi", "lentille", "lentil", "dal", "dahl"],
  },
  {
    slug: "chickpeas",
    label: "Chickpeas",
    searchQuery: "chickpeas",
    seasons: "all",
    keywords: ["ceci", "pois chiche", "chickpea", "garbanzo", "hummus"],
  },
  {
    slug: "beans",
    label: "Beans",
    searchQuery: "beans",
    seasons: "all",
    keywords: ["fagiol", "haricots blancs", "haricots noirs", "haricots rouges", "black bean", "white bean", "kidney bean"],
  },
  {
    slug: "tofu-seitan",
    label: "Tofu & seitan",
    searchQuery: "seitan",
    seasons: "all",
    keywords: ["tofu", "seitan", "tempeh"],
  },

  // Distinctive cheeses & grains (all year)
  {
    slug: "feta",
    label: "Feta",
    searchQuery: "feta",
    seasons: "all",
    keywords: ["feta"],
  },
  {
    slug: "goat-cheese",
    label: "Goat cheese",
    searchQuery: "chevre",
    seasons: "all",
    keywords: ["caprino", "formaggio di capra", "chevre", "goat cheese"],
  },
  {
    slug: "ricotta",
    label: "Ricotta",
    searchQuery: "ricotta",
    seasons: "all",
    keywords: ["ricotta"],
  },
  {
    slug: "burrata",
    label: "Burrata",
    searchQuery: "burrata",
    seasons: ["spring", "summer", "autumn"],
    keywords: ["burrata"],
  },
  {
    slug: "gnocchi",
    label: "Gnocchi",
    searchQuery: "gnocchi",
    seasons: "all",
    keywords: ["gnocchi"],
  },
  {
    slug: "farro-barley",
    label: "Farro & barley",
    searchQuery: "farro",
    seasons: "all",
    keywords: ["farro", "orzo", "orzotto", "epeautre", "orge", "barley"],
  },
  {
    slug: "couscous",
    label: "Couscous",
    searchQuery: "couscous",
    seasons: "all",
    keywords: ["couscous", "semoule"],
  },
  {
    slug: "polenta",
    label: "Polenta",
    searchQuery: "polenta",
    seasons: ["autumn", "winter"],
    keywords: ["polenta"],
  },
  {
    slug: "avocado",
    label: "Avocado",
    searchQuery: "avocado",
    seasons: "all",
    keywords: ["avocado", "avocat", "guacamole"],
  },
];

export interface StarIngredientRecipeInput {
  id: string;
  title: string;
  tags: string[];
  ingredients: string[];
  searchIndex: string | null;
  proteinType: ProteinType;
  lastCooked: Date | null;
}

export interface OverdueIngredientRecipe {
  id: string;
  title: string;
  proteinType: ProteinType;
  lastCookedLabel: string;
}

export interface OverdueIngredient {
  slug: string;
  label: string;
  searchQuery: string;
  lastCookedShort: string;
  totalRecipeCount: number;
  recipes: OverdueIngredientRecipe[];
}

const NON_MAIN_TAGS = new Set(["breakfast", "dessert"]);

function matchesAnyKeyword(haystack: string, keywords: readonly string[]): boolean {
  return keywords.some((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z])${escaped}`, "i").test(haystack);
  });
}

function isInSeason(
  def: StarIngredientDef,
  targetSeason: SeasonSlug
): boolean {
  return def.seasons === "all" || def.seasons.includes(targetSeason);
}

/**
 * Identify in-season star ingredients present in the user's catalog that have
 * not been cooked recently (at least `minWeeksAgo` weeks ago, or never) and
 * are not already planned for next week.
 */
export function computeOverdueIngredients(
  recipes: StarIngredientRecipeInput[],
  options: {
    targetSeason: SeasonSlug;
    referenceWeekStart: Date;
    today?: Date;
    plannedNextWeekIds?: Iterable<string>;
    minWeeksAgo?: number;
    limit?: number;
  }
): OverdueIngredient[] {
  const plannedNextSet = new Set(options.plannedNextWeekIds ?? []);
  const minWeeksAgo = options.minWeeksAgo ?? 3;
  const limit = options.limit ?? 8;
  const today = options.today ?? options.referenceWeekStart;

  const mainRecipes = recipes
    .filter(
      (r) => r.tags.includes("main") || !r.tags.some((t) => NON_MAIN_TAGS.has(t))
    )
    .map((r) => ({
      recipe: r,
      haystack: foldLookupKey(
        [r.title, r.searchIndex ?? "", ...r.ingredients].join(" ")
      ),
    }));

  const scored: Array<{ item: OverdueIngredient; score: number }> = [];

  for (const def of STAR_INGREDIENTS) {
    if (!isInSeason(def, options.targetSeason)) continue;

    const matching = mainRecipes
      .filter(({ haystack }) => matchesAnyKeyword(haystack, def.keywords))
      .map(({ recipe }) => recipe);

    if (matching.length === 0) continue;

    // If next week already includes a recipe with this star ingredient, it's covered.
    if (matching.some((r) => plannedNextSet.has(r.id))) continue;

    // Most recent cooked date across ALL recipes featuring this ingredient.
    let latestCooked: Date | null = null;
    for (const r of matching) {
      if (r.lastCooked && (!latestCooked || r.lastCooked > latestCooked)) {
        latestCooked = r.lastCooked;
      }
    }

    const weeks = latestCooked
      ? weeksSince(latestCooked, options.referenceWeekStart)
      : null;

    if (latestCooked !== null && (weeks === null || weeks < minWeeksAgo)) {
      continue;
    }

    const sortedRecipes = [...matching].sort((a, b) => {
      if (a.lastCooked === null && b.lastCooked === null) {
        return a.title.localeCompare(b.title);
      }
      if (a.lastCooked === null) return -1;
      if (b.lastCooked === null) return 1;
      return a.lastCooked.getTime() - b.lastCooked.getTime();
    });

    const overdueWeight = weeks === null ? 14 : Math.min(weeks, 24);
    const catalogDepthBoost = Math.min(matching.length, 5) * 2.5;
    const score = overdueWeight + catalogDepthBoost;

    scored.push({
      score,
      item: {
        slug: def.slug,
        label: def.label,
        searchQuery: def.searchQuery,
        lastCookedShort: weeks === null ? "Never" : `${weeks}w`,
        totalRecipeCount: matching.length,
        recipes: sortedRecipes.slice(0, 5).map((r) => ({
          id: r.id,
          title: r.title,
          proteinType: r.proteinType,
          lastCookedLabel: formatLastCooked(r.lastCooked, today),
        })),
      },
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item);
}
