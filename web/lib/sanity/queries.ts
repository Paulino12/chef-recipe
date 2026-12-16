export const RECIPES_LIST_QUERY = `
  *[_type == "recipe"] | order(title asc, _id asc) {
    "id": _id,
    pluNumber,
    "collection": coalesce(collection, "Dining"),
    "imageUrl": coalesce(image.asset->url, imageUrl, "/recipe-placeholder.svg"),
    title,
    categoryPath,
    portions,
    ingredients[]{
      text,
      qty,
      unit,
      item,
      "subRecipe": subRecipe->{
        "id": _id,
        pluNumber,
        "collection": coalesce(collection, "Dining"),
        title,
        visibility
      }
    },
    method,
    allergens,
    nutrition,
    nutritionMeta,
    visibility
  }
`;

export const RECIPE_BY_ID_QUERY = `
  *[_type == "recipe" && _id == $id][0] {
    "id": _id,
    pluNumber,
    "collection": coalesce(collection, "Dining"),
    "imageUrl": coalesce(image.asset->url, imageUrl, "/recipe-placeholder.svg"),
    title,
    categoryPath,
    portions,
    ingredients[]{
      text,
      qty,
      unit,
      item,
      "subRecipe": coalesce(subRecipe->{
        "id": _id,
        pluNumber,
        "collection": coalesce(collection, "Dining"),
        title,
        visibility
      }, subRecipe{"id": _ref})
    },
    method,
    allergens,
    nutrition,
    nutritionMeta,
    visibility
  }
`;
