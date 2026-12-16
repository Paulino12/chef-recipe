import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { sanityServerWrite } from "@/lib/sanity/serverClient";
import { choiceKey, nutritionProduct, type NutritionChoice, type NutritionChoices, type NutritionRecipe } from "@/lib/recipeNutrition";

const localDirectory = path.join(process.cwd(), ".nutrition-local");
const idFor = (key: string) => "nutritionChoice." + createHash("sha256").update(key).digest("hex");

async function readLocal(id: string) {
  try {
    return JSON.parse(await readFile(path.join(localDirectory, id + ".json"), "utf8")) as NutritionChoice;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function readNutritionChoices(recipes: Iterable<NutritionRecipe>): Promise<NutritionChoices> {
  const keys = new Map<string, string>();
  for (const recipe of recipes) {
    for (const ingredient of recipe.ingredients ?? []) {
      if (ingredient.subRecipe?.id || ingredient.subRecipe?._ref) continue;
      const product = nutritionProduct(ingredient);
      if (!product) continue;
      for (const key of [choiceKey(product), choiceKey(product, recipe.id)]) keys.set(idFor(key), key);
    }
  }
  const choices: NutritionChoices = new Map();
  const ids = [...keys.keys()];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = ids.slice(offset, offset + 50);
    const docs = process.env.NODE_ENV === "production"
      ? await sanityServerWrite.getDocuments(batch)
      : await Promise.all(batch.map(readLocal));
    docs.forEach((doc, i) => {
      if (doc && typeof doc.foodCode === "string" && typeof doc.item === "string") {
        choices.set(keys.get(batch[i])!, { foodCode: doc.foodCode, item: doc.item });
      }
    });
  }
  return choices;
}

// Separate documents contain only the catalog identity. No recipe patch or nutrition write.
export async function writeNutritionChoice(key: string, choice: NutritionChoice | null) {
  const id = idFor(key);
  if (process.env.NODE_ENV === "production") {
    if (choice) await sanityServerWrite.createOrReplace({ _id: id, _type: "nutritionChoice", ...choice });
    else await sanityServerWrite.delete(id);
    return;
  }
  await mkdir(localDirectory, { recursive: true });
  const file = path.join(localDirectory, id + ".json");
  if (!choice) return rm(file, { force: true });
  const temporary = file + "." + randomUUID();
  await writeFile(temporary, JSON.stringify(choice));
  await rename(temporary, file);
}
