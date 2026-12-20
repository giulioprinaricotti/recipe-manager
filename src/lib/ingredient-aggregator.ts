export interface AggregatableIngredient {
  name: string;
  quantity?: string | null;
  unit?: string | null;
  optional?: boolean;
  alternativeGroupId?: string | null;
}

/**
 * Canonical unit map. Empty string `""` means a dimensionless count unit
 * (e.g. "2 cipolle" and "2 Unit cipolla" or "1 pezzo(i) Carota" merge cleanly).
 */
const UNIT_CANONICAL: Record<string, string> = {
  // count units -> dimensionless ""
  unit: "",
  units: "",
  pz: "",
  pezzo: "",
  pezzi: "",
  "pezzo(i)": "",
  pc: "",
  pcs: "",
  piece: "",
  pieces: "",
  pièce: "",
  pièces: "",
  // grams
  gr: "g",
  grammo: "g",
  grammi: "g",
  gramme: "g",
  grammes: "g",
  // kilos
  kilo: "kg",
  chilo: "kg",
  chili: "kg",
  kilos: "kg",
  kilogramme: "kg",
  kilogrammes: "kg",
  kilograms: "kg",
  // liters
  litro: "l",
  litri: "l",
  litre: "l",
  litres: "l",
  liter: "l",
  liters: "l",
  // milliliters
  millilitri: "ml",
  millilitro: "ml",
  millilitre: "ml",
  millilitres: "ml",
  milliliter: "ml",
  milliliters: "ml",
  // tablespoons
  "table spoon": "tbsp",
  "table spoons": "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  cucchiaio: "tbsp",
  cucchiai: "tbsp",
  "c. à s.": "tbsp",
  cs: "tbsp",
  // teaspoons
  "tea spoon": "tsp",
  "tea spoons": "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  cucchiaino: "tsp",
  cucchiaini: "tsp",
  "c. à c.": "tsp",
  cc: "tsp",
  // cloves
  spicchio: "spicchi",
  spicchi: "spicchi",
};

/**
 * Plural head-word -> singular (IT / FR / EN). Explicit map only — no
 * morphological rules — to avoid false merges ("cipolle rosse" vs
 * "cipolla bianca" stay distinct because only the head-word is normalised,
 * not the qualifier).
 *
 * Plural tantum (olive, piselli, fagioli, ceci, lenticchie, spinaci,
 * broccoli, asparagi, pinoli, gamberi, pomodorini): NOT singularised.
 */
const PLURAL_TO_SINGULAR: Record<string, string> = {
  // IT
  pomodori: "pomodoro",
  cipolle: "cipolla",
  carote: "carota",
  patate: "patata",
  zucchine: "zucchina",
  melanzane: "melanzana",
  peperoni: "peperone",
  funghi: "fungo",
  limoni: "limone",
  arance: "arancia",
  mele: "mela",
  pere: "pera",
  pesche: "pesca",
  fragole: "fragola",
  mirtilli: "mirtillo",
  lamponi: "lampone",
  banane: "banana",
  spicchi: "spicchio",
  porri: "porro",
  carciofi: "carciofo",
  cetrioli: "cetriolo",
  ravanelli: "ravanello",
  cipollotti: "cipollotto",
  finocchi: "finocchio",
  noci: "noce",
  nocciole: "nocciola",
  mandorle: "mandorla",
  pistacchi: "pistacchio",
  fichi: "fico",
  sgombri: "sgombro",
  cozze: "cozza",
  vongole: "vongola",
  calamari: "calamaro",
  salsicce: "salsiccia",
  cosce: "coscia",
  uova: "uovo",
  jalapeños: "jalapeño",
  peperoncini: "peperoncino",
  // FR
  tomates: "tomate",
  oignons: "oignon",
  carottes: "carotte",
  courgettes: "courgette",
  aubergines: "aubergine",
  poivrons: "poivron",
  champignons: "champignon",
  citrons: "citron",
  oranges: "orange",
  pommes: "pomme",
  poires: "poire",
  fraises: "fraise",
  poireaux: "poireau",
  artichauts: "artichaut",
  concombres: "concombre",
  gousses: "gousse",
  échalotes: "échalote",
  echalotes: "echalote",
  œufs: "œuf",
  oeufs: "oeuf",
  saucisses: "saucisse",
  amandes: "amande",
  noisettes: "noisette",
  // EN
  tomatoes: "tomato",
  onions: "onion",
  carrots: "carrot",
  potatoes: "potato",
  zucchinis: "zucchini",
  eggplants: "eggplant",
  mushrooms: "mushroom",
  lemons: "lemon",
  apples: "apple",
  pears: "pear",
  leeks: "leek",
  artichokes: "artichoke",
  cucumbers: "cucumber",
  cloves: "clove",
  eggs: "egg",
  sausages: "sausage",
  almonds: "almond",
  walnuts: "walnut",
  hazelnuts: "hazelnut",
};

// Shopping-irrelevant prep & size qualifiers stripped when cleaning display
// names and building aggregation keys.
const QUALIFIERS_TO_STRIP = new Set<string>([
  // IT prep
  "fresco", "fresca", "freschi", "fresche",
  "secco", "secca", "secchi", "secche",
  "essiccato", "essiccata", "essiccati", "essiccate",
  "tritato", "tritata", "tritati", "tritate",
  "grattugiato", "grattugiata", "grattugiati", "grattugiate",
  "pelato", "pelata", "pelati", "pelate",
  "sfilettato", "sfilettata", "sfilettati", "sfilettate",
  "dissalato", "dissalata", "dissalati", "dissalate",
  "snocciolato", "snocciolata", "snocciolati", "snocciolate",
  "denocciolato", "denocciolata", "denocciolati", "denocciolate",
  "affettato", "affettata", "affettati", "affettate",
  // IT size
  "grande", "grandi", "medio", "media", "medi", "medie",
  "piccolo", "piccola", "piccoli", "piccole",
  // EN prep
  "fresh", "dried", "chopped", "diced", "sliced", "minced", "grated",
  "crushed", "peeled", "halved", "quartered", "ground", "frozen",
  "raw", "cooked", "fried", "roasted", "toasted", "shredded",
  "fine", "finely", "roughly", "thinly", "thickly", "freshly",
  // EN size
  "small", "medium", "large",
  // FR prep
  "frais", "fraîche", "fraiche", "fraîches", "fraiches",
  "sec", "sèche", "seche", "séchés", "seches",
  "haché", "hache", "hachée", "hachee", "hachés", "haches", "hachées",
  "râpé", "rape", "râpée", "rapee", "râpés", "rapes",
  "émincé", "emince", "émincée", "emincee", "émincés", "eminces",
  "coupé", "coupe", "coupée", "coupee", "coupés", "coupes",
  "pelé", "pele", "pelée", "pelee", "pelés", "peles",
  "surgelé", "surgele", "surgelés", "surgeles",
  // FR size
  "petit", "petite", "petits", "petites",
  "moyen", "moyenne", "moyens", "moyennes",
  "grand", "grands", "grandes", "gros", "grosse",
]);

function stripParentheticals(s: string): string {
  return s.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
}

function stripTrailingClauses(s: string): string {
  // Drop everything after the first comma — recipe annotations
  // ("onion, finely chopped", "olive oil, plus 1 tbsp extra to serve").
  const i = s.indexOf(",");
  if (i === -1) return s;
  return s.slice(0, i).trim();
}

function stripAlternativeTrailing(s: string): string {
  // Drop recipe fallback clauses like "gruyère or vegetarian alternative".
  return s
    .replace(/\s+or\s+[\w\s'-]*alternative\b.*$/i, "")
    .replace(/\s+(?:to taste|q\.?b\.?)$/i, "")
    .trim();
}

function stripLeakedLeadingQuantity(s: string): string {
  // Strip scraped leading quantities embedded in the name, e.g.:
  // "150g/51/2oz cheddar" -> "cheddar", "1 onion" -> "onion".
  // Preserves "00 flour" / "farina 00".
  return s
    .replace(/^\d+(?:[.,/–-]\d+)*\s*(?:g|kg|ml|l|oz|lb|tbsp|tsp)(?:\/[^\s]+)?\s+(?=[a-zA-ZÀ-ÿ])/i, "")
    .replace(/^(?!00\b)\d+(?:[.,/]\d+)?\s+(?=[a-zA-ZÀ-ÿ])/i, "")
    .trim();
}

function stripQualifiers(s: string): string {
  return s
    .split(" ")
    .filter((tok) => tok && !QUALIFIERS_TO_STRIP.has(tok.toLowerCase()))
    .join(" ");
}

function singularizeHead(s: string): string {
  if (!s) return s;
  const parts = s.split(" ");
  const head = parts[0];
  const sing = PLURAL_TO_SINGULAR[head];
  if (sing) parts[0] = sing;
  return parts.join(" ");
}

/**
 * Clean a raw recipe ingredient name for Bring! display and upstream
 * translation (FEN-34): strips parentheticals, trailing comma clauses,
 * size adjectives, and prep qualifiers WITHOUT singularizing.
 *
 * Preserves varietal qualifiers ("cipolle rosse" vs "cipolla bianca").
 * Falls back to the trimmed raw input if cleaning would empty it.
 */
export function cleanIngredientName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";

  let out = stripParentheticals(trimmed);
  out = stripTrailingClauses(out);
  out = stripAlternativeTrailing(out);
  out = stripLeakedLeadingQuantity(out);
  out = stripQualifiers(out);
  out = out.trim().replace(/\s+/g, " ");

  return out || trimmed;
}

/**
 * Produce the aggregation KEY name from a raw ingredient name:
 * cleans recipe noise, lowercases, and singularizes the head-word only
 * via explicit map.
 */
export function normalizeName(s: string): string {
  const cleaned = cleanIngredientName(s).toLowerCase();
  return singularizeHead(cleaned).trim();
}

export function normalizeUnit(u: string | null | undefined): string {
  if (!u) return "";
  const lo = u.toLowerCase().trim();
  return lo in UNIT_CANONICAL ? UNIT_CANONICAL[lo] : lo;
}

/**
 * Parse a quantity string into a number.
 * Supports integers, decimals (comma or dot), simple fractions ("1/2"),
 * and mixed numbers ("1 1/2"). Returns null when not parseable
 * (e.g. "q.b.", "to taste", empty).
 */
function parseNumber(q: string | null | undefined): number | null {
  if (!q) return null;
  const s = q.trim().replace(",", ".");
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    return parseInt(mixed[1], 10) + parseInt(mixed[2], 10) / parseInt(mixed[3], 10);
  }
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    return parseInt(frac[1], 10) / parseInt(frac[2], 10);
  }
  if (!/^\d+(?:\.\d+)?$/.test(s)) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function formatNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/\.?0+$/, "");
}

function canonicalDisplayUnit(u: string | null | undefined): string | null {
  const canon = normalizeUnit(u);
  return canon === "" ? null : canon;
}

/**
 * Aggregate identical ingredients across one or more recipes (FEN-33).
 *
 * - Normalizes count units (`unit`, `Unit`, `pezzo(i)`, `pz`, `pcs`, ...) to
 *   dimensionless `null` so "2 cipolle" + "2 Unit cipolla" -> "4 cipolle".
 * - Canonicalizes equivalent units (`gr` -> `g`, `cucchiai` -> `tbsp`, ...).
 * - Merges mixed numeric / non-numeric entries ("panna" + "284 ml panna" ->
 *   "284 ml panna"; "5 g sale" + "q.b. sale" -> "5 g sale").
 * - Keeps non-convertible quantified units separate (`200 ml latte` vs `1 l latte`).
 * - Passes `alternativeGroupId` items through unchanged.
 */
export function aggregateIngredients<T extends AggregatableIngredient>(
  items: T[]
): AggregatableIngredient[] {
  const passthrough: AggregatableIngredient[] = [];
  const aggregable: T[] = [];
  for (const it of items) {
    if (it.alternativeGroupId) passthrough.push(it);
    else aggregable.push(it);
  }

  // Group by (normalized name + canonical unit)
  const groups = new Map<
    string,
    { normName: string; canonUnit: string; members: T[] }
  >();
  for (const it of aggregable) {
    const normName = normalizeName(it.name);
    const canonUnit = normalizeUnit(it.unit);
    const key = `${normName}|${canonUnit}`;
    const existing = groups.get(key);
    if (existing) existing.members.push(it);
    else groups.set(key, { normName, canonUnit, members: [it] });
  }

  // Merge unitless non-numeric groups (e.g. bare "panna" or "q.b. sale") into
  // an existing quantified group with the same normalized name (e.g. "284 ml panna").
  const quantifiedByName = new Map<string, string>();
  for (const [key, g] of groups) {
    if (g.members.some((m) => parseNumber(m.quantity) !== null)) {
      if (!quantifiedByName.has(g.normName)) {
        quantifiedByName.set(g.normName, key);
      }
    }
  }
  for (const [key, g] of Array.from(groups.entries())) {
    if (g.canonUnit !== "") continue;
    const hasNumeric = g.members.some((m) => parseNumber(m.quantity) !== null);
    if (hasNumeric) continue;
    const targetKey = quantifiedByName.get(g.normName);
    if (targetKey && targetKey !== key) {
      groups.get(targetKey)!.members.push(...g.members);
      groups.delete(key);
    }
  }

  const result: AggregatableIngredient[] = [];
  for (const { canonUnit, members } of groups.values()) {
    const rep = members[0];
    const displayUnit = canonUnit === "" ? null : canonUnit;
    const optional = members.every((g) => g.optional === true);

    if (members.length === 1) {
      result.push({
        name: rep.name,
        quantity: rep.quantity ?? null,
        unit: canonicalDisplayUnit(rep.unit),
        optional: rep.optional,
        alternativeGroupId: null,
      });
      continue;
    }

    const numericValues = members
      .map((m) => parseNumber(m.quantity))
      .filter((n): n is number => n !== null);

    if (numericValues.length > 0) {
      const total = numericValues.reduce((acc, n) => acc + n, 0);
      result.push({
        name: rep.name,
        quantity: formatNumber(total),
        unit: displayUnit,
        optional,
        alternativeGroupId: null,
      });
    } else {
      // All non-numeric ("q.b.", empty): collapse to one quantity-free row
      result.push({
        name: rep.name,
        quantity: null,
        unit: null,
        optional,
        alternativeGroupId: null,
      });
    }
  }

  return [...result, ...passthrough];
}
