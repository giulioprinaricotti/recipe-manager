import { describe, it, expect } from "vitest";
import {
  computeLastCookedByRecipe,
  formatLastCooked,
  getSeasonForDate,
  selectForgottenSeasonalRecipes,
  weeksSince,
} from "./meal-history";
import { getWeekStart } from "./weeks";

describe("getSeasonForDate", () => {
  it("maps UTC months to season slugs", () => {
    expect(getSeasonForDate(new Date("2026-01-15T00:00:00Z"))).toBe("winter");
    expect(getSeasonForDate(new Date("2026-12-21T00:00:00Z"))).toBe("winter");
    expect(getSeasonForDate(new Date("2026-04-10T00:00:00Z"))).toBe("spring");
    expect(getSeasonForDate(new Date("2026-07-20T00:00:00Z"))).toBe("summer");
    expect(getSeasonForDate(new Date("2026-10-05T00:00:00Z"))).toBe("autumn");
  });
});

describe("computeLastCookedByRecipe", () => {
  const currentWeek = getWeekStart(new Date("2026-12-20T12:00:00Z")); // 2026-12-14
  const nextWeek = new Date("2026-12-21T00:00:00Z");
  const twoWeeksAgo = new Date("2026-11-30T00:00:00Z");
  const fiveWeeksAgo = new Date("2026-11-09T00:00:00Z");

  it("ignores future weeks and keeps the most recent past/current week", () => {
    const map = computeLastCookedByRecipe(
      [
        { recipeId: "r1", weekStart: fiveWeeksAgo },
        { recipeId: "r1", weekStart: twoWeeksAgo },
        { recipeId: "r1", weekStart: nextWeek },
        { recipeId: "r2", weekStart: nextWeek },
        { recipeId: "r3", weekStart: currentWeek },
      ],
      currentWeek
    );

    expect(map.get("r1")?.toISOString()).toBe(twoWeeksAgo.toISOString());
    expect(map.has("r2")).toBe(false);
    expect(map.get("r3")?.toISOString()).toBe(currentWeek.toISOString());
  });
});

describe("formatLastCooked & weeksSince", () => {
  const today = new Date("2026-12-20T12:00:00Z"); // weekStart = 2026-12-14

  it("formats Never cooked, This week, 1 week ago, and N weeks ago", () => {
    expect(formatLastCooked(null, today)).toBe("Never cooked");
    expect(formatLastCooked(new Date("2026-12-14T00:00:00Z"), today)).toBe("This week");
    expect(formatLastCooked(new Date("2026-12-07T00:00:00Z"), today)).toBe("1 week ago");
    expect(formatLastCooked(new Date("2026-11-23T00:00:00Z"), today)).toBe("3 weeks ago");
  });

  it("returns null for future dates", () => {
    expect(weeksSince(new Date("2026-12-21T00:00:00Z"), getWeekStart(today))).toBeNull();
  });
});

describe("selectForgottenSeasonalRecipes", () => {
  const currentWeek = new Date("2026-12-14T00:00:00Z");
  const oneWeekAgo = new Date("2026-12-07T00:00:00Z");
  const fiveWeeksAgo = new Date("2026-11-09T00:00:00Z");
  const nineWeeksAgo = new Date("2026-10-12T00:00:00Z");

  it("ranks current-season never-cooked/oldest recipes first and excludes recent/excluded/desserts", () => {
    const picked = selectForgottenSeasonalRecipes(
      [
        { id: "recent", tags: ["winter"], lastCooked: oneWeekAgo },
        { id: "excluded", tags: ["winter"], lastCooked: null },
        { id: "dessert", tags: ["winter", "dessert"], lastCooked: null },
        { id: "summer", tags: ["summer"], lastCooked: null },
        { id: "winter-old", tags: ["winter"], lastCooked: nineWeeksAgo },
        { id: "winter-mid", tags: ["winter"], lastCooked: fiveWeeksAgo },
        { id: "winter-never", tags: ["winter"], lastCooked: null },
        { id: "all-year", tags: [], lastCooked: null },
      ],
      {
        targetSeason: "winter",
        referenceWeekStart: currentWeek,
        excludeIds: ["excluded"],
        limit: 4,
      }
    );

    expect(picked.map((r) => r.id)).toEqual([
      "winter-never",
      "winter-old",
      "winter-mid",
      "all-year",
    ]);
  });
});
