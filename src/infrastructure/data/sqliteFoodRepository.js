import { normalizeText } from "../../shared/strings.js";

function mapRow(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    fdcId: row.fdc_id,
    name: row.name,
    searchText: row.search_text,
    dataType: row.data_type,
    nutrientsPer100g: JSON.parse(row.nutrients_json),
    metadata: JSON.parse(row.metadata_json),
  };
}

export class SqliteFoodRepository {
  constructor(database) {
    this.database = database;
    this.findByIdStatement = database.prepare(`
      SELECT id, fdc_id, name, search_text, data_type, nutrients_json, metadata_json
      FROM foods
      WHERE id = ? OR fdc_id = ?
      LIMIT 1
    `);
    this.searchByMatchStatement = database.prepare(`
      SELECT foods.id, foods.fdc_id, foods.name, foods.search_text, foods.data_type, foods.nutrients_json, foods.metadata_json,
             bm25(foods_fts) AS score
      FROM foods_fts
      JOIN foods ON foods.id = foods_fts.id
      WHERE foods_fts MATCH ?
      ORDER BY score
      LIMIT ?
    `);
    this.searchByLikeStatement = database.prepare(`
      SELECT id, fdc_id, name, search_text, data_type, nutrients_json, metadata_json
      FROM foods
      WHERE search_text LIKE ?
      ORDER BY name ASC
      LIMIT ?
    `);
  }

  async findById(id) {
    return mapRow(this.findByIdStatement.get(String(id), String(id)));
  }

  async searchByName(query, { limit = 10 } = {}) {
    const normalizedQuery = normalizeText(query);

    if (!normalizedQuery) {
      return [];
    }

    const matchQuery = normalizedQuery
      .split(" ")
      .filter(Boolean)
      .map((token) => `${token}*`)
      .join(" ");

    try {
      return this.searchByMatchStatement
        .all(matchQuery, limit)
        .map((row) => mapRow(row));
    } catch {
      return this.searchByLikeStatement
        .all(`%${normalizedQuery}%`, limit)
        .map((row) => mapRow(row));
    }
  }
}
