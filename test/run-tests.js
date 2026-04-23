import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { calculateNutrition } from "../src/domain/services/nutritionCalculator.js";
import { normalizeUsdaFoodRecord } from "../src/infrastructure/data/usdaNormalizer.js";
import { bootstrapFoodStore } from "../src/infrastructure/data/foodStore.js";
import { createUpdateMealAnalysis } from "../src/application/useCases/updateMealAnalysis.js";

function testCalculateNutritionAggregatesTotals() {
  const result = calculateNutrition([
    {
      foodId: "1001",
      foodName: "Cooked White Rice",
      grams: 200,
      nutrientsPer100g: {
        calories: 130,
        protein: 2.69,
        carbohydrates: 28.17,
        fat: 0.28,
        fiber: 0.4,
        sugar: 0.05,
        sodium: 1,
        potassium: 35,
        calcium: 10,
        iron: 1.2,
        vitaminA: 0,
        vitaminC: 0,
        vitaminD: 0,
      },
    },
  ]);

  assert.equal(result.totals.calories, 260);
  assert.equal(result.totals.protein, 5.38);
  assert.equal(result.totals.carbohydrates, 56.34);
}

function testNormalizeUsdaFoodRecordMapsCommonNutrients() {
  const normalized = normalizeUsdaFoodRecord({
    fdcId: 123,
    description: "Test Chicken",
    dataType: "Foundation",
    foodNutrients: [
      { nutrient: { id: 1008, name: "Energy" }, amount: 200 },
      { nutrient: { id: 1003, name: "Protein" }, amount: 30 },
      { nutrient: { id: 1004, name: "Total lipid (fat)" }, amount: 5 },
      { nutrient: { id: 1093, name: "Sodium, Na" }, amount: 70 },
    ],
  });

  assert.equal(normalized.id, "123");
  assert.equal(normalized.nutrientsPer100g.calories, 200);
  assert.equal(normalized.nutrientsPer100g.protein, 30);
  assert.equal(normalized.nutrientsPer100g.fat, 5);
  assert.equal(normalized.nutrientsPer100g.sodium, 70);
}

async function testBootstrapFoodStoreSeedsDatabase() {
  const tempDirectory = path.resolve(process.cwd(), ".tmp-tests");
  const databasePath = path.join(tempDirectory, "nutrition.db");

  fs.rmSync(tempDirectory, { recursive: true, force: true });

  const store = await bootstrapFoodStore({
    databasePath,
    usdaDatasetPath: null,
    forceReimport: false,
  });

  const chicken = await store.repository.searchByName("chicken", { limit: 5 });

  assert.ok(chicken.length >= 1);
  assert.equal(store.metadata.source, "sample");
  assert.ok(store.metadata.totalFoods >= 1);

  store.database.close();
  fs.rmSync(tempDirectory, { recursive: true, force: true });
}

async function testMealAnalysisWorkflowPersistsCorrections() {
  const tempDirectory = path.resolve(process.cwd(), ".tmp-tests-meals");
  const databasePath = path.join(tempDirectory, "nutrition.db");

  fs.rmSync(tempDirectory, { recursive: true, force: true });

  const store = await bootstrapFoodStore({
    databasePath,
    usdaDatasetPath: null,
    forceReimport: false,
  });

  const draft = await store.mealAnalysisRepository.createAnalysis({
    title: "Lunch Bowl",
    imageUrl: "demo.jpg",
    imageBase64: "data:image/png;base64,abc123",
    items: [
      {
        detectedLabel: "Rice",
        confidence: 0.98,
        suggestedFoodId: "1001",
        suggestedFoodName: "Cooked White Rice",
        grams: 180,
      },
    ],
  });

  const updateMealAnalysis = createUpdateMealAnalysis({
    mealAnalysisRepository: store.mealAnalysisRepository,
    calculateNutrition: async ({ items }) => calculateNutrition([
      {
        foodId: "1001",
        foodName: "Cooked White Rice",
        grams: items[0].grams,
        nutrientsPer100g: {
          calories: 130,
          protein: 2.69,
          carbohydrates: 28.17,
          fat: 0.28,
          fiber: 0.4,
          sugar: 0.05,
          sodium: 1,
          potassium: 35,
          calcium: 10,
          iron: 1.2,
          vitaminA: 0,
          vitaminC: 0,
          vitaminD: 0,
        },
      },
    ]),
  });

  const confirmed = await updateMealAnalysis({
    id: draft.id,
    title: "Edited Lunch Bowl",
    items: [
      {
        detectedLabel: "Rice",
        suggestedFoodId: "1001",
        suggestedFoodName: "Cooked White Rice",
        finalFoodId: "1001",
        finalFoodName: "Cooked White Rice",
        grams: 200,
        confidence: 0.98,
      },
    ],
  });

  assert.equal(confirmed.status, "confirmed");
  assert.equal(confirmed.title, "Edited Lunch Bowl");
  assert.equal(confirmed.items[0].grams, 200);
  assert.equal(confirmed.nutritionSummary.totals.calories, 260);

  const recent = await store.mealAnalysisRepository.listRecentAnalyses({ limit: 5 });
  assert.equal(recent[0].title, "Edited Lunch Bowl");
  assert.equal(recent[0].imageBase64, "data:image/png;base64,abc123");

  store.database.close();
  fs.rmSync(tempDirectory, { recursive: true, force: true });
}

async function testManualMealAnalysisStartsEmptyWithoutImage() {
  const tempDirectory = path.resolve(process.cwd(), ".tmp-tests-manual");
  const databasePath = path.join(tempDirectory, "nutrition.db");

  fs.rmSync(tempDirectory, { recursive: true, force: true });

  const store = await bootstrapFoodStore({
    databasePath,
    usdaDatasetPath: null,
    forceReimport: false,
  });

  const manual = await store.mealAnalysisRepository.createAnalysis({
    title: "Manual Session",
    items: [],
  });

  assert.equal(manual.items.length, 0);
  assert.equal(manual.title, "Manual Session");

  store.database.close();
  fs.rmSync(tempDirectory, { recursive: true, force: true });
}

try {
  testCalculateNutritionAggregatesTotals();
  testNormalizeUsdaFoodRecordMapsCommonNutrients();
  await testBootstrapFoodStoreSeedsDatabase();
  await testMealAnalysisWorkflowPersistsCorrections();
  await testManualMealAnalysisStartsEmptyWithoutImage();
  console.log("All tests passed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
