import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import supplements from "@/data/nutrition_supplements.json";
import { estimateRecipeNutrition, type NutritionCatalogEntry, type NutritionRecipe } from "@/lib/recipeNutrition";
import { loadNutritionRecipeGraph } from "@/lib/nutritionRecipeGraph";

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
    expect(linked("10 EA Burger sauce").status).toBe("unavailable");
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
