export function createCreateMealAnalysis({ analyzeMealImage, mealAnalysisRepository }) {
  return async function execute({ title, imageUrl, imageBase64 }) {
    const hasImage = Boolean(imageUrl || imageBase64);
    const analysis = hasImage
      ? await analyzeMealImage({ imageUrl, imageBase64 })
      : { items: [] };

    return mealAnalysisRepository.createAnalysis({
      title: title ?? null,
      imageUrl: imageUrl ?? null,
      imageBase64: imageBase64 ?? null,
      items: analysis.items,
    });
  };
}
