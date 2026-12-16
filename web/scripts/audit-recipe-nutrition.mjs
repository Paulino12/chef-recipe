// Read-only audit of a recipe JSON export. No database connections or writes.
// node scripts/audit-recipe-nutrition.mjs <recipes.json> <report.json>
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { createRequire } from "node:module";
const requireModule = createRequire(import.meta.url);
const modules = new Map();
function loadTypeScript(filename) {
  const resolved = path.resolve(filename);
  if (modules.has(resolved)) return modules.get(resolved).exports;
  const compiledModule = { exports: {} };
  modules.set(resolved, compiledModule);
  const compiled = ts.transpileModule(fs.readFileSync(resolved, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function("exports", "module", "require", compiled)(compiledModule.exports, compiledModule,
    (name) => name.startsWith(".") ? loadTypeScript(path.resolve(path.dirname(resolved), `${name}.ts`)) : requireModule(name));
  return compiledModule.exports;
}
const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: node scripts/audit-recipe-nutrition.mjs <recipes.json> <report.json>");
const recipes = JSON.parse(fs.readFileSync(input, "utf8"));
const catalog = [
  ...JSON.parse(fs.readFileSync("data/ingredients_nutrition.json", "utf8").replace(/(:\s*)NaN\b/g, "$1null")),
  ...JSON.parse(fs.readFileSync("data/nutrition_supplements.json", "utf8")),
].map((r) => ({
  foodCode: r.food_code, item: r.food_name, description: r.description, group: r.group,
  searchableText: [r.food_name, r.description, r.group].join(" "), servingSizeG: r.serving_size_g,
  energyKjPer100g: r.energy_kj_per_100g, energyKcalPer100g: r.energy_kcal_per_100g,
  fatGPer100g: r.fat_g_per_100g, saturatesGPer100g: r.saturates_g_per_100g,
  sugarsGPer100g: r.sugars_g_per_100g, saltGPer100g: r.salt_g_per_100g,
  estimateNote: r.estimate_note, sourceUrl: r.source_url,
}));
const { estimateRecipeNutrition } = loadTypeScript("lib/recipeNutrition.ts");
const unique = new Map();
let linkedLines = 0;
for (const recipe of recipes) {
  for (const ingredient of recipe.ingredients ?? []) {
    if (ingredient.subRecipe?.id || ingredient.subRecipe?._ref) { linkedLines++; continue; }
    const text = ingredient.text || ingredient.item;
    if (!text) continue;
    const key = JSON.stringify([text, ingredient.qty, ingredient.unit]);
    const row = unique.get(key) ?? { ingredient, count: 0, recipes: [] };
    row.count++;
    if (row.recipes.length < 3) row.recipes.push(recipe.title);
    unique.set(key, row);
  }
}
const counts = {};
const rows = [...unique.values()].map((row) => {
  const line = estimateRecipeNutrition({ ingredients: [row.ingredient], portions: 1, catalog }).lines[0];
  counts[line.status] = (counts[line.status] ?? 0) + row.count;
  return { ...row, ...line };
}).sort((a, b) => b.count - a.count);
const report = { recipeCount: recipes.length, linkedLines, uniqueLines: unique.size, counts, rows };
fs.writeFileSync(output, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ recipeCount: recipes.length, linkedLines, uniqueLines: unique.size, counts }));
