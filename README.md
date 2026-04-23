# AI Nutrition Analysis Platform

## Architecture

This implementation uses a clean modular Node.js architecture optimized for API-first growth:

- `src/domain`: nutrition rules and pure calculation logic
- `src/application`: use cases orchestrating domain and repositories
- `src/infrastructure`: USDA normalization, SQLite persistence, and AI adapter boundary
- `src/presentation`: HTTP API and frontend assets
- `src/shared`: config and common utilities

The backend is designed so the USDA dataset loader and AI provider can be replaced without changing business rules or API contracts. The frontend is a thin client that consumes the same JSON APIs a future mobile app can reuse.

## Steps

1. Normalize USDA food records into a stable internal nutrient model.
2. Persist normalized foods in SQLite with indexed lookup and FTS search.
3. Expose food search and lookup APIs.
4. Build a nutrition calculation engine using per-100g nutrient normalization.
5. Add an AI analysis interface that returns correction-ready food detections.
6. Provide a frontend structure for upload, review, editing, and results.

## Run

```bash
node src/server.js
```

Then open [http://localhost:3000](http://localhost:3000).

## Publishable Summary

This project is a production-oriented AI nutrition platform MVP with:

- USDA-backed food search and lookup
- structured nutrition calculation APIs
- persistent meal sessions with autosave
- AI-assisted food detection with user correction
- recent-session history, titles, and thumbnails
- configurable mock or OpenAI vision integration
- request tracing and structured logging

Recommended release posture:

- ready for MVP or beta publishing
- suitable for internal production or controlled public rollout
- requires environment configuration and ops setup before broad public launch

## Production Configuration

The server supports two AI modes:

- `AI_PROVIDER=mock`: local demo mode using deterministic detections
- `AI_PROVIDER=openai`: real image recognition through the OpenAI Responses API

Useful environment variables:

```bash
PORT=3000
DATABASE_PATH=data/nutrition.db
USDA_DATASET_PATH=path/to/usda.json
AI_PROVIDER=mock
OPENAI_API_KEY=
OPENAI_VISION_MODEL=gpt-4.1-mini
OPENAI_BASE_URL=https://api.openai.com/v1
MAX_REQUEST_BODY_BYTES=5242880
SERVICE_NAME=ai-nutrition-analysis-platform
```

When `AI_PROVIDER=openai`, `OPENAI_API_KEY` is required.

An example environment file is provided in [.env.example](C:\Future\New Progect in Cloude Code\Progect of the GYM\Fial Progect\.env.example:1).

## Import USDA Data

Set `USDA_DATASET_PATH` before starting the server, or run:

```bash
node scripts/import-usda.js path/to/usda.json
```

The app persists foods in `data/nutrition.db` by default. On first startup:

- if a USDA dataset path is configured, it imports USDA data into SQLite
- otherwise it seeds the SQLite database with sample foods

## Operational Notes

- API responses include `X-Request-Id` for tracing.
- The server logs structured JSON lines for completed and failed requests.
- JSON request bodies are size-limited through `MAX_REQUEST_BODY_BYTES`.
- Creating a meal session without an image now produces an empty manual session instead of synthetic AI detections.

## Release Prep

Use the final release checklist in [RELEASE_CHECKLIST.md](C:\Future\New Progect in Cloude Code\Progect of the GYM\Fial Progect\RELEASE_CHECKLIST.md:1) before publishing.
