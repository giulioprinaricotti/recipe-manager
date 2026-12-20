import { describe, it, expect } from "vitest";
import { toBringCatalogName } from "./bring-catalog";
import {
  buildBringShoppingList,
  filterSkippedBringItems,
  isPantryIngredient,
  parseSkipParam,
} from "./bring-shopping-list";

describe("toBringCatalogName (FEN-35)", () => {
  it("maps singular/plural IT forms to exact Bring! IT catalog names", () => {
    expect(toBringCatalogName("zucchina", "it")).toBe("Zucchine");
    expect(toBringCatalogName("zucchine", "it")).toBe("Zucchine");
    expect(toBringCatalogName("uovo", "it")).toBe("Uova");
    expect(toBringCatalogName("uova", "it")).toBe("Uova");
    expect(toBringCatalogName("olio d'oliva", "it")).toBe("Olio d'oliva");
    expect(toBringCatalogName("porro", "it")).toBe("Porro");
    expect(toBringCatalogName("porri", "it")).toBe("Porro");
  });

  it("does NOT fuzzy-match distinct items ('zucchero di canna' stays distinct from 'Zucchero')", () => {
    expect(toBringCatalogName("zucchero di canna", "it")).toBe("zucchero di canna");
  });

  it("maps French and English catalog names cleanly", () => {
    expect(toBringCatalogName("courgette", "fr")).toBe("Courgette");
    expect(toBringCatalogName("courgettes", "fr")).toBe("Courgette");
    expect(toBringCatalogName("poireaux", "fr")).toBe("Poireau");
    expect(toBringCatalogName("eggs", "en")).toBe("Eggs");
  });

  it("matches a fixed sample of common IT ingredients against the catalog without regressions", () => {
    const sample = [
      "zucchina",
      "uova",
      "carote",
      "patate",
      "cipolle",
      "aglio",
      "limone",
      "porri",
      "spinaci",
      "broccoli",
      "cavolfiore",
      "salmone",
      "ricotta",
      "panna",
      "burro",
      "farina",
      "olio d'oliva",
      "sale",
      "pepe nero",
      "pomodori",
    ];
    const matched = sample.filter(
      (item) => toBringCatalogName(item, "it") !== item
    );
    expect(matched.length).toBeGreaterThanOrEqual(16);
  });
});

describe("buildBringShoppingList — FEN-34 cleaning + FEN-33 dedup + FEN-35 catalog", () => {
  it("cleans, translates, and catalog-maps the FEN-34 production examples", () => {
    const list = buildBringShoppingList(
      [
        { name: "1 onion, finely chopped", quantity: "1", unit: null },
        { name: "150g/51/2oz cheddar, grated", quantity: "150", unit: "g" },
        { name: "spinach (fresh or frozen)", quantity: "200", unit: "g" },
        { name: "Coridander, to taste", quantity: null, unit: null },
        { name: "olive oil, plus 1 tbsp extra to serve", quantity: "2", unit: "tbsp" },
      ],
      "it"
    );

    const names = list.map((i) => i.name.toLowerCase());
    expect(names).toContain("cipolle");
    expect(names).toContain("cheddar");
    expect(names).toContain("spinaci");
    expect(names).toContain("coriandolo");
    expect(names).toContain("olio d'oliva");
  });

  it("keeps 'cipolle rosse' and 'cipolla bianca' distinct", () => {
    const list = buildBringShoppingList(
      [
        { name: "cipolle rosse", quantity: "1", unit: null },
        { name: "cipolla bianca", quantity: "1", unit: null },
      ],
      "it"
    );
    expect(list).toHaveLength(2);
  });

  it("deduplicates the real 2026-W52 week (leeks, carrots, lemons, cauliflower, pantry)", () => {
    const list = buildBringShoppingList(
      [
        { name: "porri", quantity: "3", unit: null },
        { name: "large leeks sliced", quantity: "2", unit: null },
        { name: "carote", quantity: "3", unit: null },
        { name: "Carota", quantity: "1", unit: "pezzo(i)" },
        { name: "limone", quantity: "1", unit: null },
        { name: "Limone", quantity: "1", unit: "pezzo(i)" },
        { name: "Coliflower", quantity: "1", unit: null },
        { name: "Olio d'oliva", quantity: "q.b.", unit: null },
        { name: "Farina (di tua scelta)", quantity: "q.b.", unit: null },
      ],
      "it"
    );

    const lines = list.map((i) => i.formattedLine);
    expect(lines).toContain("5 Porro");
    expect(lines).toContain("4 Carote");
    expect(lines).toContain("2 Limone");
    expect(lines).toContain("1 Cavolfiore");
    expect(list.filter((i) => i.name.toLowerCase().includes("porr"))).toHaveLength(1);
    expect(list.filter((i) => i.name.toLowerCase().includes("carot"))).toHaveLength(1);
    expect(list.filter((i) => i.name.toLowerCase().includes("limon"))).toHaveLength(1);

    const oil = list.find((i) => i.name === "Olio d'oliva");
    const flour = list.find((i) => i.name === "Farina");
    const leeks = list.find((i) => i.name === "Porro");
    expect(oil?.isPantry).toBe(true);
    expect(flour?.isPantry).toBe(true);
    expect(leeks?.isPantry).toBe(false);
  });
});

describe("isPantryIngredient & skip filtering (FEN-36)", () => {
  it("detects pantry staples across IT, FR, and EN", () => {
    expect(isPantryIngredient("sale")).toBe(true);
    expect(isPantryIngredient("Salt")).toBe(true);
    expect(isPantryIngredient("sel")).toBe(true);
    expect(isPantryIngredient("Olio d'oliva")).toBe(true);
    expect(isPantryIngredient("olive oil")).toBe(true);
    expect(isPantryIngredient("huile d'olive")).toBe(true);
    expect(isPantryIngredient("Farina (di tua scelta)")).toBe(true);
    expect(isPantryIngredient("salmone")).toBe(false);
    expect(isPantryIngredient("porri")).toBe(false);
  });

  it("filters skipped indices from the shopping list", () => {
    const list = buildBringShoppingList(
      [
        { name: "salmone", quantity: "500", unit: "g" },
        { name: "sale", quantity: "q.b.", unit: null },
        { name: "olio d'oliva", quantity: "q.b.", unit: null },
      ],
      "it"
    );

    // Default skip: salt (1) and oil (2)
    const defaultSkipped = new Set(list.filter((i) => i.isPantry).map((i) => i.index));
    expect(filterSkippedBringItems(list, defaultSkipped).map((i) => i.name)).toEqual([
      "Salmone",
    ]);

    // User re-checks oil -> only salt (index 1) stays skipped
    const onlySaltSkipped = parseSkipParam("1");
    expect(filterSkippedBringItems(list, onlySaltSkipped).map((i) => i.name)).toEqual([
      "Salmone",
      "Olio d'oliva",
    ]);
  });
});
