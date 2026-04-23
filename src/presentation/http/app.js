import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createSearchFoods } from "../../application/useCases/searchFoods.js";
import { createGetFoodById } from "../../application/useCases/getFoodById.js";
import { createCalculateNutrition } from "../../application/useCases/calculateNutrition.js";
import { createAnalyzeMealImage } from "../../application/useCases/analyzeMealImage.js";
import { createCreateMealAnalysis } from "../../application/useCases/createMealAnalysis.js";
import { createGetMealAnalysisById } from "../../application/useCases/getMealAnalysisById.js";
import { createListRecentMealAnalyses } from "../../application/useCases/listRecentMealAnalyses.js";
import { createUpdateMealAnalysis } from "../../application/useCases/updateMealAnalysis.js";
import { bootstrapFoodStore } from "../../infrastructure/data/foodStore.js";
import { createImageRecognitionGateway } from "../../infrastructure/ai/createImageRecognitionGateway.js";
import { badRequest, json, notFound, readJsonBody } from "../../shared/http.js";
import { createLogger } from "../../shared/logger.js";

function getRequestContext(request, logger) {
  const requestId = request.headers["x-request-id"]?.toString() || crypto.randomUUID();
  const startedAt = Date.now();

  return {
    requestId,
    startedAt,
    logger,
  };
}

function responseHeaders(context) {
  return {
    "X-Request-Id": context.requestId,
  };
}

function mapFoodSummary(food) {
  return {
    id: food.id,
    fdcId: food.fdcId,
    name: food.name,
    nutrientsPer100g: food.nutrientsPer100g,
  };
}

export function createApp({ config }) {
  const dependenciesPromise = buildDependencies(config);
  const logger = createLogger({ serviceName: config.serviceName });

  const server = http.createServer(async (request, response) => {
    const context = getRequestContext(request, logger);

    try {
      const url = new URL(request.url, `http://${request.headers.host}`);
      const dependencies = await dependenciesPromise;

      if (request.method === "GET" && url.pathname === "/api/health") {
        return json(response, 200, {
          success: true,
          data: {
            status: "ok",
            timestamp: new Date().toISOString(),
            dataSource: dependencies.dataSource,
            totalFoods: dependencies.totalFoods,
            aiProvider: dependencies.aiProvider,
          },
        }, responseHeaders(context));
      }

      if (request.method === "GET" && url.pathname === "/api/foods/search") {
        const query = url.searchParams.get("q") ?? "";
        const limit = Number.parseInt(url.searchParams.get("limit") ?? "10", 10);
        const foods = await dependencies.searchFoods({ query, limit });

        return json(response, 200, {
          success: true,
          data: foods.map(mapFoodSummary),
        }, responseHeaders(context));
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/foods/")) {
        const id = decodeURIComponent(url.pathname.replace("/api/foods/", ""));
        const food = await dependencies.getFoodById({ id });

        if (!food) {
          return notFound(response, `Food ${id} was not found`, responseHeaders(context));
        }

        return json(response, 200, {
          success: true,
          data: mapFoodSummary(food),
        }, responseHeaders(context));
      }

      if (request.method === "POST" && url.pathname === "/api/nutrition/calculate") {
        const body = await readJsonBody(request, { maxBytes: config.maxRequestBodyBytes });

        if (!Array.isArray(body.items) || body.items.length === 0) {
          return badRequest(response, "Payload must include a non-empty items array", [], responseHeaders(context));
        }

        try {
          const result = await dependencies.calculateNutrition({ items: body.items });
          return json(response, 200, {
            success: true,
            data: result,
          }, responseHeaders(context));
        } catch (error) {
          return badRequest(response, error.message, [], responseHeaders(context));
        }
      }

      if (request.method === "POST" && url.pathname === "/api/ai/analyze") {
        const body = await readJsonBody(request, { maxBytes: config.maxRequestBodyBytes });
        const result = await dependencies.analyzeMealImage(body);

        return json(response, 200, {
          success: true,
          data: result,
        }, responseHeaders(context));
      }

      if (request.method === "POST" && url.pathname === "/api/meal-analyses") {
        const body = await readJsonBody(request, { maxBytes: config.maxRequestBodyBytes });
        const result = await dependencies.createMealAnalysis(body);

        return json(response, 201, {
          success: true,
          data: result,
        }, responseHeaders(context));
      }

      if (request.method === "GET" && url.pathname === "/api/meal-analyses") {
        const limit = Number.parseInt(url.searchParams.get("limit") ?? "8", 10);
        const analyses = await dependencies.listRecentMealAnalyses({ limit });

        return json(response, 200, {
          success: true,
          data: analyses,
        }, responseHeaders(context));
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/meal-analyses/")) {
        const id = decodeURIComponent(url.pathname.replace("/api/meal-analyses/", ""));
        const analysis = await dependencies.getMealAnalysisById({ id });

        if (!analysis) {
          return notFound(response, `Meal analysis ${id} was not found`, responseHeaders(context));
        }

        return json(response, 200, {
          success: true,
          data: analysis,
        }, responseHeaders(context));
      }

      if (request.method === "PUT" && url.pathname.startsWith("/api/meal-analyses/")) {
        const id = decodeURIComponent(url.pathname.replace("/api/meal-analyses/", ""));
        const body = await readJsonBody(request, { maxBytes: config.maxRequestBodyBytes });

        if (!Array.isArray(body.items)) {
          return badRequest(response, "Payload must include an items array", [], responseHeaders(context));
        }

        try {
          const analysis = await dependencies.updateMealAnalysis({ id, title: body.title, items: body.items });

          if (!analysis) {
            return notFound(response, `Meal analysis ${id} was not found`, responseHeaders(context));
          }

          return json(response, 200, {
            success: true,
            data: analysis,
          }, responseHeaders(context));
        } catch (error) {
          return badRequest(response, error.message, [], responseHeaders(context));
        }
      }

      if (request.method === "GET") {
        return serveStaticAsset(config.publicDir, url.pathname, response);
      }

      return notFound(response, "Resource not found", responseHeaders(context));
    } catch (error) {
      if (error.message === "Request body must contain valid JSON") {
        return badRequest(response, error.message, [], responseHeaders(context));
      }

      if (error.message === "Request body exceeds the configured size limit") {
        return badRequest(response, error.message, [], responseHeaders(context));
      }

      context.logger.error("request_failed", {
        requestId: context.requestId,
        method: request.method,
        url: request.url,
        error: error.message,
      });

      return json(response, 500, {
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message,
        },
      }, responseHeaders(context));
    } finally {
      context.logger.info("request_completed", {
        requestId: context.requestId,
        method: request.method,
        url: request.url,
        durationMs: Date.now() - context.startedAt,
      });
    }
  });

  return {
    listen: (...args) => server.listen(...args),
    close: (...args) => server.close(...args),
  };
}

async function buildDependencies(config) {
  const store = await bootstrapFoodStore(config);
  const foodRepository = store.repository;
  const mealAnalysisRepository = store.mealAnalysisRepository;
  const aiGateway = createImageRecognitionGateway(config);
  const analyzeMealImage = createAnalyzeMealImage({ aiGateway, foodRepository });
  const calculateNutrition = createCalculateNutrition({ foodRepository });

  return {
    searchFoods: createSearchFoods({ foodRepository }),
    getFoodById: createGetFoodById({ foodRepository }),
    calculateNutrition,
    analyzeMealImage,
    createMealAnalysis: createCreateMealAnalysis({ analyzeMealImage, mealAnalysisRepository }),
    getMealAnalysisById: createGetMealAnalysisById({ mealAnalysisRepository }),
    listRecentMealAnalyses: createListRecentMealAnalyses({ mealAnalysisRepository }),
    updateMealAnalysis: createUpdateMealAnalysis({ mealAnalysisRepository, calculateNutrition }),
    aiProvider: config.aiProvider,
    dataSource: store.metadata.source,
    totalFoods: store.metadata.totalFoods,
  };
}

async function serveStaticAsset(publicDir, pathname, response) {
  const requestedPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const absolutePath = path.resolve(publicDir, requestedPath);
  const normalizedPublicDir = path.resolve(publicDir);

  if (!absolutePath.startsWith(normalizedPublicDir)) {
    return notFound(response);
  }

  try {
    const file = await fs.readFile(absolutePath);
    const extension = path.extname(absolutePath);
    const contentTypes = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
    };

    response.writeHead(200, {
      "Content-Type": contentTypes[extension] ?? "application/octet-stream",
    });
    response.end(file);
  } catch {
    return notFound(response);
  }
}
