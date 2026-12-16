"use client";

import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import type { NutritionChoice, RecipeNutritionEstimate } from "@/lib/recipeNutrition";
import { nutritionSearchOptions, reviewNutritionMatch, saveRecipeNutritionEstimateAction } from "./actions";

function formatNutritionNumber(value: number | null) {
  return value === null ? "—" : String(Number(value.toFixed(1)));
}

type Scope = "recipe" | "shared";
type Draft = { index: number; scope: Scope; choice: NutritionChoice | null; estimate: RecipeNutritionEstimate };

export function NutritionReview({ initial, recipeId, returnTo, hasSaved, locked }: {
  initial: RecipeNutritionEstimate;
  recipeId: string;
  returnTo: string;
  hasSaved: boolean;
  locked: boolean;
}) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<NutritionChoice[]>([]);
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const nutritionEstimate = draft?.estimate ?? saved;
  const terms = query.trim().toLowerCase().split(/\s+/);
  const results = open === null ? [] : options.filter(food =>
    terms.every(term => (food.item + " " + food.foodCode).toLowerCase().includes(term))
  );
  function search(index: number) {
    setOpen(index);
    setQuery("");
    setError("");
    if (!options.length) start(async () => {
      try { setOptions(await nutritionSearchOptions()); }
      catch { setError("Could not load foods. Close the search and try again."); }
    });
  }
  function change(index: number, choice: NutritionChoice | null, scope: Scope, apply = false) {
    setError("");
    setNotice("");
    start(async () => {
      try {
        const estimate = await reviewNutritionMatch({ recipeId, text: saved.lines[index].text, index, choice, scope, apply });
        if (apply) {
          setSaved(estimate);
          setDraft(null);
          setOpen(null);
          setNotice((choice ? "Match saved." : "Match removed.") + " Stored recipe nutrition is unchanged.");
        } else {
          setDraft({ index, choice, scope, estimate });
        }
      } catch {
        setError("Could not update this match. Reload to check the latest recipe and try again.");
      }
    });
  }

  return <>
    <div className="rounded-lg border border-sky-300 bg-sky-50 p-4 text-sky-950">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <Badge variant={draft ? "secondary" : nutritionEstimate.status === "ready" ? "success" : "secondary"}>
          {draft ? "Preview · unsaved choice" : nutritionEstimate.status === "ready" ? "Estimate ready" : "Partial estimate"}
        </Badge>
        <p className="text-sm">{nutritionEstimate.matchedIngredientCount}/{nutritionEstimate.totalIngredientCount} ingredients matched</p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {([
          ["kcal / serving", nutritionEstimate.perServing.energyKcal, ""],
          ["Fat / serving", nutritionEstimate.perServing.fatG, " g"],
          ["Sugars / serving", nutritionEstimate.perServing.sugarsG, " g"],
          ["Salt / serving", nutritionEstimate.perServing.saltG, " g"],
          ["kJ / serving", nutritionEstimate.perServing.energyKj, ""],
          ["kcal / 100g", nutritionEstimate.per100g.energyKcal, ""],
          ["Energy RI", nutritionEstimate.riPercent.energy, "%"],
        ] as const).map(([label, value, unit]) => (
          <div key={label} className="rounded-md border border-sky-200 bg-white/80 p-3">
            <p className="text-[11px] uppercase tracking-wide text-sky-700">{label}</p>
            <p className="mt-2 text-lg font-semibold tabular-nums [overflow-wrap:anywhere]">{formatNutritionNumber(value)}{value !== null && unit}</p>
          </div>
        ))}
      </div>
      {nutritionEstimate.notes.map(note => <p key={note} className="mt-2 text-xs">{note}</p>)}
    </div>
    <div className="space-y-2 text-sm">
      <h3 className="font-semibold">Ingredient nutrition review</h3>
      <p className="text-muted-foreground">Choose a food to preview its contribution. Your ingredient wording stays the same.</p>
      {process.env.NODE_ENV !== "production" && <p className="text-xs">Development matches stay on this computer. Saving recipe nutrition is disabled.</p>}
      <p role="status">{busy ? "Updating…" : notice}</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {saved.lines.map((line, index) => ({ line, index })).filter(({ line }) => line.text)
        .sort((a,b) => Number(a.line.status === "matched") - Number(b.line.status === "matched"))
        .map(({ line, index }) => {
          const editing = draft?.index === index;
          const shown = editing ? draft.estimate.lines[index] : line;
          const blocked = busy || (!!draft && !editing);
          const needsReview = line.status !== "matched";
          return <div key={index} className={`rounded-lg border p-3 [overflow-wrap:anywhere] ${editing ? "border-sky-500" : needsReview ? "border-amber-400" : "border-border"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{line.text}</strong>
              <Badge variant={needsReview || editing ? "secondary" : "success"}>
                {editing ? "Preview" : needsReview ? line.suggestion ? "Suggested estimate" : "Needs review"
                  : line.linked ? "Linked recipe" : line.approval === "shared" ? "Approved · shared"
                  : line.approval ? "Approved · this recipe" : line.score === 330 ? "Catalogue match" : "Automatic estimate"}
              </Badge>
            </div>
            <p className="mt-1">{shown.matchedItem ?? (!editing && line.suggestion?.item)}
              {shown.amountG !== null && <span className="ml-2 text-muted-foreground">{formatNutritionNumber(shown.amountG)} g total</span>}
            </p>
            <p className="text-xs text-muted-foreground">{shown.explanation ?? (shown.status === "missing_qty" ? "Enter a positive quantity in the recipe."
              : shown.status === "unsupported_unit" ? "Enter a weight or add the total in parentheses for EA."
              : line.suggestion ? "Check the suggested food before including it." : "Search for a suitable nutritional equivalent.")}
              {shown.sourceUrl && <> <a href={shown.sourceUrl} className="underline" target="_blank" rel="noreferrer">View source</a></>}
            </p>
            {!line.linked && line.status !== "missing_qty" && <div className="mt-2 space-y-2">
              {!editing && <div className="flex flex-wrap gap-2">
                {line.suggestion && <Button disabled={blocked} size="sm" onClick={() => change(index, line.suggestion!, "recipe")}>Preview suggestion</Button>}
                <Button disabled={blocked} size="sm" variant="outline" onClick={() => open === index ? setOpen(null) : search(index)}>
                  {open === index ? "Close search" : line.matchedItem ? "Change match" : "Search catalogue"}
                </Button>
                {line.approval && <Button size="sm" variant="ghost" disabled={blocked} onClick={() => change(index, null, line.approval!)}>
                  {line.approval === "shared" ? "Remove shared match" : "Remove recipe match"}
                </Button>}
              </div>}
              {open === index && !editing && <>
                <input type="search" aria-label={`Search foods for ${line.text}`} placeholder="Search by food name or catalogue code" value={query}
                  onChange={event => setQuery(event.target.value)} className="w-full rounded-md border bg-background p-2" />
                <select aria-label={`Choose equivalent for ${line.text}`} disabled={blocked} className="w-full rounded-md border bg-background p-2"
                  value="" onChange={event => change(index, results[Number(event.target.value)], "recipe")}>
                  <option value="" disabled>{results.length ? `Choose a food (${results.length})` : "No matching foods"}</option>
                  {results.map(({item, foodCode}, i) => <option key={foodCode + item} value={i}>{item} · {foodCode}</option>)}
                </select>
              </>}
              {editing && <>
                {draft.choice && line.approval !== "recipe" && <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={draft.scope === "shared"} disabled={busy}
                    onChange={event => change(index, draft.choice, event.target.checked ? "shared" : "recipe")} />
                  Remember for all recipes with this same description and product code
                </label>}
                <p className="text-xs">{draft.scope === "shared" ? "This changes the shared match across recipes. Recipe-specific choices still take priority." : "Applies to this product in this recipe only."}</p>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy} size="sm" onClick={() => change(index, draft.choice, draft.scope, true)}>
                    {draft.choice ? draft.scope === "shared" ? "Save shared match" : "Save recipe match" : "Confirm removal"}
                  </Button>
                  <Button variant="outline" disabled={busy} size="sm" onClick={() => {setDraft(null); setError("");}}>Cancel</Button>
                </div>
              </>}
            </div>}
          </div>;
        })}
    </div>
    <form action={saveRecipeNutritionEstimateAction} className="space-y-3" key={JSON.stringify(saved.perServing)}>
      <input type="hidden" name="reviewedEstimate" value={JSON.stringify(saved)} />
      <input type="hidden" name="recipeId" value={recipeId} />
      <input type="hidden" name="returnTo" value={returnTo} />
      {hasSaved && <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="replaceSavedNutrition" value="yes" required />
        I choose to replace this recipe&apos;s saved nutrition with this estimate.
      </label>}
      <FormSubmitButton disabled={busy || !!draft || locked || process.env.NODE_ENV !== "production" || saved.status !== "ready"} pendingText="Saving nutrition">
        Save nutrition estimate
      </FormSubmitButton>
      <p className="text-xs text-muted-foreground">{locked ? "Nutrition is locked." : draft ? "Save or cancel the match first."
        : saved.status !== "ready" ? "Resolve the remaining ingredients before saving." : "Saving ingredient matches alone keeps your stored nutrition unchanged."}</p>
    </form>
  </>;
}
