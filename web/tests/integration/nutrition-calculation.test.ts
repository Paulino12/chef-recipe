import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import supplements from "@/data/nutrition_supplements.json";
import { estimateRecipeNutrition, type NutritionCatalogEntry, type NutritionRecipe } from "@/lib/recipeNutrition";
import { loadNutritionRecipeGraph } from "@/lib/nutritionRecipeGraph";
import { findNutritionCatalogMatch, normalizeNutritionFoodName } from "@/lib/nutritionMatching";
import { NUTRITION_ALIASES } from "@/lib/nutritionAliases";

const raw = JSON.parse(readFileSync("data/ingredients_nutrition.json", "utf8").replace(/(:\s*)NaN\b/g, "$1null"));
const catalog: NutritionCatalogEntry[] = [...raw, ...supplements].map((r) => ({
  foodCode: r.food_code, item: r.food_name, description: r.description, group: r.group,
  searchableText: [r.food_name, r.description, r.group].join(" "),
  servingSizeG: r.serving_size_g, energyKjPer100g: r.energy_kj_per_100g,
  energyKcalPer100g: r.energy_kcal_per_100g, fatGPer100g: r.fat_g_per_100g,
  saturatesGPer100g: r.saturates_g_per_100g, sugarsGPer100g: r.sugars_g_per_100g,
  saltGPer100g: r.salt_g_per_100g, estimateNote: r.estimate_note, sourceUrl: r.source_url,
}));
const estimateText = (text: string) => estimateRecipeNutrition({ ingredients: [{ text }], portions: 10, catalog });
const child: NutritionRecipe = {
  id: "sauce", title: "Burger sauce", portions: 10,
  nutrition: { portionNetWeightG: 50, perServing: { energyKcal: 100, energyKj: 420, fatG: 10, saturatesG: 2, sugarsG: 3, saltG: 0.5 } },
};
const linked = (text: string, recipe: NutritionRecipe = child) => estimateRecipeNutrition({
  recipeId: "burger", ingredients: [{ text, subRecipe: { id: recipe.id } }],
  portions: 10, catalog, subRecipes: new Map([[recipe.id, recipe]]),
});

describe("nutrition identity and weights with the real catalog", () => {
  it.each(["10 EA Brioche burger bun (850G)", "10 EA Brioche burger bun (0.85 kg)"])("uses total weight: %s", (text) => {
    const result = estimateText(text);
    expect(result.status).toBe("ready");
    expect(result.lines[0].amountG).toBe(850);
    expect(result.perServing.energyKcal).toBe(264.35);
    expect(result.lines[0].sourceUrl).toContain("warburtons");
  });
  it("does not guess EA weights from packaging or multiply the total twice", () => {
    for (const text of ["10 EA Brioche burger bun", "10 EA Brioche burger bun (pack 850G)", "10 EA Brioche burger bun (0G)"]) {
      expect(estimateText(text).status).not.toBe("ready");
    }
    expect(estimateText("850 G Brioche burger bun (100G)").lines[0].amountG).toBe(850);
  });
  it.each([
    ["150 G Tomato beef", "13-517"], ["150 G Beef tomatoes", "13-517"],
    ["5 G Salt Sea", "17-367"], ["5 G Sea salt", "17-367"],
    ["1.5 KG Lean beef mince", "18-508"], ["3 G Black pepper", "13-880"],
  ])("identifies %s", (text, code) => expect(estimateText(text).lines[0].foodCode).toBe(code));
  it("does not match word fragments or an unrelated sauce", () => {
    expect(estimateText("2 KG Fries").lines[0].foodCode).not.toBe("16-219");
    expect(estimateText("900 G Burger sauce").status).toBe("unavailable");
  });
  it("preserves standard mass conversions and rejects nonpositive quantities", () => {
    expect(estimateText("0.85 KG Brioche burger bun").lines[0].amountG).toBe(850);
    expect(estimateText("0 G Salt Sea").status).toBe("unavailable");
  });
});

describe("linked nutrition", () => {
  it("scales saved nutrition by weight without mutating it", () => {
    const before = JSON.stringify(child);
    const result = linked("900 G Burger sauce");
    expect(result.perServing.energyKcal).toBe(180);
    expect(result.perServing.fatG).toBe(18);
    expect(result.lines[0].matchedItem).toBe("Burger sauce");
    expect(JSON.stringify(child)).toBe(before);
  });
  it("scales portions and explicit EA total weights", () => {
    expect(linked("2 PTN Burger sauce").perServing.energyKcal).toBe(20);
    expect(linked("2 Portions Burger sauce").perServing.energyKcal).toBe(20);
    expect(linked("10 EA Burger sauce (900G)").perServing.energyKcal).toBe(180);
    const each = linked("10 EA Burger sauce");
    expect(each.status).toBe("unavailable");
    expect(each.lines[0].explanation).toContain("10 PTN");
  });
  it("uses per-100g energy without inventing missing nutrients", () => {
    const result = linked("900 G Burger sauce", { id: "sauce", nutrition: { per100g: { energyKcal: 200 } } });
    expect(result.perServing.energyKcal).toBe(180);
    expect(result.perServing.fatG).toBeNull();
  });
  it("requires a conversion weight for saved per-portion nutrition used by grams", () => {
    expect(linked("900 G Burger sauce", { ...child, nutrition: { perServing: { energyKcal: 100 } } }).status).toBe("unavailable");
  });
  it("estimates an unsaved child from ingredients once", () => {
    const result = linked("100 G Bun mixture", { id: "sauce", portions: 10, portionNetWeightG: 85, ingredients: [{ text: "850 G Brioche burger bun" }] });
    expect(result.perServing.energyKcal).toBe(31.1);
    expect(result.lines[0].explanation).toContain("not saved");
  });
  it("does not substitute catalog foods for missing or cyclic links", () => {
    const result = estimateRecipeNutrition({ recipeId: "root", ingredients: [{ text: "100 G Salt", subRecipe: { id: "missing" } }], portions: 1, catalog });
    expect(result.lines[0].status).toBe("sub_recipe_review");
    const cyclic: NutritionRecipe = { id: "sauce", portions: 1, ingredients: [{ text: "1 PTN sauce", subRecipe: { id: "sauce" } }] };
    expect(linked("1 PTN sauce", cyclic).status).toBe("unavailable");
  });
  it("rejects incomplete child estimates", () => {
    expect(linked("1 PTN sauce", { id: "sauce", portions: 1, ingredients: [{ text: "5 G Salt" }, { text: "10 EA unknown food" }] }).status).toBe("unavailable");
  });
  it("batches and deduplicates graph reads and stops at saved nutrition", async () => {
    const root: NutritionRecipe = { id: "root", ingredients: [{ subRecipe: { id: "sauce" } }, { subRecipe: { id: "sauce" } }] };
    const fetcher = vi.fn(async () => [{ ...child, ingredients: [{ subRecipe: { id: "root" } }] }]);
    const graph = await loadNutritionRecipeGraph(root, fetcher);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(["sauce"]);
    expect(graph.size).toBe(2);
  });
});

describe("catalog-wide ingredient normalization", () => {
  it("uses a disclosed unsalted estimate for plain butter and keeps salted butter distinct", () => {
    const butter = estimateText("100 G Butter");
    expect(butter.lines[0].explanation).toContain("Assumes unsalted");
    expect(butter.totals).toMatchObject({ energyKcal: 745, saturatesG: 52.1, saltG: 0.02 });
    expect(estimateText("100 G Salted butter").totals.saltG).toBe(1.825);
    expect(estimateText("100 G Butter Roll Unsalted Isigny AOC").totals).toEqual(butter.totals);
  });
  it("excludes impossible saturated fat while keeping other known nutrients", () => {
    const result = estimateRecipeNutrition({ ingredients: [{ text: "100 G Samplefood" }], portions: 1,
      catalog: [{ ...catalog[0], item: "Samplefood", fatGPer100g: 3, saturatesGPer100g: 9 }] });
    expect(result.totals).toMatchObject({ fatG: 3, saturatesG: null });
    expect(result.lines[0].explanation).toContain("excluded");
  });
  it("counts frozen fries, oil and salt separately in Rock salted fries", () => {
    const result = estimateRecipeNutrition({ ingredients: [
      { text: "2.5 KG Thin cut fries" }, { text: "20 G Sea salt" }, { text: "150 ML Vegetable oil" },
    ], portions: 10, catalog });
    expect(result.matchedIngredientCount).toBe(3);
    expect(result.lines[0]).toMatchObject({ foodCode: "supplement-thin-fries", amountG: 2500 });
    expect(estimateText("100 G Thin-cut French fries").totals.energyKcal).toBe(179);
    expect(estimateText("10 PTN Skinny fries").lines[0].status).toBe("unsupported_unit");
  });
  it.each(["Peanut butter", "Cocoa butter", "Butter beans", "Vegan butter", "Sweet potato fries",
    "Cooked fries", "Coconut chips", "Chocolate chips", "Chips"])("keeps %s separate from generic defaults", (food) => {
    const line = estimateText("100 G " + food).lines[0];
    expect(["supplement-unsalted-butter", "supplement-thin-fries", "17-685"]).not.toContain(line.foodCode);
  });
  it.each([
    ["1 KG Panini baguette", "supplement-panini"],
    ["200 G Real mayonnaise", "17-654"],
    ["200 G Sauce Mayonnaise Light Heinz", "17-679"],
    ["20 G Garlic Peeled", "13-244"],
    ["20 G Garlic powder", "13-830"],
    ["5 G Pepper Black Cracked", "13-880"],
    ["5 G Pepper Whole Black", "13-880"],
    ["10 G Salt Sea Maldon Tub", "17-367"],
    ["100 ML Oil Olive Extra Virgin KTC", "17-038"],
    ["100 ML Oil Rapeseed Extended Life", "17-041"],
    ["100 G Sugar Caster FairTrade", "17-063"],
    ["100 G Sugar Caster Flo Fairtrade", "17-063"],
    ["100 G Brakes Plain Flour", "11-886"],
    ["100 G Flour Self Raising", "11-888"],
    ["1 L Water Cold", "17-377"],
    ["2 EA Egg Medium Free Range", "12-937"],
    ["20 G Herb Bunched Coriander", "13-888"],
    ["20 G Spice Coriander Seeds", "13-875"],
    ["20 G Fresh Herbs Basil 100gm Pack The United Fresh Consortium Lt 12650E", "13-804"],
    ["20 G Herb Parsley Flat Leaf Bunch", "13-844"],
    ["100 ML Cream Double Poly RT", "12-334"],
    ["100 ML Milk Semi Skim Poly RT", "12-313"],
    ["100 ML Milk Whole Pasteurised Standard RT", "12-596"],
    ["150 G Tomato Catering Pack", "13-517"],
    ["150 G Tomatoes Chopped Canned Riverdene", "13-530"],
    ["150 G Carrot", "13-496"],
    ["150 G Celery", "13-636"],
    ["150 G Spinach", "13-572"],
    ["700 G Tuna Chunks in Brine", "16-416"],
    ["700 G Tuna Chunks in Sunflower Oil", "16-417"],
  ])("resolves %s to the reviewed food", (text, code) => {
    expect(estimateText(text).lines[0].foodCode).toBe(code);
  });

  it.each(["200 G Vegan real mayonnaise", "200 G Half fat real mayonnaise", "1 KG Gluten free panini", "1 KG Wholemeal panini", "200 G Garlic butter sauce", "200 G Mystery brand mayonnaise"])("does not discard meaningful or unknown words in %s", (text) => {
    expect(estimateText(text).status).toBe("unavailable");
  });
  it("keeps modifiers and preserves the input ingredient", () => {
    expect(normalizeNutritionFoodName("Brakes Light Mayonnaise 1kg Tub")).toBe("light mayonnaise");
    expect(normalizeNutritionFoodName("Garlic dried")).toBe("garlic dried");
    expect(normalizeNutritionFoodName("Gluten free panini")).toBe("gluten free panini");
    const ingredient = { text: "200 G Real mayonnaise", qty: 200, unit: "G" };
    const before = JSON.stringify(ingredient);
    estimateRecipeNutrition({ ingredients: [ingredient], portions: 1, catalog });
    expect(JSON.stringify(ingredient)).toBe(before);
  });
  it("leaves ambiguous catalog choices unresolved regardless of catalog order", () => {
    const candidates = [
      { ...catalog[0], foodCode: "a", item: "Testfood, red" },
      { ...catalog[0], foodCode: "b", item: "Testfood, blue" },
    ];
    expect(findNutritionCatalogMatch(candidates, "Testfood")).toBeNull();
    expect(findNutritionCatalogMatch([...candidates].reverse(), "Testfood")).toBeNull();
  });
  it("does not silently substitute a different food form", () => {
    const candidates = [{ ...catalog[0], foodCode: "juice", item: "Carrot juice" }];
    expect(findNutritionCatalogMatch(candidates, "Carrot")).toBeNull();
    expect(findNutritionCatalogMatch([{ ...catalog[0], item: "Celery seeds" }], "Celery")).toBeNull();
  });
  it("keeps every reviewed alias backed by a catalog entry", () => {
    const normalizedAliases = new Map<string, string>();
    for (const [name, code] of Object.entries(NUTRITION_ALIASES)) {
      expect(catalog.some((entry) => entry.foodCode === code), code).toBe(true);
      const normalized = [...new Set(normalizeNutritionFoodName(name).split(" "))].sort().join(" ");
      if (normalizedAliases.has(normalized)) expect(normalizedAliases.get(normalized)).toBe(code);
      normalizedAliases.set(normalized, code);
    }
  });
  it("keeps indexed results isolated between catalogs", () => {
    const food = { ...catalog[0], foodCode: "test", item: "Examplefood" };
    expect(findNutritionCatalogMatch([food], "Examplefood")?.entry).toBe(food);
    expect(findNutritionCatalogMatch([], "Examplefood")).toBeNull();
  });
  it("includes the panini and full-fat mayonnaise in the tuna melt", () => {
    const result = estimateRecipeNutrition({ ingredients: [
      { text: "1 KG Panini baguette" }, { text: "200 G Real mayonnaise" },
      { text: "700 G Tuna Chunks in Brine" }, { text: "500 G Mature cheddar cheese" },
      { text: "250 G Sweetcorn Canned In Water" }, { text: "3 G Black pepper" },
    ], portions: 10, catalog });
    expect(result.matchedIngredientCount).toBe(6);
    expect(result.status).toBe("ready");
    expect(result.lines[0].amountG).toBe(1000);
    expect(result.lines[1].amountG).toBe(200);
  });
});
