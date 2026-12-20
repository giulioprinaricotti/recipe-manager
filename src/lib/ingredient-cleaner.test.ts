import { describe, it, expect } from "vitest";
import {
  cleanRecipeIngredientsWithAI,
  diffIngredientCleanups,
  hasIngredientChanged,
} from "./ingredient-cleaner";

describe("diffIngredientCleanups", () => {
  it("returns only rows that actually changed", () => {
    const originals = [
      { name: "200g zucchine", quantity: "", unit: "" },
      { name: "salmone", quantity: "500", unit: "g" },
      { name: "Coliflower", quantity: "1", unit: "Unit" },
    ];
    const cleaned = [
      { name: "zucchine", quantity: "200", unit: "g" },
      { name: "salmone", quantity: "500", unit: "g" },
      { name: "Cauliflower", quantity: "1", unit: null },
    ];

    const diffs = diffIngredientCleanups(originals, cleaned);
    expect(diffs).toHaveLength(2);
    expect(diffs[0]).toEqual({
      index: 0,
      original: { name: "200g zucchine", quantity: null, unit: null },
      suggested: { name: "zucchine", quantity: "200", unit: "g" },
    });
    expect(diffs[1]).toEqual({
      index: 2,
      original: { name: "Coliflower", quantity: "1", unit: "Unit" },
      suggested: { name: "Cauliflower", quantity: "1", unit: null },
    });
  });

  it("ignores whitespace-only differences", () => {
    expect(
      hasIngredientChanged(
        { name: " salmone ", quantity: "500", unit: "g " },
        { name: "salmone", quantity: "500", unit: "g" }
      )
    ).toBe(false);
  });
});

describe("cleanRecipeIngredientsWithAI", () => {
  it("returns cleaned rows and tags when row count matches", async () => {
    const mockModel = async () => ({
      ingredients: [
        { name: "Carota", quantity: "1", unit: null },
        { name: "chorizo", quantity: "250", unit: "g" },
      ],
      tags: ["winter"],
    });

    const res = await cleanRecipeIngredientsWithAI(
      {
        title: "Zuppa",
        ingredients: [
          { name: "pezzo(i) Carota", quantity: "1", unit: null },
          { name: "de chorizo", quantity: "250", unit: "g" },
        ],
        suggestTags: true,
      },
      mockModel
    );

    expect(res).toEqual({
      ingredients: [
        { name: "Carota", quantity: "1", unit: null },
        { name: "chorizo", quantity: "250", unit: "g" },
      ],
      tags: ["winter"],
    });
  });

  it("returns null if model drops/adds rows or throws", async () => {
    const badLength = await cleanRecipeIngredientsWithAI(
      {
        ingredients: [
          { name: "a", quantity: null, unit: null },
          { name: "b", quantity: null, unit: null },
        ],
      },
      async () => ({
        ingredients: [{ name: "a", quantity: null, unit: null }],
        tags: [],
      })
    );
    expect(badLength).toBeNull();

    const failing = await cleanRecipeIngredientsWithAI(
      { ingredients: [{ name: "a", quantity: null, unit: null }] },
      async () => {
        throw new Error("network");
      }
    );
    expect(failing).toBeNull();
  });
});
