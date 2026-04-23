import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sampleFoods } from "./sampleFoods.js";
import { extractUsdaFoods, normalizeUsdaFoodRecord } from "./usdaNormalizer.js";
import { SqliteFoodRepository } from "./sqliteFoodRepository.js";
import { MealAnalysisRepository } from "./mealAnalysisRepository.js";

function ensureDirectoryForFile(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function createDatabase(databasePath) {
  ensureDirectoryForFile(databasePath);
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA journal_mode = WAL;");
  database.exec("PRAGMA synchronous = NORMAL;");
  database.exec("PRAGMA foreign_keys = ON;");

  database.exec(`
    CREATE TABLE IF NOT EXISTS foods (
      id TEXT PRIMARY KEY,
      fdc_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      search_text TEXT NOT NULL,
      data_type TEXT,
      nutrients_json TEXT NOT NULL,
      metadata_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_foods_fdc_id ON foods (fdc_id);
    CREATE INDEX IF NOT EXISTS idx_foods_search_text ON foods (search_text);

    CREATE VIRTUAL TABLE IF NOT EXISTS foods_fts USING fts5(
      id UNINDEXED,
      name,
      search_text,
      tokenize = 'unicode61'
    );

    CREATE TABLE IF NOT EXISTS import_metadata (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      source TEXT NOT NULL,
      imported_at TEXT NOT NULL,
      total_foods INTEGER NOT NULL,
      dataset_path TEXT
    );

    CREATE TABLE IF NOT EXISTS meal_analyses (
      id TEXT PRIMARY KEY,
      title TEXT,
      status TEXT NOT NULL,
      image_url TEXT,
      image_base64 TEXT,
      ai_provider TEXT,
      nutrition_summary_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meal_items (
      id TEXT PRIMARY KEY,
      meal_analysis_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      detected_label TEXT,
      confidence REAL,
      suggested_food_id TEXT,
      suggested_food_name TEXT,
      final_food_id TEXT,
      final_food_name TEXT,
      grams REAL NOT NULL,
      status TEXT NOT NULL,
      is_user_added INTEGER NOT NULL DEFAULT 0,
      nutrients_json TEXT,
      correction_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (meal_analysis_id) REFERENCES meal_analyses(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_meal_items_analysis_id ON meal_items (meal_analysis_id);
  `);

  ensureMealAnalysisColumns(database);

  return database;
}

function ensureMealAnalysisColumns(database) {
  const columns = database.prepare("PRAGMA table_info(meal_analyses)").all();
  const columnNames = new Set(columns.map((column) => column.name));

  if (!columnNames.has("title")) {
    database.exec("ALTER TABLE meal_analyses ADD COLUMN title TEXT;");
  }
}

function replaceAllFoods(database, foods, metadata) {
  const insertFood = database.prepare(`
    INSERT INTO foods (id, fdc_id, name, search_text, data_type, nutrients_json, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSearch = database.prepare(`
    INSERT INTO foods_fts (id, name, search_text)
    VALUES (?, ?, ?)
  `);
  const upsertMetadata = database.prepare(`
    INSERT INTO import_metadata (id, source, imported_at, total_foods, dataset_path)
    VALUES (1, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      source = excluded.source,
      imported_at = excluded.imported_at,
      total_foods = excluded.total_foods,
      dataset_path = excluded.dataset_path
  `);

  database.exec("BEGIN;");

  try {
    database.exec("DELETE FROM foods_fts;");
    database.exec("DELETE FROM foods;");

    for (const food of foods) {
      insertFood.run(
        food.id,
        food.fdcId,
        food.name,
        food.searchText,
        food.dataType ?? null,
        JSON.stringify(food.nutrientsPer100g),
        JSON.stringify(food.metadata ?? {}),
      );
      insertSearch.run(food.id, food.name, food.searchText);
    }

    upsertMetadata.run(
      metadata.source,
      metadata.importedAt,
      foods.length,
      metadata.datasetPath ?? null,
    );

    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  }
}

function getFoodCount(database) {
  const row = database.prepare("SELECT COUNT(*) AS count FROM foods").get();
  return Number(row.count);
}

function getImportMetadata(database) {
  const row = database.prepare(`
    SELECT source, imported_at AS importedAt, total_foods AS totalFoods, dataset_path AS datasetPath
    FROM import_metadata
    WHERE id = 1
  `).get();

  if (!row) {
    return {
      source: "uninitialized",
      importedAt: null,
      totalFoods: 0,
      datasetPath: null,
    };
  }

  return row;
}

function importNormalizedFoods(database, normalizedFoods, metadata) {
  replaceAllFoods(database, normalizedFoods, metadata);
  return {
    repository: new SqliteFoodRepository(database),
    mealAnalysisRepository: new MealAnalysisRepository(database),
    metadata: getImportMetadata(database),
  };
}

function importSampleFoods(database) {
  const normalizedFoods = sampleFoods.map((food) =>
    normalizeUsdaFoodRecord({
      fdcId: food.fdcId,
      description: food.description,
      dataType: "sample",
      nutrientsPer100g: food.nutrientsPer100g,
      foodNutrients: [],
    }),
  );

  return importNormalizedFoods(database, normalizedFoods, {
    source: "sample",
    importedAt: new Date().toISOString(),
    datasetPath: null,
  });
}

function importUsdaDataset(database, datasetPath) {
  const fileContents = fs.readFileSync(datasetPath, "utf8");
  const parsed = JSON.parse(fileContents);
  const extractedFoods = extractUsdaFoods(parsed);
  const normalizedFoods = extractedFoods
    .map((food) => normalizeUsdaFoodRecord(food))
    .filter(Boolean);

  if (normalizedFoods.length === 0) {
    throw new Error("No valid USDA food records were found in the dataset");
  }

  return importNormalizedFoods(database, normalizedFoods, {
    source: "usda",
    importedAt: new Date().toISOString(),
    datasetPath,
  });
}

export async function bootstrapFoodStore(config) {
  const database = createDatabase(config.databasePath);
  const repository = new SqliteFoodRepository(database);
  const hasExistingFoods = getFoodCount(database) > 0;

  if (config.forceReimport && config.usdaDatasetPath) {
    const result = importUsdaDataset(database, config.usdaDatasetPath);
    return { ...result, database };
  }

  if (!hasExistingFoods) {
    const result = config.usdaDatasetPath
      ? importUsdaDataset(database, config.usdaDatasetPath)
      : importSampleFoods(database);
    return { ...result, database };
  }

  return {
    repository,
    mealAnalysisRepository: new MealAnalysisRepository(database),
    metadata: getImportMetadata(database),
    database,
  };
}
