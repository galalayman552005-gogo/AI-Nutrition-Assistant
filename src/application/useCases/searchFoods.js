export function createSearchFoods({ foodRepository }) {
  return async function searchFoods({ query, limit }) {
    return foodRepository.searchByName(query, { limit });
  };
}
