import crypto from "node:crypto";

function parseJson(value, fallback) {
  return value ? JSON.parse(value) : fallback;
}

function mapAnalysisRow(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    title: row.title,
    status: row.status,
    imageUrl: row.image_url,
    imageBase64: row.image_base64,
    aiProvider: row.ai_provider,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    nutritionSummary: parseJson(row.nutrition_summary_json, null),
  };
}

function mapAnalysisSummaryRow(row) {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    imageUrl: row.image_url,
    imageBase64: row.image_base64,
    aiProvider: row.ai_provider,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    itemCount: Number(row.item_count),
    calories: row.calories ?? 0,
  };
}

function mapItemRow(row) {
  return {
    id: row.id,
    mealAnalysisId: row.meal_analysis_id,
    position: row.position,
    detectedLabel: row.detected_label,
    confidence: row.confidence,
    suggestedFoodId: row.suggested_food_id,
    suggestedFoodName: row.suggested_food_name,
    finalFoodId: row.final_food_id,
    finalFoodName: row.final_food_name,
    grams: row.grams,
    status: row.status,
    isUserAdded: Boolean(row.is_user_added),
    nutrients: parseJson(row.nutrients_json, null),
    correctionNotes: row.correction_notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class MealAnalysisRepository {
  constructor(database) {
    this.database = database;
    this.insertAnalysisStatement = database.prepare(`
      INSERT INTO meal_analyses (
        id, title, status, image_url, image_base64, ai_provider, nutrition_summary_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.insertItemStatement = database.prepare(`
      INSERT INTO meal_items (
        id, meal_analysis_id, position, detected_label, confidence, suggested_food_id, suggested_food_name,
        final_food_id, final_food_name, grams, status, is_user_added, nutrients_json, correction_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.selectAnalysisStatement = database.prepare(`
      SELECT id, title, status, image_url, image_base64, ai_provider, nutrition_summary_json, created_at, updated_at
      FROM meal_analyses
      WHERE id = ?
      LIMIT 1
    `);
    this.selectItemsStatement = database.prepare(`
      SELECT id, meal_analysis_id, position, detected_label, confidence, suggested_food_id, suggested_food_name,
             final_food_id, final_food_name, grams, status, is_user_added, nutrients_json, correction_notes,
             created_at, updated_at
      FROM meal_items
      WHERE meal_analysis_id = ?
      ORDER BY position ASC, created_at ASC
    `);
    this.updateAnalysisStatement = database.prepare(`
      UPDATE meal_analyses
      SET title = ?, status = ?, nutrition_summary_json = ?, updated_at = ?
      WHERE id = ?
    `);
    this.deleteItemsStatement = database.prepare(`
      DELETE FROM meal_items
      WHERE meal_analysis_id = ?
    `);
    this.listRecentAnalysesStatement = database.prepare(`
      SELECT meal_analyses.id, meal_analyses.title, meal_analyses.status, meal_analyses.image_url, meal_analyses.image_base64, meal_analyses.ai_provider,
             meal_analyses.created_at, meal_analyses.updated_at,
             COUNT(meal_items.id) AS item_count,
             json_extract(meal_analyses.nutrition_summary_json, '$.totals.calories') AS calories
      FROM meal_analyses
      LEFT JOIN meal_items ON meal_items.meal_analysis_id = meal_analyses.id
      GROUP BY meal_analyses.id
      ORDER BY meal_analyses.updated_at DESC
      LIMIT ?
    `);
  }

  async createAnalysis({ title = null, imageUrl = null, imageBase64 = null, aiProvider = "mock-image-recognition", items = [] }) {
    const analysisId = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    const resolvedTitle = title?.trim() || createDefaultTitle(timestamp);

    this.database.exec("BEGIN;");

    try {
      this.insertAnalysisStatement.run(
        analysisId,
        resolvedTitle,
        "draft",
        imageUrl,
        imageBase64,
        aiProvider,
        null,
        timestamp,
        timestamp,
      );

      for (const [index, item] of items.entries()) {
        this.insertItemStatement.run(
          crypto.randomUUID(),
          analysisId,
          index,
          item.detectedLabel ?? item.suggestedFoodName ?? item.finalFoodName ?? "",
          item.confidence ?? null,
          item.suggestedFoodId ?? null,
          item.suggestedFoodName ?? null,
          item.finalFoodId ?? item.suggestedFoodId ?? null,
          item.finalFoodName ?? item.suggestedFoodName ?? item.detectedLabel ?? null,
          Number(item.grams ?? 100),
          item.status ?? "pending_review",
          item.isUserAdded ? 1 : 0,
          item.nutrients ? JSON.stringify(item.nutrients) : null,
          item.correctionNotes ?? null,
          timestamp,
          timestamp,
        );
      }

      this.database.exec("COMMIT;");
    } catch (error) {
      this.database.exec("ROLLBACK;");
      throw error;
    }

    return this.getAnalysisById(analysisId);
  }

  async getAnalysisById(id) {
    const analysis = mapAnalysisRow(this.selectAnalysisStatement.get(id));

    if (!analysis) {
      return null;
    }

    const items = this.selectItemsStatement.all(id).map(mapItemRow);
    return {
      ...analysis,
      items,
    };
  }

  async listRecentAnalyses({ limit = 8 } = {}) {
    return this.listRecentAnalysesStatement
      .all(Number(limit))
      .map(mapAnalysisSummaryRow);
  }

  async replaceItemsAndSummary(id, { items, nutritionSummary, status = "confirmed" }) {
    const existing = await this.getAnalysisById(id);

    if (!existing) {
      return null;
    }

    const timestamp = new Date().toISOString();

    this.database.exec("BEGIN;");

    try {
      this.deleteItemsStatement.run(id);

      for (const [index, item] of items.entries()) {
        this.insertItemStatement.run(
          crypto.randomUUID(),
          id,
          index,
          item.detectedLabel ?? item.finalFoodName ?? item.suggestedFoodName ?? "",
          item.confidence ?? null,
          item.suggestedFoodId ?? item.finalFoodId ?? null,
          item.suggestedFoodName ?? item.finalFoodName ?? null,
          item.finalFoodId ?? item.suggestedFoodId ?? null,
          item.finalFoodName ?? item.suggestedFoodName ?? item.detectedLabel ?? null,
          Number(item.grams),
          item.status ?? "confirmed",
          item.isUserAdded ? 1 : 0,
          item.nutrients ? JSON.stringify(item.nutrients) : null,
          item.correctionNotes ?? null,
          timestamp,
          timestamp,
        );
      }

      this.updateAnalysisStatement.run(
        existing.title,
        status,
        JSON.stringify(nutritionSummary),
        timestamp,
        id,
      );

      this.database.exec("COMMIT;");
    } catch (error) {
      this.database.exec("ROLLBACK;");
      throw error;
    }

    return this.getAnalysisById(id);
  }

  async updateTitle(id, title) {
    const existing = await this.getAnalysisById(id);

    if (!existing) {
      return null;
    }

    const timestamp = new Date().toISOString();
    const resolvedTitle = title?.trim() || existing.title || createDefaultTitle(existing.createdAt);

    this.database.prepare(`
      UPDATE meal_analyses
      SET title = ?, updated_at = ?
      WHERE id = ?
    `).run(resolvedTitle, timestamp, id);

    return this.getAnalysisById(id);
  }
}

function createDefaultTitle(timestamp) {
  const formatted = new Date(timestamp).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return `Meal Session ${formatted}`;
}
