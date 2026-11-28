# Veloce Fleet — Backend

Authoritative backend project for Veloce Fleet: pure-TypeScript domain rules, bilingual notification/engine i18n (`fr-CA` / `en-CA`), MySQL 8 Prisma schema, self-contained Python OCR service, local-LLM benchmark harness, and the planned Express 5 REST + Socket.IO API.

> **Status:** domain logic, SMS extraction engine, Prisma schema, and OCR service are implemented and tested. Express API routes and workers are not built yet (see `../IMPLEMENTATION_STATUS.md`).

## Folder layout

```
backend/
├── src/
│   ├── domain/           authoritative business rules (pure TypeScript)
│   ├── i18n/             fr-CA.json and en-CA.json (authoritative catalogues)
│   ├── config/           environment & runtime config (planned)
│   ├── middleware/       auth, RBAC, validation, error handling (planned)
│   ├── modules/          Express REST route modules (planned)
│   ├── services/         transactional application services (planned)
│   ├── repositories/     Prisma data-access layer (planned)
│   ├── integrations/     S3/MinIO, SMTP, SMS, Ollama, OCR clients (planned)
│   ├── workers/          BullMQ background workers (planned)
│   ├── sockets/          Socket.IO rooms & event emitters (planned)
│   └── utils/            shared backend helpers (planned)
├── prisma/
│   └── schema.prisma     MySQL 8 schema (68 models)
├── tests/
│   ├── domain/           59 domain/SMS/i18n tests (node:test)
│   └── fixtures/         SMS extraction fixtures
├── ocr-service/          self-contained Python Flask + OpenCV + Tesseract OCR service
├── local-ai/             Ollama SMS benchmark harness
├── scripts/
│   ├── gen-role-matrix.ts         regenerates ../docs/role-permissions.md
│   └── sync-shared-to-frontend.ts copies browser-safe modules & locales to ../frontend/
├── infrastructure/
│   └── mysql/init/       append-only audit grants & triggers
├── package.json
├── tsconfig.json
├── .env.example
└── Dockerfile            multi-stage (not yet buildable until src/server.ts exists)
```

## Commands

Run from `backend/` (requires Node ≥ 22.18, Python 3.12+, Tesseract 5 with `fra+eng`):

| Command | Description |
|---|---|
| `npm run typecheck` | Strict TypeScript check (`tsc -p tsconfig.json`) |
| `npm test` | Run all 59 domain tests (`node --test tests/domain/*.test.ts`) |
| `npm run test:ocr` | Run the 11 Python OCR service tests (`cd ocr-service && python3 -m pytest -q`) |
| `npm run bench:ocr` | Run OCR benchmark and write `../docs/ocr-benchmark.md` |
| `npm run bench:llm -- <model>` | Run local Ollama SMS benchmark against fixtures |
| `npm run sync:frontend` | Copy the 8 browser-safe domain modules + 2 locales to `../frontend/` |
| `npm run check:sync` | Verify `../frontend/` copies match `backend/src/domain` and `backend/src/i18n` |
| `npm run check` | Run `typecheck` + `test` + `test:ocr` + `check:sync` |
| `node scripts/gen-role-matrix.ts` | Regenerate `../docs/role-permissions.md` from `src/domain/rbac/permissions.ts` |
| `npm run db:migrate` | Run Prisma dev migrations (once packages & MySQL are available) |
| `npm run db:seed` | Seed initial master data and role permissions |

## Environment variables

Copy `.env.example` to `.env` (never commit `.env`). Key groups:

- **Server & CORS:** `NODE_ENV`, `PORT`, `APP_URL`, `API_URL`, `CORS_ORIGINS`
- **Database & Redis:** `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `DATABASE_URL`, `REDIS_URL`
- **Auth & OTP:** `AUTH_SECRET`, `REFRESH_TOKEN_SECRET`, `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_DAYS`, `OTP_TTL_SECONDS`, `OTP_MAX_ATTEMPTS`
- **Local AI (optional):** `LOCAL_AI_ENABLED`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `AI_REQUEST_TIMEOUT_MS`
- **OCR service (internal):** `OCR_PROVIDER`, `OCR_SERVICE_URL`, `OCR_INTERNAL_TOKEN`, `OCR_LANGUAGES`, `OCR_LOW_CONFIDENCE`
- **Maps:** `MAP_PROVIDER`, `MAP_TILE_URL`, `GEOCODING_URL`, `ROUTING_URL`
- **Object storage (MinIO/S3):** `STORAGE_PROVIDER`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `SIGNED_URL_TTL_SECONDS`
- **Notifications (SMTP / SMS / Web Push):** `SMTP_*`, `SMS_*`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`
- **Retention & defaults:** `GPS_UPDATE_INTERVAL_SECONDS`, `GPS_RETENTION_DAYS`, `DOCUMENT_RETENTION_DAYS`, `DEFAULT_LANGUAGE`, `DEFAULT_TIMEZONE`
