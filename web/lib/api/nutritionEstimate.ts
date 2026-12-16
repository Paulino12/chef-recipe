import "server-only";
import { sanity } from "@/lib/sanity/client";
import { estimateRecipeNutrition, type NutritionRecipe } from "@/lib/recipeNutrition";
import { loadNutritionRecipeGraph } from "@/lib/nutritionRecipeGraph";
import { listNutritionCatalogEntries } from "./nutritionCatalog";

/** Preview only: this module never writes recipe documents. */
export async function getRecipeNutritionEstimate(recipe: NutritionRecipe) {
  const [catalog, subRecipes] = await Promise.all([
    listNutritionCatalogEntries(),
    loadNutritionRecipeGraph(recipe, (ids) => sanity.withConfig({ useCdn: false }).fetch<NutritionRecipe[]>(
      `*[_type == "recipe" && _id in $ids]{
        "id": _id, title, portions, portionNetWeightG, nutrition,
        ingredients[]{text, qty, unit, item, "subRecipe": subRecipe{"id": _ref}}
      }`, { ids },
    )),
  ]);
  return estimateRecipeNutrition({
    ingredients: recipe.ingredients, portions: recipe.portions,
    portionNetWeightG: recipe.portionNetWeightG ?? recipe.nutrition?.portionNetWeightG,
    recipeId: recipe.id, catalog, subRecipes,
  });
}
