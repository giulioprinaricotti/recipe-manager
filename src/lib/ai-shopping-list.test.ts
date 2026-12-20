import { describe, it, expect } from "vitest";
import {
  computeShoppingIngredientsHash,
  generateAIShoppingList,
} from "./ai-shopping-list";
import {
  materializeCachedShoppingList,
  parseCachedShoppingEntries,
} from "./ai-shopping-list-types";

describe("computeShoppingIngredientsHash", () => {
  it("is deterministic and changes when any ingredient quantity or name changes", () => {
    const base = [
      { name: "porri", quantity: "3", unit: null },
      { name: "salmone", quantity: "500", unit: "g" },
    ];
    const same = [
      { name: " porri ", quantity: "3", unit: "" },
      { name: "salmone", quantity: "500", unit: "g" },
    ];
    const modified = [
      { name: "porri", quantity: "4", unit: null },
      { name: "salmone", quantity: "500", unit: "g" },
    ];

    expect(computeShoppingIngredientsHash(base)).toBe(
      computeShoppingIngredientsHash(same)
    );
    expect(computeShoppingIngredientsHash(base)).not.toBe(
      computeShoppingIngredientsHash(modified)
    );
  });
});

describe("parseCachedShoppingEntries & materializeCachedShoppingList", () => {
  it("validates cached JSON and applies Bring! catalog names in IT/FR/EN", () => {
    const raw = [
      {
        names: { it: "porri", fr: "poireaux", en: "leeks" },
        amount: "5",
        isPantry: false,
      },
      {
        names: { it: "olio d'oliva", fr: "huile d'olive", en: "olive oil" },
        amount: null,
        isPantry: true,
      },
    ];

    const parsed = parseCachedShoppingEntries(raw);
    expect(parsed).toHaveLength(2);

    const itList = materializeCachedShoppingList(parsed!, "it");
    expect(itList.map((i) => i.formattedLine)).toEqual([
      "5 Porro",
      "Olio d'oliva",
    ]);
    expect(itList.map((i) => i.isPantry)).toEqual([false, true]);

    const frList = materializeCachedShoppingList(parsed!, "fr");
    expect(frList.map((i) => i.formattedLine)).toEqual([
      "5 Poireau",
      "Huile d'olive",
    ]);
  });

  it("rejects malformed cache payloads", () => {
    expect(parseCachedShoppingEntries(null)).toBeNull();
    expect(parseCachedShoppingEntries([{ names: { it: "x" } }])).toBeNull();
  });
});

describe("generateAIShoppingList", () => {
  it("returns structured entries from model output and falls back cleanly on error", async () => {
    const mockModel = async () => ({
      items: [
        {
          names: { it: "porri", fr: "poireaux", en: "leeks" },
          amount: "5",
          isPantry: false,
        },
        {
          names: { it: "sale", fr: "sel", en: "salt" },
          amount: null,
          isPantry: true,
        },
      ],
    });

    const out = await generateAIShoppingList(
      [
        { name: "porri", quantity: "3", unit: null },
        { name: "large leeks sliced", quantity: "2", unit: null },
        { name: "salt and black pepper", quantity: null, unit: null },
      ],
      mockModel
    );

    expect(out).toHaveLength(2);
    expect(out?.[0].amount).toBe("5");
    expect(out?.[1].isPantry).toBe(true);

    const failed = await generateAIShoppingList(
      [{ name: "porri", quantity: "3", unit: null }],
      async () => {
        throw new Error("timeout");
      }
    );
    expect(failed).toBeNull();
  });
});
