export function createListRecentMealAnalyses({ mealAnalysisRepository }) {
  return async function execute({ limit }) {
    return mealAnalysisRepository.listRecentAnalyses({ limit });
  };
}
