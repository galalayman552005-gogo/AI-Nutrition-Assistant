export function createAnalyzeMealImage({ aiGateway, foodRepository }) {
  return async function analyzeMealImage({ imageUrl, imageBase64 }) {
    const detections = await aiGateway.detectFoods({ imageUrl, imageBase64 });
    const items = [];

    for (const detection of detections) {
      const [match] = await foodRepository.searchByName(detection.label, { limit: 1 });

      items.push({
        detectedLabel: detection.label,
        confidence: detection.confidence,
        suggestedFoodId: match?.id ?? null,
        suggestedFoodName: match?.name ?? detection.label,
        grams: detection.estimatedGrams ?? 100,
        editable: true,
      });
    }

    return {
      items,
      correctionPolicy: {
        allowRename: true,
        allowGramEdit: true,
        allowAdditions: true,
        allowRemoval: true,
      },
    };
  };
}
