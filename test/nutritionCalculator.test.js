import test from "node:test";
import assert from "node:assert/strict";
import { calculateNutrition } from "../src/domain/services/nutritionCalculator.js";

test("calculateNutrition aggregates totals from food items", () => {
  const result = calculateNutrition([
    {
      foodId: "1001",
      foodName: "Cooked White Rice",
      grams: 200,
      nutrientsPer100g: {
        calories: 130,
        protein: 2.69,
        carbohydrates: 28.17,
        fat: 0.28,
        fiber: 0.4,
        sugar: 0.05,
        sodium: 1,
        potassium: 35,
        calcium: 10,
        iron: 1.2,
        vitaminA: 0,
        vitaminC: 0,
        vitaminD: 0,
      },
    },
  ]);

  assert.equal(result.totals.calories, 260);
  assert.equal(result.totals.protein, 5.38);
  assert.equal(result.totals.carbohydrates, 56.34);
});
