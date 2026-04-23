import { normalizeText } from "../../shared/strings.js";
import { ALL_NUTRIENTS } from "../../domain/constants/nutrients.js";

const NUTRIENT_ALIASES = {
  calories: {
    ids: new Set([1008]),
    names: new Set(["energy", "energy (kcal)", "calories"]),
  },
  protein: {
    ids: new Set([1003]),
    names: new Set(["protein"]),
  },
  carbohydrates: {
    ids: new Set([1005]),
    names: new Set(["carbohydrate, by difference", "carbohydrate"]),
  },
  fat: {
    ids: new Set([1004]),
    names: new Set(["total lipid (fat)", "fat"]),
  },
  fiber: {
    ids: new Set([1079]),
    names: new Set(["fiber, total dietary", "dietary fiber"]),
  },
  sugar: {
    ids: new Set([2000]),
    names: new Set(["total sugars", "sugars, total including nlea"]),
  },
  sodium: {
    ids: new Set([1093]),
    names: new Set(["sodium, na"]),
  },
  potassium: {
    ids: new Set([1092]),
    names: new Set(["potassium, k"]),
  },
  calcium: {
    ids: new Set([1087]),
    names: new Set(["calcium, ca"]),
  },
  iron: {
    ids: new Set([1089]),
    names: new Set(["iron, fe"]),
  },
  vitaminA: {
    ids: new Set([1106, 1104]),
    names: new Set(["vitamin a, rae", "vitamin a, iu"]),
  },
  vitaminC: {
    ids: new Set([1162]),
    names: new Set(["vitamin c, total ascorbic acid", "vitamin c"]),
  },
  vitaminD: {
    ids: new Set([1114, 1110]),
    names: new Set(["vitamin d (d2 + d3)", "vitamin d"]),
  },
};

function emptyNutrients() {
  return Object.fromEntries(ALL_NUTRIENTS.map((name) => [name, 0]));
}

function normalizeNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveServingWeight(record) {
  const unit = normalizeText(record.servingSizeUnit ?? record.householdServingFullText ?? "");
  const servingSize = normalizeNumber(record.servingSize);

  if (servingSize && (unit === "g" || unit === "gram" || unit === "grams")) {
    return servingSize;
  }

  return 100;
}

function matchNutrientKey(foodNutrient) {
  const nutrientId = normalizeNumber(
    foodNutrient.nutrientId ?? foodNutrient.nutrient?.id ?? foodNutrient.nutrient?.number,
  );
  const nutrientName = normalizeText(foodNutrient.nutrient?.name ?? foodNutrient.name ?? "");

  for (const [key, alias] of Object.entries(NUTRIENT_ALIASES)) {
    if ((nutrientId && alias.ids.has(nutrientId)) || alias.names.has(nutrientName)) {
      return key;
    }
  }

  return null;
}

export function extractUsdaFoods(parsedDataset) {
  if (Array.isArray(parsedDataset)) {
    return parsedDataset;
  }

  if (Array.isArray(parsedDataset.foods)) {
    return parsedDataset.foods;
  }

  for (const value of Object.values(parsedDataset)) {
    if (Array.isArray(value) && value.some((item) => item && typeof item === "object" && (item.fdcId || item.description))) {
      return value;
    }
  }

  throw new Error("Unsupported USDA dataset shape");
}

export function normalizeUsdaFoodRecord(record) {
  const id = String(record.fdcId ?? record.id ?? "");
  const name = String(record.description ?? record.name ?? "").trim();

  if (!id || !name) {
    return null;
  }

  if (record.nutrientsPer100g) {
    return {
      id,
      fdcId: id,
      name,
      searchText: normalizeText(name),
      dataType: record.dataType ?? record.data_type ?? null,
      nutrientsPer100g: { ...emptyNutrients(), ...record.nutrientsPer100g },
      metadata: {
        brandOwner: record.brandOwner ?? null,
        foodCategory: record.foodCategory ?? record.foodCategoryDescription ?? null,
        publicationDate: record.publicationDate ?? null,
      },
    };
  }

  const nutrientsPer100g = emptyNutrients();
  const servingWeight = resolveServingWeight(record);
  const scalingFactor = servingWeight === 100 ? 1 : 100 / servingWeight;

  for (const foodNutrient of record.foodNutrients ?? []) {
    const key = matchNutrientKey(foodNutrient);
    const amount = normalizeNumber(foodNutrient.amount);

    if (!key || amount === null) {
      continue;
    }

    nutrientsPer100g[key] = Number((amount * scalingFactor).toFixed(4));
  }

  return {
    id,
    fdcId: id,
    name,
    searchText: normalizeText(name),
    dataType: record.dataType ?? null,
    nutrientsPer100g,
    metadata: {
      brandOwner: record.brandOwner ?? null,
      foodCategory: record.foodCategory?.description ?? record.foodCategoryDescription ?? null,
      publicationDate: record.publicationDate ?? null,
      servingSize: record.servingSize ?? null,
      servingSizeUnit: record.servingSizeUnit ?? null,
    },
  };
}
