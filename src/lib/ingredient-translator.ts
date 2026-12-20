/**
 * Trilingual (IT / FR / EN) ingredient-name translator applied at the Bring!
 * export boundary and reused as a lightweight synonym map for cross-language
 * recipe search.
 *
 * Bring! matches icons by ingredient name in the user's app locale (e.g. IT
 * for Giulio, FR for Anne-Christelle). Translating at output time keeps stored
 * recipes in their original language while giving Bring! the right name in the
 * chosen locale — and runs before aggregation so "2 courgettes" + "1 zucchina"
 * merge cleanly into a single shopping-list line.
 */

export const BRING_LANGUAGES = [
  { code: "it", label: "Italiano", shortLabel: "IT" },
  { code: "fr", label: "Français", shortLabel: "FR" },
  { code: "en", label: "English", shortLabel: "EN" },
] as const;

export type BringLanguage = (typeof BRING_LANGUAGES)[number]["code"];

export function parseBringLanguage(value: string | null | undefined): BringLanguage {
  if (value === "fr" || value === "en" || value === "it") return value;
  return "it";
}

/** Fold smart quotes and strip diacritics for accent-insensitive lookups. */
export function foldLookupKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

interface IngredientEntry {
  it: string;
  fr: string;
  en: string;
  /** Additional lookup forms (in any of IT/FR/EN) that resolve to this entry. */
  aliases?: string[];
}

/**
 * Canonical trilingual entries. Singular and plural forms are kept explicit
 * where shopping conventions differ, preserving existing EN->IT mappings 1:1.
 *
 * Note: bare EN "pepper"/"peppers" is intentionally omitted because it is
 * ambiguous between vegetable (peperone/poivron) and spice (pepe/poivre).
 */
const INGREDIENT_ENTRIES: IngredientEntry[] = [
  // Vegetables
  { it: "pomodoro", fr: "tomate", en: "tomato" },
  { it: "pomodori", fr: "tomates", en: "tomatoes" },
  { it: "pomodorini", fr: "tomates cerises", en: "cherry tomatoes", aliases: ["cherry tomato", "tomate cerise", "pomodorino"] },
  { it: "cipolla", fr: "oignon", en: "onion" },
  { it: "cipolle", fr: "oignons", en: "onions" },
  { it: "cipolla rossa", fr: "oignon rouge", en: "red onion" },
  { it: "cipolle rosse", fr: "oignons rouges", en: "red onions" },
  { it: "scalogno", fr: "échalote", en: "shallot", aliases: ["shallots", "échalotes"] },
  { it: "aglio", fr: "ail", en: "garlic" },
  { it: "spicchio d'aglio", fr: "gousse d'ail", en: "garlic clove" },
  { it: "spicchi d'aglio", fr: "gousses d'ail", en: "garlic cloves" },
  { it: "carota", fr: "carotte", en: "carrot" },
  { it: "carote", fr: "carottes", en: "carrots" },
  { it: "sedano", fr: "céleri", en: "celery", aliases: ["céleri branche"] },
  { it: "sedano rapa", fr: "céleri-rave", en: "celeriac" },
  { it: "zucchina", fr: "courgette", en: "zucchini" },
  { it: "zucchine", fr: "courgettes", en: "zucchinis" },
  { it: "melanzana", fr: "aubergine", en: "eggplant" },
  { it: "melanzane", fr: "aubergines", en: "eggplants" },
  { it: "peperone", fr: "poivron", en: "bell pepper" },
  { it: "peperoni", fr: "poivrons", en: "bell peppers" },
  { it: "peperone rosso", fr: "poivron rouge", en: "red pepper", aliases: ["red bell pepper"] },
  { it: "peperoni rossi", fr: "poivrons rouges", en: "red peppers", aliases: ["red bell peppers"] },
  { it: "peperone verde", fr: "poivron vert", en: "green pepper", aliases: ["green bell pepper"] },
  { it: "peperoni verdi", fr: "poivrons verts", en: "green peppers", aliases: ["green bell peppers"] },
  { it: "patata", fr: "pomme de terre", en: "potato" },
  { it: "patate", fr: "pommes de terre", en: "potatoes" },
  { it: "patata dolce", fr: "patate douce", en: "sweet potato" },
  { it: "patate dolci", fr: "patates douces", en: "sweet potatoes" },
  { it: "spinaci", fr: "épinards", en: "spinach", aliases: ["épinard"] },
  { it: "lattuga", fr: "laitue", en: "lettuce", aliases: ["salade"] },
  { it: "fungo", fr: "champignon", en: "mushroom" },
  { it: "funghi", fr: "champignons", en: "mushrooms" },
  { it: "broccoli", fr: "brocoli", en: "broccoli", aliases: ["brocolis", "broccolo"] },
  { it: "cavolfiore", fr: "chou-fleur", en: "cauliflower", aliases: ["coliflower"] },
  { it: "cavolo", fr: "chou", en: "cabbage" },
  { it: "cavolo nero", fr: "chou kale", en: "kale", aliases: ["cavolo riccio"] },
  { it: "cavoletti di Bruxelles", fr: "choux de Bruxelles", en: "brussels sprouts" },
  { it: "porro", fr: "poireau", en: "leek" },
  { it: "porri", fr: "poireaux", en: "leeks" },
  { it: "finocchio", fr: "fenouil", en: "fennel", aliases: ["finocchi"] },
  { it: "carciofo", fr: "artichaut", en: "artichoke" },
  { it: "carciofi", fr: "artichauts", en: "artichokes" },
  { it: "asparagi", fr: "asperges", en: "asparagus", aliases: ["asperagus", "asparago", "asperge"] },
  { it: "piselli", fr: "petits pois", en: "peas" },
  { it: "fagiolini", fr: "haricots verts", en: "green beans" },
  { it: "mais", fr: "maïs", en: "corn", aliases: ["sweetcorn"] },
  { it: "cetriolo", fr: "concombre", en: "cucumber" },
  { it: "cetrioli", fr: "concombres", en: "cucumbers" },
  { it: "ravanello", fr: "radis", en: "radish" },
  { it: "ravanelli", fr: "radis", en: "radishes" },
  { it: "barbabietola", fr: "betterave", en: "beetroot", aliases: ["beet", "betteraves", "barbabietole"] },
  { it: "rucola", fr: "roquette", en: "arugula", aliases: ["rocket"] },
  { it: "indivia", fr: "endive", en: "endive", aliases: ["endives", "belga"] },
  { it: "topinambur", fr: "topinambour", en: "jerusalem artichoke", aliases: ["topinambours", "sunchoke"] },
  { it: "pastinaca", fr: "panais", en: "parsnip", aliases: ["parsnips"] },
  { it: "rapa", fr: "navet", en: "turnip", aliases: ["navets", "rape"] },
  { it: "avocado", fr: "avocat", en: "avocado", aliases: ["avocados", "avocats"] },
  { it: "cipollotto", fr: "ciboule", en: "spring onion", aliases: ["oignon nouveau", "scallion"] },
  { it: "cipollotti", fr: "oignons nouveaux", en: "spring onions", aliases: ["scallions"] },
  { it: "zucca", fr: "potimarron", en: "pumpkin", aliases: ["squash", "butternut", "courge", "potiron", "courge butternut"] },

  // Herbs and aromatics
  { it: "basilico", fr: "basilic", en: "basil" },
  { it: "prezzemolo", fr: "persil", en: "parsley" },
  { it: "rosmarino", fr: "romarin", en: "rosemary" },
  { it: "salvia", fr: "sauge", en: "sage" },
  { it: "timo", fr: "thym", en: "thyme" },
  { it: "origano", fr: "origan", en: "oregano" },
  { it: "menta", fr: "menthe", en: "mint" },
  { it: "alloro", fr: "laurier", en: "bay leaf", aliases: ["bay", "bay leaves", "feuille de laurier", "feuilles de laurier"] },
  { it: "erba cipollina", fr: "ciboulette", en: "chives" },
  { it: "aneto", fr: "aneth", en: "dill" },
  { it: "coriandolo", fr: "coriandre", en: "coriander", aliases: ["cilantro", "coridander"] },
  { it: "zenzero", fr: "gingembre", en: "ginger" },
  { it: "dragoncello", fr: "estragon", en: "tarragon" },
  { it: "peperoncino", fr: "piment", en: "chilli", aliases: ["chili", "chili pepper"] },
  { it: "peperoncini", fr: "piments", en: "chillies", aliases: ["chilies"] },
  { it: "peperoncino in fiocchi", fr: "flocons de piment", en: "chilli flakes", aliases: ["chili flakes"] },
  { it: "peperoncino in polvere", fr: "piment en poudre", en: "chilli powder", aliases: ["chili powder"] },
  { it: "jalapeño", fr: "jalapeño", en: "jalapeno" },
  { it: "jalapeños", fr: "jalapeños", en: "jalapenos" },

  // Proteins
  { it: "pollo", fr: "poulet", en: "chicken" },
  { it: "petto di pollo", fr: "blanc de poulet", en: "chicken breast", aliases: ["filet de poulet"] },
  { it: "coscia di pollo", fr: "cuisse de poulet", en: "chicken thigh" },
  { it: "cosce di pollo", fr: "cuisses de poulet", en: "chicken thighs" },
  { it: "tacchino", fr: "dinde", en: "turkey" },
  { it: "anatra", fr: "canard", en: "duck" },
  { it: "manzo", fr: "bœuf", en: "beef" },
  { it: "macinato di manzo", fr: "bœuf haché", en: "ground beef", aliases: ["beef mince", "viande hachée"] },
  { it: "maiale", fr: "porc", en: "pork" },
  { it: "macinato di maiale", fr: "porc haché", en: "pork mince" },
  { it: "vitello", fr: "veau", en: "veal" },
  { it: "agnello", fr: "agneau", en: "lamb" },
  { it: "salsiccia", fr: "saucisse", en: "sausage" },
  { it: "salsicce", fr: "saucisses", en: "sausages" },
  { it: "pancetta", fr: "bacon", en: "bacon", aliases: ["poitrine fumée"] },
  { it: "pancetta a cubetti", fr: "lardons", en: "lardons", aliases: ["pancetta cubes", "bacon cubes"] },
  { it: "chorizo", fr: "chorizo", en: "chorizo" },
  { it: "prosciutto", fr: "jambon cru", en: "prosciutto" },
  { it: "prosciutto cotto", fr: "jambon", en: "ham", aliases: ["jambon blanc"] },
  { it: "salame", fr: "salami", en: "salami" },
  { it: "pesce", fr: "poisson", en: "fish" },
  { it: "tonno", fr: "thon", en: "tuna" },
  { it: "salmone", fr: "saumon", en: "salmon" },
  { it: "merluzzo", fr: "cabillaud", en: "cod" },
  { it: "sgombro", fr: "maquereau", en: "mackerel" },
  { it: "sardine", fr: "sardines", en: "sardines" },
  { it: "acciughe", fr: "anchois", en: "anchovies", aliases: ["anchovy", "acciuga"] },
  { it: "gamberi", fr: "crevettes", en: "shrimp", aliases: ["shrimps", "prawns", "gamberetti", "crevette"] },
  { it: "calamari", fr: "calamars", en: "squid" },
  { it: "polpo", fr: "poulpe", en: "octopus" },
  { it: "cozze", fr: "moules", en: "mussels" },
  { it: "vongole", fr: "palourdes", en: "clams" },
  { it: "uovo", fr: "œuf", en: "egg" },
  { it: "uova", fr: "œufs", en: "eggs" },
  { it: "tuorlo", fr: "jaune d'œuf", en: "egg yolk" },
  { it: "tuorli", fr: "jaunes d'œuf", en: "egg yolks" },
  { it: "albume", fr: "blanc d'œuf", en: "egg white" },
  { it: "albumi", fr: "blancs d'œuf", en: "egg whites" },
  { it: "tofu", fr: "tofu", en: "tofu" },

  // Dairy
  { it: "latte", fr: "lait", en: "milk" },
  { it: "burro", fr: "beurre", en: "butter" },
  { it: "panna", fr: "crème liquide", en: "cream", aliases: ["heavy cream", "double cream", "crème"] },
  { it: "panna acida", fr: "crème fraîche", en: "sour cream", aliases: ["creme fraiche"] },
  { it: "yogurt", fr: "yaourt", en: "yogurt", aliases: ["yoghurt"] },
  { it: "yogurt greco", fr: "yaourt grec", en: "greek yogurt", aliases: ["greek yoghurt"] },
  { it: "formaggio", fr: "fromage", en: "cheese" },
  { it: "formaggio di capra", fr: "fromage de chèvre", en: "goat cheese", aliases: ["chèvre"] },
  { it: "mozzarella", fr: "mozzarella", en: "mozzarella" },
  { it: "parmigiano", fr: "parmesan", en: "parmesan", aliases: ["parmesan cheese", "parmigiano reggiano"] },
  { it: "pecorino", fr: "pecorino", en: "pecorino" },
  { it: "ricotta", fr: "ricotta", en: "ricotta" },
  { it: "mascarpone", fr: "mascarpone", en: "mascarpone" },
  { it: "feta", fr: "feta", en: "feta", aliases: ["feta cheese"] },
  { it: "cheddar", fr: "cheddar", en: "cheddar", aliases: ["mature cheddar"] },
  { it: "groviera", fr: "gruyère", en: "gruyere" },
  { it: "comté", fr: "comté", en: "comte" },

  // Pantry
  { it: "sale", fr: "sel", en: "salt", aliases: ["sea salt", "fleur de sel"] },
  { it: "zucchero", fr: "sucre", en: "sugar" },
  { it: "zucchero di canna", fr: "sucre roux", en: "brown sugar", aliases: ["cassonade"] },
  { it: "zucchero vanigliato", fr: "sucre vanillé", en: "vanilla sugar" },
  { it: "farina", fr: "farine", en: "flour" },
  { it: "farina 00", fr: "farine", en: "all-purpose flour", aliases: ["00 flour", "flour00"] },
  { it: "farina di grano saraceno", fr: "farine de sarrasin", en: "buckwheat flour" },
  { it: "olio", fr: "huile", en: "oil" },
  { it: "olio d'oliva", fr: "huile d'olive", en: "olive oil" },
  { it: "olio extravergine d'oliva", fr: "huile d'olive vierge extra", en: "extra virgin olive oil" },
  { it: "olio di semi", fr: "huile végétale", en: "vegetable oil" },
  { it: "aceto", fr: "vinaigre", en: "vinegar" },
  { it: "aceto balsamico", fr: "vinaigre balsamique", en: "balsamic vinegar" },
  { it: "aceto di vino bianco", fr: "vinaigre de vin blanc", en: "white wine vinegar" },
  { it: "aceto di mele", fr: "vinaigre de cidre", en: "apple cider vinegar" },
  { it: "pepe nero", fr: "poivre noir", en: "black pepper", aliases: ["pepe", "poivre"] },
  { it: "pepe bianco", fr: "poivre blanc", en: "white pepper" },
  { it: "pepe di cayenna", fr: "piment de Cayenne", en: "cayenne pepper" },
  { it: "lievito per dolci", fr: "levure chimique", en: "baking powder" },
  { it: "bicarbonato", fr: "bicarbonate de soude", en: "baking soda" },
  { it: "lievito", fr: "levure", en: "yeast" },
  { it: "vaniglia", fr: "vanille", en: "vanilla" },
  { it: "estratto di vaniglia", fr: "extrait de vanille", en: "vanilla extract" },
  { it: "miele", fr: "miel", en: "honey" },
  { it: "senape", fr: "moutarde", en: "mustard" },
  { it: "senape di Digione", fr: "moutarde de Dijon", en: "dijon mustard" },
  { it: "maionese", fr: "mayonnaise", en: "mayonnaise" },
  { it: "cumino", fr: "cumin", en: "cumin" },
  { it: "cumino in polvere", fr: "cumin moulu", en: "ground cumin" },
  { it: "noce moscata", fr: "muscade", en: "nutmeg", aliases: ["ground nutmeg", "noix de muscade"] },
  { it: "salsa di soia", fr: "sauce soja", en: "soy sauce" },
  { it: "salsa piccante", fr: "sauce piquante", en: "chilli sauce" },
  { it: "concentrato di pomodoro", fr: "concentré de tomate", en: "tomato paste", aliases: ["tomato puree", "tomato purée"] },
  { it: "passata", fr: "coulis de tomate", en: "passata", aliases: ["passata di pomodoro"] },
  { it: "tortilla chips", fr: "chips tortilla", en: "tortilla chips", aliases: ["nachos"] },
  { it: "dado", fr: "cube de bouillon", en: "stock cube" },
  { it: "dado vegetale", fr: "bouillon de légumes en cube", en: "vegetable stock cube" },

  // Pasta, rice, grains, bread
  { it: "pasta", fr: "pâtes", en: "pasta" },
  { it: "spaghetti", fr: "spaghetti", en: "spaghetti" },
  { it: "penne", fr: "penne", en: "penne" },
  { it: "rigatoni", fr: "rigatoni", en: "rigatoni" },
  { it: "fusilli", fr: "fusilli", en: "fusilli" },
  { it: "gnocchi", fr: "gnocchi", en: "gnocchi" },
  { it: "riso", fr: "riz", en: "rice" },
  { it: "riso arborio", fr: "riz arborio", en: "arborio" },
  { it: "pane", fr: "pain", en: "bread" },
  { it: "pangrattato", fr: "chapelure", en: "breadcrumbs" },
  { it: "panko", fr: "chapelure panko", en: "panko" },
  { it: "pasta sfoglia", fr: "pâte feuilletée", en: "puff pastry", aliases: ["pastry", "pasta sflogiata", "pasta sfogliata"] },
  { it: "pasta frolla", fr: "pâte brisée", en: "shortcrust pastry", aliases: ["pâte sablée"] },
  { it: "pane naan", fr: "pain naan", en: "naan" },
  { it: "pita", fr: "pain pita", en: "pita", aliases: ["pitta"] },
  { it: "tortilla", fr: "tortilla", en: "tortilla" },
  { it: "tortillas", fr: "tortillas", en: "tortillas" },
  { it: "couscous", fr: "semoule de couscous", en: "couscous" },
  { it: "farro", fr: "épeautre", en: "farro", aliases: ["spelt"] },
  { it: "quinoa", fr: "quinoa", en: "quinoa" },
  { it: "orzo", fr: "orge", en: "barley" },
  { it: "polenta", fr: "polenta", en: "polenta" },
  { it: "kimchi", fr: "kimchi", en: "kimchi" },

  // Legumes
  { it: "fagioli", fr: "haricots", en: "beans" },
  { it: "fagioli bianchi", fr: "haricots blancs", en: "white beans" },
  { it: "fagioli neri", fr: "haricots noirs", en: "black beans" },
  { it: "fagioli rossi", fr: "haricots rouges", en: "red beans", aliases: ["kidney beans"] },
  { it: "lenticchie", fr: "lentilles", en: "lentils", aliases: ["lentilles corail"] },
  { it: "ceci", fr: "pois chiches", en: "chickpeas", aliases: ["chickpea", "garbanzo", "garbanzo beans", "pois chiche"] },

  // Fruit
  { it: "mela", fr: "pomme", en: "apple" },
  { it: "mele", fr: "pommes", en: "apples" },
  { it: "banana", fr: "banane", en: "banana" },
  { it: "banane", fr: "bananes", en: "bananas" },
  { it: "limone", fr: "citron", en: "lemon" },
  { it: "limoni", fr: "citrons", en: "lemons" },
  { it: "lime", fr: "citron vert", en: "lime", aliases: ["limes", "citrons verts"] },
  { it: "arancia", fr: "orange", en: "orange" },
  { it: "arance", fr: "oranges", en: "oranges" },
  { it: "fragola", fr: "fraise", en: "strawberry" },
  { it: "fragole", fr: "fraises", en: "strawberries" },
  { it: "mirtillo", fr: "myrtille", en: "blueberry" },
  { it: "mirtilli", fr: "myrtilles", en: "blueberries" },
  { it: "lampone", fr: "framboise", en: "raspberry" },
  { it: "lamponi", fr: "framboises", en: "raspberries" },
  { it: "pera", fr: "poire", en: "pear" },
  { it: "pere", fr: "poires", en: "pears" },
  { it: "pesca", fr: "pêche", en: "peach" },
  { it: "pesche", fr: "pêches", en: "peaches" },
  { it: "fico", fr: "figue", en: "fig" },
  { it: "fichi", fr: "figues", en: "figs" },
  { it: "frutti di bosco", fr: "fruits rouges", en: "berries" },

  // Nuts and seeds
  { it: "mandorle", fr: "amandes", en: "almonds" },
  { it: "mandorla", fr: "amande", en: "almond" },
  { it: "noci", fr: "noix", en: "walnuts" },
  { it: "noce", fr: "noix", en: "walnut" },
  { it: "nocciole", fr: "noisettes", en: "hazelnuts" },
  { it: "nocciola", fr: "noisette", en: "hazelnut" },
  { it: "pinoli", fr: "pignons de pin", en: "pine nuts", aliases: ["pinenuts", "pignons"] },
  { it: "pistacchi", fr: "pistaches", en: "pistachios" },
  { it: "pistacchio", fr: "pistache", en: "pistachio" },
  { it: "semi di sesamo", fr: "graines de sésame", en: "sesame seeds" },

  // Common others
  { it: "acqua", fr: "eau", en: "water" },
  { it: "vino", fr: "vin", en: "wine" },
  { it: "vino bianco", fr: "vin blanc", en: "white wine" },
  { it: "vino rosso", fr: "vin rouge", en: "red wine" },
  { it: "brodo", fr: "bouillon", en: "broth", aliases: ["stock"] },
  { it: "brodo di pollo", fr: "bouillon de volaille", en: "chicken broth", aliases: ["chicken stock", "bouillon de poulet"] },
  { it: "brodo vegetale", fr: "bouillon de légumes", en: "vegetable broth", aliases: ["vegetable stock"] },
  { it: "cioccolato", fr: "chocolat", en: "chocolate" },
  { it: "cioccolato fondente", fr: "chocolat noir", en: "dark chocolate" },
  { it: "cioccolato a pezzi", fr: "pépites de chocolat", en: "chocolate chunks" },
  { it: "cacao", fr: "cacao", en: "cocoa" },
  { it: "cannella", fr: "cannelle", en: "cinnamon" },
  { it: "paprica", fr: "paprika", en: "paprika" },
  { it: "paprica affumicata", fr: "paprika fumé", en: "smoked paprika" },
  { it: "zafferano", fr: "safran", en: "saffron" },
];

// Build lookup index: folded form -> entry (first registration wins to keep canonical entries stable)
const LOOKUP_INDEX = new Map<string, IngredientEntry>();
// Also build synonym index for cross-language recipe search (folded form -> set of folded synonyms)
const SYNONYM_INDEX = new Map<string, Set<string>>();

function registerSynonymGroup(forms: string[]) {
  const folded = Array.from(new Set(forms.map(foldLookupKey).filter(Boolean)));
  for (const form of folded) {
    let bucket = SYNONYM_INDEX.get(form);
    if (!bucket) {
      bucket = new Set<string>();
      SYNONYM_INDEX.set(form, bucket);
    }
    for (const other of folded) {
      bucket.add(other);
    }
  }
}

for (const entry of INGREDIENT_ENTRIES) {
  const forms = [entry.it, entry.fr, entry.en, ...(entry.aliases ?? [])];
  for (const form of forms) {
    const key = foldLookupKey(form);
    if (key && !LOOKUP_INDEX.has(key)) {
      LOOKUP_INDEX.set(key, entry);
    }
  }
  registerSynonymGroup(forms);
}

// Extra culinary dish-type synonyms (used for search, not ingredient translation)
const DISH_SYNONYM_GROUPS: string[][] = [
  ["vellutata", "crema", "zuppa", "minestra", "minestrone", "veloute", "soupe", "potage", "soup", "creamy soup"],
  ["insalata", "salade", "salad"],
  ["torta salata", "quiche", "tarte salee", "tarte", "savory tart"],
  ["polpette", "boulettes", "meatballs"],
  ["stufato", "spezzatino", "ragout", "mijote", "stew", "braise"],
  ["arrosto", "roti", "roast", "al forno", "au four", "baked", "roasted"],
  ["frittata", "omelette", "tortilla"],
  ["risotto", "riso", "riz", "rice"],
  ["pasta", "pates", "spaghetti", "penne", "rigatoni", "fusilli", "tagliatelle", "lasagne", "lasagna"],
  ["panino", "sandwich", "burger", "wrap", "focaccia", "bruschetta", "tartine"],
  ["dolce", "dessert", "torta", "gateau", "cake", "biscotti", "cookies"],
  ["colazione", "petit dejeuner", "breakfast", "pancakes", "crepes"],
  ["curry", "dahl", "dal"],
  ["gratin", "sformato", "parmigiana"],
  ["pesce", "poisson", "fish", "frutti di mare", "fruits de mer", "seafood"],
  ["carne", "viande", "meat"],
  ["vegetariano", "vegetariana", "vegetarien", "vegetarienne", "vegetarian", "veggie"],
  ["vegano", "vegana", "vegan", "vegetalien"],
];

for (const group of DISH_SYNONYM_GROUPS) {
  registerSynonymGroup(group);
}

// Merge singular & plural synonym buckets (for search only — LOOKUP_INDEX
// keeps singular/plural distinct for Bring! export). Any EN/FR form whose
// `+s` or `+es` form also exists in SYNONYM_INDEX unites both groups.
for (const form of Array.from(SYNONYM_INDEX.keys())) {
  for (const plural of [`${form}s`, `${form}es`]) {
    if (SYNONYM_INDEX.has(plural)) {
      const merged = [
        ...(SYNONYM_INDEX.get(form) ?? []),
        ...(SYNONYM_INDEX.get(plural) ?? []),
      ];
      registerSynonymGroup(merged);
    }
  }
}

/**
 * Return folded IT/FR/EN synonyms for a single query token or short phrase.
 * Always includes the normalized input itself.
 */
export function getMultilingualSynonyms(term: string): string[] {
  const key = foldLookupKey(term);
  if (!key) return [];
  const matches = SYNONYM_INDEX.get(key);
  if (!matches) return [key];
  return Array.from(matches);
}

const TRAILING_QUALIFIERS = new Set([
  // FR
  "frais", "fraiche", "fraiches", "sec", "seche", "seches",
  "hache", "hachee", "haches", "hachees",
  "rape", "rapee", "rapes", "rapees",
  "emince", "emincee", "eminces", "emincees",
  "coupe", "coupee", "coupes", "coupees",
  "pele", "pelee", "peles", "pelees",
  "surgele", "surgelee", "surgeles", "surgelees",
  // IT
  "fresco", "fresca", "freschi", "fresche",
  "secco", "secca", "secchi", "secche",
  "tritato", "tritata", "tritati", "tritate",
  "grattugiato", "grattugiata", "grattugiati", "grattugiate",
  "pelato", "pelata", "pelati", "pelate",
  "surgelato", "surgelata", "surgelati", "surgelate",
]);

/**
 * Translate an ingredient name from any of IT/FR/EN into `targetLang`
 * (defaults to `"it"` for backwards compatibility).
 *
 * Strategy:
 *   1. Exact match on folded input (accent- & smart-quote-insensitive);
 *   2. On multi-word input:
 *      a) If trailing words are prep qualifiers ("carottes râpées", "basilico fresco"),
 *         look up the head word so meaningful varieties ("cipolla bianca") stay intact;
 *      b) Otherwise fallback to last-token match when it belongs to another language
 *         ("fresh tomato" -> "pomodoro", "large carrots" -> "carote");
 *   3. Return input unchanged on miss.
 */
export function translateIngredientName(
  name: string,
  targetLang: BringLanguage = "it"
): string {
  if (!name) return name;
  const folded = foldLookupKey(name);
  if (!folded) return name;

  const exact = LOOKUP_INDEX.get(folded);
  if (exact) {
    return exact[targetLang];
  }

  const parts = folded.split(" ");
  if (parts.length > 1) {
    // Head-first phrase with prep qualifiers ("carottes râpées", "tomates pelées")
    const tail = parts.slice(1);
    if (tail.every((w) => TRAILING_QUALIFIERS.has(w))) {
      const firstHit = LOOKUP_INDEX.get(parts[0]);
      if (firstHit) return firstHit[targetLang];
    }

    // EN adjective-first compounds ("fresh tomato", "large carrots")
    const last = parts[parts.length - 1];
    const lastHit = LOOKUP_INDEX.get(last);
    if (lastHit && foldLookupKey(lastHit[targetLang]) !== last) {
      return lastHit[targetLang];
    }
  }

  return name;
}
