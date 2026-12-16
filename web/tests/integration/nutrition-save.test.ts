import { afterEach, describe, expect, it, vi } from "vitest";
import type { Recipe } from "@/lib/recipes";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ estimate: vi.fn(), clients: vi.fn(), commit: vi.fn() }));
vi.mock("@/lib/api/nutritionEstimate", () => ({ getRecipeNutritionEstimate: mocks.estimate }));
vi.mock("@/lib/sanity/serverClient", () => ({ getSanityWriteClients: mocks.clients }));
import { saveEstimatedRecipeNutrition } from "@/lib/api/recipeNutrition";

const recipe: Recipe = {
  id: "burger", pluNumber: 12273918, title: "Beef burger", collection: "Dining",
  categoryPath: ["Hot Lunch"], portions: 10, ingredients: [],
  method: { steps: [], text: "" }, allergens: {} as Recipe["allergens"],
  portionNetWeightG: 471, visibility: { public: false, enterprise: false },
  nutrition: { perServing: { energyKcal: 1057 } },
};
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("saved nutrition protection", () => {
  it("blocks writes in local development even with replacement confirmation", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await expect(saveEstimatedRecipeNutrition({ recipe, replaceSavedNutrition: true })).rejects.toThrow("local development");
    expect(mocks.clients).not.toHaveBeenCalled();
    expect(mocks.estimate).not.toHaveBeenCalled();
  });
  it("requires explicit replacement confirmation in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(saveEstimatedRecipeNutrition({ recipe })).rejects.toThrow("Explicit confirmation");
    expect(mocks.clients).not.toHaveBeenCalled();
  });
  it("preserves editor locks even when replacement is confirmed", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(saveEstimatedRecipeNutrition({ recipe: { ...recipe, nutritionMeta: { lockedByEditor: true } }, replaceSavedNutrition: true })).rejects.toThrow("locked");
    expect(mocks.clients).not.toHaveBeenCalled();
  });
  it("does not save unresolved estimates", async () => {
    vi.stubEnv("NODE_ENV", "production");
    mocks.estimate.mockResolvedValue({ status: "partial" });
    await expect(saveEstimatedRecipeNutrition({ recipe, replaceSavedNutrition: true })).rejects.toThrow("Resolve all ingredient reviews");
    expect(mocks.clients).not.toHaveBeenCalled();
  });
  it("rejects a stale preview when a match or recipe has changed", async () => {
    vi.stubEnv("NODE_ENV", "production");
    mocks.estimate.mockResolvedValue({ status: "ready", perServing: { energyKcal: 800 } });
    await expect(saveEstimatedRecipeNutrition({
      recipe, replaceSavedNutrition: true, reviewedEstimate: JSON.stringify({ status: "ready", perServing: { energyKcal: 700 } }),
    })).rejects.toThrow("estimate changed");
    expect(mocks.clients).not.toHaveBeenCalled();
  });
  it("only writes following an explicit production save", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const metrics = { energyKcal: 200, energyKj: 840, fatG: 5, saturatesG: 1, sugarsG: 2, saltG: 0.5 };
    mocks.estimate.mockResolvedValue({ status: "ready", matchedIngredientCount: 1, totalIngredientCount: 1, perServing: metrics, per100g: { energyKcal: 100, energyKj: 420 }, riPercent: {}, unmatchedItems: [] });
    const patch = vi.fn(() => ({ commit: mocks.commit }));
    mocks.clients.mockReturnValue([{ source: "test", client: { patch } }]);
    await saveEstimatedRecipeNutrition({ recipe, replaceSavedNutrition: true });
    expect(patch).toHaveBeenCalledOnce();
    expect(mocks.commit).toHaveBeenCalledOnce();
    expect(recipe.nutrition?.perServing?.energyKcal).toBe(1057);
  });
});
