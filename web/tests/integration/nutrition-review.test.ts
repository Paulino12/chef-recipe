import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { choiceKey, nutritionProduct, type NutritionRecipe } from "@/lib/recipeNutrition";
import { getRecipeNutritionEstimate } from "@/lib/api/nutritionEstimate";
import { readNutritionChoices, writeNutritionChoice } from "@/lib/api/nutritionChoices";
import { reviewNutritionMatch, nutritionSearchOptions } from "@/app/owner/costing/[id]/actions";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(), session: vi.fn(), documents: vi.fn(), save: vi.fn(), remove: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api/serverSession", () => ({ getServerAccessSession: mocks.session }));
vi.mock("@/lib/api/recipeCostings", () => ({}));
vi.mock("@/lib/sanity/client", () => ({ sanity: { withConfig: () => ({ fetch: mocks.fetch }) } }));
vi.mock("@/lib/sanity/serverClient", () => ({
  sanityServerWrite: { getDocuments: mocks.documents, createOrReplace: mocks.save, delete: mocks.remove },
}));

const root = {
  id: "panini", portions: 2, nutrition: { perServing: { energyKcal: 500 } },
  ingredients: [
    { text: "500 G Chicken fillet", qty: 500, unit: "G" },
    { text: "100 G Breadcrumbs", qty: 100, unit: "G" },
    { text: "50 G Japanese Panko Breadcrumbs Yutaka 45678" },
  ],
};
const documents = new Map<string, object>();
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  mocks.fetch.mockResolvedValue(root);
  mocks.session.mockResolvedValue({ user: { role: "owner" } });
  mocks.documents.mockImplementation((ids: string[]) => ids.map(id => documents.get(id) ?? null));
  mocks.save.mockImplementation(doc => documents.set(doc._id, doc));
  mocks.remove.mockImplementation(id => documents.delete(id));
});
afterEach(() => { documents.clear(); vi.unstubAllEnvs(); });

describe("owner ingredient review", () => {
  it("previews both ambiguous ingredients and isolates product codes, recipe overrides and removals", async () => {
    const original = JSON.stringify(root);
    const estimate = await getRecipeNutritionEstimate(root);
    expect(estimate.matchedIngredientCount).toBe(0);
    expect(estimate.lines.map(l => l.suggestion?.foodCode)).toEqual([
      "supplement-chicken-breast", "supplement-breadcrumbs", "supplement-panko",
    ]);
    const choice = estimate.lines[2].suggestion!;
    const request = { recipeId: root.id, index: 2, text: root.ingredients[2].text, choice, scope: "shared" as const, apply: false };
    const preview = await reviewNutritionMatch(request);
    expect(preview.perServing.energyKcal).toBe(90.5);
    expect(documents.size).toBe(0);
    await reviewNutritionMatch({ ...request, apply: true });
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ _type: "nutritionChoice", _id: expect.stringMatching(/^nutritionChoice[.]/) }));
    const other = await getRecipeNutritionEstimate({ id: "other", portions: 1, ingredients: [
      { text: "200 G Japanese Panko Breadcrumbs Yutaka 45678" },
      { text: "200 G Japanese Panko Breadcrumbs Yutaka 45679" },
    ] });
    expect(other.perServing.energyKcal).toBe(724);
    expect(other.lines[0].approval).toBe("shared");
    expect(other.lines[1].approval).toBeUndefined();
    const local = { ...request, apply: true, scope: "recipe" as const, choice: estimate.lines[1].suggestion! };
    await reviewNutritionMatch(local);
    expect((await getRecipeNutritionEstimate(root)).lines[2].approval).toBe("recipe");
    expect((await reviewNutritionMatch({ ...local, choice: null })).lines[2].approval).toBe("shared");
    await reviewNutritionMatch({ ...request, choice: null, apply: true });
    expect(documents.size).toBe(0);
    expect(JSON.stringify(root)).toBe(original);
  });

  it("resolves exact descriptions and keeps incompatible preparations out of suggested raw chicken", async () => {
    const result = await getRecipeNutritionEstimate({ id: "a", portions: 1, ingredients: [
      { text: "100 G Panko breadcrumbs" }, { text: "100 G Raw skinless chicken breast" },
      { text: "100 G Cooked chicken fillet" }, { text: "100 G Chicken breast Brakes 12345" },
    ] });
    expect(result.lines[0].foodCode).toBe("supplement-panko");
    expect(result.lines[1].foodCode).toBe("supplement-chicken-breast");
    expect(result.lines[2].suggestion).toBeUndefined();
    expect(result.lines[3].suggestion?.foodCode).toBe("supplement-chicken-breast");
  });

  it("blocks non-owners, stale ingredients, unknown foods and linked replacements", async () => {
    const request = { recipeId: root.id, index: 0, text: root.ingredients[0].text,
      choice: { foodCode: "bad", item: "unknown" }, scope: "recipe" as const, apply: true };
    mocks.session.mockResolvedValueOnce(null).mockResolvedValueOnce({ user: { role: "subscriber" } });
    await expect(nutritionSearchOptions()).rejects.toThrow("Owner");
    await expect(reviewNutritionMatch(request)).rejects.toThrow("Owner");
    await expect(reviewNutritionMatch({ ...request, text: "changed" })).rejects.toThrow("Ingredient changed");
    await expect(reviewNutritionMatch(request)).rejects.toThrow("Unknown");
    mocks.fetch.mockResolvedValueOnce({ ...root, ingredients: [{ text: request.text, subRecipe: { id: "linked" } }] });
    await expect(reviewNutritionMatch(request)).rejects.toThrow("Ingredient changed");
    expect(documents.size).toBe(0);
  });

  it("stores and removes development approvals without contacting Sanity", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const recipe: NutritionRecipe = { id: randomUUID(), ingredients: [{ text: "10 EA Bun SKU 145 (850g)" }] };
    const product = nutritionProduct(recipe.ingredients![0]);
    expect(product).toBe("bun sku 145");
    const key = choiceKey(product, recipe.id);
    const choice = { foodCode: "test", item: "Bun" };
    try {
      await writeNutritionChoice(key, choice);
      expect((await readNutritionChoices([recipe])).get(key)).toEqual(choice);
    } finally {
      await writeNutritionChoice(key, null);
    }
    expect((await readNutritionChoices([recipe])).size).toBe(0);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.documents).not.toHaveBeenCalled();
  });
});
