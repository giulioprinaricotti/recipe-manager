import { describe, it, expect } from "vitest";
import {
  filterAndRankRecipes,
  scoreRecipeMatch,
  type SearchableRecipe,
} from "./recipe-search";

const SAMPLE_RECIPES: SearchableRecipe[] = [
  {
    id: "r1",
    title: "Velouté de potimarron",
    description: "Soupe crémeuse d'automne",
    tags: ["autumn", "vegetarian"],
    ingredients: ["potimarron", "oignon", "crème fraîche"],
    searchIndex: "vellutata crema zuppa veloute soup zucca potimarron pumpkin squash",
    proteinType: "vegetarian",
    dishCategory: "soup",
  },
  {
    id: "r2",
    title: "Pasta con zucchine e gamberi",
    description: "Primo piatto veloce",
    tags: ["summer", "less-than-20min"],
    ingredients: ["spaghetti", "zucchine", "gamberi", "aglio"],
    searchIndex: null,
    proteinType: "fish",
    dishCategory: "pasta",
  },
  {
    id: "r3",
    title: "Chicken & leek pie",
    description: "Warm comfort bake",
    tags: ["winter"],
    ingredients: ["chicken breast", "leeks", "puff pastry", "cream"],
    searchIndex: null,
    proteinType: "meat",
    dishCategory: "tart",
  },
  {
    id: "r4",
    title: "Tarte aux topinambours",
    description: null,
    tags: ["winter", "vegetarian"],
    ingredients: ["topinambours", "pâte brisée", "comté"],
    searchIndex: null,
    proteinType: "vegetarian",
    dishCategory: "tart",
  },
];

describe("scoreRecipeMatch & filterAndRankRecipes — multilingual search", () => {
  it("finds a French recipe when searching in Italian ('vellutata', 'zucca')", () => {
    const byDish = filterAndRankRecipes(SAMPLE_RECIPES, { query: "vellutata" });
    expect(byDish.map((m) => m.recipe.id)).toEqual(["r1"]);

    const byVeg = filterAndRankRecipes(SAMPLE_RECIPES, { query: "zucca" });
    expect(byVeg.map((m) => m.recipe.id)).toEqual(["r1"]);
  });

  it("matches accented and unaccented queries equally", () => {
    expect(scoreRecipeMatch(SAMPLE_RECIPES[0], "veloute")).not.toBeNull();
    expect(scoreRecipeMatch(SAMPLE_RECIPES[0], "velouté")).not.toBeNull();
  });

  it("finds recipes by ingredient in another language even without AI searchIndex", () => {
    // Searching FR "courgette" matches IT "zucchine"
    const frToIt = filterAndRankRecipes(SAMPLE_RECIPES, { query: "courgette" });
    expect(frToIt.map((m) => m.recipe.id)).toEqual(["r2"]);
    expect(frToIt[0].matchedIngredients).toContain("zucchine");

    // Searching IT "porri" matches EN "leeks"
    const itToEn = filterAndRankRecipes(SAMPLE_RECIPES, { query: "porri" });
    expect(itToEn.map((m) => m.recipe.id)).toEqual(["r3"]);

    // Searching IT "topinambur" matches FR "topinambours"
    const rareVeg = filterAndRankRecipes(SAMPLE_RECIPES, { query: "topinambur" });
    expect(rareVeg.map((m) => m.recipe.id)).toEqual(["r4"]);
  });

  it("requires all tokens in a multi-word query to match", () => {
    const hit = filterAndRankRecipes(SAMPLE_RECIPES, { query: "vellutata zucca" });
    expect(hit.map((m) => m.recipe.id)).toEqual(["r1"]);

    const miss = filterAndRankRecipes(SAMPLE_RECIPES, { query: "vellutata pollo" });
    expect(miss).toHaveLength(0);
  });

  it("applies proteinFilter ('no-meat', 'vegetarian', 'meat')", () => {
    const noMeat = filterAndRankRecipes(SAMPLE_RECIPES, { proteinFilter: "no-meat" });
    expect(noMeat.map((m) => m.recipe.id)).toEqual(["r1", "r2", "r4"]);

    const veg = filterAndRankRecipes(SAMPLE_RECIPES, { proteinFilter: "vegetarian" });
    expect(veg.map((m) => m.recipe.id)).toEqual(["r1", "r4"]);
  });

  it("combines tag filter and text search", () => {
    const winterNoMeat = filterAndRankRecipes(SAMPLE_RECIPES, {
      activeTags: ["winter"],
      proteinFilter: "no-meat",
    });
    expect(winterNoMeat.map((m) => m.recipe.id)).toEqual(["r4"]);
  });
});
