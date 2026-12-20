import { describe, it, expect } from "vitest";
import {
  formatTotalMinutes,
  getRecipeTotalMinutes,
  isIntenseRecipe,
  summarizeWeekEffort,
} from "./recipe-effort";

describe("recipe-effort", () => {
  it("computes total minutes and distinguishes null vs 0", () => {
    expect(getRecipeTotalMinutes({ prepTime: null, cookTime: null })).toBeNull();
    expect(getRecipeTotalMinutes({ prepTime: 10, cookTime: 0 })).toBe(10);
    expect(getRecipeTotalMinutes({ prepTime: 15, cookTime: 35 })).toBe(50);
  });

  it("classifies intense recipes (>=50m total or >=30m active prep)", () => {
    expect(isIntenseRecipe({ prepTime: 15, cookTime: 35 })).toBe(true);
    expect(isIntenseRecipe({ prepTime: 30, cookTime: 10 })).toBe(true);
    expect(isIntenseRecipe({ prepTime: 15, cookTime: 25 })).toBe(false);
    expect(isIntenseRecipe({ prepTime: null, cookTime: null })).toBe(false);
  });

  it("formats total durations cleanly", () => {
    expect(formatTotalMinutes(0)).toBe("0m");
    expect(formatTotalMinutes(45)).toBe("45m");
    expect(formatTotalMinutes(120)).toBe("2h");
    expect(formatTotalMinutes(145)).toBe("2h 25m");
  });

  it("summarizes a week's total time and intense count", () => {
    const summary = summarizeWeekEffort([
      { prepTime: 10, cookTime: 20 },
      { prepTime: 20, cookTime: 40 },
      { prepTime: 15, cookTime: 45 },
      { prepTime: null, cookTime: null },
    ]);
    expect(summary).toEqual({
      totalMinutes: 150,
      intenseCount: 2,
      timedCount: 3,
      missingTimeCount: 1,
    });
  });
});
