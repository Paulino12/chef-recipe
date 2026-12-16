# Nutrition matching audit

Snapshot: 16 December 2026. Read-only audit of 2,682 published recipes and 23,518 ingredient lines. No recipe or saved nutrition values were modified.

The comparison covers 23,507 unlinked ingredient lines (10,221 distinct text/quantity/unit combinations). The 11 explicitly linked lines are excluded from these catalogue counts; linked recipes retain their separate resolution path.

| Result | Before | After |
| --- | ---: | ---: |
| matched | 3817 | 11999 |
| unmatched | 19105 | 10907 |
| unsupported_unit | 581 | 597 |
| missing_qty | 4 | 4 |

Complete catalogue-and-weight coverage increased from 16.2% to 51.0%. This is coverage, not an independently verified accuracy score. The new matcher also deliberately rejects ambiguous candidates and inappropriate food forms that the earlier scorer could accept.

## Checks against actual recipes

- Tuna Melt Panini (henbr): 6/6 ingredients resolved, including panini, standard mayonnaise and tuna in brine.
- Beef burger (Henbr): 11/11 ingredients resolved, including its two linked sub-recipes and the explicit 850g total bun weight.
- These checks calculate previews only; no saved values are replaced.

## Approach

- Normalize known supplier, pack-size and preparation descriptions; preserve nutritional modifiers and unknown words.
- Apply reviewed whole-name mappings across recipes and word-order variants.
- Use indexed whole-word candidate matching, require all remaining query words, and reject close alternatives.
- Keep juice, seeds, leaves, powders and other distinct forms separate unless the requested form or a reviewed mapping explicitly identifies them.
- Reuse catalog indexes and bound the match cache; no per-ingredient network calls.
- Plain panini uses the published per-100g values from [LBP Bakeries](https://www.lbpbakeries.com/product/panini-white-27-ts/), explicitly labelled a generic estimate rather than the recipe supplier specification. No supplier bun weight is assumed.

## Remaining review queue

Unresolved products are not automatically replaced with a superficially similar food. Some need supplier nutrition or a reviewed synonym; EA quantities still need a total weight.

| Ingredient description | Reason | Occurrences |
| --- | --- | ---: |
| Lemons | unsupported_unit | 329 |
| Lime | unsupported_unit | 113 |
| Vinegar White Wine | unmatched | 108 |
| VegetableBouillon Powder Chefs Pass | unmatched | 78 |
| Spread Vitalite CB | unmatched | 75 |
| Spices Chilli Crushed | unmatched | 59 |
| Chicken Supreme S/L UK RT MB | unmatched | 54 |
| Sauce Mayonnaise O Mat Heinz | unmatched | 53 |
| Spring Onion | unsupported_unit | 52 |
| Margarine Buttery Kerrymaid | unmatched | 51 |
| Yoghurt Greek Half Fat | unmatched | 49 |
| Chickpeas in Water Riverdene | unmatched | 47 |
| Fries Rustic Sunf HomeStyle FF IBP | unmatched | 44 |
| Breadcrumbs Panko | unmatched | 43 |
| Avocado Twin | unmatched | 42 |
| Chicken Breast Fillets Imp PMeat | unmatched | 38 |
| Cornflour | unmatched | 38 |
| Orange Medium | unmatched | 36 |
| Vinegar Red Wine | unmatched | 36 |
| LEMON First Choice Produce | unmatched | 35 |
| Spice Garam Masala | unmatched | 35 |
| Seeds Sesame Vegan | unmatched | 35 |
| Baguette Sourdough PB Labo 10in | unmatched | 34 |
| Syrup Maple Med Clarks No1 | unmatched | 34 |
| Oil Sesame Toasted Premium Prep | unmatched | 33 |
| TRACKLEMENTS SMOOTH DIJON MUSTARD | unmatched | 33 |
| Sugar Icing FT | unmatched | 32 |
| Bread Sq Wholemeal Thick Slc | unmatched | 31 |
| Cheese Parm Grana Padano 15 Month | unmatched | 31 |
| SHALLOT BANANA First Choice Produce | unmatched | 31 |
| Avocado Slices IQF | unmatched | 31 |
| Chocolate Dark Callet Callebaut | unmatched | 31 |
| Cream Soured | unmatched | 30 |
| CHICKEN THIGH B/LESS SKINLESS KG | unmatched | 30 |
| Cabbage Curly Kale | unmatched | 30 |

## Re-running

Run from the web directory with a read-only JSON recipe export containing ingredients:

```text
node scripts/audit-recipe-nutrition.mjs <recipes.json> <report.json>
```

The command reads local input and catalogues and writes a local report only. It does not connect to Sanity or write recipe data. The output includes resolved food names, codes, statuses and occurrence counts so future catalogue additions can be assessed against the same recipe set.
