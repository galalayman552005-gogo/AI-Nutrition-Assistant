export function createUpdateMealAnalysis({ mealAnalysisRepository, calculateNutrition }) {
  return async function execute({ id, title, items }) {
    const normalizedItems = items.map((item) => ({
      detectedLabel: item.detectedLabel ?? item.finalFoodName ?? item.suggestedFoodName ?? "",
      confidence: item.confidence ?? null,
      suggestedFoodId: item.suggestedFoodId ?? item.finalFoodId ?? null,
      suggestedFoodName: item.suggestedFoodName ?? item.finalFoodName ?? null,
      finalFoodId: item.finalFoodId ?? item.suggestedFoodId ?? null,
      finalFoodName: item.finalFoodName ?? item.suggestedFoodName ?? item.detectedLabel ?? null,
      grams: Number(item.grams),
      status: item.status ?? "confirmed",
      isUserAdded: Boolean(item.isUserAdded),
      correctionNotes: item.correctionNotes ?? null,
    }));

    const nutritionSummary = await calculateNutrition({
      items: normalizedItems.map((item) => ({
        foodId: item.finalFoodId,
        name: item.finalFoodName,
        grams: item.grams,
        confidence: item.confidence,
      })),
    });

    const itemsWithNutrients = normalizedItems.map((item, index) => {
      const nutrientBreakdown = nutritionSummary.items[index];

      return {
        ...item,
        nutrients: nutrientBreakdown?.nutrients ?? null,
      };
    });

    const updated = await mealAnalysisRepository.replaceItemsAndSummary(id, {
      items: itemsWithNutrients,
      nutritionSummary,
      status: "confirmed",
    });

    if (!updated) {
      return null;
    }

    if (title !== undefined) {
      return mealAnalysisRepository.updateTitle(id, title);
    }

    return updated;
  };
}
