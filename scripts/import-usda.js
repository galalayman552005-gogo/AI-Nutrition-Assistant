import path from "node:path";
import { createConfig } from "../src/shared/config.js";
import { bootstrapFoodStore } from "../src/infrastructure/data/foodStore.js";

const config = createConfig();
const datasetPath = process.argv[2] ? path.resolve(process.argv[2]) : config.usdaDatasetPath;
const databasePath = process.argv[3] ? path.resolve(process.argv[3]) : config.databasePath;

if (!datasetPath) {
  console.error("Usage: node scripts/import-usda.js <dataset-path> [database-path]");
  process.exit(1);
}

const result = await bootstrapFoodStore({
  ...config,
  usdaDatasetPath: datasetPath,
  databasePath,
  forceReimport: true,
});

console.log(
  JSON.stringify(
    {
      databasePath,
      datasetPath,
      importedRecords: result.metadata.totalFoods,
      source: result.metadata.source,
      importedAt: result.metadata.importedAt,
    },
    null,
    2,
  ),
);
