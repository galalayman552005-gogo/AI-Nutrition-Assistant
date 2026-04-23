import path from "node:path";

export function createConfig() {
  return {
    port: Number.parseInt(process.env.PORT ?? "3000", 10),
    serviceName: process.env.SERVICE_NAME ?? "ai-nutrition-analysis-platform",
    publicDir: path.resolve(process.cwd(), "src/presentation/web"),
    usdaDatasetPath: process.env.USDA_DATASET_PATH ?? null,
    databasePath: path.resolve(process.cwd(), process.env.DATABASE_PATH ?? "data/nutrition.db"),
    forceReimport: process.env.FORCE_REIMPORT === "true",
    aiProvider: process.env.AI_PROVIDER ?? "mock",
    openAiApiKey: process.env.OPENAI_API_KEY ?? "",
    openAiVisionModel: process.env.OPENAI_VISION_MODEL ?? "gpt-4.1-mini",
    openAiBaseUrl: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
    maxRequestBodyBytes: Number.parseInt(process.env.MAX_REQUEST_BODY_BYTES ?? "5242880", 10),
  };
}
