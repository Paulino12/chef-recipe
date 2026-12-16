import { NUTRITION_ALIASES } from "./nutritionAliases";

export type NutritionWorkflowStatus =
  | "missing"
  | "estimated"
  | "verified"
  | "manual";

export type NutritionWorkflowSource =
  | "calculated"
  | "manual"
  | "imported"
  | "unknown";

export type RecipeNutritionValue = {
  portionNetWeightG?: number | null;
  perServing?: Record<string, number>;
  per100g?: Record<string, number>;
  riPercent?: Record<string, number>;
};

export type RecipeNutritionMeta = {
  status?: NutritionWorkflowStatus | null;
  source?: NutritionWorkflowSource | null;
  confidence?: number | null;
  matchedIngredientCount?: number | null;
  totalIngredientCount?: number | null;
  unmatchedItems?: string[];
  lastCalculatedAt?: string | null;
  lockedByEditor?: boolean | null;
};

export type NutritionCatalogEntry = {
  sourceUrl?: string;
  estimateNote?: string;
  foodCode: string;
  item: string;
  searchableText: string;
  description: string;
  group: string;
  servingSizeG: number | null;
  energyKjPer100g: number | null;
  energyKcalPer100g: number | null;
  fatGPer100g: number | null;
  saturatesGPer100g: number | null;
  sugarsGPer100g: number | null;
  saltGPer100g: number | null;
};

export type NormalizedRecipeNutrition = {
  portionNetWeightG: number | null;
  perServing: {
    energyKj: number | null;
    energyKcal: number | null;
    fatG: number | null;
    saturatesG: number | null;
    sugarsG: number | null;
    saltG: number | null;
  };
  per100g: {
    energyKj: number | null;
    energyKcal: number | null;
  };
  riPercent: {
    energy: number | null;
    fat: number | null;
    saturates: number | null;
    sugars: number | null;
    salt: number | null;
  };
};

export type NormalizedRecipeNutritionMeta = {
  status: NutritionWorkflowStatus | null;
  source: NutritionWorkflowSource | null;
  confidence: number | null;
  matchedIngredientCount: number | null;
  totalIngredientCount: number | null;
  unmatchedItems: string[];
  lastCalculatedAt: string | null;
  lockedByEditor: boolean;
};

export type RecipeNutritionWorkflowSummary = {
  nutrition: NormalizedRecipeNutrition;
  meta: NormalizedRecipeNutritionMeta;
  status: NutritionWorkflowStatus;
  source: NutritionWorkflowSource;
  badgeLabel: string;
  badgeVariant: "outline" | "secondary" | "success";
  statusDescription: string;
  guidance: string;
  sourceLabel: string;
  hasAnyNutritionData: boolean;
  canShowNutritionCard: boolean;
  filledMetricCount: number;
  totalMetricCount: number;
  coverageLabel: string;
  notes: string[];
};

export type RecipeNutritionEstimateLine = {
  text: string;
  qty: number | null;
  unit: string | null;
  amountG: number | null;
  matchedItem: string | null;
  foodCode: string | null;
  score: number;
  explanation?: string;
  sourceUrl?: string;
  contribution?: NormalizedRecipeNutrition["perServing"];
  status:
    | "sub_recipe_review"
    | "matched"
    | "unmatched"
    | "missing_qty"
    | "unsupported_unit";
};

export type RecipeNutritionEstimate = {
  status: "ready" | "partial" | "unavailable";
  matchedIngredientCount: number;
  totalIngredientCount: number;
  unmatchedItems: string[];
  notes: string[];
  lines: RecipeNutritionEstimateLine[];
  totals: NormalizedRecipeNutrition["perServing"];
  perServing: NormalizedRecipeNutrition["perServing"];
  per100g: NormalizedRecipeNutrition["per100g"];
  riPercent: NormalizedRecipeNutrition["riPercent"];
};

const VALID_STATUSES = new Set<NutritionWorkflowStatus>([
  "missing",
  "estimated",
  "verified",
  "manual",
]);

const VALID_SOURCES = new Set<NutritionWorkflowSource>([
  "calculated",
  "manual",
  "imported",
  "unknown",
]);

function asNumber(value: unknown, fractionDigits = 4) {
  const raw =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN;
  if (!Number.isFinite(raw)) return null;
  const factor = 10 ** fractionDigits;
  return Math.round(raw * factor) / factor;
}

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function readNumeric(record: unknown, keys: string[]) {
  if (!record || typeof record !== "object") return null;
  const source = record as Record<string, unknown>;
  for (const key of keys) {
    const value = asNumber(source[key]);
    if (value !== null) return value;
  }
  return null;
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) return [] as string[];
  return value.map((item) => asString(item)).filter(Boolean);
}

function getIngredientDisplayText(ingredient: {
  text?: string | null;
  item?: string | null;
}) {
  return asString(ingredient.text) || asString(ingredient.item);
}

function normalizeNutritionUnit(value: string | null | undefined) {
  const unit = asString(value).toUpperCase();

  switch (unit) {
    case "G":
    case "GRAM":
    case "GRAMS":
      return "G";
    case "KG":
    case "KGS":
    case "KILO":
    case "KILOS":
    case "KILOGRAM":
    case "KILOGRAMS":
      return "KG";
    case "ML":
    case "MLS":
    case "MILLILITRE":
    case "MILLILITRES":
    case "MILLILITER":
    case "MILLILITERS":
      return "ML";
    case "L":
    case "LTR":
    case "LTRS":
    case "LT":
    case "LITRE":
    case "LITRES":
    case "LITER":
    case "LITERS":
      return "L";
    case "PTN":
    case "PORTION":
    case "PORTIONS":
      return "PTN";
    case "EA":
    case "EACH":
    case "UNIT":
    case "UNITS":
    case "ITEM":
    case "ITEMS":
    case "PC":
    case "PCS":
    case "PIECE":
    case "PIECES":
      return "EA";
    case "TSP":
    case "TSPS":
    case "TEASPOON":
    case "TEASPOONS":
      return "TSP";
    case "TBSP":
    case "TBSPS":
    case "TABLESPOON":
    case "TABLESPOONS":
      return "TBSP";
    default:
      return null;
  }
}

function parseIngredientMeasurement(text: string) {
  const trimmed = asString(text);
  if (!trimmed) {
    return {
      qty: null,
      unit: null,
      label: "",
    };
  }

  const match = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*([A-Za-z]+)?\s+(.+)$/,
  );
  if (match) {
    if (!match[2]) {
      return {
        qty: asNumber(match[1]),
        unit: "EA",
        label: asString(match[3]) || trimmed,
      };
    }

    const normalizedUnit = normalizeNutritionUnit(match[2] ?? "");
    if (normalizedUnit) {
      return {
        qty: asNumber(match[1]),
        unit: normalizedUnit,
        label: asString(match[3]) || trimmed,
      };
    }

    return {
      qty: null,
      unit: null,
      label: trimmed,
    };
  }

  const countOnlyMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
  if (countOnlyMatch) {
    return {
      qty: asNumber(countOnlyMatch[1]),
      unit: "EA",
      label: asString(countOnlyMatch[2]) || trimmed,
    };
  }

  return {
    qty: null,
    unit: null,
    label: trimmed,
  };
}

function countPresent(values: Array<number | null>) {
  return values.reduce<number>(
    (count, value) => count + (value === null ? 0 : 1),
    0,
  );
}

function normalizeSearchText(value: unknown) {
  return asString(value)
    .toLowerCase()
    .replace(/[0-9]+(?:\.[0-9]+)?/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function singularizeToken(token: string) {
  if (token === "tomatoes") return "tomato";
  if (token === "potatoes") return "potato";
  return token.endsWith("s") && token.length > 3 ? token.slice(0, -1) : token;
}

function normalizeSearchTokens(value: unknown) {
  return normalizeSearchText(value)
    .split(" ")
    .filter(Boolean)
    .map((token) => singularizeToken(token));
}

function roundNumber(value: number | null, fractionDigits = 4) {
  if (value === null || !Number.isFinite(value)) return null;
  const factor = 10 ** fractionDigits;
  return Math.round(value * factor) / factor;
}

function sumNumbers(values: Array<number | null>) {
  if (!values.length || values.every((value) => value === null)) return null;
  return roundNumber(values.reduce<number>((sum, value) => sum + (value ?? 0), 0));
}

function tokensRoughlyMatch(left: string, right: string) {
  return left === right;
}

/** A bare trailing weight denotes the total for this ingredient line, never a pack size. */
function explicitLineWeight(text: string) {
  const match = text.match(/\(\s*(\d+(?:\.\d+)?)\s*(kg|g)\s*\)\s*$/i);
  if (!match) return null;
  const weight = Number(match[1]) * (match[2].toLowerCase() === "kg" ? 1000 : 1);
  return weight > 0 ? weight : null;
}

const LOW_SIGNAL_TOKENS = new Set([
  "with",
  "without",
  "and",
  "the",
  "type",
  "style",
  "non",
  "reduced",
]);

const PREPARED_FOOD_TOKENS = new Set([
  "baked",
  "biscuit",
  "boiled",
  "canned",
  "centre",
  "centres",
  "cookie",
  "creme",
  "curry",
  "dessert",
  "filled",
  "fondant",
  "fried",
  "ghee",
  "gravy",
  "homemade",
  "ice",
  "milk",
  "mint",
  "nog",
  "oil",
  "omelette",
  "pancake",
  "poached",
  "pudding",
  "reheated",
  "sauce",
  "scrambled",
  "scoop",
  "spread",
  "stewed",
  "sundae",
  "wafer",
  "water",
  "white",
  "yolk",
 ]);

function scoreNutritionCatalogMatch(
  query: string,
  entry: NutritionCatalogEntry,
) {
  const normalizedQuery = normalizeSearchText(query);
  const normalizedItem = normalizeSearchText(entry.item);
  if (!normalizedQuery || !normalizedItem) return 0;

  const queryTokens = normalizeSearchTokens(query).filter(
    (token) => !LOW_SIGNAL_TOKENS.has(token),
  );
  const itemTokens = normalizeSearchTokens(entry.item);
  if (!queryTokens.length || !itemTokens.length) return 0;

  const matchedTokens = queryTokens.filter((queryToken) =>
    itemTokens.some((itemToken) => tokensRoughlyMatch(queryToken, itemToken)),
  );
  const coverage = matchedTokens.length / queryTokens.length;
  if (coverage < 0.75) return 0;
  // The catalog's primary food (before the comma) must be represented in the query.
  // This prevents a garnish or incidental ingredient from identifying a whole dish.
  const primaryTokens = normalizeSearchTokens(entry.item.split(",")[0]);
  if (!primaryTokens.some((token) => queryTokens.includes(token))) return 0;

  let score = coverage * 100;
  const headToken = queryTokens[queryTokens.length - 1] ?? "";

  if (normalizedItem === normalizedQuery) score += 120;
  if (itemTokens.includes(headToken)) score += 50;
  if (
    queryTokens.every((queryToken) =>
      itemTokens.some((itemToken) => tokensRoughlyMatch(queryToken, itemToken)),
    )
  ) {
    score += 60;
  }

  const extraTokens = itemTokens.filter(
    (itemToken) =>
      !queryTokens.some((queryToken) => tokensRoughlyMatch(queryToken, itemToken)),
  );
  score -= extraTokens.length * 4;
  score -=
    extraTokens.filter((token) => PREPARED_FOOD_TOKENS.has(token)).length * 18;

  if (headToken === "egg") {
    if (itemTokens.includes("chicken")) score += 15;
    if (itemTokens.includes("whole")) score += 20;
    if (itemTokens.includes("raw")) score += 20;
    if (itemTokens.includes("white") || itemTokens.includes("yolk")) score -= 30;
  }

  if (
    ["butter", "chocolate", "cocoa", "egg", "flour", "sugar"].includes(headToken)
  ) {
    score -=
      extraTokens.filter((token) => PREPARED_FOOD_TOKENS.has(token)).length * 12;
  }

  if (headToken === "butter" && itemTokens[0] === "butter") score += 25;
  if (headToken === "sugar" && itemTokens[0] === "sugar") score += 25;
  if (headToken === "chocolate" && itemTokens[0] === "chocolate") score += 25;
  if (headToken === "flour" && itemTokens[0] === "flour") score += 25;

  const searchableTokens = normalizeSearchTokens(entry.searchableText);
  const searchableCoverage =
    searchableTokens.length > 0
      ? queryTokens.filter((queryToken) =>
          searchableTokens.some((candidateToken) =>
            tokensRoughlyMatch(queryToken, candidateToken),
          ),
        ).length / queryTokens.length
      : 0;

  if (score < 100 && searchableCoverage >= 0.75) {
    score = Math.max(score, searchableCoverage * 90);
  }

  return score;
}

function findBestNutritionCatalogMatch(
  catalog: NutritionCatalogEntry[],
  query: string,
) {
  query = query.replace(/\(\s*\d+(?:\.\d+)?\s*(?:kg|g)\s*\)\s*$/i, "").trim();
  if (!normalizeSearchText(query)) return null;
  const alias = NUTRITION_ALIASES[normalizeSearchTokens(query).join(" ")];
  if (alias) {
    const entry = catalog.find((candidate) => candidate.foodCode === alias);
    return entry ? { entry, score: 330 } : null;
  }

  let best: { entry: NutritionCatalogEntry; score: number } | null = null;
  for (const entry of catalog) {
    const score = scoreNutritionCatalogMatch(query, entry);
    if (!best || score > best.score) {
      best = { entry, score };
    }
  }

  return best && best.score >= 90 ? best : null;
}

function resolveNutritionAmountG(
  qty: unknown,
  unit: unknown,
  servingSizeG: number | null,
  ingredientText: string,
) {
  const normalizedQty = asNumber(qty);
  if (normalizedQty === null || normalizedQty <= 0) return null;

  switch (normalizeNutritionUnit(asString(unit))) {
    case "G":
      return normalizedQty;
    case "KG":
      return roundNumber(normalizedQty * 1000);
    case "ML":
      return normalizedQty;
    case "L":
      return roundNumber(normalizedQty * 1000);
    case "TSP":
      return roundNumber(normalizedQty * 5);
    case "TBSP":
      return roundNumber(normalizedQty * 15);
    case "EA":
      const explicitWeight = explicitLineWeight(ingredientText);
      if (explicitWeight !== null) return explicitWeight;
      if (servingSizeG) return roundNumber(normalizedQty * servingSizeG);
      if (normalizeSearchText(ingredientText).includes("egg")) {
        const normalizedText = normalizeSearchText(ingredientText);
        const gramsPerEgg = normalizedText.includes("small")
          ? 45
          : normalizedText.includes("large")
            ? 60
            : normalizedText.includes("medium")
              ? 50
              : 50;
        return roundNumber(normalizedQty * gramsPerEgg);
      }
      return null;
    default:
      return null;
  }
}

function buildPer100Contribution(
  valuePer100g: number | null,
  amountG: number | null,
) {
  if (valuePer100g === null || amountG === null) return null;
  return roundNumber((valuePer100g * amountG) / 100);
}

function buildRiPercent(perServing: NormalizedRecipeNutrition["perServing"]) {
  return {
    energy:
      perServing.energyKcal !== null
        ? roundNumber((perServing.energyKcal / 2000) * 100, 1)
        : null,
    fat:
      perServing.fatG !== null ? roundNumber((perServing.fatG / 70) * 100, 1) : null,
    saturates:
      perServing.saturatesG !== null
        ? roundNumber((perServing.saturatesG / 20) * 100, 1)
        : null,
    sugars:
      perServing.sugarsG !== null
        ? roundNumber((perServing.sugarsG / 90) * 100, 1)
        : null,
    salt:
      perServing.saltG !== null ? roundNumber((perServing.saltG / 6) * 100, 1) : null,
  };
}

export function normalizeRecipeNutrition(
  value: unknown,
): NormalizedRecipeNutrition {
  const source = (value ?? {}) as RecipeNutritionValue;
  return {
    portionNetWeightG: asNumber(source.portionNetWeightG),
    perServing: {
      energyKj: readNumeric(source.perServing, ["energyKj", "energy_kj", "kj", "kJ"]),
      energyKcal: readNumeric(source.perServing, [
        "energyKcal",
        "energy_kcal",
        "kcal",
        "kCal",
      ]),
      fatG: readNumeric(source.perServing, ["fatG", "fat_g", "fat"]),
      saturatesG: readNumeric(source.perServing, [
        "saturatesG",
        "saturates_g",
        "saturates",
      ]),
      sugarsG: readNumeric(source.perServing, ["sugarsG", "sugars_g", "sugars"]),
      saltG: readNumeric(source.perServing, ["saltG", "salt_g", "salt"]),
    },
    per100g: {
      energyKj: readNumeric(source.per100g, ["energyKj", "energy_kj", "kj", "kJ"]),
      energyKcal: readNumeric(source.per100g, [
        "energyKcal",
        "energy_kcal",
        "kcal",
        "kCal",
      ]),
    },
    riPercent: {
      energy: readNumeric(source.riPercent, ["energy"]),
      fat: readNumeric(source.riPercent, ["fat"]),
      saturates: readNumeric(source.riPercent, ["saturates"]),
      sugars: readNumeric(source.riPercent, ["sugars"]),
      salt: readNumeric(source.riPercent, ["salt"]),
    },
  };
}

export function normalizeRecipeNutritionMeta(
  value: unknown,
): NormalizedRecipeNutritionMeta {
  const source = (value ?? {}) as RecipeNutritionMeta;
  const status = asString(source.status);
  const workflowSource = asString(source.source);

  return {
    status: VALID_STATUSES.has(status as NutritionWorkflowStatus)
      ? (status as NutritionWorkflowStatus)
      : null,
    source: VALID_SOURCES.has(workflowSource as NutritionWorkflowSource)
      ? (workflowSource as NutritionWorkflowSource)
      : null,
    confidence: asNumber(source.confidence),
    matchedIngredientCount: asNumber(source.matchedIngredientCount, 0),
    totalIngredientCount: asNumber(source.totalIngredientCount, 0),
    unmatchedItems: normalizeStringArray(source.unmatchedItems),
    lastCalculatedAt: asString(source.lastCalculatedAt) || null,
    lockedByEditor: source.lockedByEditor === true,
  };
}

function resolveStatusLabel(status: NutritionWorkflowStatus) {
  switch (status) {
    case "missing":
      return "Nutrition missing";
    case "estimated":
      return "Estimated nutrition";
    case "verified":
    case "manual":
      return "Verified nutrition";
  }
}

function resolveStatusDescription(status: NutritionWorkflowStatus) {
  switch (status) {
    case "missing":
      return "No nutrition values are stored on this recipe yet.";
    case "estimated":
      return "These values are an estimate and should be reviewed against official nutrition if needed.";
    case "verified":
    case "manual":
      return "Nutrition is already stored on this recipe and is treated as verified.";
  }
}

function resolveGuidance(
  status: NutritionWorkflowStatus,
  nutritionCatalogConnected: boolean,
) {
  switch (status) {
    case "missing":
      return nutritionCatalogConnected
        ? "Once ingredient-level nutrition data is connected, this recipe can be estimated after save and reviewed later."
        : "Connect an ingredient nutrition catalog or keep entering values manually in Sanity for now.";
    case "estimated":
      return "Review the estimate, then mark it verified or keep a manual override if the official numbers differ.";
    case "verified":
    case "manual":
      return "Keep these values as the source of truth, and only re-check them when ingredients, portions, or finished yield change.";
  }
}

function resolveSourceLabel(source: NutritionWorkflowSource) {
  switch (source) {
    case "calculated":
      return "Calculated";
    case "manual":
      return "Manual";
    case "imported":
      return "Imported";
    case "unknown":
      return "Unknown";
  }
}

function resolveBadgeVariant(status: NutritionWorkflowStatus) {
  switch (status) {
    case "verified":
    case "manual":
      return "success";
    case "estimated":
      return "secondary";
    case "missing":
      return "outline";
  }
}

export function getRecipeNutritionWorkflow(options: {
  nutrition: unknown;
  nutritionMeta?: unknown;
  sourcePdfPath?: string | null;
  nutritionCatalogConnected?: boolean | null;
}): RecipeNutritionWorkflowSummary {
  const nutrition = normalizeRecipeNutrition(options.nutrition);
  const meta = normalizeRecipeNutritionMeta(options.nutritionMeta);
  const nutritionCatalogConnected = options.nutritionCatalogConnected === true;
  const savedMetricValues = [
    nutrition.perServing.energyKj,
    nutrition.perServing.energyKcal,
    nutrition.perServing.fatG,
    nutrition.perServing.saturatesG,
    nutrition.perServing.sugarsG,
    nutrition.perServing.saltG,
    nutrition.per100g.energyKj,
    nutrition.per100g.energyKcal,
    nutrition.riPercent.energy,
    nutrition.riPercent.fat,
    nutrition.riPercent.saturates,
    nutrition.riPercent.sugars,
    nutrition.riPercent.salt,
  ];

  const filledMetricCount =
    countPresent([nutrition.portionNetWeightG]) + countPresent(savedMetricValues);

  const canShowNutritionCard = countPresent(savedMetricValues) > 0;

  const hasAnyNutritionData = filledMetricCount > 0;
  const status = hasAnyNutritionData ? "verified" : "missing";
  const source =
    meta.source ??
    (hasAnyNutritionData
      ? options.sourcePdfPath
        ? "imported"
        : "manual"
      : "unknown");

  const notes: string[] = [];
  if (meta.totalIngredientCount !== null && meta.matchedIngredientCount !== null) {
    notes.push(
      `${meta.matchedIngredientCount}/${meta.totalIngredientCount} ingredients matched for nutrition.`,
    );
  }
  if (meta.unmatchedItems.length > 0) {
    notes.push(
      `${meta.unmatchedItems.length} ingredients still need nutrition matches.`,
    );
  }
  if (!nutrition.portionNetWeightG) {
    notes.push("Per 100g is strongest once portion net weight is known.");
  }
  if (meta.lockedByEditor) {
    notes.push("Manual nutrition is locked against automatic overwrite.");
  }
  if (meta.lastCalculatedAt) {
    notes.push(`Last calculated: ${meta.lastCalculatedAt}`);
  }

  const coverageLabel =
    meta.totalIngredientCount !== null
      ? meta.matchedIngredientCount !== null
        ? `${meta.matchedIngredientCount}/${meta.totalIngredientCount} ingredients matched`
        : `${meta.totalIngredientCount} ingredients tracked`
      : "No calculation coverage yet";

  return {
    nutrition,
    meta,
    status,
    source,
    badgeLabel: resolveStatusLabel(status),
    badgeVariant: resolveBadgeVariant(status),
    statusDescription: resolveStatusDescription(status),
    guidance: resolveGuidance(status, nutritionCatalogConnected),
    sourceLabel: resolveSourceLabel(source),
    hasAnyNutritionData,
    canShowNutritionCard,
    filledMetricCount,
    totalMetricCount: 14,
    coverageLabel,
    notes,
  };
}

export type NutritionIngredient = {
  text?: string | null;
  qty?: number | null;
  unit?: string | null;
  item?: string | null;
  subRecipe?: { id?: string; _ref?: string; title?: string } | null;
};

export type NutritionRecipe = {
  id: string;
  title?: string;
  ingredients?: NutritionIngredient[] | null;
  portions?: number | null;
  portionNetWeightG?: number | null;
  nutrition?: RecipeNutritionValue | null;
};

function scaleNutritionValue(value: number | null, factor: number) {
  return value === null ? null : roundNumber(value * factor);
}

function resolveSubRecipeLine({ text, qty, unit, subRecipeId, options }: {
  text: string;
  qty: number;
  unit: string | null;
  subRecipeId: string;
  options: Parameters<typeof estimateRecipeNutrition>[0];
}): RecipeNutritionEstimateLine {
  const recipe = options.subRecipes?.get(subRecipeId);
  const base = { text, qty, unit, amountG: null, matchedItem: recipe?.title ?? null,
    foodCode: null, score: 0, status: "sub_recipe_review" as const };
  if (!recipe) return { ...base, explanation: "Linked recipe is missing or unavailable; no catalog substitute used." };
  const ancestors = [...(options.ancestors ?? []), ...(options.recipeId ? [options.recipeId] : [])];
  if (ancestors.includes(subRecipeId) || ancestors.length >= 12) {
    return { ...base, explanation: "Circular or excessively deep sub-recipe link; review required." };
  }
  const saved = normalizeRecipeNutrition(recipe.nutrition);
  let perServing = saved.perServing;
  const weight = recipe.portionNetWeightG || saved.portionNetWeightG;
  const hasSaved = [...Object.values(saved.perServing), ...Object.values(saved.per100g)].some((v) => v !== null);
  let source = "saved nutrition";
  if (!hasSaved) {
    const estimate = options.subRecipeEstimates?.get(subRecipeId) ?? estimateRecipeNutrition({
      ingredients: recipe.ingredients, portions: recipe.portions, portionNetWeightG: weight,
      catalog: options.catalog, subRecipes: options.subRecipes, recipeId: subRecipeId, ancestors,
      subRecipeEstimates: options.subRecipeEstimates,
    });
    options.subRecipeEstimates?.set(subRecipeId, estimate);
    if (estimate.status !== "ready" || !recipe.portions || recipe.portions <= 0) {
      return { ...base, explanation: "Linked recipe has no saved nutrition and its ingredient estimate is incomplete." };
    }
    perServing = estimate.perServing;
    source = "ingredient estimate (not saved)";
  }
  // EA alone is not a portion. Only an explicit total weight makes EA convertible.
  const amountG = unit === "PTN"
    ? weight && weight > 0 ? qty * weight : null
    : resolveNutritionAmountG(qty, unit, null, text);
  const portionFactor = unit === "PTN" ? qty : amountG !== null && weight && weight > 0 ? amountG / weight : null;
  const contribution = Object.fromEntries(Object.entries(perServing).map(([key, value]) => {
    const per100 = hasSaved && (key === "energyKcal" || key === "energyKj") ? saved.per100g[key] : null;
    return [key, amountG !== null && per100 !== null
      ? scaleNutritionValue(per100, amountG / 100)
      : portionFactor !== null ? scaleNutritionValue(value, portionFactor) : null];
  })) as NormalizedRecipeNutrition["perServing"];
  if (Object.values(contribution).every((value) => value === null)) {
    return { ...base, explanation: "Linked recipe needs nutrition and a portion weight to convert this quantity." };
  }
  const incomplete = Object.values(contribution).some((value) => value === null);
  return { ...base, status: "matched", amountG, contribution,
    explanation: `Linked recipe: ${source}.${incomplete ? " Some nutrient values are missing; affected totals include only available values." : ""}` };
}

export function estimateRecipeNutrition(options: {
  ingredients: NutritionIngredient[] | null | undefined;
  recipeId?: string;
  subRecipes?: ReadonlyMap<string, NutritionRecipe>;
  ancestors?: string[];
  subRecipeEstimates?: Map<string, RecipeNutritionEstimate>;
  portions: number | null | undefined;
  portionNetWeightG?: number | null;
  catalog: NutritionCatalogEntry[];
}): RecipeNutritionEstimate {
  options = { ...options, subRecipeEstimates: options.subRecipeEstimates ?? new Map() };
  const ingredients = Array.isArray(options.ingredients) ? options.ingredients : [];
  const totalIngredientCount = ingredients.filter((ingredient) =>
    Boolean(getIngredientDisplayText(ingredient)),
  ).length;

  const lines: RecipeNutritionEstimateLine[] = ingredients.map((ingredient) => {
    const text = getIngredientDisplayText(ingredient);
    const parsedMeasurement = parseIngredientMeasurement(text);
    const qty = asNumber(ingredient.qty) ?? parsedMeasurement.qty;
    const unit = normalizeNutritionUnit(asString(ingredient.unit)) || parsedMeasurement.unit || null;
    const matchText = parsedMeasurement.label || text;

    if (!text) {
      return {
        text: "",
        qty,
        unit,
        amountG: null,
        matchedItem: null,
        foodCode: null,
        score: 0,
        status: "unmatched" as const,
      };
    }

    if (qty === null || qty <= 0) {
      return {
        text,
        qty,
        unit,
        amountG: null,
        matchedItem: null,
        foodCode: null,
        score: 0,
        status: "missing_qty" as const,
      };
    }

    const subRecipeId = ingredient.subRecipe?.id || ingredient.subRecipe?._ref;
    if (subRecipeId) {
      return resolveSubRecipeLine({ text, qty, unit, subRecipeId, options });
    }

    const match = findBestNutritionCatalogMatch(options.catalog, matchText);
    const amountG = resolveNutritionAmountG(
      qty,
      unit,
      match?.entry.servingSizeG ?? null,
      matchText,
    );
    if (!match) {
      return {
        text,
        qty,
        unit,
        amountG,
        matchedItem: null,
        foodCode: null,
        score: 0,
        status: "unmatched" as const,
      };
    }

    if (amountG === null) {
      return {
        text,
        qty,
        unit,
        amountG: null,
        matchedItem: match.entry.item,
        foodCode: match.entry.foodCode,
        score: match.score,
        status: "unsupported_unit" as const,
      };
    }

    return {
      text,
      qty,
      unit,
      amountG,
      matchedItem: match.entry.item,
      foodCode: match.entry.foodCode,
      score: match.score,
      status: "matched" as const,
      sourceUrl: match.entry.sourceUrl,
      explanation: [
        unit === "EA" && explicitLineWeight(matchText) !== null
          ? "Using the parenthesised total weight for this line."
          : null,
        match.entry.estimateNote,
      ].filter(Boolean).join(" ") || undefined,
    };
  });

  const matchedLines = lines
    .map((line) => {
      if (line.status === "matched" && line.contribution) return line.contribution;
      if (line.status !== "matched" || line.amountG === null || !line.matchedItem) {
        return null;
      }

      const entry = options.catalog.find(
        (candidate) =>
          candidate.foodCode === line.foodCode && candidate.item === line.matchedItem,
      );
      if (!entry) return null;

      return {
        energyKj: buildPer100Contribution(entry.energyKjPer100g, line.amountG),
        energyKcal: buildPer100Contribution(entry.energyKcalPer100g, line.amountG),
        fatG: buildPer100Contribution(entry.fatGPer100g, line.amountG),
        saturatesG: buildPer100Contribution(entry.saturatesGPer100g, line.amountG),
        sugarsG: buildPer100Contribution(entry.sugarsGPer100g, line.amountG),
        saltG: buildPer100Contribution(entry.saltGPer100g, line.amountG),
      };
    })
    .filter(Boolean);

  const totals = {
    energyKj: sumNumbers(matchedLines.map((line) => line?.energyKj ?? null)),
    energyKcal: sumNumbers(matchedLines.map((line) => line?.energyKcal ?? null)),
    fatG: sumNumbers(matchedLines.map((line) => line?.fatG ?? null)),
    saturatesG: sumNumbers(matchedLines.map((line) => line?.saturatesG ?? null)),
    sugarsG: sumNumbers(matchedLines.map((line) => line?.sugarsG ?? null)),
    saltG: sumNumbers(matchedLines.map((line) => line?.saltG ?? null)),
  };

  const normalizedPortions = asNumber(options.portions);
  const perServing =
    normalizedPortions && normalizedPortions > 0
      ? {
          energyKj: scaleNutritionValue(totals.energyKj, 1 / normalizedPortions),
          energyKcal: scaleNutritionValue(totals.energyKcal, 1 / normalizedPortions),
          fatG: scaleNutritionValue(totals.fatG, 1 / normalizedPortions),
          saturatesG: scaleNutritionValue(totals.saturatesG, 1 / normalizedPortions),
          sugarsG: scaleNutritionValue(totals.sugarsG, 1 / normalizedPortions),
          saltG: scaleNutritionValue(totals.saltG, 1 / normalizedPortions),
        }
      : {
          energyKj: null,
          energyKcal: null,
          fatG: null,
          saturatesG: null,
          sugarsG: null,
          saltG: null,
        };

  const totalYieldG =
    normalizedPortions && normalizedPortions > 0 && options.portionNetWeightG
      ? roundNumber(normalizedPortions * options.portionNetWeightG)
      : null;
  const per100g =
    totalYieldG && totalYieldG > 0
      ? {
          energyKj: scaleNutritionValue(totals.energyKj, 100 / totalYieldG),
          energyKcal: scaleNutritionValue(totals.energyKcal, 100 / totalYieldG),
        }
      : {
          energyKj: null,
          energyKcal: null,
        };

  const matchedIngredientCount = lines.filter((line) => line.status === "matched").length;
  const unmatchedItems = lines
    .filter((line) => line.status !== "matched" && line.text)
    .map((line) => line.text);
  const notes: string[] = [];
  if (matchedLines.some((line) => line && Object.values(line).some((value) => value === null))) {
    notes.push("Some source nutrient values are missing. Totals include only available values; missing values are not confirmed zeros.");
  }
  if (lines.some((line) => line.unit === "ML" || line.unit === "L")) {
    notes.push("Liquid quantities are currently treated as 1ml = 1g for estimation.");
  }
  if (!totalYieldG) {
    notes.push("Per 100g estimate needs portions and portion net weight to be reliable.");
  }

  return {
    status:
      matchedIngredientCount === 0
        ? "unavailable"
        : unmatchedItems.length > 0
          ? "partial"
          : "ready",
    matchedIngredientCount,
    totalIngredientCount,
    unmatchedItems,
    notes,
    lines,
    totals,
    perServing,
    per100g,
    riPercent: buildRiPercent(perServing),
  };
}
