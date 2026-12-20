import { describe, it, expect } from "vitest";
import {
  computeOverdueIngredients,
  type StarIngredientRecipeInput,
} from "./star-ingredients";

const CURRENT_WEEK = new Date("2026-12-14T00:00:00Z"); // Winter
const ONE_WEEK_AGO = new Date("2026-12-07T00:00:00Z");
const FIVE_WEEKS_AGO = new Date("2026-11-09T00:00:00Z");
const TWELVE_WEEKS_AGO = new Date("2026-09-21T00:00:00Z");

function makeRecipe(
  id: string,
  overrides: Partial<StarIngredientRecipeInput> = {}
): StarIngredientRecipeInput {
  return {
    id,
    title: `Recipe ${id}`,
    tags: [],
    ingredients: [],
    searchIndex: null,
    proteinType: "vegetarian",
    lastCooked: null,
    ...overrides,
  };
}

describe("computeOverdueIngredients", () => {
  it("surfaces overdue in-season ingredients and ignores out-of-season ones", () => {
    const recipes: StarIngredientRecipeInput[] = [
      makeRecipe("r1", {
        title: "Sgombro con pomodorini",
        ingredients: ["sgombro", "olive"],
        proteinType: "fish",
        lastCooked: TWELVE_WEEKS_AGO,
      }),
      makeRecipe("r2", {
        title: "Quiche aux poireaux",
        ingredients: ["poireaux", "crème"],
        lastCooked: FIVE_WEEKS_AGO,
      }),
      makeRecipe("r3", {
        title: "Asparagus pasta",
        ingredients: ["asparagi", "pasta"],
        lastCooked: TWELVE_WEEKS_AGO,
      }),
    ];

    const out = computeOverdueIngredients(recipes, {
      targetSeason: "winter",
      referenceWeekStart: CURRENT_WEEK,
    });

    const slugs = out.map((i) => i.slug);
    expect(slugs).toContain("mackerel-sardines");
    expect(slugs).toContain("leeks");
    // Asparagus is spring-only, so it should not appear in winter.
    expect(slugs).not.toContain("asparagus");
  });

  it("hides an ingredient if any recipe using it was cooked recently or planned next week", () => {
    const recipes: StarIngredientRecipeInput[] = [
      makeRecipe("b1", {
        title: "Broccoli cheddar soup",
        ingredients: ["broccoli", "cheddar"],
        lastCooked: ONE_WEEK_AGO,
      }),
      makeRecipe("b2", {
        title: "Creamy broccoli gnocchi",
        ingredients: ["broccoli", "gnocchi"],
        lastCooked: null,
      }),
      makeRecipe("s1", {
        title: "Lohikeitto",
        ingredients: ["saumon", "patate"],
        proteinType: "fish",
        lastCooked: null,
      }),
      makeRecipe("f1", {
        title: "Crema di cavolfiore",
        ingredients: ["cavolfiore"],
        lastCooked: null,
      }),
    ];

    const out = computeOverdueIngredients(recipes, {
      targetSeason: "winter",
      referenceWeekStart: CURRENT_WEEK,
      plannedNextWeekIds: ["s1"],
    });

    const slugs = out.map((i) => i.slug);
    expect(slugs).not.toContain("broccoli"); // b1 cooked 1w ago
    expect(slugs).not.toContain("salmon"); // s1 already planned next week
    expect(slugs).toContain("cauliflower");
    expect(slugs).toContain("gnocchi");
  });

  it("matches across IT/FR/EN via searchIndex and ignores desserts", () => {
    const recipes: StarIngredientRecipeInput[] = [
      makeRecipe("d1", {
        title: "Torta alla zucca",
        tags: ["dessert"],
        ingredients: ["zucca", "zucchero"],
        lastCooked: null,
      }),
      makeRecipe("m1", {
        title: "Velouté d'hiver",
        ingredients: ["potimarron"],
        searchIndex: "vellutata zucca potimarron soup",
        lastCooked: null,
      }),
    ];

    const out = computeOverdueIngredients(recipes, {
      targetSeason: "winter",
      referenceWeekStart: CURRENT_WEEK,
    });

    const pumpkin = out.find((i) => i.slug === "pumpkin");
    expect(pumpkin).toBeDefined();
    expect(pumpkin?.recipes.map((r) => r.id)).toEqual(["m1"]);
    expect(pumpkin?.lastCookedShort).toBe("Never");
  });
});
