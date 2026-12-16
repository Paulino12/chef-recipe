import "server-only";
import { readNutritionChoices } from "./nutritionChoices";
import type { NutritionChoice } from "@/lib/recipeNutrition";
import { sanity } from "@/lib/sanity/client";
import { estimateRecipeNutrition, type NutritionRecipe } from "@/lib/recipeNutrition";
import { loadNutritionRecipeGraph } from "@/lib/nutritionRecipeGraph";
import { listNutritionCatalogEntries } from "./nutritionCatalog";

/** Preview only: this module never writes recipe documents. */
export async function getRecipeNutritionEstimate(recipe: NutritionRecipe, change?: { key: string; choice: NutritionChoice | null }) {
  const [catalog, subRecipes] = await Promise.all([
    listNutritionCatalogEntries(),
    loadNutritionRecipeGraph(recipe, (ids) => sanity.withConfig({ useCdn: false }).fetch<NutritionRecipe[]>(
      `*[_type == "recipe" && _id in $ids]{
        "id": _id, title, portions, portionNetWeightG, nutrition,
        ingredients[]{text, qty, unit, item, "subRecipe": subRecipe{"id": _ref}}
      }`, { ids },
    )),
  ]);
  const choices = await readNutritionChoices(subRecipes.values());
  if (change) {
    if (change.choice) choices.set(change.key, change.choice);
    else choices.delete(change.key);
  }
  return estimateRecipeNutrition({
    choices,
    ingredients: recipe.ingredients, portions: recipe.portions,
    portionNetWeightG: recipe.portionNetWeightG ?? recipe.nutrition?.portionNetWeightG,
    recipeId: recipe.id, catalog, subRecipes,
  });
}
