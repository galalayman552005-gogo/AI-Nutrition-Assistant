export function createGetMealAnalysisById({ mealAnalysisRepository }) {
  return async function execute({ id }) {
    return mealAnalysisRepository.getAnalysisById(id);
  };
}
