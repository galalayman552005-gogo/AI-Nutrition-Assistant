import { tokenize, normalizeText } from "../../shared/strings.js";

function normalizeRecord(record) {
  return {
    id: String(record.fdcId ?? record.id),
    fdcId: String(record.fdcId ?? record.id),
    name: record.description ?? record.name,
    searchText: normalizeText(record.description ?? record.name),
    nutrientsPer100g: { ...record.nutrientsPer100g },
  };
}

export class UsdaFoodRepository {
  constructor(records) {
    this.records = records.map(normalizeRecord);
    this.byId = new Map();
    this.tokenIndex = new Map();

    for (const record of this.records) {
      this.byId.set(record.id, record);

      for (const token of tokenize(record.name)) {
        const bucket = this.tokenIndex.get(token) ?? [];
        bucket.push(record);
        this.tokenIndex.set(token, bucket);
      }
    }
  }

  async findById(id) {
    return this.byId.get(String(id)) ?? null;
  }

  async searchByName(query, { limit = 10 } = {}) {
    const normalizedQuery = normalizeText(query);

    if (!normalizedQuery) {
      return [];
    }

    const queryTokens = tokenize(normalizedQuery);
    const candidateMap = new Map();

    for (const token of queryTokens) {
      const matches = this.tokenIndex.get(token) ?? [];

      for (const match of matches) {
        const currentScore = candidateMap.get(match.id) ?? 0;
        candidateMap.set(match.id, currentScore + 2);
      }
    }

    for (const record of this.records) {
      if (record.searchText.includes(normalizedQuery)) {
        const currentScore = candidateMap.get(record.id) ?? 0;
        candidateMap.set(record.id, currentScore + 5);
      }
    }

    return [...candidateMap.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, limit)
      .map(([id]) => this.byId.get(id));
  }
}
