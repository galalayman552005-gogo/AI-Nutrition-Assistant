# Release Checklist

## Pre-Launch

- Confirm Node.js `>=20` is installed in the target environment.
- Copy `.env.example` to environment-specific configuration and fill required values.
- If using real AI detection, set `AI_PROVIDER=openai` and provide `OPENAI_API_KEY`.
- If using USDA production data, set `USDA_DATASET_PATH` or run `node scripts/import-usda.js <dataset-path>`.
- Verify `data/nutrition.db` is writable by the app process.

## Validation

- Run `node test/run-tests.js`.
- Run `node src/server.js` locally and verify `/api/health` returns `status: ok`.
- Verify `/api/health` includes the expected `aiProvider`.
- Create a meal session and confirm:
  - session title persists
  - food edits autosave
  - recent sessions update
  - preview thumbnails render
- If using OpenAI mode, upload a real meal image and confirm AI detections return.

## Operational Readiness

- Capture application logs from stdout/stderr.
- Forward `X-Request-Id` through any reverse proxy if one is used.
- Put the app behind HTTPS in production.
- Back up `data/nutrition.db` on a schedule if SQLite is used in production.
- Monitor disk growth because preview images are stored in the database as data URLs.

## Recommended Next Ops Step

- For higher-scale public production, move image storage out of SQLite into object storage and add user authentication.
