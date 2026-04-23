export function createGetFoodById({ foodRepository }) {
  return async function getFoodById({ id }) {
    return foodRepository.findById(id);
  };
}
