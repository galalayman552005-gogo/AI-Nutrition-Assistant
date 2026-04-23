import { ALL_NUTRIENTS, MACRO_NUTRIENTS, MICRO_NUTRIENTS } from "../constants/nutrients.js";

function round(value) {
  return Number(value.toFixed(2));
}

function emptyNutrients() {
  return Object.fromEntries(ALL_NUTRIENTS.map((name) => [name, 0]));
}

export function calculateNutrition(items) {
  const totals = emptyNutrients();
  const breakdown = items.map((item) => {
    const factor = item.grams / 100;
    const nutrients = emptyNutrients();

    for (const nutrientName of ALL_NUTRIENTS) {
      nutrients[nutrientName] = round((item.nutrientsPer100g[nutrientName] ?? 0) * factor);
      totals[nutrientName] = round(totals[nutrientName] + nutrients[nutrientName]);
    }

    return {
      foodId: item.foodId,
      foodName: item.foodName,
      grams: item.grams,
      confidence: item.confidence ?? null,
      nutrients,
    };
  });

  return {
    totals,
    macros: Object.fromEntries(MACRO_NUTRIENTS.map((name) => [name, totals[name]])),
    micros: Object.fromEntries(MICRO_NUTRIENTS.map((name) => [name, totals[name]])),
    items: breakdown,
  };
}
