import { calculateNutrition } from "../../domain/services/nutritionCalculator.js";

export function createCalculateNutrition({ foodRepository }) {
  return async function execute({ items }) {
    const resolvedItems = [];

    for (const item of items) {
      if (!Number.isFinite(Number(item.grams)) || Number(item.grams) <= 0) {
        throw new Error(`Invalid grams value for item: ${item.foodId ?? item.name ?? "unknown"}`);
      }

      let food = null;

      if (item.foodId) {
        food = await foodRepository.findById(item.foodId);
      } else if (item.name) {
        const [bestMatch] = await foodRepository.searchByName(item.name, { limit: 1 });
        food = bestMatch ?? null;
      }

      if (!food) {
        throw new Error(`Food could not be resolved: ${item.foodId ?? item.name ?? "unknown"}`);
      }

      resolvedItems.push({
        foodId: food.id,
        foodName: food.name,
        grams: Number(item.grams),
        confidence: item.confidence ?? null,
        nutrientsPer100g: food.nutrientsPer100g,
      });
    }

    return calculateNutrition(resolvedItems);
  };
}
