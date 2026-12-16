import { normalizeRecipeNutrition, type NutritionRecipe } from "./recipeNutrition";

/** Breadth-first, batched reads. Shared children are fetched once; cycles cannot loop. */
export async function loadNutritionRecipeGraph(
  root: NutritionRecipe,
  fetchRecipes: (ids: string[]) => Promise<NutritionRecipe[]>,
) {
  const graph = new Map<string, NutritionRecipe>([[root.id, root]]);
  const requested = new Set([root.id]);
  let frontier = [root];
  for (let depth = 0; depth < 12 && frontier.length; depth++) {
    const ids = new Set<string>();
    for (const recipe of frontier) {
      const nutrition = normalizeRecipeNutrition(recipe.nutrition);
      if (recipe.id !== root.id && [...Object.values(nutrition.perServing), ...Object.values(nutrition.per100g)].some((v) => v !== null)) continue;
      for (const ingredient of recipe.ingredients ?? []) {
        const id = ingredient.subRecipe?.id || ingredient.subRecipe?._ref;
        if (id && !requested.has(id) && requested.size < 500) {
          ids.add(id);
          requested.add(id);
        }
      }
    }
    if (!ids.size) break;
    const rows = await fetchRecipes([...ids]);
    frontier = rows;
    for (const recipe of rows) graph.set(recipe.id, recipe);
  }
  return graph;
}
