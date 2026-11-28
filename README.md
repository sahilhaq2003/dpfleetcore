# Veloce Fleet

A bilingual (fr-CA / en-CA) trucking operations platform for a Quebec carrier: dispatch, driver time and GPS, job tickets with OCR, fuel and expenses, weekly timesheets, fleet and garage. It runs entirely on self-hosted, open-source components. There is no Claude/Anthropic or paid AI dependency at runtime.

> **Status:** foundation stage. The repository is split into two independent projects (`backend/` and `frontend/`). The domain logic, the SMS extraction engine, and the OCR service are implemented and tested. The Express API routes and React web app are not built yet. See `IMPLEMENTATION_STATUS.md`.

## Repository layout

- `backend/` — Independent Node/TypeScript + Python OCR backend project (`backend/README.md`). Authoritative domain rules (`src/domain`), i18n catalogues (`src/i18n`), Prisma schema (`prisma/schema.prisma`), OCR service (`ocr-service/`), local-AI benchmark (`local-ai/`), and 59 domain tests + 11 OCR tests.
- `frontend/` — Independent React 19 + Vite + PWA frontend project (`frontend/README.md`). Contains synced browser-safe copies of 8 domain modules (`src/shared/`) and locales (`src/locales/`). Never imports from `backend/`.
- `docs/` — Shared project documentation (requirements, architecture, DB design, API contract, roadmap, acceptance tests).
- `infrastructure/nginx/` — Reverse-proxy configuration.
- `docker-compose.yml` — Development stack wiring MySQL 8, Redis, MinIO, OCR, Ollama (optional), backend API, frontend web, and Nginx.

## What runs today

```bash
# Node ≥ 22.18 (runs TypeScript directly), Python 3.12+, Tesseract 5 with fra+eng
cd backend
npm run check                  # typecheck + 59 domain tests + 11 OCR tests + frontend sync check
npm run bench:ocr              # writes ../docs/ocr-benchmark.md
node scripts/gen-role-matrix.ts

cd ../frontend
npm run typecheck
npm test                       # locale parity test
```

Try the SMS engine:
```bash
cd backend
node -e "import('./src/domain/sms/extract.ts').then(m => console.dir(m.extractSms('DARCHE. LUNDI 30 NOVEMBRE 2026 26-076 … À L\'Heure.'), {depth: 4}))"
```

Run the OCR service locally:
```bash
cd backend/ocr-service && pip install -r requirements.txt
OCR_INTERNAL_TOKEN=dev-token python -m veloce_ocr.app      # POST /v1/ocr (internal only)
```

## Target stack
React 19 + Vite + Tailwind 4 + TanStack + i18next + Dexie (PWA) · Node 22 + Express 5 + Prisma + MySQL 8 + Redis/BullMQ + Socket.IO · MinIO · Python OCR service (Tesseract/OpenCV) · Ollama (optional) · Docker Compose + Nginx.

## Setup (once packages can be installed)
```bash
cp .env.example .env                    # Docker Compose variables (fill secrets)
cp backend/.env.example backend/.env    # backend environment
cp frontend/.env.example frontend/.env  # frontend environment

cd backend && npm install
cd ../frontend && npm install
cd ..

docker compose up -d mysql redis minio ocr
cd backend && npm run db:migrate && npm run db:seed && npm run dev
# in another terminal:
cd frontend && npm run dev
# optional local AI:  docker compose --profile ai up -d ollama && docker compose exec ollama ollama pull <model chosen per D-11>
```
**Windows:** use WSL2 + Docker Desktop. **macOS:** Docker Desktop, or Colima. **Linux:** Docker Engine + the compose plugin. For Tesseract outside Docker: `apt install tesseract-ocr tesseract-ocr-fra`, `brew install tesseract tesseract-lang`, or the UB-Mannheim installer on Windows.

## Docs
`docs/requirements-analysis.md` · `requirements-traceability.md` · `system-architecture.md` · `database-design.md` · `api-specification.md` · `role-permissions.md` · `ui-design-system.md` · `implementation-roadmap.md` · `acceptance-tests.md` · `assumptions-and-decisions.md` · `known-limitations.md` · `ocr-benchmark.md`

**Not a certified ELD / hours-of-service system.**
