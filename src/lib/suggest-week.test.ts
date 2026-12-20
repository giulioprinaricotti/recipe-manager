import { describe, it, expect } from "vitest";
import {
  suggestReplacement,
  suggestWeek,
  type SuggestCandidate,
} from "./suggest-week";

const WEEK_START = new Date("2026-12-21T00:00:00Z"); // Winter
const ZERO_RNG = () => 0;

function makeCandidate(
  id: string,
  overrides: Partial<SuggestCandidate> = {}
): SuggestCandidate {
  return {
    id,
    title: `Recipe ${id}`,
    tags: [],
    ingredients: ["zucchine", "olio"],
    proteinType: "vegetarian",
    dishCategory: "other",
    lastCooked: null,
    isFavourite: false,
    ...overrides,
  };
}

describe("suggestWeek", () => {
  it("enforces max 1 meat recipe when non-meat candidates exist", () => {
    const candidates: SuggestCandidate[] = [
      makeCandidate("m1", { proteinType: "meat", tags: ["winter"], isFavourite: true }),
      makeCandidate("m2", { proteinType: "meat", tags: ["winter"], isFavourite: true }),
      makeCandidate("m3", { proteinType: "meat", tags: ["winter"], isFavourite: true }),
      makeCandidate("v1", { proteinType: "vegetarian", tags: ["winter"] }),
      makeCandidate("v2", { proteinType: "vegan", tags: ["winter"] }),
      makeCandidate("f1", { proteinType: "fish", tags: ["winter"] }),
    ];

    const picked = suggestWeek(candidates, {
      weekStart: WEEK_START,
      count: 4,
      maxMeat: 1,
      rng: ZERO_RNG,
    });

    expect(picked).toHaveLength(4);
    const meatCount = picked.filter((r) => r.proteinType === "meat").length;
    expect(meatCount).toBeLessThanOrEqual(1);
  });

  it("respects maxMeat = 0 (meat-free week)", () => {
    const candidates: SuggestCandidate[] = [
      makeCandidate("m1", { proteinType: "meat", tags: ["winter"], isFavourite: true }),
      makeCandidate("v1", { proteinType: "vegetarian" }),
      makeCandidate("v2", { proteinType: "vegan" }),
      makeCandidate("f1", { proteinType: "fish" }),
    ];

    const picked = suggestWeek(candidates, {
      weekStart: WEEK_START,
      count: 3,
      maxMeat: 0,
      rng: ZERO_RNG,
    });

    expect(picked).toHaveLength(3);
    expect(picked.every((r) => r.proteinType !== "meat")).toBe(true);
  });

  it("prefers never-cooked / older recipes and avoids recipes cooked within cooldown", () => {
    const recent = new Date("2026-12-14T00:00:00Z"); // 1 week ago
    const old = new Date("2026-10-19T00:00:00Z"); // 9 weeks ago

    const candidates: SuggestCandidate[] = [
      makeCandidate("recent1", { lastCooked: recent, tags: ["winter"], isFavourite: true }),
      makeCandidate("old1", { lastCooked: old, dishCategory: "soup" }),
      makeCandidate("never1", { lastCooked: null, dishCategory: "pasta" }),
      makeCandidate("never2", { lastCooked: null, dishCategory: "tart" }),
    ];

    const picked = suggestWeek(candidates, {
      weekStart: WEEK_START,
      count: 3,
      rng: ZERO_RNG,
    });

    expect(picked.map((r) => r.id)).not.toContain("recent1");
  });

  it("relaxes cooldown instead of returning fewer recipes when catalog is small", () => {
    const recent = new Date("2026-12-14T00:00:00Z");
    const candidates: SuggestCandidate[] = [
      makeCandidate("r1", { lastCooked: recent }),
      makeCandidate("r2", { lastCooked: recent }),
      makeCandidate("r3", { lastCooked: null }),
    ];

    const picked = suggestWeek(candidates, {
      weekStart: WEEK_START,
      count: 3,
      rng: ZERO_RNG,
    });

    expect(picked).toHaveLength(3);
  });

  it("avoids duplicate dishCategory when alternatives exist", () => {
    const candidates: SuggestCandidate[] = [
      makeCandidate("soup1", { dishCategory: "soup", tags: ["winter"], isFavourite: true }),
      makeCandidate("soup2", { dishCategory: "soup", tags: ["winter"], isFavourite: true }),
      makeCandidate("pasta1", { dishCategory: "pasta", tags: ["winter"] }),
      makeCandidate("tart1", { dishCategory: "tart", tags: ["winter"] }),
      makeCandidate("grain1", { dishCategory: "grain", tags: ["winter"] }),
    ];

    const picked = suggestWeek(candidates, {
      weekStart: WEEK_START,
      count: 4,
      rng: ZERO_RNG,
    });

    const soupCount = picked.filter((r) => r.dishCategory === "soup").length;
    expect(soupCount).toBe(1);
  });

  it("prefers current season over out-of-season recipes", () => {
    const candidates: SuggestCandidate[] = [
      makeCandidate("summer1", { tags: ["summer"], dishCategory: "salad" }),
      makeCandidate("winter1", { tags: ["winter"], dishCategory: "soup" }),
      makeCandidate("winter2", { tags: ["winter"], dishCategory: "stew" }),
    ];

    const picked = suggestWeek(candidates, {
      weekStart: WEEK_START,
      count: 2,
      rng: ZERO_RNG,
    });

    expect(picked.map((r) => r.id).sort()).toEqual(["winter1", "winter2"]);
  });

  it("skips breakfast and dessert when enough main dishes exist", () => {
    const candidates: SuggestCandidate[] = [
      makeCandidate("cake", { tags: ["dessert", "winter"], isFavourite: true }),
      makeCandidate("pancakes", { tags: ["breakfast", "winter"], isFavourite: true }),
      makeCandidate("m1", { tags: ["winter"], dishCategory: "soup" }),
      makeCandidate("m2", { tags: ["winter"], dishCategory: "pasta" }),
    ];

    const picked = suggestWeek(candidates, {
      weekStart: WEEK_START,
      count: 2,
      rng: ZERO_RNG,
    });

    expect(picked.map((r) => r.id).sort()).toEqual(["m1", "m2"]);
  });

  it("caps intense recipes (>=50m) to maxIntense when lighter alternatives exist", () => {
    const candidates: SuggestCandidate[] = [
      makeCandidate("heavy1", { prepTime: 25, cookTime: 40, tags: ["winter"], isFavourite: true, dishCategory: "stew" }),
      makeCandidate("heavy2", { prepTime: 20, cookTime: 45, tags: ["winter"], isFavourite: true, dishCategory: "tart" }),
      makeCandidate("heavy3", { prepTime: 30, cookTime: 30, tags: ["winter"], isFavourite: true, dishCategory: "roast" }),
      makeCandidate("quick1", { prepTime: 10, cookTime: 15, tags: ["winter"], dishCategory: "pasta" }),
      makeCandidate("quick2", { prepTime: 10, cookTime: 20, tags: ["winter"], dishCategory: "soup" }),
      makeCandidate("quick3", { prepTime: 15, cookTime: 10, tags: ["winter"], dishCategory: "salad" }),
    ];

    const picked = suggestWeek(candidates, {
      weekStart: WEEK_START,
      count: 4,
      maxIntense: 1,
      rng: ZERO_RNG,
    });

    const intenseCount = picked.filter((r) => (r.prepTime ?? 0) + (r.cookTime ?? 0) >= 50).length;
    expect(picked).toHaveLength(4);
    expect(intenseCount).toBeLessThanOrEqual(1);
  });
});

describe("suggestReplacement", () => {
  it("respects maxMeat against already pinned recipes", () => {
    const pinnedMeat = makeCandidate("m1", { proteinType: "meat", dishCategory: "stew" });
    const pinnedVeg = makeCandidate("v1", { proteinType: "vegetarian", dishCategory: "soup" });
    const otherMeat = makeCandidate("m2", { proteinType: "meat", tags: ["winter"], isFavourite: true });
    const replacementFish = makeCandidate("f1", { proteinType: "fish", dishCategory: "roast" });

    const next = suggestReplacement(
      [pinnedMeat, pinnedVeg, otherMeat, replacementFish],
      {
        weekStart: WEEK_START,
        pinned: [pinnedMeat, pinnedVeg],
        excludeIds: [],
        maxMeat: 1,
        rng: ZERO_RNG,
      }
    );

    expect(next?.id).toBe("f1");
  });
});
