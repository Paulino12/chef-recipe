import type { NutritionCatalogEntry } from "./recipeNutrition";
import { NUTRITION_ALIASES, NUTRITION_DEFAULTS } from "./nutritionAliases";

// These describe sourcing, packaging or preparation, not a different food.
// Never remove light, reduced, dried, canned, cooked, sweetened or free-from claims.
const DESCRIPTORS = new Set([
  "peeled", "chopped", "diced", "sliced", "grated", "trimmed", "cracked", "crushed",
  "bunch", "bunched", "pack", "packed", "tub", "bag", "box", "catering", "premium", "prem",
  "fairtrade", "organic", "ktc", "solstice", "pauley", "brake", "riverdene", "heinz",
  "flo", "poly", "rt", "bottle", "plastic",
]);
const PLURALS: Record<string, string> = {
  tomatoes: "tomato", potatoes: "potato", chillies: "chilli", chilies: "chilli",
  leaves: "leaf", halves: "half", berries: "berry", knives: "knife",
};
export function normalizeNutritionFoodName(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\(\s*\d+(?:\.\d+)?\s*(?:kg|g)\s*\)\s*$/i, " ")
    .replace(/the united fresh consortium\b.*$/i, " ")
    .replace(/\bfree[ -]range\b|\bfair[ -]trade\b|\bextended life\b/g, " ")
    .replace(/\bsemi[ -]skim(?:med)?\b/g, "semiskimmed")
    .replace(/\bskim\b/g, "skimmed")
    .replace(/\b(?:\d+(?:\.\d+)?\s*x\s*)?\d+(?:\.\d+)?\s*(?:kg|gm|g|ml|ltr|litre|l|doz|inch|s)\b/g, " ")
    .replace(/[^a-z0-9%]+/g, " ")
    .trim().split(/\s+/)
    .map((token) => PLURALS[token] ?? (token.endsWith("s") && !/(ss|us)$/.test(token) && token.length > 3 ? token.slice(0, -1) : token))
    .filter((token) => token && !DESCRIPTORS.has(token))
    .join(" ");
}
function key(name: string) {
  return [...new Set(normalizeNutritionFoodName(name).split(" "))].sort().join(" ");
}
type Candidate = { entry: NutritionCatalogEntry; name: string; tokens: Set<string>; primary: string[] };
type Match = { entry: NutritionCatalogEntry; score: number; explanation: string; assumption?: string };
type Index = { byCode: Map<string, NutritionCatalogEntry>; byToken: Map<string, Candidate[]>; matches: Map<string, Match | null> };
const indexes = new WeakMap<NutritionCatalogEntry[], Index>();
const aliases = new Map(Object.entries(NUTRITION_ALIASES).map(([name, code]) => [key(name), code]));
const defaults = new Map(Object.entries(NUTRITION_DEFAULTS).map(([name, value]) => [key(name), value]));
const DISH_WORDS = new Set(["sauce", "soup", "salad", "sandwich", "pie", "pizza", "curry", "cake", "biscuit", "spread", "pudding", "omelette", "meatball"]);
const VARIANTS = new Set(["dried", "powder", "canned", "pickled", "fried", "boiled", "grilled", "roasted", "smoked", "sweetened", "unsweetened", "reduced", "light", "skimmed", "semiskimmed", "wholemeal", "vegan"]);
const DISTINCT_FORMS = new Set(["juice", "seed", "leaf", "powder", "dried", "canned", "pickled", "wholemeal", "reduced", "light", "vegan", "sweetened", "unsweetened"]);

function getIndex(catalog: NutritionCatalogEntry[]) {
  let index = indexes.get(catalog);
  if (index) return index;
  index = { byCode: new Map(), byToken: new Map(), matches: new Map() };
  for (const entry of catalog) {
    index.byCode.set(entry.foodCode, entry);
    const name = normalizeNutritionFoodName(entry.item);
    const candidate = { entry, name, tokens: new Set(name.split(" ")), primary: normalizeNutritionFoodName(entry.item.split(",")[0]).split(" ") };
    for (const token of candidate.tokens) {
      const rows = index.byToken.get(token) ?? [];
      rows.push(candidate);
      index.byToken.set(token, rows);
    }
  }
  indexes.set(catalog, index);
  return index;
}

/** Indexed, whole-word matching. Unknown modifiers and ambiguous alternatives stay unresolved. */
export function findNutritionCatalogMatch(catalog: NutritionCatalogEntry[], query: string): Match | null {
  const index = getIndex(catalog);
  const name = normalizeNutritionFoodName(query);
  if (!name) return null;
  if (index.matches.has(name)) return index.matches.get(name) ?? null;
  const foodKey = key(query);
  const aliasCode = aliases.get(foodKey);
  const fallback = defaults.get(foodKey);
  const defaultEntry = fallback && index.byCode.get(fallback[0]);
  const aliased = aliasCode ? index.byCode.get(aliasCode) : undefined;
  let result: Match | null = null;
  if (aliased) {
    result = { entry: aliased, score: 330, explanation: "Reviewed ingredient-name mapping; generic catalog nutrition." };
  } else if (fallback && defaultEntry) {
    result = { entry: defaultEntry, score: 200, explanation: fallback[1], assumption: fallback[1] };
  } else if (!aliasCode) {
    // A fillet does not tell us the cut, skin or cooking state. Never pick a
    // prepared chicken dish just because it shares these words.
    if (/\bchicken\b/.test(name) && /\b(breast|fillet)\b/.test(name) &&
        !/\b(grilled|baked|casseroled|fried)\b/.test(name)) return null;
    const tokens = [...new Set(name.split(" "))];
    // Intersect the rarest token's candidates with all other words, rather than scan every food.
    const candidates = tokens.map((token) => index.byToken.get(token) ?? []).sort((a, b) => a.length - b.length)[0] ?? [];
    const scored = candidates.filter((candidate) =>
      !candidate.entry.foodCode.startsWith("supplement-") &&
      (name !== "chip" || candidate.name === name) &&
      tokens.every((token) => candidate.tokens.has(token)) &&
      candidate.primary.some((token) => tokens.includes(token)) &&
      ![...DISTINCT_FORMS].some((token) => candidate.tokens.has(token) && !tokens.includes(token)) &&
      ![...DISH_WORDS].some((token) => candidate.tokens.has(token) && !tokens.includes(token)),
    ).map((candidate) => {
      const extras = [...candidate.tokens].filter((token) => !tokens.includes(token));
      let score = 200 - extras.length * 4;
      if (key(candidate.name) === key(name)) score += 120;
      score -= extras.filter((token) => VARIANTS.has(token)).length * 35;
      if (candidate.tokens.has("raw")) score += 12;
      if (candidate.tokens.has("average")) score += 8;
      return { candidate, score };
    }).sort((a, b) => b.score - a.score);
    const best = scored[0];
    if (best && best.score >= 100 && (!scored[1] || best.score - scored[1].score >= 8)) {
      result = { entry: best.candidate.entry, score: best.score, explanation: "Whole-word ingredient match; generic catalog nutrition." };
    }
  }
  // Bounded cache for long-running servers; catalogs themselves are weakly referenced.
  if (index.matches.size >= 10000) index.matches.clear();
  index.matches.set(name, result);
  return result;
}

// Suggestions are only shown for review. Never use them to calculate a total.
export function suggestNutritionFood(catalog: NutritionCatalogEntry[], product: string) {
  const index = getIndex(catalog);
  const name = normalizeNutritionFoodName(product.replace(/\bbread[ -]crumbs?\b/g, "breadcrumbs"));
  const tokens = new Set(name.split(" "));
  let code: string | undefined;
  if (tokens.has("chicken") && (tokens.has("breast") || tokens.has("fillet")) &&
      !/\b(thigh|breaded|battered|coated|vegan|cooked|grilled|fried|roasted|smoked|sauce|pie|baked|plant|with skin)\b/.test(name)) {
    code = "supplement-chicken-breast";
  } else if (tokens.has("panko") || tokens.has("breadcrumb")) {
    if (/\b(chicken|fish|prawn|coated|gluten free|fresh)\b/.test(name)) return;
    code = tokens.has("panko") ? "supplement-panko" : "supplement-breadcrumbs";
  }
  const entry = code && index.byCode.get(code);
  if (entry) return { foodCode: entry.foodCode, item: entry.item };

  // Strip ordering references only for suggestions, never for saved identities.
  const simplified = product.replace(/\b(?:sku|code|ref|product code)\s*[:#-]?\s*[a-z0-9-]*\d[a-z0-9-]*\b|\b\d{4,}\b/gi, " ").trim();
  if (simplified && simplified !== product) {
    const result = findNutritionCatalogMatch(catalog, simplified);
    if (result) return { foodCode: result.entry.foodCode, item: result.entry.item };
  }
}
