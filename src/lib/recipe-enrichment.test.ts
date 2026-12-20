import { describe, it, expect } from "vitest";
import {
  buildFallbackEnrichment,
  enrichRecipe,
  formatSearchIndex,
  inferDishCategoryHeuristic,
  inferProteinTypeHeuristic,
} from "./recipe-enrichment";

describe("inferProteinTypeHeuristic", () => {
  it("classifies meat across IT, FR, and EN ingredients", () => {
    expect(inferProteinTypeHeuristic([], ["petto di pollo", "limone"])).toBe("meat");
    expect(inferProteinTypeHeuristic([], ["lardons", "oignons", "crème fraîche"])).toBe("meat");
    expect(inferProteinTypeHeuristic([], ["ground beef", "tomatoes"])).toBe("meat");
  });

  it("does not misclassify 'champignon' as 'ham'", () => {
    expect(inferProteinTypeHeuristic([], ["champignons", "ail", "persil"])).toBe("vegan");
  });

  it("classifies fish and seafood across IT, FR, and EN", () => {
    expect(inferProteinTypeHeuristic([], ["saumon", "poireaux", "crème"])).toBe("fish");
    expect(inferProteinTypeHeuristic([], ["gamberi", "zucchine"])).toBe("fish");
    expect(inferProteinTypeHeuristic(["omega-3"], ["tofu"])).toBe("fish");
  });

  it("classifies vegetarian vs vegan when no meat or fish", () => {
    expect(inferProteinTypeHeuristic(["vegetarian"], ["parmigiano", "zucchine"])).toBe("vegetarian");
    expect(inferProteinTypeHeuristic(["vegan"], ["ceci", "spinaci"])).toBe("vegan");
    expect(inferProteinTypeHeuristic([], ["potimarron", "oignon", "lait de coco"])).toBe("vegan");
    expect(inferProteinTypeHeuristic([], ["uova", "patate", "cipolla"])).toBe("vegetarian");
  });
});

describe("inferDishCategoryHeuristic", () => {
  it("detects soups across IT/FR/EN", () => {
    expect(inferDishCategoryHeuristic("Vellutata di zucca", [])).toBe("soup");
    expect(inferDishCategoryHeuristic("Velouté de potimarron", [])).toBe("soup");
    expect(inferDishCategoryHeuristic("Roasted tomato soup", [])).toBe("soup");
  });

  it("detects pasta, tarts, grains, and respects dessert/breakfast tags", () => {
    expect(inferDishCategoryHeuristic("Spaghetti alla carbonara", [])).toBe("pasta");
    expect(inferDishCategoryHeuristic("Quiche aux poireaux", [])).toBe("tart");
    expect(inferDishCategoryHeuristic("Risotto ai funghi", [])).toBe("grain");
    expect(inferDishCategoryHeuristic("Tiramisù", ["dessert"])).toBe("dessert");
    expect(inferDishCategoryHeuristic("Overnight oats", ["breakfast"])).toBe("breakfast");
  });
});

describe("formatSearchIndex & fallback enrichment", () => {
  it("strips accents and deduplicates terms", () => {
    expect(formatSearchIndex(["Velouté", "veloute", "Crème fraîche", "zucca"])).toBe(
      "veloute creme fraiche zucca"
    );
  });

  it("generates trilingual fallback terms for a French soup", () => {
    const out = buildFallbackEnrichment({
      title: "Velouté de potimarron",
      ingredients: ["potimarron", "poireaux", "crème fraîche"],
      tags: ["autumn"],
    });
    expect(out.proteinType).toBe("vegetarian");
    expect(out.dishCategory).toBe("soup");
    expect(out.searchIndex).toContain("vellutata");
    expect(out.searchIndex).toContain("zucca");
    expect(out.searchIndex).toContain("porri");
  });
});

describe("enrichRecipe", () => {
  it("merges AI output with fallback dictionary terms", async () => {
    const mockModel = async () => ({
      searchTerms: ["vellutata", "crema", "topinambur", "topinambour", "jerusalem artichoke"],
      proteinType: "vegetarian",
      dishCategory: "soup",
    });

    const { enrichment, source } = await enrichRecipe(
      {
        title: "Velouté de topinambours",
        ingredients: ["topinambours", "oignon", "crème"],
      },
      mockModel
    );

    expect(source).toBe("ai");
    expect(enrichment.proteinType).toBe("vegetarian");
    expect(enrichment.dishCategory).toBe("soup");
    expect(enrichment.searchIndex).toContain("topinambur");
    expect(enrichment.searchIndex).toContain("jerusalem artichoke");
    expect(enrichment.searchIndex).toContain("cipolla");
  });

  it("falls back cleanly to heuristic when model returns invalid data or throws", async () => {
    const failing = async () => {
      throw new Error("network timeout");
    };

    const { enrichment, source } = await enrichRecipe(
      {
        title: "Pollo al curry",
        ingredients: ["petto di pollo", "latte di cocco"],
      },
      failing
    );

    expect(source).toBe("heuristic");
    expect(enrichment.proteinType).toBe("meat");
  });
});
